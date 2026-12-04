'use strict';
/**
 * RF-31 · Seguimiento del viaje en tiempo real (Fase 1).
 *
 * El conductor inicia su viaje (publicado → en_curso) y su app envía la ubicación
 * cada pocos segundos; los pasajeros con reserva aceptada consultan el seguimiento
 * y ven el marcador avanzar por la ruta, el tiempo estimado y la etapa del viaje.
 *
 * Las posiciones viven EN MEMORIA (una sola instancia de la API): no se guardan
 * en la base de datos y se borran al finalizar. Si la API se reinicia a mitad de
 * un viaje, la ruta se recalcula en la siguiente consulta y la posición vuelve con
 * el siguiente envío del conductor.
 */
const { pool, withTransaction } = require('../../config/db');
const { AppError, ValidationError } = require('../../shared/errors');
const ruteo = require('../../shared/ruteo');
const indicaciones = require('../../shared/ruteo/indicaciones');
const viajesRepo = require('../viajes/viajes.repository');
const reservasRepo = require('../reservas/reservas.repository');
const geo = require('./geometria');

const INICIO_ANTICIPADO_MIN = 60;   // se puede iniciar desde 60 min antes de la salida
const INICIO_TARDIO_HORAS = 12;     // un viaje publicado hace más de 12 h ya no se inicia
const PRECISION_MAX_M = 50;         // lecturas de GPS peores que esto se descartan
const INTERVALO_MIN_MS = 1000;      // ignora envíos más seguidos que 1 por segundo
const LLEGANDO_KM = 0.6;            // «Llegando a tu punto»
const LLEGANDO_MIN = 2;
const EN_EL_PUNTO_KM = 0.08;        // «Tu conductor llegó»
const LLEGADA_FINAL_KM = 0.15;      // «Llegaste»
const SIMULACION_SEG = 120;         // el modo presentación recorre la ruta en ~2 min
const SIMULACION_TICK_MS = 1500;

/** viajeId → estado del seguimiento en memoria. */
const activos = new Map();

const noEncontrado = () => new AppError(404, 'VIAJE_NO_ENCONTRADO', 'No encontramos ese viaje.');
/** Viaje que no está en curso: el código dice por qué, para que la app muestre la pantalla correcta. */
const noEnCurso = (estado) => {
  if (estado === 'finalizado') return new AppError(409, 'VIAJE_YA_FINALIZADO', 'Este viaje ya finalizó.');
  if (estado === 'cancelado') return new AppError(409, 'VIAJE_CANCELADO', 'Este viaje fue cancelado.');
  return new AppError(409, 'VIAJE_NO_EN_CURSO', 'El viaje todavía no inicia.');
};
const primerNombre = (nombre) => String(nombre || '').trim().split(/\s+/)[0] || 'Pasajero';
const redondear = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/* --------------------------------------------------------------------------
 * Construcción de la ruta: origen → paradas de los pasajeros aceptados → destino
 * ------------------------------------------------------------------------ */

/** Paradas únicas a partir de los puntos de unión de las reservas aceptadas. */
function paradasDe(aceptadas) {
  const paradas = [];
  for (const r of aceptadas) {
    const p = r.punto_union;
    if (!p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lng))) continue;
    const lat = Number(p.lat);
    const lng = Number(p.lng);
    let parada = paradas.find((x) => (p.punto_id && x.puntoId === p.punto_id)
      || geo.haversineKm(x, { lat, lng }) < 0.03);
    if (!parada) {
      parada = { id: p.punto_id || `p${paradas.length + 1}`, puntoId: p.punto_id || null, nombre: p.nombre || 'Punto de encuentro', lat, lng, pasajeros: [] };
      paradas.push(parada);
    }
    parada.pasajeros.push({ id: r.pasajero_id, nombre: primerNombre(r.pasajero_nombre) });
  }
  return paradas;
}

