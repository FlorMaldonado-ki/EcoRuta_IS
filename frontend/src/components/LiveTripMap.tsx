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
 *  - marcador del conductor: cabeza del Pony en un círculo guinda con halo dorado
 *    pulsante; la cabeza siempre queda derecha y una flecha dorada gira con el rumbo;
 *  - el marcador se desliza suave entre posiciones (animación de ~2.8 s);
 *  - la cámara sigue al conductor hasta que el usuario mueve el mapa; el botón
 *    de centrar vuelve a seguirlo.
 */
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { MapWebView } from './MapWebView';
import { PONY_HEAD_DATA_URI } from '../constants/ponyMarker';
import type { TrackingDTO } from '../services/trackingService';

export interface LiveTripMapProps {
  tracking: TrackingDTO | null;
  /** Espacio que tapa la tarjeta inferior, para que la cámara no deje cosas detrás. */
  bottomInset?: number;
  topInset?: number;
}

type MapMessage =
  | { type: 'route'; coordinates: [number, number][]; origin: { lat: number; lng: number; label: string };
      destination: { lat: number; lng: number; label: string }; stops: { lat: number; lng: number; name: string; mine: boolean; done: boolean }[] }
  | { type: 'driver'; lat: number; lng: number; heading: number | null; target: { lat: number; lng: number } | null };

function buildHtml(bottomInset: number, topInset: number) {
  return `<!DOCTYPE html>
<html><head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
  html, body, #map { margin: 0; padding: 0; height: 100%; width: 100%; background: #E9EEF2; }
  .leaflet-control-attribution { font-size: 9px; }
  .pony { position: relative; width: 54px; height: 54px; }
  .pony .halo { position: absolute; inset: -10px; border-radius: 50%; background: rgba(197,155,39,.38); animation: pulso 1.6s ease-out infinite; }
  @keyframes pulso { 0% { transform: scale(.65); opacity: .9 } 100% { transform: scale(1.35); opacity: 0 } }
  .pony .ring { position: absolute; inset: 0; border-radius: 50%; background: #fff; border: 3px solid #6B1736; box-shadow: 0 3px 10px rgba(0,0,0,.35); overflow: hidden; }
  .pony .ring img { width: 100%; height: 100%; object-fit: contain; transform: scale(1.08); }
  .pony .arrow { position: absolute; inset: -15px; transition: transform .6s ease; }
  .pony .arrow::before { content: ""; position: absolute; left: 50%; top: 0; transform: translateX(-50%);
    border-left: 8px solid transparent; border-right: 8px solid transparent; border-bottom: 13px solid #C59B27;
    filter: drop-shadow(0 1px 1px rgba(0,0,0,.45)); }
  .pony .arrow.off { display: none; }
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
</style>
</head><body>
<div id="map"></div>
<button id="centrar" aria-label="Centrar en el conductor">&#9678;</button>
<script>
  var PONY = ${JSON.stringify(PONY_HEAD_DATA_URI)};
  var PAD = { paddingTopLeft: [40, ${topInset + 40}], paddingBottomRight: [40, ${bottomInset + 30}] };
  var map = L.map('map', { zoomControl: false, attributionControl: true }).setView([19.7026, -101.1923], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);

  var coords = [], hecho = null, falta = null, conductor = null, flecha = null, actual = null, ultimoIdx = 0;
  var anim = null, seguir = true, primera = true, meta = null, capas = [];
  var btn = document.getElementById('centrar');

  function send(m) {
    var s = JSON.stringify(m);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s); else window.parent.postMessage(s, '*');
  }
  function limpiarCapas() { capas.forEach(function (c) { map.removeLayer(c); }); capas = []; }

  function ponerRuta(m) {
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
    if (coords.length > 1 && !conductor) map.fitBounds(L.latLngBounds(coords), PAD);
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
    var html = '<div class="pony"><div class="halo"></div><div class="arrow off"></div><div class="ring"><img src="' + PONY + '" alt="" /></div></div>';
    conductor = L.marker(p, { icon: L.divIcon({ className: '', html: html, iconSize: [54, 54], iconAnchor: [27, 27] }), zIndexOffset: 1000, interactive: false }).addTo(map);
    flecha = conductor.getElement() && conductor.getElement().querySelector('.arrow');
  }
  function girar(rumbo) {
    if (!flecha) flecha = conductor && conductor.getElement() && conductor.getElement().querySelector('.arrow');
    if (!flecha) return;
    if (rumbo === null || rumbo === undefined) { flecha.classList.add('off'); return; }
    flecha.classList.remove('off');
    flecha.style.transform = 'rotate(' + rumbo + 'deg)';
  }
  function encuadrar() {
    if (!actual) return;
    var b = L.latLngBounds([actual, actual]);
    if (meta) b.extend([meta.lat, meta.lng]);
    if (b.getNorthEast().equals(b.getSouthWest())) map.setView(actual, 16, { animate: true });
    else map.fitBounds(b, Object.assign({ maxZoom: 17, animate: true }, PAD));
  }
  function seguirCamara() {
    if (!seguir || !actual) return;
    var visible = map.getBounds().pad(-0.18);
    if (!visible.contains(actual)) map.panTo(actual, { animate: true, duration: 0.8 });
  }

  function moverConductor(m) {
    var destino = [m.lat, m.lng];
    meta = m.target;
    if (!conductor) {
      actual = destino; crearConductor(destino); girar(m.heading); partir(destino);
      if (primera) { primera = false; encuadrar(); }
      return;
    }
    girar(m.heading);
    var desde = actual.slice(), t0 = null, dur = 2800;
    if (anim) cancelAnimationFrame(anim);
    function paso(ts) {
      if (t0 === null) t0 = ts;
      var k = Math.min(1, (ts - t0) / dur);
      actual = [desde[0] + (destino[0] - desde[0]) * k, desde[1] + (destino[1] - desde[1]) * k];
      conductor.setLatLng(actual);
      partir(actual);
      if (k < 1) anim = requestAnimationFrame(paso); else { anim = null; seguirCamara(); }
    }
    anim = requestAnimationFrame(paso);
  }

  map.on('dragstart', function () { seguir = false; btn.style.display = 'block'; });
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
