'use strict';
/** RF-31 · Indicaciones paso a paso del conductor a partir de las maniobras de OSRM. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { textoManiobra, esRelevante } = require('../../src/shared/ruteo/indicaciones');
const { trazarOsrm } = require('../../src/shared/ruteo/osrm');

test('textoManiobra arma la frase en español', () => {
  assert.equal(textoManiobra({ tipo: 'turn', modificador: 'right', calle: 'Av. Acueducto' }), 'Gira a la derecha en Av. Acueducto');
  assert.equal(textoManiobra({ tipo: 'turn', modificador: 'uturn', calle: null }), 'Da vuelta en U');
  assert.equal(textoManiobra({ tipo: 'roundabout', modificador: 'right', calle: 'Av. Camelinas', salida: 2 }), 'En la glorieta, toma la segunda salida hacia Av. Camelinas');
  assert.equal(textoManiobra({ tipo: 'waypoint', modificador: null, calle: null }), 'Llegas a la parada');
  assert.equal(textoManiobra({ tipo: 'arrive', modificador: null, calle: null }), 'Llegas a tu destino');
});

test('esRelevante descarta la salida y los "sigue derecho" por cambio de nombre', () => {
  assert.equal(esRelevante({ tipo: 'depart' }), false);
  assert.equal(esRelevante({ tipo: 'new name', modificador: 'straight' }), false);
  assert.equal(esRelevante({ tipo: 'continue', modificador: 'left' }), true);
  assert.equal(esRelevante({ tipo: 'turn', modificador: 'right' }), true);
});

test('trazarOsrm devuelve las maniobras y marca el fin de tramo intermedio como parada', async () => {
  const paso = (type, modifier, name, lng, lat, extra = {}) => ({ name, maneuver: { type, modifier, location: [lng, lat], ...extra } });
  const respuesta = {
    code: 'Ok',
    routes: [{
      distance: 6200, duration: 1080,
      geometry: { coordinates: [[-101.1757, 19.6963], [-101.1815, 19.705], [-101.1858, 19.7217]] },
      legs: [
        { steps: [paso('depart', null, 'Calle A', -101.1757, 19.6963), paso('turn', 'right', 'Av. Acueducto', -101.178, 19.70), paso('arrive', null, '', -101.1815, 19.705)] },
        { steps: [paso('depart', null, '', -101.1815, 19.705), paso('roundabout', 'right', 'Av. Tecnológico', -101.184, 19.715, { exit: 2 }), paso('arrive', null, '', -101.1858, 19.7217)] },
      ],
    }],
  };
  const fetchImpl = async (url) => {
    assert.match(url, /steps=true/);
    return { ok: true, json: async () => respuesta };
  };
  const r = await trazarOsrm([{ lat: 19.6963, lng: -101.1757 }, { lat: 19.705, lng: -101.1815 }, { lat: 19.7217, lng: -101.1858 }], { fetchImpl });
  const tipos = r.pasos.map((p) => p.tipo);
  assert.deepEqual(tipos, ['depart', 'turn', 'waypoint', 'depart', 'roundabout', 'arrive']);
  assert.equal(r.pasos[1].calle, 'Av. Acueducto');
  assert.equal(r.pasos[4].salida, 2);
  assert.equal(r.pasos[1].lat, 19.70);
});