/** Ordena las paradas por cercanía sucesiva desde el origen (vecino más cercano). */
function ordenar(origen, paradas) {
  const pendientes = [...paradas];
  const orden = [];
  let actual = origen;
  while (pendientes.length) {
    let k = 0;
    for (let i = 1; i < pendientes.length; i += 1) {
      if (geo.haversineKm(actual, pendientes[i]) < geo.haversineKm(actual, pendientes[k])) k = i;
    }
    actual = pendientes.splice(k, 1)[0];
    orden.push(actual);
  }
  return orden;
}

async function construir(viaje) {
  const aceptadas = await reservasRepo.listarPorViaje(pool, viaje.id, 'aceptada');
  const origen = { nombre: viaje.origen_texto, lat: Number(viaje.origen_lat), lng: Number(viaje.origen_lng) };
  const destino = { nombre: viaje.destino_texto, lat: Number(viaje.destino_lat), lng: Number(viaje.destino_lng) };
  const paradas = ordenar(origen, paradasDe(aceptadas));
  const trazo = await ruteo.trazar([origen, ...paradas, destino]);
  const coordenadas = geo.simplificar(trazo.coordenadas);
  const acum = geo.acumulado(coordenadas);
  for (const p of paradas) p.km = geo.proyectar(coordenadas, acum, p).km;
  // Maniobras sobre la misma línea (km desde el inicio) para las indicaciones del conductor.
  const pasos = (trazo.pasos || [])
    .filter(indicaciones.esRelevante)
    .map((p) => ({ ...p, km: geo.proyectar(coordenadas, acum, p).km, texto: indicaciones.textoManiobra(p) }))
    .sort((a, b) => a.km - b.km);

  return {
    viajeId: viaje.id,
    conductorId: viaje.conductor_id,
    sentido: viaje.sentido,
    iniciadoEn: viaje.actualizado_en || new Date(),
    origen,
    destino,
    paradas,
    pasajeros: aceptadas.map((r) => ({
      id: r.pasajero_id,
      nombre: primerNombre(r.pasajero_nombre),
      punto: r.punto_union && Number.isFinite(Number(r.punto_union.lat))
        ? { nombre: r.punto_union.nombre || 'Punto de encuentro', lat: Number(r.punto_union.lat), lng: Number(r.punto_union.lng) }
        : null,
    })),
    ruta: {
      coordenadas,
      acum,
      totalKm: acum[acum.length - 1],
      distanciaKm: trazo.distanciaKm,
      duracionMin: trazo.duracionMin,
      fuente: trazo.fuente,
      pasos,
    },
    posicion: null,
    avanceKm: 0,
    recogidos: new Set(),
    simulacion: null,
  };
}

/** Estado en memoria del viaje; si la API se reinició, se reconstruye. */
async function estadoDe(viaje) {
  let estado = activos.get(viaje.id);
  if (!estado) {
    estado = await construir(viaje);
    activos.set(viaje.id, estado);
  }
  return estado;
}

/* --------------------------------------------------------------------------
 * Avance, tiempos estimados y etapas
 * ------------------------------------------------------------------------ */

/** km por minuto promedio de la ruta (OSRM) con un mínimo urbano razonable. */
function velocidad(estado) {
  const { distanciaKm, duracionMin } = estado.ruta;
  const kmMin = distanciaKm > 0 && duracionMin > 0 ? distanciaKm / duracionMin : 25 / 60;
  return Math.max(kmMin, 12 / 60);
}

const minutos = (estado, km) => (km <= 0.05 ? 0 : Math.max(1, Math.ceil(km / velocidad(estado))));

/** Registra una posición: avance sobre la ruta, rumbo y pasajeros ya recogidos. */
function aplicarPosicion(estado, lectura) {
  const anterior = estado.posicion;
  const proy = geo.proyectar(estado.ruta.coordenadas, estado.ruta.acum, lectura, estado.avanceKm);
  let rumboFinal = Number.isFinite(lectura.rumbo) ? lectura.rumbo : null;
  if (rumboFinal === null && anterior && geo.haversineKm(anterior, lectura) > 0.005) {
    rumboFinal = geo.rumbo(anterior, lectura);
  }
  if (rumboFinal === null) rumboFinal = anterior?.rumbo ?? null;

  estado.avanceKm = Math.max(estado.avanceKm, proy.km);
  estado.posicion = { ...lectura, rumbo: rumboFinal, en: new Date() };

  // Recogidos: el conductor llegó a su punto o ya lo pasó sobre la ruta.
  for (const p of estado.pasajeros) {
    if (estado.recogidos.has(p.id) || !p.punto) continue;
    const paradaKm = geo.proyectar(estado.ruta.coordenadas, estado.ruta.acum, p.punto).km;
    if (geo.haversineKm(lectura, p.punto) <= EN_EL_PUNTO_KM || estado.avanceKm > paradaKm + 0.1) {
      estado.recogidos.add(p.id);
    }
  }
}

