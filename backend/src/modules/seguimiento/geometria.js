'use strict';
/**
 * RF-31 · Cálculos sobre la ruta del seguimiento: distancia acumulada, proyección
 * de un punto sobre la línea (cuánto lleva recorrido el conductor) y rumbo.
 * Coordenadas en [lat, lng]. Sin dependencias: distancias cortas en Morelia.
 */
const { haversineKm } = require('../../shared/ruteo/haversine');

const rad = (g) => (g * Math.PI) / 180;
const grados = (r) => (r * 180) / Math.PI;

/** Distancia acumulada (km) en cada vértice de la ruta. */
function acumulado(coordenadas) {
  const acum = [0];
  for (let i = 1; i < coordenadas.length; i += 1) {
    const [aLat, aLng] = coordenadas[i - 1];
    const [bLat, bLng] = coordenadas[i];
    acum.push(acum[i - 1] + haversineKm({ lat: aLat, lng: aLng }, { lat: bLat, lng: bLng }));
  }
  return acum;
}

/**
 * Proyecta un punto sobre la ruta. Usa un plano local (equirectangular), suficiente
 * para tramos de pocos km. Si se da `desdeKm`, prefiere tramos por delante de ese
 * avance para que el marcador no "regrese" en rutas que se cruzan.
 * @returns {{ km: number, fueraKm: number, indice: number, lat: number, lng: number }}
 */
function proyectar(coordenadas, acum, punto, desdeKm = null) {
  const kx = 111.32 * Math.cos(rad(punto.lat));
  const ky = 110.574;
  let mejor = null;
  let mejorAdelante = null;
  for (let i = 0; i < coordenadas.length - 1; i += 1) {
    const [aLat, aLng] = coordenadas[i];
    const [bLat, bLng] = coordenadas[i + 1];
    const ax = (aLng - punto.lng) * kx;
    const ay = (aLat - punto.lat) * ky;
    const bx = (bLng - punto.lng) * kx;
    const by = (bLat - punto.lat) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const largo2 = dx * dx + dy * dy;
    const t = largo2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / largo2));
    const px = ax + t * dx;
    const py = ay + t * dy;
    const fueraKm = Math.sqrt(px * px + py * py);
    const km = acum[i] + (acum[i + 1] - acum[i]) * t;
    const candidato = {
      km, fueraKm, indice: i, lat: aLat + (bLat - aLat) * t, lng: aLng + (bLng - aLng) * t,
    };
    if (!mejor || fueraKm < mejor.fueraKm) mejor = candidato;
    if (desdeKm !== null && km >= desdeKm - 0.3 && (!mejorAdelante || fueraKm < mejorAdelante.fueraKm)) {
      mejorAdelante = candidato;
    }
  }
  if (!mejor) {
    const [lat, lng] = coordenadas[0];
    return { km: 0, fueraKm: haversineKm(punto, { lat, lng }), indice: 0, lat, lng };
  }
  // Solo se prefiere el tramo "adelante" si está razonablemente cerca (≤ 150 m más lejos que el mejor).
  if (mejorAdelante && mejorAdelante.fueraKm <= mejor.fueraKm + 0.15) return mejorAdelante;
  return mejor;
}

/** Punto de la ruta a `km` del inicio (para la simulación). */
function puntoEnKm(coordenadas, acum, km) {
  if (km <= 0) return { lat: coordenadas[0][0], lng: coordenadas[0][1], indice: 0 };
  const total = acum[acum.length - 1];
  if (km >= total) {
    const [lat, lng] = coordenadas[coordenadas.length - 1];
    return { lat, lng, indice: coordenadas.length - 1 };
  }
  let i = 1;
  while (acum[i] < km) i += 1;
  const t = (km - acum[i - 1]) / ((acum[i] - acum[i - 1]) || 1);
  const [aLat, aLng] = coordenadas[i - 1];
  const [bLat, bLng] = coordenadas[i];
  return { lat: aLat + (bLat - aLat) * t, lng: aLng + (bLng - aLng) * t, indice: i - 1 };
}

/** Rumbo en grados (0 = norte, 90 = este) de a hacia b. */
function rumbo(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat))
    - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return (grados(Math.atan2(y, x)) + 360) % 360;
}

/** Reduce la ruta a ~máx. puntos para no mandar geometrías enormes al teléfono. */
function simplificar(coordenadas, maximo = 600) {
  if (coordenadas.length <= maximo) return coordenadas;
  const paso = coordenadas.length / maximo;
  const salida = [];
  for (let i = 0; i < maximo - 1; i += 1) salida.push(coordenadas[Math.floor(i * paso)]);
  salida.push(coordenadas[coordenadas.length - 1]);
  return salida;
}

module.exports = { acumulado, proyectar, puntoEnKm, rumbo, simplificar, haversineKm };
