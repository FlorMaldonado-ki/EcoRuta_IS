'use strict';
/**
 * Ruta habitual del conductor. Todas requieren sesión y solo tocan la ruta propia.
 *
 *   GET    /api/me/ruta   → { route: DriverRoute | null }
 *   PUT    /api/me/ruta   { direction, campusPoint, origin, destination, meetingPoints?, notes?, distanceKm?, durationMin? }
 *                         → { route }  (crea o reemplaza)
 *   DELETE /api/me/ruta   → { route: null }
 */
const { Router } = require('express');
const { requireAuth } = require('../../middlewares/auth');
const service = require('./rutas.service');

const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const miRuta = Router();
miRuta.use(requireAuth);
miRuta.get('/', h(async (req, res) => res.json(await service.obtener(req.user.id))));
miRuta.put('/', h(async (req, res) => res.json(await service.guardar(req.user.id, req.body))));
miRuta.delete('/', h(async (req, res) => res.json(await service.eliminar(req.user.id))));

module.exports = { miRuta };