function vistaPasajero(estado, pasajeroId) {
  const yo = estado.pasajeros.find((p) => p.id === pasajeroId);
  const totalKm = estado.ruta.totalKm;
  const restanteFinal = Math.max(0, totalKm - estado.avanceKm);
  const desdeCampus = estado.sentido === 'desde_campus';
  const destinoPropio = desdeCampus && yo?.punto ? yo.punto : null;

  // Hacia el campus: el pasajero espera en su punto (o en el origen si no eligió uno).
  // Desde el campus: sube en el campus y baja en su punto.
  const punto = yo?.punto || (desdeCampus ? null : { nombre: estado.origen.nombre, lat: estado.origen.lat, lng: estado.origen.lng });
  const sinPosicion = !estado.posicion;

  if (desdeCampus) {
    const meta = destinoPropio || estado.destino;
    const metaKm = geo.proyectar(estado.ruta.coordenadas, estado.ruta.acum, meta).km;
    const restante = Math.max(0, metaKm - estado.avanceKm);
    const llego = !sinPosicion && (restante <= LLEGADA_FINAL_KM || geo.haversineKm(estado.posicion, meta) <= LLEGADA_FINAL_KM);
    return {
      pickup: null,
      dropoff: { name: meta.nombre, lat: meta.lat, lng: meta.lng },
      stage: llego ? 'arrived' : 'on_trip',
      etaMin: minutos(estado, restante),
      distanceKm: redondear(restante),
      driverAtPickup: false,
      pickedUp: true,
    };
  }

  const puntoKm = geo.proyectar(estado.ruta.coordenadas, estado.ruta.acum, punto).km;
  const recogido = yo ? estado.recogidos.has(yo.id) && !sinPosicion : false;
  const enElPunto = !sinPosicion && geo.haversineKm(estado.posicion, punto) <= EN_EL_PUNTO_KM;

  if (recogido && !enElPunto) {
    const llego = restanteFinal <= LLEGADA_FINAL_KM;
    return {
      pickup: { name: punto.nombre, lat: punto.lat, lng: punto.lng },
      dropoff: { name: estado.destino.nombre, lat: estado.destino.lat, lng: estado.destino.lng },
      stage: llego ? 'arrived' : 'on_trip',
      etaMin: minutos(estado, restanteFinal),
      distanceKm: redondear(restanteFinal),
      driverAtPickup: false,
      pickedUp: true,
    };
  }
  // Sobre la ruta, pero nunca menos que la distancia en línea recta (la proyección puede «adelantarse»).
  const restante = Math.max(0, puntoKm - estado.avanceKm, sinPosicion ? 0 : geo.haversineKm(estado.posicion, punto));
  const eta = minutos(estado, restante);
  const llegando = enElPunto || restante <= LLEGANDO_KM || eta <= LLEGANDO_MIN;
  return {
    pickup: { name: punto.nombre, lat: punto.lat, lng: punto.lng },
    dropoff: { name: estado.destino.nombre, lat: estado.destino.lat, lng: estado.destino.lng },
    stage: sinPosicion ? 'on_the_way' : (llegando ? 'arriving' : 'on_the_way'),
    etaMin: enElPunto ? 0 : eta,
    distanceKm: redondear(enElPunto ? 0 : restante),
    driverAtPickup: enElPunto,
    pickedUp: false,
  };
}

