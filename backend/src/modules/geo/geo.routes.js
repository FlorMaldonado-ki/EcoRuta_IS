'use strict';
/**
 * Geocodificación para el registro de rutas (requiere sesión).
 *
 *   GET /api/geo/buscar?q=texto         → { results: [{ text, detail, lat, lng }] } dentro de la zona de Morelia
 *   GET /api/geo/inversa?lat=..&lng=..  → { place: { text, detail, lat, lng } | null, inServiceArea }
 *
 * Si el proveedor falla o tarda, responde 503 GEO_NO_DISPONIBLE y la app ofrece
 * reintentar o usar la ubicación con la dirección escrita a mano.
 */
const { Router } = require('express');
const geo = require('../../shared/geo');
const { requireAuth } = require('../../middlewares/auth');
const { AppError, ValidationError } = require('../../shared/errors');

const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const noDisponible = (err) => {
  console.warn(`[geo] ${err.name === 'TimeoutError' ? 'el proveedor tardó demasiado' : err.message}`);
  return new AppError(503, 'GEO_NO_DISPONIBLE', 'El servicio de direcciones no responde. Intenta de nuevo en unos segundos.');
};

const coordenada = (v, min, max) => {
  const n = Number(v);
  return typeof v === 'string' && v.trim() !== '' && Number.isFinite(n) && n >= min && n <= max ? n : null;
};

const router = Router();
router.use(requireAuth);

router.get('/buscar', h(async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q.length < 3) throw new ValidationError({ q: 'Escribe al menos 3 caracteres.' });
  if (q.length > 120) throw new ValidationError({ q: 'Máximo 120 caracteres.' });
  try {
    res.json({ results: await geo.buscar(q) });
  } catch (err) {
    throw noDisponible(err);
  }
}));

router.get('/inversa', h(async (req, res) => {
  const lat = coordenada(req.query.lat, -90, 90);
  const lng = coordenada(req.query.lng, -180, 180);
  if (lat === null || lng === null) throw new ValidationError({ location: 'Ubicación inválida.' });
  const inServiceArea = geo.dentroDeZona(lat, lng);
  try {
    res.json({ place: inServiceArea ? await geo.inversa(lat, lng) : null, inServiceArea });
  } catch (err) {
    throw noDisponible(err);
  }
}));

module.exports = { geo: router };
