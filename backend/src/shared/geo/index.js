'use strict';
/**
 * Geocodificación para el registro de rutas: buscar una dirección y convertir
 * la ubicación actual del conductor en una dirección legible.
 *
 * Proveedor: Nominatim (OpenStreetMap). Su política de uso pide identificarse
 * con un User-Agent propio, no pasar de 1 petición por segundo y guardar en
 * caché los resultados; por eso la app nunca llama a Nominatim directamente:
 * pasa por aquí (GET /api/geo/*), que serializa, espera y cachea.
 *
 *   GEO_PROVIDER=nominatim (por defecto) | off (pruebas sin internet: responde vacío)
 *   GEO_NOMINATIM_URL      servidor propio de Nominatim (opcional)
 *   GEO_CONTACT            correo de contacto que va en el User-Agent
 */
const NOMINATIM_DEFECTO = 'https://nominatim.openstreetmap.org';
const INTERVALO_MS = 1100;           // > 1 s entre peticiones al proveedor
const TIMEOUT_MS = 6000;
const CACHE_TTL_MS = 24 * 3600_000;
const CACHE_MAX = 500;

/** Zona de servicio: Morelia y municipios conurbados (lng mín, lat máx, lng máx, lat mín). */
const VIEWBOX = { oeste: -101.45, norte: 19.86, este: -100.95, sur: 19.52 };

let fetchImpl = (...a) => fetch(...a);
let ultimaPeticion = 0;
let cola = Promise.resolve();
const cache = new Map();

/** Solo para pruebas: inyectar un fetch falso y vaciar la caché. */
function configurar({ fetch: f } = {}) {
  if (f) fetchImpl = f;
  cache.clear();
  ultimaPeticion = 0;
}

function enCache(clave) {
  const e = cache.get(clave);
  if (!e) return undefined;
  if (e.vence < Date.now()) {
    cache.delete(clave);
    return undefined;
  }
  return e.dato;
}

function guardar(clave, dato) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(clave, { dato, vence: Date.now() + CACHE_TTL_MS });
}

/** Una petición a la vez y al menos INTERVALO_MS entre ellas. */
function enCola(tarea) {
  const turno = cola.then(async () => {
    const espera = ultimaPeticion + INTERVALO_MS - Date.now();
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    ultimaPeticion = Date.now();
    return tarea();
  });
  cola = turno.catch(() => {});
  return turno;
}

async function pedir(ruta, params) {
  const base = process.env.GEO_NOMINATIM_URL || NOMINATIM_DEFECTO;
  const url = `${base}${ruta}?${new URLSearchParams({ format: 'jsonv2', 'accept-language': 'es', ...params })}`;
  const contacto = process.env.GEO_CONTACT || 'soporte@ecoruta-escolar';
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': `EcoRutaEscolar/1.0 (${contacto})`, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Nominatim respondió HTTP ${res.status}`);
  return res.json();
}

const redondear = (n) => Math.round(Number(n) * 1e6) / 1e6;

/** Texto corto y útil: "Av. Camelinas 1234, Félix Ireta, Morelia" (máx. 160, límite de la BD). */
function etiqueta(r) {
  const a = r.address || {};
  const calle = [a.road || a.pedestrian || a.footway, a.house_number].filter(Boolean).join(' ');
  const lugar = r.name && r.name !== a.road ? r.name : null;
  const colonia = a.neighbourhood || a.suburb || a.quarter || a.hamlet;
  const ciudad = a.city || a.town || a.village || a.municipality;
  const partes = [lugar, calle, colonia, ciudad].filter(Boolean);
  const unicas = partes.filter((p, i) => partes.indexOf(p) === i);
  const texto = unicas.length >= 2 ? unicas.join(', ') : String(r.display_name || '').split(',').slice(0, 4).join(',');
  return texto.replace(/\s+/g, ' ').trim().slice(0, 160);
}

const aLugar = (r) => ({
  text: etiqueta(r),
  detail: String(r.display_name || '').slice(0, 300),
  lat: redondear(r.lat),
  lng: redondear(r.lon),
});

const desactivado = () => process.env.GEO_PROVIDER === 'off';

/**
 * Busca direcciones dentro de la zona de servicio.
 * @returns {Promise<{ text, detail, lat, lng }[]>}
 */
async function buscar(q) {
  const consulta = q.replace(/\s+/g, ' ').trim();
  const clave = `b:${consulta.toLowerCase()}`;
  const previo = enCache(clave);
  if (previo) return previo;
  if (desactivado()) return [];
  const datos = await enCola(() => pedir('/search', {
    q: consulta,
    countrycodes: 'mx',
    viewbox: `${VIEWBOX.oeste},${VIEWBOX.norte},${VIEWBOX.este},${VIEWBOX.sur}`,
    bounded: '1',
    addressdetails: '1',
    limit: '6',
  }));
  const lugares = (Array.isArray(datos) ? datos : []).map(aLugar).filter((l) => l.text);
  guardar(clave, lugares);
  return lugares;
}

/** Dirección legible de unas coordenadas (ubicación actual). null si no hay. */
async function inversa(lat, lng) {
  const clave = `i:${lat.toFixed(5)},${lng.toFixed(5)}`;
  const previo = enCache(clave);
  if (previo !== undefined) return previo;
  if (desactivado()) return null;
  const r = await enCola(() => pedir('/reverse', { lat: String(lat), lon: String(lng), zoom: '18', addressdetails: '1' }));
  const lugar = r && !r.error ? { ...aLugar(r), lat: redondear(lat), lng: redondear(lng) } : null;
  guardar(clave, lugar);
  return lugar;
}

const dentroDeZona = (lat, lng) =>
  lat >= VIEWBOX.sur && lat <= VIEWBOX.norte && lng >= VIEWBOX.oeste && lng <= VIEWBOX.este;

module.exports = { buscar, inversa, dentroDeZona, configurar, VIEWBOX, etiqueta };
