'use strict';
/**
 * Perfil de la otra persona de un viaje finalizado y reporte independiente de la
 * calificación. También el contador de reservas confirmadas del resumen admin.
 */
const { omitir } = require('../helpers/entorno');
const test = require('node:test');
const assert = require('node:assert/strict');

test('perfil de participante y reporte desde el perfil', { skip: omitir }, async (t) => {
  const { crearContexto, pool } = require('../helpers/fixtures');
  const { iniciarServidor } = require('../helpers/http');
  const mailer = require('../../src/shared/mailer');
  const enviarOriginal = mailer.enviarSeguro;
  mailer.enviarSeguro = async () => true;
  const ctx = crearContexto();
  const api = await iniciarServidor();
  t.after(async () => {
    mailer.enviarSeguro = enviarOriginal;
    await ctx.limpiar(); await api.cerrar(); await pool.end();
  });

  const conductor = await ctx.usuario({ nombre: 'Rosa Conductora' });
  const ana = await ctx.usuario({ nombre: 'Ana Perfil' });
  const beto = await ctx.usuario({ nombre: 'Beto Perfil' });
  const extrano = await ctx.usuario({ nombre: 'Persona Ajena' });
  const admin = await ctx.usuario({ nombre: 'Admin Perfil', rol: 'admin' });
  const veh = await ctx.vehiculo(conductor.id);

  const viaje = await ctx.viaje(conductor.id, veh.id, { minutos: 300, asientos: 3 });
  for (const p of [ana, beto]) {
    const r = await api.pedir('POST', `/api/viajes/${viaje.id}/reservas`, { token: p.token });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal((await api.pedir('PATCH', `/api/reservas/${r.body.id}`, { token: conductor.token, body: { action: 'accept' } })).status, 200);
  }
  const perfil = (u, objetivo, v = viaje) => api.pedir('GET', `/api/viajes/${v.id}/participantes/${objetivo.id}`, { token: u.token });

  await t.test('antes de finalizar el viaje → 409', async () => {
    const r = await perfil(ana, conductor);
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'VIAJE_NO_FINALIZADO');
  });

  await pool.query(
    `UPDATE viaje SET salida_en = now() - interval '1 hour', estado = 'finalizado', finalizado_en = now() WHERE id = $1`, [viaje.id]);

  await t.test('pasajero → perfil del conductor, sin calificaciones todavía (estado vacío real)', async () => {
    const r = await perfil(ana, conductor);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.user.id, conductor.id);
    assert.equal(r.body.user.fullName, 'Rosa Conductora');
    assert.equal(r.body.role, 'driver');
    assert.equal(r.body.rating.average, null);
    assert.equal(r.body.rating.count, 0);
    assert.deepEqual(r.body.comments, []);
    assert.equal(r.body.canRate, true);
    assert.equal(r.body.alreadyReported, false);
    assert.equal(r.body.trip.id, viaje.id);
  });

  await t.test('promedio y solo comentarios vigentes, sin el nombre del autor', async () => {
    const c1 = await api.pedir('POST', '/api/calificaciones', {
      token: ana.token, body: { tripId: viaje.id, ratedUserId: conductor.id, score: 5, comment: 'Muy puntual y amable' },
    });
    assert.equal(c1.status, 201, JSON.stringify(c1.body));
    const c2 = await api.pedir('POST', '/api/calificaciones', {
      token: beto.token, body: { tripId: viaje.id, ratedUserId: conductor.id, score: 3, comment: 'Comentario viejo' },
    });
    assert.equal(c2.status, 201);
    // El comentario de Beto se publicó hace 40 días: ya venció (vigencia 30 días) y no se muestra.
    await pool.query(`UPDATE calificacion SET comentario_en = now() - interval '40 days' WHERE id = $1`, [c2.body.id]);

    const r = await perfil(ana, conductor);
    assert.equal(r.status, 200);
    assert.equal(r.body.rating.count, 2);
    assert.equal(r.body.rating.average, 4);
    assert.deepEqual(r.body.rating.distribution, { 5: 1, 4: 0, 3: 1, 2: 0, 1: 0 });
    assert.equal(r.body.comments.length, 1);
    assert.equal(r.body.comments[0].comment, 'Muy puntual y amable');
    assert.equal(r.body.comments[0].authorRole, 'passenger');
    assert.equal(r.body.comments[0].rater, undefined); // no se expone quién lo escribió
    assert.ok(!JSON.stringify(r.body.comments).includes('Ana'));
    assert.equal(r.body.canRate, false);
    assert.equal(r.body.myRating.score, 5);
    assert.equal(r.body.commentValidityDays, 30);
  });

  await t.test('conductor → perfil de cada pasajero aceptado', async () => {
    const r = await perfil(conductor, beto);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.user.id, beto.id);
    assert.equal(r.body.role, 'passenger');
  });

  await t.test('sin relación en el viaje → 404 (pasajero↔pasajero, ajeno, uno mismo, id inválido)', async () => {
    const entre = await perfil(ana, beto);
    assert.equal(entre.status, 404);
    assert.equal(entre.body.error, 'PERFIL_NO_DISPONIBLE');
    assert.equal((await perfil(extrano, conductor)).status, 404);
    assert.equal((await perfil(ana, ana)).status, 404);
    assert.equal((await perfil(ana, extrano)).status, 404);
    assert.equal((await api.pedir('GET', `/api/viajes/${viaje.id}/participantes/no-es-uuid`, { token: ana.token })).status, 404);
  });

  await t.test('reportar desde el perfil sin haber calificado; queda marcado como reportado', async () => {
    // El conductor no ha calificado a Beto.
    const antes = await perfil(conductor, beto);
    assert.equal(antes.body.myRating, null);
    const r = await api.pedir('POST', '/api/reportes', {
      token: conductor.token,
      body: { reportedUserId: beto.id, tripId: viaje.id, reason: 'conducta_inapropiada', description: 'Fue grosero durante el trayecto.' },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const despues = await perfil(conductor, beto);
    assert.equal(despues.body.alreadyReported, true);
    assert.equal(despues.body.myRating, null);
  });

  await t.test('resumen admin: contador de reservas confirmadas', async () => {
    const r = await api.pedir('GET', '/api/admin/resumen', { token: admin.token });
    assert.equal(r.status, 200);
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM reserva WHERE estado = 'aceptada'`);
    assert.equal(r.body.reservations.confirmed, rows[0].n);
    assert.ok(r.body.reservations.confirmed >= 2);
    assert.equal((await api.pedir('GET', '/api/admin/resumen', { token: ana.token })).status, 403);
  });
});
