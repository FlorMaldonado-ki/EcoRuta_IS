'use strict';
/** Ruta habitual del conductor guardada en la API (antes solo vivía en el dispositivo). */
const { omitir } = require('../helpers/entorno');
const test = require('node:test');
const assert = require('node:assert/strict');

test('API de ruta habitual', { skip: omitir }, async (t) => {
  const { crearContexto, pool } = require('../helpers/fixtures');
  const { iniciarServidor } = require('../helpers/http');
  const ctx = crearContexto();
  const api = await iniciarServidor();
  t.after(async () => {
    await ctx.limpiar();
    await api.cerrar();
    await pool.end();
  });

  const ana = await ctx.usuario({ nombre: 'Ana Ruta' });
  const beto = await ctx.usuario({ nombre: 'Beto Ruta' });
  const ruta = {
    direction: 'to_campus',
    campusPoint: 'campus_1',
    origin: { text: 'Col. Chapultepec Norte', lat: 19.6963, lng: -101.1757 },
    destination: { text: 'Campus 1', lat: 19.7217, lng: -101.1858 },
    meetingPoints: [],
    notes: 'Salgo a las 6:40',
    distanceKm: 6.2,
    durationMin: 18,
  };

  await t.test('sin ruta → { route: null }', async () => {
    const r = await api.pedir('GET', '/api/me/ruta', { token: ana.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.route, null);
  });

  await t.test('sin sesión → 401', async () => {
    const r = await api.pedir('GET', '/api/me/ruta');
    assert.equal(r.status, 401);
  });

  await t.test('PUT crea la ruta sin puntos (isConfigured false)', async () => {
    const r = await api.pedir('PUT', '/api/me/ruta', { token: ana.token, body: ruta });
    assert.equal(r.status, 200);
    assert.equal(r.body.route.direction, 'to_campus');
    assert.equal(r.body.route.campusPoint, 'campus_1');
    assert.equal(r.body.route.origin.text, 'Col. Chapultepec Norte');
    assert.equal(r.body.route.isConfigured, false);
    assert.equal(r.body.route.distanceKm, 6.2);
  });

  await t.test('PUT con puntos la reemplaza y la deja configurada', async () => {
    const r = await api.pedir('PUT', '/api/me/ruta', {
      token: ana.token,
      body: { ...ruta, meetingPoints: [{ id: 'local-1', name: 'Tec', description: 'Frente al OXXO', lat: 19.72114, lng: -101.18745, order: 1 }] },
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.route.isConfigured, true);
    assert.equal(r.body.route.meetingPoints.length, 1);
    assert.equal(r.body.route.meetingPoints[0].name, 'Tec');
    assert.equal(r.body.route.meetingPoints[0].id, 'p1');
  });

  await t.test('la ruta persiste: GET la devuelve igual (sobrevive a cerrar sesión o cambiar de dispositivo)', async () => {
    const r = await api.pedir('GET', '/api/me/ruta', { token: ana.token });
    assert.equal(r.body.route.meetingPoints.length, 1);
    assert.equal(r.body.route.notes, 'Salgo a las 6:40');
  });

  await t.test('cada quien ve solo su ruta', async () => {
    const r = await api.pedir('GET', '/api/me/ruta', { token: beto.token });
    assert.equal(r.body.route, null);
  });

  await t.test('coordenadas fuera de Morelia → 422 en origin', async () => {
    const r = await api.pedir('PUT', '/api/me/ruta', { token: beto.token, body: { ...ruta, origin: { text: 'CDMX', lat: 19.43, lng: -99.13 } } });
    assert.equal(r.status, 422);
    assert.ok(r.body.fields.origin);
  });

  await t.test('sentido inválido → 422 en direction', async () => {
    const r = await api.pedir('PUT', '/api/me/ruta', { token: beto.token, body: { ...ruta, direction: 'norte' } });
    assert.equal(r.status, 422);
    assert.ok(r.body.fields.direction);
  });

  await t.test('DELETE la borra y es idempotente', async () => {
    let r = await api.pedir('DELETE', '/api/me/ruta', { token: ana.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.route, null);
    r = await api.pedir('DELETE', '/api/me/ruta', { token: ana.token });
    assert.equal(r.status, 200);
    r = await api.pedir('GET', '/api/me/ruta', { token: ana.token });
    assert.equal(r.body.route, null);
  });
});
