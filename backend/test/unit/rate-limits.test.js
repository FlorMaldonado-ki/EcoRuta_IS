'use strict';
/**
 * Límites de peticiones: el seguimiento en vivo (GPS cada ~3 s) no debe agotar el límite
 * general por IP ni bloquear el inicio de sesión. Antes, un viaje en curso dejaba a todos
 * los de la misma red sin poder entrar ("Demasiadas peticiones").
 */
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.RATE_LIMIT_GENERAL = '3';
process.env.RATE_LIMIT_SEGUIMIENTO = '100';
process.env.RATE_LIMIT_LOGIN = '20';
const express = require('express');
const limites = require('../../src/middlewares/rateLimits');

test('límites: seguimiento separado del general y login fuera del general', async (t) => {
  const app = express();
  app.use('/api', limites.general);
  app.use('/api', limites.seguimiento);
  app.post('/api/auth/login', limites.login, (_req, res) => res.json({ ok: true }));
  app.post('/api/viajes/:id/ubicacion', (_req, res) => res.json({ ok: true }));
  app.get('/api/viajes/:id/seguimiento', (_req, res) => res.json({ ok: true }));
  app.get('/api/me', (_req, res) => res.json({ ok: true }));
  const srv = app.listen(0);
  t.after(() => srv.close());
  const base = `http://127.0.0.1:${srv.address().port}/api`;
  const pedir = (m, p) => fetch(base + p, { method: m }).then((r) => r.status);

  // 40 envíos de GPS y 40 consultas (≈ 7 min de viaje del conductor) no gastan el general.
  for (let i = 0; i < 40; i++) {
    assert.equal(await pedir('POST', '/viajes/v1/ubicacion'), 200);
    assert.equal(await pedir('GET', '/viajes/v1/seguimiento'), 200);
  }
  // El general sigue intacto (límite 3) y el login no lo consume.
  for (let i = 0; i < 5; i++) assert.equal(await pedir('POST', '/auth/login'), 200);
  for (let i = 0; i < 3; i++) assert.equal(await pedir('GET', '/me'), 200);
  assert.equal(await pedir('GET', '/me'), 429, 'el general sí limita el resto de la API');
  // Con el general agotado todavía se puede iniciar sesión y seguir el viaje.
  assert.equal(await pedir('POST', '/auth/login'), 200);
  assert.equal(await pedir('GET', '/viajes/v1/seguimiento'), 200);
  // El seguimiento tiene su propio tope (100 en esta prueba).
  let ultimo = 200;
  for (let i = 0; i < 30 && ultimo === 200; i++) ultimo = await pedir('POST', '/viajes/v1/ubicacion');
  assert.equal(ultimo, 429, 'el seguimiento también tiene tope');
});