function vistaConductor(estado) {
  const siguiente = estado.paradas.find((p) => p.km > estado.avanceKm - 0.05
    && p.pasajeros.some((x) => !estado.recogidos.has(x.id)));
  if (!siguiente) {
    const restante = Math.max(0, estado.ruta.totalKm - estado.avanceKm);
    return {
      name: estado.destino.nombre,
      kind: 'destination',
      lat: estado.destino.lat,
      lng: estado.destino.lng,
      etaMin: minutos(estado, restante),
      distanceKm: redondear(restante),
      passengers: [],
    };
  }
  const restante = Math.max(0, siguiente.km - estado.avanceKm);
  return {
    name: siguiente.nombre,
    kind: 'pickup',
    lat: siguiente.lat,
    lng: siguiente.lng,
    etaMin: minutos(estado, restante),
    distanceKm: redondear(restante),
    passengers: siguiente.pasajeros.filter((x) => !estado.recogidos.has(x.id)).map((x) => x.nombre),
  };
}

/**
 * Próxima maniobra por delante del conductor (indicaciones dentro de la app, para que
 * no tenga que salir a otra app de mapas y dejar de compartir su ubicación).
 * null si no hay posición o la ruta no trae maniobras (respaldo en línea recta).
 */
function siguienteManiobra(estado) {
  if (!estado.posicion) return null;
  const paso = (estado.ruta.pasos || []).find((p) => p.km > estado.avanceKm + 0.015);
  if (!paso) return null;
  return {
    text: paso.texto,
    type: paso.tipo,
    modifier: paso.modificador,
    street: paso.calle,
    distanceM: Math.max(0, Math.round(((paso.km - estado.avanceKm) * 1000) / 10) * 10),
  };
}

/** Respuesta común de iniciar / consultar / ubicacion. */
function toDTO(estado, viaje, usuarioId) {
  const esConductor = viaje.conductor_id === usuarioId;
  const pos = estado.posicion;
  const restanteFinal = Math.max(0, estado.ruta.totalKm - estado.avanceKm);
  const dto = {
    tripId: viaje.id,
    status: 'in_progress',
    direction: viaje.sentido === 'desde_campus' ? 'from_campus' : 'to_campus',
    viewer: esConductor ? 'driver' : 'passenger',
    serverTime: new Date().toISOString(),
    origin: { text: estado.origen.nombre, lat: estado.origen.lat, lng: estado.origen.lng },
    destination: { text: estado.destino.nombre, lat: estado.destino.lat, lng: estado.destino.lng },
    route: {
      coordinates: estado.ruta.coordenadas,
      distanceKm: estado.ruta.distanciaKm,
      durationMin: estado.ruta.duracionMin,
      source: estado.ruta.fuente,
    },
    stops: estado.paradas.map((p) => ({
      id: p.id,
      name: p.nombre,
      lat: p.lat,
      lng: p.lng,
      ...(esConductor && { passengers: p.pasajeros.map((x) => x.nombre), done: p.pasajeros.every((x) => estado.recogidos.has(x.id)) }),
    })),
    driverPosition: pos ? {
      lat: pos.lat,
      lng: pos.lng,
      heading: pos.rumbo === null ? null : Math.round(pos.rumbo),
      speedKmh: Number.isFinite(pos.velocidad) ? Math.round(pos.velocidad * 3.6) : null,
      accuracyM: Number.isFinite(pos.precision) ? Math.round(pos.precision) : null,
      updatedAt: pos.en.toISOString(),
      secondsAgo: Math.max(0, Math.round((Date.now() - pos.en.getTime()) / 1000)),
    } : null,
    progress: {
      traveledKm: redondear(Math.min(estado.avanceKm, estado.ruta.totalKm)),
      remainingKm: redondear(restanteFinal),
      etaMin: minutos(estado, restanteFinal),
      fraction: estado.ruta.totalKm > 0 ? redondear(Math.min(1, estado.avanceKm / estado.ruta.totalKm), 3) : 0,
    },
    simulation: Boolean(estado.simulacion),
  };
  if (esConductor) {
    dto.nextStop = vistaConductor(estado);
    dto.nextManeuver = siguienteManiobra(estado);
  }
  else dto.passenger = vistaPasajero(estado, usuarioId);
  return dto;
}

