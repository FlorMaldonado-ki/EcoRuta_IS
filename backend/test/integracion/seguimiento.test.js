'use strict';
/**
 * RF-31 · Seguimiento del viaje en tiempo real.
 * SCRUM-105 (iniciar viaje y ruta), SCRUM-106 (ubicación en vivo con permisos)
 * y SCRUM-109 (modo presentación). Casos según los criterios de Jira.
 */
const { omitir } = require('../helpers/entorno');
const test = require('node:test');
const assert = require('node:assert/strict');

test('seguimiento del viaje en tiempo real', { skip: omitir }, async (t) => {
  const { crearContexto, pool } = require('../helpers/fixtures');
  const { iniciarServidor } = require('../helpers/http');
  const mailer = require('../../src/shared/mailer');
  const seguimiento = require('../../src/modules/seguimiento/seguimiento.service');
  const enviarOriginal = mailer.enviarSeguro;
  mailer.enviarSeguro = async () => true;
  const ctx = crearContexto();
  const api = await iniciarServidor();
  t.after(async () => {
    for (const id of [...seguimiento._activos.keys()]) seguimiento.limpiar(id);
    mailer.enviarSeguro = enviarOriginal;
    await ctx.limpiar(); await api.cerrar(); await pool.end();
  });

  const conductor = await ctx.usuario({ nombre: 'Ana Seguimiento' });
  // Cada viaje lleva su propio pasajero: un mismo pasajero no puede tener reservas traslapadas.
  let luis = await ctx.usuario({ nombre: 'Luis Pasajero' });
  const extrano = await ctx.usuario({ nombre: 'Sin Reserva' });
  const pendiente = await ctx.usuario({ nombre: 'Solicitud Pendiente' });
  const admin = await ctx.usuario({ nombre: 'Admin Conductor', rol: 'admin' });
  const veh = await ctx.vehiculo(conductor.id);
  const vehAdmin = await ctx.vehiculo(admin.id);

  // Origen en Plaza Las Américas; punto de Luis a medio camino; destino: campus (fixtures).
  const ORIGEN = { lat: 19.6878, lng: -101.1625 };
  const PUNTO = { lat: 19.7035, lng: -101.1815, name: 'Oxxo Camelinas' };

  async function viajeConLuis({ minutos = 40, conductorU = conductor, vehiculo = veh } = {}) {
    const v = await ctx.viaje(conductorU.id, vehiculo.id, { minutos, lat: ORIGEN.lat, lng: ORIGEN.lng });
    luis = await ctx.usuario({ nombre: 'Luis Pasajero' });
    const r = await api.pedir('POST', `/api/viajes/${v.id}/reservas`, { token: luis.token, body: { meetingPoint: PUNTO } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const a = await api.pedir('PATCH', `/api/reservas/${r.body.id}`, { token: conductorU.token, body: { action: 'accept' } });
    assert.equal(a.status, 200, JSON.stringify(a.body));
    return v;
  }
  const iniciar = (v, u = conductor) => api.pedir('POST', `/api/viajes/${v.id}/iniciar`, { token: u.token });
  const enviar = (v, body, u = conductor) => api.pedir('POST', `/api/viajes/${v.id}/ubicacion`, { token: u.token, body });
  const ver = (v, u) => api.pedir('GET', `/api/viajes/${v.id}/seguimiento`, { token: u.token });
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

  await t.test('SCRUM-105: el conductor inicia su viaje → en_curso con ruta y paradas', async () => {
    const v = await viajeConLuis();
    const r = await iniciar(v);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.status, 'in_progress');
    assert.equal(r.body.viewer, 'driver');
    assert.ok(r.body.route.coordinates.length >= 2);
    assert.equal(r.body.route.source, 'haversine'); // pruebas sin internet: líneas rectas
    assert.equal(r.body.stops.length, 1);
    assert.equal(r.body.stops[0].name, 'Oxxo Camelinas');
    assert.deepEqual(r.body.stops[0].passengers, ['Luis']);
    assert.equal(r.body.nextStop.kind, 'pickup');
    assert.equal(r.body.driverPosition, null);

    const fila = (await pool.query('SELECT estado, salida_en FROM viaje WHERE id = $1', [v.id])).rows[0];
    assert.equal(fila.estado, 'en_curso');
    // Iniciado 40 min antes: la salida registrada pasa a ser la hora real de inicio.
    assert.ok(new Date(fila.salida_en).getTime() <= Date.now());

    // Ya aparece en «en curso» para ambos.
    const mis = await api.pedir('GET', '/api/me/viajes?role=passenger&status=in_progress', { token: luis.token });
    assert.ok(mis.body.items.some((x) => x.id === v.id));

    // Iniciarlo otra vez → 409
    const otraVez = await iniciar(v);
    assert.equal(otraVez.status, 409);
    assert.equal(otraVez.body.error, 'VIAJE_YA_EN_CURSO');
  });

  await t.test('SCRUM-105: reglas para iniciar (403 ajeno, 409 cancelado, muy temprano)', async () => {
    const v = await viajeConLuis();
    const ajeno = await iniciar(v, luis);
    assert.equal(ajeno.status, 403);
    assert.equal(ajeno.body.error, 'NO_ES_TU_VIAJE');

    const temprano = await ctx.viaje(conductor.id, veh.id, { minutos: 180 });
    const t1 = await iniciar(temprano);
    assert.equal(t1.status, 409);
    assert.equal(t1.body.error, 'AUN_NO_PUEDES_INICIAR');

    const cancelado = await ctx.viaje(conductor.id, veh.id, { minutos: 50 });
    await pool.query(`UPDATE viaje SET estado = 'cancelado', cancelado_en = now() WHERE id = $1`, [cancelado.id]);
    const t2 = await iniciar(cancelado);
    assert.equal(t2.status, 409);
    assert.equal(t2.body.error, 'VIAJE_CANCELADO');
  });

  await t.test('SCRUM-106: ubicación en vivo, ETA, etapas y permisos', async () => {
    const v = await viajeConLuis();
    assert.equal((await iniciar(v)).status, 200);

    // Antes de la primera posición: el pasajero ya ve la ruta, sin marcador.
    let p = await ver(v, luis);
    assert.equal(p.status, 200, JSON.stringify(p.body));
    assert.equal(p.body.viewer, 'passenger');
    assert.equal(p.body.driverPosition, null);
    assert.equal(p.body.passenger.pickup.name, 'Oxxo Camelinas');
    assert.equal(p.body.stops[0].passengers, undefined); // el pasajero no ve nombres de otros

    // Conductor en el origen → «en camino», con ETA y distancia.
    const e1 = await enviar(v, { lat: ORIGEN.lat, lng: ORIGEN.lng, accuracy: 8, heading: 315, speed: 8 });
    assert.equal(e1.status, 200, JSON.stringify(e1.body));
    assert.equal(e1.body.accepted, true);
    p = await ver(v, luis);
    assert.ok(p.body.driverPosition);
    assert.equal(p.body.driverPosition.heading, 315);
    assert.equal(p.body.passenger.stage, 'on_the_way');
    assert.ok(p.body.passenger.etaMin >= 1);
    assert.ok(p.body.passenger.distanceKm > 1);

    // Lecturas imprecisas o demasiado seguidas se descartan.
    await esperar(1050);
    const imprecisa = await enviar(v, { lat: 19.69, lng: -101.165, accuracy: 300 });
    assert.equal(imprecisa.body.accepted, false);
    assert.equal(imprecisa.body.reason, 'low_accuracy');
    const seguida = await enviar(v, { lat: 19.69, lng: -101.165, accuracy: 5 });
    assert.equal(seguida.body.accepted, true);
    const otra = await enviar(v, { lat: 19.691, lng: -101.166, accuracy: 5 });
    assert.equal(otra.body.reason, 'too_frequent');

    // Muy cerca del punto → «llegando» y «tu conductor llegó».
    await esperar(1050);
    await enviar(v, { lat: PUNTO.lat - 0.0003, lng: PUNTO.lng + 0.0003, accuracy: 5 });
    p = await ver(v, luis);
    assert.equal(p.body.passenger.stage, 'arriving');
    assert.equal(p.body.passenger.driverAtPickup, true);
    assert.equal(p.body.passenger.etaMin, 0);

    // Ya lo pasó → «en viaje» hacia el campus; el conductor ve el destino como siguiente parada.
    await esperar(1050);
    const ruta = p.body.route.coordinates;
    const masAdelante = ruta[Math.floor(ruta.length * 0.8)];
    const e2 = await enviar(v, { lat: masAdelante[0], lng: masAdelante[1], accuracy: 5 });
    assert.equal(e2.body.tracking.nextStop.kind, 'destination');
    assert.equal(e2.body.tracking.stops[0].done, true);
    p = await ver(v, luis);
    assert.equal(p.body.passenger.stage, 'on_trip');
    assert.equal(p.body.passenger.pickedUp, true);
    assert.ok(p.body.progress.fraction > 0.5);
    assert.ok(p.body.driverPosition.heading !== null); // rumbo calculado entre posiciones

    // Sin reserva aceptada → 403; solicitud pendiente → 403; pasajero no puede enviar ubicación.
    const r1 = await ver(v, extrano);
    assert.equal(r1.status, 403);
    assert.equal(r1.body.error, 'SIN_ACCESO_SEGUIMIENTO');
    const otro = await ctx.viaje(conductor.id, veh.id, { minutos: 45 });
    await api.pedir('POST', `/api/viajes/${otro.id}/reservas`, { token: pendiente.token });
    await iniciar(otro);
    assert.equal((await ver(otro, pendiente)).status, 403);
    assert.equal((await enviar(v, { lat: 19.7, lng: -101.18 }, luis)).status, 403);

    // Ubicación inválida → 422
    const mala = await enviar(v, { lat: 'abc', lng: null });
    assert.equal(mala.status, 422);
    assert.ok(mala.body.fields.location);

    // Finalizar borra la posición en memoria; consultar después → 409.
    const fin = await api.pedir('POST', `/api/viajes/${v.id}/finalizar`, { token: conductor.token });
    assert.equal(fin.status, 200, JSON.stringify(fin.body));
    assert.equal(seguimiento._activos.has(v.id), false);
    const despues = await ver(v, luis);
    assert.equal(despues.status, 409);
    assert.equal(despues.body.error, 'VIAJE_YA_FINALIZADO');
  });

  await t.test('SCRUM-106: viaje que aún no inicia → 409 para enviar y consultar', async () => {
    const v = await viajeConLuis();
    const c = await ver(v, luis);
    assert.equal(c.status, 409);
    assert.equal(c.body.error, 'VIAJE_NO_EN_CURSO');
    assert.equal((await enviar(v, { lat: 19.69, lng: -101.16 })).status, 409);
  });

  await t.test('SCRUM-106: si la API se reinicia a mitad del viaje, la ruta se reconstruye', async () => {
    const v = await viajeConLuis();
    await iniciar(v);
    seguimiento._activos.delete(v.id); // simula un reinicio
    const p = await ver(v, luis);
    assert.equal(p.status, 200);
    assert.ok(p.body.route.coordinates.length >= 2);
    assert.equal(p.body.stops.length, 1);
  });

  await t.test('SCRUM-109: modo presentación solo para administradores conductores', async () => {
    const vNormal = await viajeConLuis();
    await iniciar(vNormal);
    const noAdmin = await api.pedir('POST', `/api/viajes/${vNormal.id}/simulacion`, { token: conductor.token, body: { active: true } });
    assert.equal(noAdmin.status, 403);

    const v = await viajeConLuis({ conductorU: admin, vehiculo: vehAdmin });
    await iniciar(v, admin);
    const s = await api.pedir('POST', `/api/viajes/${v.id}/simulacion`, { token: admin.token, body: { active: true } });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.equal(s.body.simulation, true);
    assert.ok(s.body.driverPosition); // primer paso inmediato
    // Mientras simula, el GPS real se ignora.
    const real = await enviar(v, { lat: 19.69, lng: -101.16, accuracy: 5 }, admin);
    assert.equal(real.body.reason, 'simulation');
    await esperar(1700);
    const p = await ver(v, luis);
    assert.ok(p.body.progress.traveledKm > 0);
    const off = await api.pedir('POST', `/api/viajes/${v.id}/simulacion`, { token: admin.token, body: { active: false } });
    assert.equal(off.body.simulation, false);
  });
});
