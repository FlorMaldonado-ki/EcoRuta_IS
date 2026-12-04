'use strict';
/**
 * Ruta habitual del conductor: BD ⇄ JSON.
 * Contrato del cliente: DriverRoute en frontend/src/types/api.ts.
 */
const { str, numero, entero, dentroDeZona } = require('../../shared/validacion');
const { ValidationError } = require('../../shared/errors');
const {
  DIRECCION_BD_A_CLIENTE, DIRECCION_CLIENTE_A_BD, toPuntosEncuentroDTO, parsePuntosEncuentro,
} = require('../viajes/viaje.mapper');

const CLAVE_CAMPUS_RE = /^[a-z0-9_]{1,40}$/;

/** Fila de ruta_habitual → DriverRoute. */
function toRutaDTO(row) {
  if (!row) return null;
  const puntos = toPuntosEncuentroDTO(row.puntos_encuentro);
  return {
    id: row.usuario_id,
    driverId: row.usuario_id,
    direction: DIRECCION_BD_A_CLIENTE[row.sentido],
    campusPoint: row.punto_campus,
    origin: { text: row.origen_texto, lat: row.origen_lat, lng: row.origen_lng },
    destination: { text: row.destino_texto, lat: row.destino_lat, lng: row.destino_lng },
    meetingPoints: puntos,
    isConfigured: puntos.length > 0,
    distanceKm: row.distancia_km === null || row.distancia_km === undefined ? undefined : Number(row.distancia_km),
    durationMin: row.duracion_min ?? undefined,
    notes: row.notas ?? undefined,
    updatedAt: row.actualizado_en instanceof Date ? row.actualizado_en.toISOString() : row.actualizado_en,
  };
}

function parseLugar(valor, campo, etiqueta, errors) {
  const texto = str(valor?.text).replace(/\s+/g, ' ');
  const lat = numero(valor?.lat);
  const lng = numero(valor?.lng);
  if (!texto || texto.length > 160) errors[campo] = `Indica ${etiqueta} (máximo 160 caracteres).`;
  else if (!dentroDeZona(lat, lng)) errors[campo] = `${etiqueta[0].toUpperCase()}${etiqueta.slice(1)} debe estar en Morelia o sus alrededores.`;
  return { texto, lat, lng };
}

/**
 * Cuerpo de PUT /api/me/ruta → columnas validadas.
 * @throws {ValidationError} 422 con errores por campo
 */
function parseRuta(body) {
  const errors = {};
  const sentido = DIRECCION_CLIENTE_A_BD[body?.direction];
  if (!sentido) errors.direction = 'Indica si vas hacia el campus o sales del campus.';

  const puntoCampus = str(body?.campusPoint);
  if (!CLAVE_CAMPUS_RE.test(puntoCampus)) errors.campusPoint = 'Elige la sede del TecNM.';

  const origen = parseLugar(body?.origin, 'origin', 'el punto de salida', errors);
  const destino = parseLugar(body?.destination, 'destination', 'el punto de llegada', errors);
  const puntos = parsePuntosEncuentro(body?.meetingPoints, errors);

  const notas = str(body?.notes).replace(/\s+/g, ' ');
  if (notas.length > 300) errors.notes = 'Las notas son muy largas (máximo 300 caracteres).';

  let distancia = null;
  if (body?.distanceKm !== undefined && body?.distanceKm !== null) {
    distancia = numero(body.distanceKm);
    if (distancia === null || distancia <= 0 || distancia >= 200) distancia = null; // dato informativo: se ignora si no sirve
  }
  let duracion = null;
  if (body?.durationMin !== undefined && body?.durationMin !== null) {
    duracion = entero(Math.round(Number(body.durationMin)));
    if (duracion === null || duracion < 1 || duracion > 600) duracion = null;
  }

  if (Object.keys(errors).length > 0) throw new ValidationError(errors);
  return {
    sentido,
    punto_campus: puntoCampus,
    origen_texto: origen.texto, origen_lat: origen.lat, origen_lng: origen.lng,
    destino_texto: destino.texto, destino_lat: destino.lat, destino_lng: destino.lng,
    puntos_encuentro: puntos,
    notas: notas || null,
    distancia_km: distancia,
    duracion_min: duracion,
  };
}

module.exports = { toRutaDTO, parseRuta };