/* --------------------------------------------------------------------------
 * Casos de uso
 * ------------------------------------------------------------------------ */

/** Viaje + permiso para ver el seguimiento (conductor o pasajero aceptado). */
async function viajeConAcceso(viajeId, usuarioId) {
  const viaje = await viajesRepo.buscarPorId(pool, viajeId);
  if (!viaje) throw noEncontrado();
  if (viaje.conductor_id === usuarioId) return viaje;
  const { rows } = await pool.query(
    `SELECT 1 FROM reserva WHERE viaje_id = $1 AND pasajero_id = $2 AND estado = 'aceptada' LIMIT 1`,
    [viajeId, usuarioId],
  );
  if (!rows[0]) throw new AppError(403, 'SIN_ACCESO_SEGUIMIENTO', 'Solo los pasajeros aceptados en este viaje pueden seguirlo.');
  return viaje;
}

/**
 * POST /api/viajes/:id/iniciar · publicado → en_curso. Si se inicia antes de la
 * hora programada, la salida registrada pasa a ser la hora real de inicio (así
 * «Finalizar» y el CHECK ck_viaje_finaliza_tras_salida siguen siendo válidos).
 */
async function iniciar(viajeId, conductorId) {
  await withTransaction(async (db) => {
    const viaje = await viajesRepo.bloquear(db, viajeId);
    if (!viaje) throw noEncontrado();
    if (viaje.conductor_id !== conductorId) throw new AppError(403, 'NO_ES_TU_VIAJE', 'Solo el conductor puede iniciar este viaje.');
    if (viaje.estado === 'en_curso') throw new AppError(409, 'VIAJE_YA_EN_CURSO', 'Este viaje ya está en curso.');
    if (viaje.estado === 'cancelado') throw new AppError(409, 'VIAJE_CANCELADO', 'El viaje está cancelado; no se puede iniciar.');
    if (viaje.estado === 'finalizado') throw new AppError(409, 'VIAJE_YA_FINALIZADO', 'Este viaje ya finalizó.');
    const salida = new Date(viaje.salida_en).getTime();
    const ahora = Date.now();
    if (salida - ahora > INICIO_ANTICIPADO_MIN * 60_000) {
      throw new AppError(409, 'AUN_NO_PUEDES_INICIAR', `Podrás iniciar el viaje ${INICIO_ANTICIPADO_MIN} minutos antes de la salida.`);
    }
    if (ahora - salida > INICIO_TARDIO_HORAS * 3_600_000) {
      throw new AppError(409, 'VIAJE_VENCIDO', 'La hora de este viaje ya pasó; publica uno nuevo.');
    }
    await db.query(
      `UPDATE viaje SET estado = 'en_curso', salida_en = LEAST(salida_en, now()) WHERE id = $1`,
      [viajeId],
    );
  });
  const viaje = await viajesRepo.buscarPorId(pool, viajeId);
  limpiar(viajeId);
  const estado = await estadoDe(viaje);
  return toDTO(estado, viaje, conductorId);
}

/** Valida { lat, lng, heading?, speed?, accuracy? } del cliente. */
function parseUbicacion(body = {}) {
  const num = (v) => (v === undefined || v === null || v === '' ? null : Number(v));
  const lat = num(body.lat);
  const lng = num(body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new ValidationError({ location: 'Envía una ubicación válida (lat, lng).' });
  }
  const opcional = (v, min, max) => (Number.isFinite(v) && v >= min && v <= max ? v : null);
  return {
    lat,
    lng,
    rumbo: opcional(num(body.heading), 0, 360),
    velocidad: opcional(num(body.speed), 0, 70),      // m/s
    precision: opcional(num(body.accuracy), 0, 10_000), // m
  };
}

