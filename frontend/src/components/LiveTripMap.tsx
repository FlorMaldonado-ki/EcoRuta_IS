/**
 * RF-31 · Mapa del seguimiento en vivo, estilo Uber.
 *
 * El HTML de Leaflet se crea UNA vez; después la ruta y cada posición del
 * conductor se le mandan como mensajes (postMessage al iframe en la web,
 * injectJavaScript al WebView en el teléfono), así el mapa no parpadea ni se
 * recarga cada 3 segundos.
 *
 * Dentro del mapa:
 *  - ruta: tramo recorrido en gris y tramo restante en guinda;
 *  - marcador del conductor: el auto de los Ponys visto desde arriba, que gira con el
 *    rumbo (si el GPS no lo da, se calcula con el avance) por el camino más corto;
 *  - el marcador se desliza suave entre posiciones (animación de ~2.8 s);
 *  - la cámara sigue al conductor hasta que el usuario mueve el mapa; el botón
 *    de centrar vuelve a seguirlo.
 *  - rotación (plugin leaflet-rotate):
 *      conductor → "rumbo arriba" por defecto: el mapa gira para que hacia donde va
 *        quede arriba, con el auto en la parte baja de la pantalla (como un navegador).
 *        La brújula cambia a "norte arriba" y de regreso.
 *      pasajero → norte arriba, y puede girar el mapa con dos dedos; la brújula
 *        aparece al girarlo y lo regresa al norte.
 *    Con el mapa girado un ángulo b, un rumbo h se ve en pantalla a h + b grados
 *    (b = −h deja el rumbo arriba). Los íconos no giran con el mapa, por eso el auto
 *    se rota h + b.
 */
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { MapWebView } from './MapWebView';
import { CAR_MARKER_DATA_URI } from '../constants/carMarker';
import type { TrackingDTO } from '../services/trackingService';

export interface LiveTripMapProps {
  tracking: TrackingDTO | null;
  /** Espacio que tapa la tarjeta inferior, para que la cámara no deje cosas detrás. */
  bottomInset?: number;
  topInset?: number;
}

type MapMessage =
  | { type: 'route'; viewer: 'driver' | 'passenger'; coordinates: [number, number][]; origin: { lat: number; lng: number; label: string };
      destination: { lat: number; lng: number; label: string }; stops: { lat: number; lng: number; name: string; mine: boolean; done: boolean }[] }
  | { type: 'driver'; lat: number; lng: number; heading: number | null; target: { lat: number; lng: number } | null };

