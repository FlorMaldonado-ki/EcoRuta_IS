'use strict';
/**
 * Abstracción del proveedor de ruteo (RF-10, RNF-19, RNF-29).
 * Los módulos SOLO usan `ruteo.estimar(origen, destino)`; nunca llaman a OSRM
 * directamente. Si OSRM falla o tarda más de 5 s, se usa Haversine × 1.3 sin
 * que el usuario vea un error.
 *
 *   ROUTING_PROVIDER=osrm       (por defecto) OSRM con respaldo Haversine
 *   ROUTING_PROVIDER=haversine  solo Haversine (pruebas, sin internet)
 */
const { estimarOsrm, trazarOsrm } = require('./osrm');
const { estimarHaversine, haversineKm, FACTOR_RUTA, VELOCIDAD_KMH } = require('./haversine');

const DISTANCIA_MAX_KM = 199.99; // ck_viaje_distancia (< 200)
const DURACION_MAX_MIN = 600;    // ck_viaje_duracion

/** Ajusta a los límites de la tabla viaje para que un dato raro no rompa el INSERT. */
function acotar(r) {
  return {
    distanciaKm: Math.min(Math.max(r.distanciaKm, 0.01), DISTANCIA_MAX_KM),
    duracionMin: Math.min(Math.max(r.duracionMin, 1), DURACION_MAX_MIN),
    fuente: r.fuente,
  };
}

/**
 * @param {{lat:number,lng:number}} origen
 * @param {{lat:number,lng:number}} destino
 * @param {{ proveedor?: 'osrm'|'haversine', timeoutMs?: number, fetchImpl?: typeof fetch, log?: (msg: string) => void }} [opciones]
 * @returns {Promise<{ distanciaKm: number, duracionMin: number, fuente: 'osrm'|'haversine' }>}
 */
async function estimar(origen, destino, opciones = {}) {
  const proveedor = opciones.proveedor || process.env.ROUTING_PROVIDER || 'osrm';
  const log = opciones.log || ((m) => console.warn(m));
  if (proveedor === 'haversine') return acotar(estimarHaversine(origen, destino));
  try {
    return acotar(await estimarOsrm(origen, destino, opciones));
  } catch (err) {
    log(`[ruteo] OSRM no disponible (${err.name === 'TimeoutError' ? 'tardó más de 5 s' : err.message}); uso Haversine × 1.3`);
    return acotar(estimarHaversine(origen, destino));
  }
}

/** Trazo de respaldo: líneas rectas entre los puntos, densificadas cada ~150 m para animar suave. */
function trazarRecto(puntos) {
  const coordenadas = [];
  let km = 0;
  for (let i = 0; i < puntos.length - 1; i += 1) {
    const a = puntos[i];
    const b = puntos[i + 1];
    const tramo = haversineKm(a, b);
    km += tramo;
    const pasos = Math.max(1, Math.ceil(tramo / 0.15));
    for (let k = 0; k < pasos; k += 1) {
      const t = k / pasos;
      coordenadas.push([a.lat + (b.lat - a.lat) * t, a.lng + (b.lng - a.lng) * t]);
    }
  }
  const ultimo = puntos[puntos.length - 1];
  coordenadas.push([ultimo.lat, ultimo.lng]);
  const kmRuta = km * FACTOR_RUTA;
  return {
    coordenadas,
    distanciaKm: Math.round(kmRuta * 100) / 100,
    duracionMin: Math.max(1, Math.round((kmRuta / VELOCIDAD_KMH) * 60)),
    fuente: 'haversine',
    pasos: [], // líneas rectas: no hay maniobras reales que indicar
  };
}

/**
 * RF-31 · Ruta por varios puntos para el mapa del seguimiento. Mismo proveedor y
 * mismo respaldo que estimar(): si OSRM falla, líneas rectas.
 * @param {{lat:number,lng:number}[]} puntos
 */
async function trazar(puntos, opciones = {}) {
  const proveedor = opciones.proveedor || process.env.ROUTING_PROVIDER || 'osrm';
  const log = opciones.log || ((m) => console.warn(m));
  if (proveedor === 'haversine' || puntos.length < 2) return trazarRecto(puntos);
  try {
    return await trazarOsrm(puntos, opciones);
  } catch (err) {
    log(`[ruteo] OSRM no disponible para trazar (${err.name === 'TimeoutError' ? 'tardó demasiado' : err.message}); uso líneas rectas`);
    return trazarRecto(puntos);
  }
}

module.exports = { estimar, trazar, trazarRecto };