/** POST /api/viajes/:id/ubicacion · solo el conductor, solo en curso. */
async function registrarUbicacion(viajeId, conductorId, body) {
  const lectura = parseUbicacion(body);
  const viaje = await viajesRepo.buscarPorId(pool, viajeId);
  if (!viaje) throw noEncontrado();
  if (viaje.conductor_id !== conductorId) throw new AppError(403, 'NO_ES_TU_VIAJE', 'Solo el conductor comparte su ubicación.');
  if (viaje.estado !== 'en_curso') throw noEnCurso(viaje.estado);
  const estado = await estadoDe(viaje);

  let accepted = true;
  let reason = null;
  if (estado.simulacion) { accepted = false; reason = 'simulation'; }
  else if (lectura.precision !== null && lectura.precision > PRECISION_MAX_M) { accepted = false; reason = 'low_accuracy'; }
  else if (estado.posicion && Date.now() - estado.posicion.en.getTime() < INTERVALO_MIN_MS) { accepted = false; reason = 'too_frequent'; }
  if (accepted) aplicarPosicion(estado, lectura);
  return { accepted, reason, tracking: toDTO(estado, viaje, conductorId) };
}

/** GET /api/viajes/:id/seguimiento · conductor o pasajero aceptado, solo en curso. */
async function consultar(viajeId, usuarioId) {
  const viaje = await viajeConAcceso(viajeId, usuarioId);
  if (viaje.estado !== 'en_curso') {
    limpiar(viajeId);
    throw noEnCurso(viaje.estado);
  }
  const estado = await estadoDe(viaje);
  return toDTO(estado, viaje, usuarioId);
}

/**
 * POST /api/viajes/:id/simulacion { active } · modo presentación (solo
 * administradores que sean el conductor): el servidor recorre la ruta en ~2 min
 * como si fuera el GPS, para la demo en el salón.
 */
async function simular(viajeId, usuario, body = {}) {
  if (usuario.rol !== 'admin') throw new AppError(403, 'SIN_PERMISO', 'El modo presentación es solo para administradores.');
  const viaje = await viajesRepo.buscarPorId(pool, viajeId);
  if (!viaje) throw noEncontrado();
  if (viaje.conductor_id !== usuario.id) throw new AppError(403, 'NO_ES_TU_VIAJE', 'Solo el conductor puede simular su recorrido.');
  if (viaje.estado !== 'en_curso') throw noEnCurso(viaje.estado);
  const estado = await estadoDe(viaje);
  const activar = body.active !== false;

  detenerSimulacion(estado);
  if (activar) {
    const total = estado.ruta.totalKm;
    const pasos = Math.max(10, Math.round((SIMULACION_SEG * 1000) / SIMULACION_TICK_MS));
    const pasoKm = total / pasos;
    let km = Math.min(estado.avanceKm, total);
    const avanzar = () => {
      km = Math.min(total, km + pasoKm);
      const p = geo.puntoEnKm(estado.ruta.coordenadas, estado.ruta.acum, km);
      const delante = geo.puntoEnKm(estado.ruta.coordenadas, estado.ruta.acum, Math.min(total, km + 0.03));
      const rumbo = geo.haversineKm(p, delante) > 0.002 ? geo.rumbo(p, delante) : estado.posicion?.rumbo ?? null;
      aplicarPosicion(estado, {
        lat: p.lat, lng: p.lng, rumbo, velocidad: (pasoKm * 1000) / (SIMULACION_TICK_MS / 1000), precision: 5,
      });
      if (km >= total) detenerSimulacion(estado);
    };
    estado.simulacion = setInterval(avanzar, SIMULACION_TICK_MS);
    estado.simulacion.unref?.();
    avanzar();
  }
  return toDTO(estado, viaje, usuario.id);
}

function detenerSimulacion(estado) {
  if (estado?.simulacion) clearInterval(estado.simulacion);
  if (estado) estado.simulacion = null;
}

/** Borra el seguimiento en memoria (al finalizar, cancelar o reiniciar). */
function limpiar(viajeId) {
  const estado = activos.get(viajeId);
  detenerSimulacion(estado);
  activos.delete(viajeId);
}

module.exports = {
  iniciar, registrarUbicacion, consultar, simular, limpiar, parseUbicacion,
  _activos: activos, // solo pruebas
};
