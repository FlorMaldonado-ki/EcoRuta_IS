'use strict';
/**
 * Texto en español de una maniobra de OSRM para las indicaciones paso a paso del
 * conductor (RF-31). Solo depende de { tipo, modificador, calle, salida }.
 */
const LADO = {
  left: 'a la izquierda', right: 'a la derecha',
  'slight left': 'ligeramente a la izquierda', 'slight right': 'ligeramente a la derecha',
  'sharp left': 'cerrado a la izquierda', 'sharp right': 'cerrado a la derecha',
};
const MANTENTE = { left: 'a la izquierda', 'slight left': 'a la izquierda', 'sharp left': 'a la izquierda', right: 'a la derecha', 'slight right': 'a la derecha', 'sharp right': 'a la derecha' };
const ORDINAL = ['', 'primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta'];

/** ¿Vale la pena anunciar esta maniobra? (las de "sigue derecho" o cambio de nombre no). */
function esRelevante(p) {
  if (p.tipo === 'depart' || p.tipo === 'notification') return false;
  if ((p.tipo === 'new name' || p.tipo === 'continue') && (!p.modificador || p.modificador === 'straight')) return false;
  return true;
}

function giro(mod) {
  if (mod === 'uturn') return 'Da vuelta en U';
  if (mod === 'straight' || !mod) return 'Sigue derecho';
  return `Gira ${LADO[mod] || ''}`.trim();
}

/** @param {{ tipo: string, modificador: string|null, calle: string|null, salida: number|null }} p */
function textoManiobra(p) {
  const en = p.calle ? ` en ${p.calle}` : '';
  const hacia = p.calle ? ` hacia ${p.calle}` : '';
  switch (p.tipo) {
    case 'arrive': return 'Llegas a tu destino';
    case 'waypoint': return 'Llegas a la parada';
    case 'roundabout':
    case 'rotary':
    case 'roundabout turn':
      return p.salida ? `En la glorieta, toma la ${ORDINAL[p.salida] || `${p.salida}.ª`} salida${hacia}` : `Entra a la glorieta${hacia}`;
    case 'exit roundabout':
    case 'exit rotary':
      return `Sal de la glorieta${hacia}`;
    case 'merge': return `Incorpórate${MANTENTE[p.modificador] ? ` ${MANTENTE[p.modificador]}` : ''}${en}`;
    case 'on ramp': return `Toma la rampa${MANTENTE[p.modificador] ? ` ${MANTENTE[p.modificador]}` : ''}${hacia}`;
    case 'off ramp': return `Toma la salida${MANTENTE[p.modificador] ? ` ${MANTENTE[p.modificador]}` : ''}${hacia}`;
    case 'fork': return `En la bifurcación, mantente ${MANTENTE[p.modificador] || 'en el carril central'}${hacia}`;
    case 'end of road': return `Al final de la calle, gira ${LADO[p.modificador] || ''}${en}`.replace(/\s+/g, ' ').trim();
    default: return `${giro(p.modificador)}${en}`;
  }
}

module.exports = { textoManiobra, esRelevante };