function buildHtml(bottomInset: number, topInset: number) {
  return `<!DOCTYPE html>
<html><head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script src="https://unpkg.com/leaflet-rotate@0.2.8/dist/leaflet-rotate-src.js"></script>
<style>
  html, body, #map { margin: 0; padding: 0; height: 100%; width: 100%; background: #E9EEF2; }
  .leaflet-control-attribution { font-size: 9px; }
  .car { position: absolute; left: -8px; top: -17px; width: 16px; height: 34px; transition: transform .6s ease, width .25s ease, height .25s ease, left .25s ease, top .25s ease; transform-origin: 50% 50%; will-change: transform; }
  .car img { width: 100%; height: 100%; display: block; filter: drop-shadow(0 3px 4px rgba(0,0,0,.45)); }
  .stop { width: 16px; height: 16px; border-radius: 50%; background: #C59B27; border: 3px solid #fff; box-shadow: 0 0 0 0 rgba(197,155,39,.6); }
  .stop.mine { width: 20px; height: 20px; animation: ping 1.8s infinite; }
  .stop.done { background: #94A3B8; animation: none; }
  @keyframes ping { 0% { box-shadow: 0 0 0 0 rgba(197,155,39,.65) } 100% { box-shadow: 0 0 0 16px rgba(197,155,39,0) } }
  .lbl { background: #fff; color: #6B1736; font: 600 11px -apple-system, Segoe UI, Roboto, sans-serif; padding: 3px 7px; border-radius: 8px;
    box-shadow: 0 1px 4px rgba(0,0,0,.25); white-space: nowrap; transform: translate(14px, -26px); display: inline-block; }
  .dest { background: #6B1736; color: #fff; font: 800 11px -apple-system, Segoe UI, Roboto, sans-serif; padding: 5px 7px; border-radius: 7px; border: 2px solid #fff;
    box-shadow: 0 2px 6px rgba(0,0,0,.3); white-space: nowrap; display: inline-block; }
  .orig { width: 12px; height: 12px; border-radius: 50%; background: #15803D; border: 3px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.3); }
  #centrar { position: absolute; right: 12px; top: ${topInset + 12}px; z-index: 999; width: 42px; height: 42px; border-radius: 21px; border: none;
    background: #fff; box-shadow: 0 2px 8px rgba(0,0,0,.25); font-size: 20px; color: #6B1736; display: none; cursor: pointer; }
  #brujula { position: absolute; right: 12px; top: ${topInset + 62}px; z-index: 999; width: 42px; height: 42px; border-radius: 21px; border: none;
    background: #fff; box-shadow: 0 2px 8px rgba(0,0,0,.25); display: none; cursor: pointer; padding: 0; }
  #brujula svg { width: 26px; height: 26px; transition: transform .2s linear; }
  #brujula.rumbo { background: #6B1736; }
</style>
</head><body>
<div id="map"></div>
<button id="centrar" aria-label="Centrar en el conductor">&#9678;</button>
<button id="brujula" aria-label="Orientación del mapa"><svg viewBox="0 0 24 24"><path d="M12 2 L16 12 L12 10.5 L8 12 Z" fill="#DC2626"/><path d="M12 22 L8 12 L12 13.5 L16 12 Z" fill="#94A3B8"/></svg></button>
<script>
  var CAR = ${JSON.stringify(CAR_MARKER_DATA_URI)};
  var PAD = { paddingTopLeft: [40, ${topInset + 40}], paddingBottomRight: [40, ${bottomInset + 30}] };
  var map = L.map('map', { zoomControl: false, attributionControl: true, rotate: true, touchRotate: true, rotateControl: false, bearing: 0 })
    .setView([19.7026, -101.1923], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);

  var coords = [], hecho = null, falta = null, conductor = null, auto = null, giro = 0, actual = null, ultimoIdx = 0;
  var anim = null, seguir = true, primera = true, meta = null, capas = [];
  var btn = document.getElementById('centrar');
  var brujula = document.getElementById('brujula');
  // viewer: 'driver' | 'passenger'; modo del conductor: 'rumbo' (rumbo arriba) | 'norte'.
  var viewer = null, modo = 'norte', rumboActual = null, bearingMeta = 0;
  var TOP = ${topInset}, BOTTOM = ${bottomInset};
  var esRotable = typeof map.setBearing === 'function'; // si el plugin no cargó, el mapa sigue al norte

  function send(m) {
    var s = JSON.stringify(m);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s); else window.parent.postMessage(s, '*');
  }
  function limpiarCapas() { capas.forEach(function (c) { map.removeLayer(c); }); capas = []; }

  function ponerRuta(m) {
    if (viewer === null) {
      viewer = m.viewer === 'driver' ? 'driver' : 'passenger';
      modo = viewer === 'driver' && esRotable ? 'rumbo' : 'norte';
      // El conductor no gira con los dedos (lo gira su rumbo); el pasajero sí.
      if (esRotable && viewer === 'driver' && map.touchRotate) map.touchRotate.disable();
      pintarBrujula();
      // Si la posición llegó antes que la ruta, el primer encuadre fue "norte": rehacerlo en rumbo.
      if (modo === 'rumbo' && conductor && seguir) encuadrar();
    }
    coords = m.coordinates || [];
    limpiarCapas();
    if (hecho) map.removeLayer(hecho);
    if (falta) map.removeLayer(falta);
    hecho = L.polyline([], { color: '#94A3B8', weight: 6, opacity: .9, lineCap: 'round' }).addTo(map);
    falta = L.polyline(coords, { color: '#6B1736', weight: 6, opacity: .95, lineCap: 'round' }).addTo(map);
    capas.push(L.marker([m.origin.lat, m.origin.lng], { icon: L.divIcon({ className: '', html: '<div class="orig"></div>', iconSize: [18, 18] }), interactive: false }).addTo(map));
    (m.stops || []).forEach(function (p) {
      var cls = 'stop' + (p.mine ? ' mine' : '') + (p.done ? ' done' : '');
      var html = '<div class="' + cls + '"></div>' + (p.mine ? '<span class="lbl">Tu punto</span>' : '');
      capas.push(L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: html, iconSize: [22, 22], iconAnchor: [11, 11] }), interactive: false }).addTo(map));
    });
    capas.push(L.marker([m.destination.lat, m.destination.lng], {
      icon: L.divIcon({ className: '', html: '<span class="dest">' + m.destination.label + '</span>', iconSize: null, iconAnchor: [18, 14] }), interactive: false,
    }).addTo(map));
    // En modo rumbo sin animar: una animación de zoom pendiente pisaría el zoom 17 del primer encuadre.
    if (coords.length > 1 && !conductor) map.fitBounds(L.latLngBounds(coords), Object.assign({ animate: modo !== 'rumbo' }, PAD));
    if (actual) partir(actual);
  }

  // Vértice de la ruta más cercano, buscando hacia adelante para no "regresar".
  function indiceCercano(p) {
    var mejor = ultimoIdx, dMin = Infinity;
    var desde = Math.max(0, ultimoIdx - 15);
    for (var i = desde; i < coords.length; i++) {
      var dy = coords[i][0] - p[0], dx = (coords[i][1] - p[1]) * 0.94;
      var d = dx * dx + dy * dy;
      if (d < dMin) { dMin = d; mejor = i; }
    }
    return mejor;
  }
  function partir(p) {
    if (!coords.length || !hecho) return;
    var i = indiceCercano(p);
    ultimoIdx = i;
    hecho.setLatLngs(coords.slice(0, i + 1).concat([p]));
    falta.setLatLngs([p].concat(coords.slice(i + 1)));
  }

  function crearConductor(p) {
    var html = '<div class="car"><img src="' + CAR + '" alt="" /></div>';
    // Ícono de 0×0 anclado en la posición; el auto se centra adentro y cambia de tamaño con el zoom.
    conductor = L.marker(p, { icon: L.divIcon({ className: '', html: html, iconSize: [0, 0], iconAnchor: [0, 0] }), zIndexOffset: 1000, interactive: false }).addTo(map);
    auto = conductor.getElement() && conductor.getElement().querySelector('.car');
    escalarAuto();
  }
  // Largo del auto en px según el zoom: proporcional a las calles (como Uber, algo mayor que el carril
  // para que se distinga) y sin crecer de más al acercarse.
  var LARGO = { 12: 18, 13: 22, 14: 26, 15: 30, 16: 34, 17: 40, 18: 46, 19: 52 };
  function escalarAuto() {
    if (!auto) return;
    var z = Math.max(12, Math.min(19, Math.round(map.getZoom())));
    var h = LARGO[z], w = Math.round(h * 0.46);
    auto.style.width = w + 'px'; auto.style.height = h + 'px';
    auto.style.left = (-w / 2) + 'px'; auto.style.top = (-h / 2) + 'px';
  }
  map.on('zoomend', escalarAuto);
  // Rumbo entre dos puntos (0° = norte), para cuando el GPS no manda heading.
  function rumboEntre(a, b) {
    var dy = b[0] - a[0], dx = (b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180);
    if (Math.abs(dy) < 1e-6 && Math.abs(dx) < 1e-6) return null;
    return (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
  }
  // Gira el auto por el camino más corto (de 350° a 10° son 20°, no 340°).
  function bearing() { return esRotable ? map.getBearing() : 0; }
  // Ángulo del auto en pantalla = rumbo + giro del mapa, por el camino más corto (de 350° a 10° son 20°).
  function pintarAuto() {
    if (!auto) auto = conductor && conductor.getElement() && conductor.getElement().querySelector('.car');
    if (!auto || rumboActual === null) return;
    var objetivo = rumboActual + bearing();
    var delta = ((objetivo - giro) % 360 + 540) % 360 - 180;
    giro += delta;
    auto.style.transform = 'rotate(' + giro + 'deg)';
  }
  function girar(rumbo) {
    if (rumbo === null || rumbo === undefined) return;
    rumboActual = rumbo;
    if (viewer === 'driver' && modo === 'rumbo') bearingMeta = -rumbo;
    pintarAuto();
  }
  // Brújula: la aguja apunta al norte real.
  function pintarBrujula() {
    var b = bearing();
    brujula.querySelector('svg').style.transform = 'rotate(' + b + 'deg)';
    if (viewer === 'driver') {
      brujula.style.display = esRotable ? 'block' : 'none';
      brujula.className = modo === 'rumbo' ? 'rumbo' : '';
      brujula.setAttribute('aria-label', modo === 'rumbo' ? 'Poner el norte arriba' : 'Poner tu rumbo arriba');
    } else {
      var girado = Math.abs(((b % 360) + 360) % 360) > 1 && Math.abs(((b % 360) + 360) % 360 - 360) > 1;
      brujula.style.display = girado ? 'block' : 'none';
      brujula.setAttribute('aria-label', 'Regresar el norte arriba');
    }
  }
  if (esRotable) map.on('rotate', function () { pintarAuto(); pintarBrujula(); });
  // Gira el mapa suave hacia bearingMeta (rumbo arriba) por el camino corto.
  var giroAnim = null;
  function animarBearing() {
    if (!esRotable || giroAnim) return;
    function paso() {
      var b = map.getBearing();
      var d = ((bearingMeta - b) % 360 + 540) % 360 - 180;
      if (Math.abs(d) < 0.5) {
        map.setBearing(bearingMeta); giroAnim = null;
        if (seguir && viewer === 'driver' && modo === 'rumbo') camaraRumbo();
        return;
      }
      map.setBearing(b + d * 0.18);
      if (seguir && viewer === 'driver' && modo === 'rumbo') camaraRumbo();
      giroAnim = requestAnimationFrame(paso);
    }
    giroAnim = requestAnimationFrame(paso);
  }
  // Rumbo arriba: el auto en la parte baja del área visible (deja ver lo que viene).
  function camaraRumbo() {
    if (!actual) return;
    var size = map.getSize();
    var deseadoY = TOP + 0.68 * (size.y - TOP - BOTTOM);
    var cp = map.latLngToContainerPoint(actual);
    var off = L.point(cp.x - size.x / 2, cp.y - deseadoY);
    if (Math.abs(off.x) > 0.5 || Math.abs(off.y) > 0.5) map.panBy(off, { animate: false });
  }
  function encuadrar() {
    if (!actual) return;
    if (viewer === 'driver' && modo === 'rumbo' && esRotable) {
      // Si hay un zoom animado en curso, su final pisaría el nuestro: encuadrar al terminar.
      if (map._animatingZoom) { map.once('zoomend', encuadrar); return; }
      if (map.getZoom() < 16) map.setView(actual, 17, { animate: false });
      animarBearing();
      camaraRumbo();
      return;
    }
    var b = L.latLngBounds([actual, actual]);
    if (meta) b.extend([meta.lat, meta.lng]);
    if (b.getNorthEast().equals(b.getSouthWest())) map.setView(actual, 17, { animate: true });
    else map.fitBounds(b, Object.assign({ maxZoom: 17, animate: true }, PAD));
  }
  function seguirCamara() {
    if (!seguir || !actual) return;
    if (viewer === 'driver' && modo === 'rumbo' && esRotable) { camaraRumbo(); return; }
    var visible = map.getBounds().pad(-0.18);
    if (!visible.contains(actual)) map.panTo(actual, { animate: true, duration: 0.8 });
  }

  function moverConductor(m) {
    var destino = [m.lat, m.lng];
    meta = m.target;
    if (!conductor) {
      actual = destino; crearConductor(destino); girar(m.heading !== null && m.heading !== undefined ? m.heading : (m.target ? rumboEntre(destino, [m.target.lat, m.target.lng]) : null)); partir(destino);
      if (primera) { primera = false; encuadrar(); }
      return;
    }
    girar(m.heading !== null && m.heading !== undefined ? m.heading : rumboEntre(actual, destino));
    if (seguir && viewer === 'driver' && modo === 'rumbo') animarBearing();
    var desde = actual.slice(), t0 = null, dur = 2800;
    if (anim) cancelAnimationFrame(anim);
    function paso(ts) {
      if (t0 === null) t0 = ts;
      var k = Math.min(1, (ts - t0) / dur);
      actual = [desde[0] + (destino[0] - desde[0]) * k, desde[1] + (destino[1] - desde[1]) * k];
      conductor.setLatLng(actual);
      partir(actual);
      if (seguir && viewer === 'driver' && modo === 'rumbo' && esRotable) camaraRumbo();
      if (k < 1) anim = requestAnimationFrame(paso); else { anim = null; seguirCamara(); }
    }
    anim = requestAnimationFrame(paso);
  }

  map.on('dragstart', function () { seguir = false; btn.style.display = 'block'; });
  brujula.addEventListener('click', function () {
    if (viewer === 'driver') {
      modo = modo === 'rumbo' ? 'norte' : 'rumbo';
      bearingMeta = modo === 'rumbo' && rumboActual !== null ? -rumboActual : 0;
      seguir = true; btn.style.display = 'none';
      animarBearing();
      if (modo === 'norte') setTimeout(encuadrar, 350); else encuadrar();
    } else {
      bearingMeta = 0; animarBearing();
    }
    pintarBrujula();
  });
  btn.addEventListener('click', function () { seguir = true; btn.style.display = 'none'; encuadrar(); });

  window.__ecoruta = function (m) {
    if (!m || typeof m !== 'object') return;
    if (m.type === 'route') ponerRuta(m);
    else if (m.type === 'driver') moverConductor(m);
  };
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (_) { return; } }
    if (d && d.__ecoruta) window.__ecoruta(d.payload);
  });
  send({ type: 'ready' });
</script>
</body></html>`;
}

