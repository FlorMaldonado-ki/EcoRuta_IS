'use strict';
/** Ruta habitual del conductor: una por usuario, solo la ve y la cambia su dueño (RNF-09). */
const { pool } = require('../../config/db');
const repo = require('./rutas.repository');
const mapper = require('./ruta.mapper');

/** GET /api/me/ruta → { route: DriverRoute | null } */
async function obtener(usuarioId) {
  return { route: mapper.toRutaDTO(await repo.deUsuario(pool, usuarioId)) };
}

/** PUT /api/me/ruta → { route } (crea o reemplaza) */
async function guardar(usuarioId, body) {
  const datos = mapper.parseRuta(body);
  return { route: mapper.toRutaDTO(await repo.guardar(pool, usuarioId, datos)) };
}

/** DELETE /api/me/ruta → { route: null } (idempotente) */
async function eliminar(usuarioId) {
  await repo.eliminar(pool, usuarioId);
  return { route: null };
}

module.exports = { obtener, guardar, eliminar };
