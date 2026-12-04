'use strict';
/**
 * Proveedor OSRM (RF-10). Servidor público por defecto; se puede apuntar a uno
 * propio con OSRM_URL. Solo este archivo conoce la API de OSRM (RNF-19).
 */
const OSRM_URL_DEFECTO = 'https://router.project-osrm.org';

/**
 * @param {{lat:number,lng:number}} origen
 * @param {{lat:number,lng:number}} destino
 * @param {{ timeoutMs?: number, baseUrl?: string, fetchImpl?: typeof fetch }} [opciones]
 * @returns {Promise<{ distanciaKm: number, duracionMin: number, fuente: 'osrm' }>}
 */
async function estimarOsrm(origen, destino, opciones = {}) {
  const { timeoutMs = 5000, baseUrl = process.env.OSRM_URL || OSRM_URL_DEFECTO, fetchImpl = fetch } = opciones;
  // OSRM espera "lng,lat" (al revés que Leaflet).
  const coords = `${origen.lng},${origen.lat};${destino.lng},${destino.lat}`;
  const url = `${baseUrl.replace(/\/+$/, '')}/route/v1/driving/${coords}?overview=false&alternatives=false&steps=false`;

  // Temporizador propio (no AbortSignal.timeout) para cortar también la lectura del cuerpo.
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(Object.assign(new Error('tiempo agotado'), { name: 'TimeoutError' })), timeoutMs);
  let json;
  try {
    const res = await fetchImpl(url, { signal: control.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`OSRM respondió HTTP ${res.status}`);
    json = await res.json();
  } finally {
    clearTimeout(timer);
  }
  const ruta = json?.routes?.[0];
  if (json?.code !== 'Ok' || !ruta || !(ruta.distance > 0)) throw new Error(`OSRM sin ruta (${json?.code || 'respuesta vacía'})`);

  return {
    distanciaKm: Math.round((ruta.distance / 1000) * 100) / 100,
    duracionMin: Math.max(1, Math.round(ruta.duration / 60)),
    fuente: 'osrm',
  };
}

/**
 * RF-31 · Trazo de la ruta por varios puntos (origen → paradas → destino) para
 * dibujarla en el mapa del seguimiento.
 * @param {{lat:number,lng:number}[]} puntos al menos 2
 * @returns {Promise<{ coordenadas: [number, number][], distanciaKm: number, duracionMin: number, fuente: 'osrm' }>}
 *          coordenadas en [lat, lng] (orden de Leaflet)
 */
async function trazarOsrm(puntos, opciones = {}) {
  const { timeoutMs = 6000, baseUrl = process.env.OSRM_URL || OSRM_URL_DEFECTO, fetchImpl = fetch } = opciones;
  const coords = puntos.map((p) => `${p.lng},${p.lat}`).join(';');
  // steps=true: maniobras para las indicaciones paso a paso del conductor (sin salir de la app).
  const url = `${baseUrl.replace(/\/+$/, '')}/route/v1/driving/${coords}?overview=full&geometries=geojson&alternatives=false&steps=true`;
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(Object.assign(new Error('tiempo agotado'), { name: 'TimeoutError' })), timeoutMs);
  let json;
  try {
    const res = await fetchImpl(url, { signal: control.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`OSRM respondió HTTP ${res.status}`);
    json = await res.json();
  } finally {
    clearTimeout(timer);
  }
  const ruta = json?.routes?.[0];
  const linea = ruta?.geometry?.coordinates;
  if (json?.code !== 'Ok' || !Array.isArray(linea) || linea.length < 2) {
    throw new Error(`OSRM sin ruta (${json?.code || 'respuesta vacía'})`);
  }
  return {
    coordenadas: linea.map(([lng, lat]) => [lat, lng]),
    distanciaKm: Math.round((ruta.distance / 1000) * 100) / 100,
    duracionMin: Math.max(1, Math.round(ruta.duration / 60)),
    fuente: 'osrm',
    pasos: pasosDe(ruta),
  };
}

/**
 * Maniobras de OSRM (legs[].steps[].maneuver) → [{ lat, lng, tipo, modificador, calle, salida }].
 * Si una parada intermedia termina un tramo, su "arrive" queda como "llegas a la parada".
 */
function pasosDe(ruta) {
  const pasos = [];
  const tramos = Array.isArray(ruta?.legs) ? ruta.legs : [];
  tramos.forEach((tramo, i) => {
    for (const s of Array.isArray(tramo?.steps) ? tramo.steps : []) {
      const m = s?.maneuver;
      if (!m || !Array.isArray(m.location)) continue;
      const tipo = m.type === 'arrive' && i < tramos.length - 1 ? 'waypoint' : m.type;
      pasos.push({
        lat: m.location[1],
        lng: m.location[0],
        tipo,
        modificador: m.modifier || null,
        calle: typeof s.name === 'string' && s.name.trim() ? s.name.trim() : null,
        salida: Number.isInteger(m.exit) ? m.exit : null,
      });
    }
  });
  return pasos;
}

module.exports = { estimarOsrm, trazarOsrm, pasosDe, OSRM_URL_DEFECTO };