/** Mensaje de la ruta a partir del seguimiento. */
function routeMessage(t: TrackingDTO): MapMessage {
  const toCampus = t.direction === 'to_campus';
  const mine = t.passenger?.pickup ?? null;
  return {
    type: 'route',
    viewer: t.viewer === 'driver' ? 'driver' : 'passenger',
    coordinates: t.route.coordinates,
    origin: { lat: t.origin.lat, lng: t.origin.lng, label: t.origin.text },
    destination: { lat: t.destination.lat, lng: t.destination.lng, label: toCampus ? 'TEC' : 'Destino' },
    stops: t.stops.map((s) => ({
      lat: s.lat,
      lng: s.lng,
      name: s.name,
      mine: !!mine && Math.abs(mine.lat - s.lat) < 0.0003 && Math.abs(mine.lng - s.lng) < 0.0003,
      done: !!s.done,
    })),
  };
}

/** A dónde mira la cámara además del conductor: punto del pasajero, siguiente parada o destino. */
function targetOf(t: TrackingDTO): { lat: number; lng: number } | null {
  if (t.viewer === 'driver') return t.nextStop ? { lat: t.nextStop.lat, lng: t.nextStop.lng } : null;
  const p = t.passenger;
  if (!p) return null;
  if (!p.pickedUp && p.pickup) return { lat: p.pickup.lat, lng: p.pickup.lng };
  return p.dropoff ? { lat: p.dropoff.lat, lng: p.dropoff.lng } : { lat: t.destination.lat, lng: t.destination.lng };
}

