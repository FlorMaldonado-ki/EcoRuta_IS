'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseRuta, toRutaDTO } = require('../../src/modules/rutas/ruta.mapper');

const base = {
  direction: 'from_campus',
  campusPoint: 'campus_1',
  origin: { text: 'Campus 1', lat: 19.7217, lng: -101.1858 },
  destination: { text: 'Centro', lat: 19.7027, lng: -101.1923 },
};

test('parseRuta convierte el sentido y valida extremos', () => {
  const r = parseRuta(base);
  assert.equal(r.sentido, 'desde_campus');
  assert.equal(r.destino_texto, 'Centro');
  assert.deepEqual(r.puntos_encuentro, []);
  assert.equal(r.notas, null);
});

test('parseRuta rechaza sede con formato inválido', () => {
  assert.throws(() => parseRuta({ ...base, campusPoint: 'Campus 1; DROP' }), (e) => Boolean(e.fields && e.fields.campusPoint));
});

test('parseRuta ignora distancia/duración fuera de rango en lugar de fallar', () => {
  const r = parseRuta({ ...base, distanceKm: -3, durationMin: 9999 });
  assert.equal(r.distancia_km, null);
  assert.equal(r.duracion_min, null);
});

test('toRutaDTO arma el DriverRoute del cliente', () => {
  const dto = toRutaDTO({
    usuario_id: 'u1', sentido: 'hacia_campus', punto_campus: 'campus_1',
    origen_texto: 'A', origen_lat: 19.7, origen_lng: -101.18, destino_texto: 'B', destino_lat: 19.72, destino_lng: -101.19,
    puntos_encuentro: [{ id: 'p1', nombre: 'Tec', descripcion: null, lat: 19.71, lng: -101.18, orden: 1 }],
    notas: null, distancia_km: '6.20', duracion_min: 18, actualizado_en: new Date('2026-12-03T00:00:00Z'),
  });
  assert.equal(dto.direction, 'to_campus');
  assert.equal(dto.isConfigured, true);
  assert.equal(dto.distanceKm, 6.2);
  assert.equal(dto.meetingPoints[0].name, 'Tec');
  assert.equal(dto.updatedAt, '2026-12-03T00:00:00.000Z');
  assert.equal(toRutaDTO(null), null);
});