export const LiveTripMap: React.FC<LiveTripMapProps> = ({ tracking, bottomInset = 240, topInset = 0 }) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const webviewRef = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const ready = useRef(false);
  const lastRouteKey = useRef('');
  const lastDriverKey = useRef('');
  const latest = useRef<TrackingDTO | null>(tracking);

  // El HTML no cambia durante la pantalla: solo depende de los márgenes.
  const html = useMemo(() => buildHtml(bottomInset, topInset), [bottomInset, topInset]);

  const post = useCallback((payload: MapMessage) => {
    if (!ready.current) return;
    if (Platform.OS === 'web') {
      iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ __ecoruta: true, payload }), '*');
    } else {
      webviewRef.current?.injectJavaScript(`window.__ecoruta && window.__ecoruta(${JSON.stringify(payload)}); true;`);
    }
  }, []);

  /** Manda al mapa lo que cambió: la ruta (cuando cambia) y la posición del conductor. */
  const sync = useCallback((t: TrackingDTO | null, force = false) => {
    if (!t || !ready.current) return;
    const stopsKey = t.stops.map((s) => `${s.id}:${s.done ? 1 : 0}`).join(',');
    const routeKey = `${t.tripId}|${t.route.coordinates.length}|${t.route.coordinates[0]?.join(',')}|${stopsKey}|${t.passenger?.pickup?.name ?? ''}`;
    if (force || routeKey !== lastRouteKey.current) {
      lastRouteKey.current = routeKey;
      post(routeMessage(t));
    }
    const d = t.driverPosition;
    if (d) {
      const driverKey = `${d.lat},${d.lng},${d.heading}`;
      if (force || driverKey !== lastDriverKey.current) {
        lastDriverKey.current = driverKey;
        post({ type: 'driver', lat: d.lat, lng: d.lng, heading: d.heading, target: targetOf(t) });
      }
    }
  }, [post]);

  useEffect(() => {
    latest.current = tracking;
    sync(tracking);
  }, [tracking, sync]);

  const onMapMessage = useCallback((raw: unknown) => {
    try {
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (data && data.type === 'ready') {
        ready.current = true;
        sync(latest.current, true);
      }
    } catch {
      // mensajes ajenos al mapa
    }
  }, [sync]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const handler = (e: MessageEvent) => {
      if (iframeRef.current && e.source !== iframeRef.current.contentWindow) return;
      onMapMessage(e.data);
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [onMapMessage]);

  return (
    <View style={styles.container}>
      {Platform.OS === 'web' ? (
        <iframe
          ref={iframeRef}
          srcDoc={html}
          style={{ width: '100%', height: '100%', border: 'none' }}
          title="Seguimiento del viaje en vivo"
        />
      ) : (
        <MapWebView
          html={html}
          onMessage={onMapMessage}
          innerRef={webviewRef}
          accessibilityLabel="Mapa del viaje en vivo"
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#E9EEF2' },
});
