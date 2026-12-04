import React, { useCallback, useEffect, useRef } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { THEME } from '../constants/theme';
import { MapWebView } from './MapWebView';
import type { Place, MeetingPoint } from '../types/api';

export interface InteractiveMapProps {
  origin: Place;
  destination: Place;
  meetingPoints?: MeetingPoint[];
  mode?: 'view' | 'edit_meeting_points';
  onMapClick?: (coords: { lat: number; lng: number }) => void;
  /** Punto del conductor resaltado (el que eligió el pasajero). */
  selectedPointId?: string | null;
  /** Al tocar un punto de encuentro en el mapa (para elegirlo). */
  onPointPress?: (pointId: string) => void;
  /** Punto propuesto por el pasajero (marcador ★). */
  joinPoint?: { lat: number; lng: number; name?: string } | null;
  height?: number;
}

export const InteractiveMap: React.FC<InteractiveMapProps> = ({
  origin,
  destination,
  meetingPoints = [],
  mode = 'view',
  onMapClick,
  selectedPointId = null,
  onPointPress,
  joinPoint = null,
  height = 320,
}) => {
  const iframeRef = useRef<any>(null);
  const listensClicks = mode === 'edit_meeting_points' && !!onMapClick;

  /** Mensaje del mapa (iframe en web, WebView en el teléfono): toque en el mapa o en un punto. */
  const handleData = useCallback((raw: unknown) => {
    try {
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (listensClicks && data && data.type === 'MAP_CLICK' && data.lat && data.lng) {
        onMapClick?.({ lat: Number(data.lat), lng: Number(data.lng) });
      } else if (data && data.type === 'MAP_POINT' && typeof data.id === 'string') {
        onPointPress?.(data.id);
      }
    } catch {
      // Ignorar mensajes que no son JSON (extensiones del navegador)
    }
  }, [listensClicks, onMapClick, onPointPress]);

  // Web: escuchar los mensajes del iframe.
  useEffect(() => {
    if (Platform.OS !== 'web' || (!listensClicks && !onPointPress)) return;
    const handleMessage = (event: MessageEvent) => {
      // Solo mensajes de ESTE mapa (puede haber varios en pantalla).
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) return;
      handleData(event.data);
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [listensClicks, onPointPress, handleData]);

  // Generar HTML autosuficiente con Leaflet + OpenStreetMap + OSRM
  const generateLeafletHtml = () => {
    const isEditMode = mode === 'edit_meeting_points';
    const pointsJson = JSON.stringify(meetingPoints);
    const originJson = JSON.stringify(origin);
    const destJson = JSON.stringify(destination);
    const selectedJson = JSON.stringify(selectedPointId);
    const joinJson = JSON.stringify(joinPoint);
    const pointsClickable = !!onPointPress;

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
        <style>
          html, body, #map { width: 100%; height: 100%; margin: 0; padding: 0; }
          .custom-div-icon {
            display: flex; align-items: center; justify-content: center;
            border-radius: 50%; color: white; font-weight: bold; font-family: sans-serif;
            font-size: 11px; box-shadow: 0 2px 6px rgba(0,0,0,0.35); border: 2px solid white;
          }
          .marker-origin { background-color: #15803D; }
          /* Salida y destino con el mismo código de color que las tarjetas: punto verde y punto guinda. */
          .pt { width: 8px; height: 8px; border-radius: 50%; background: #fff; }
          .person { width: 16px; height: 16px; }
          .marker-dest { background-color: #6B1736; }
          .marker-mp { background-color: #C59B27; color: #1E293B; font-weight: 800; }
          .marker-mp-selected { background-color: #6B1736; color: #fff; border: 3px solid #C59B27;
            box-shadow: 0 0 0 6px rgba(197,155,39,0.35), 0 2px 8px rgba(0,0,0,0.4); }
          .marker-join { background-color: #6B1736; color: #F3E5AB; font-size: 15px; border: 3px solid #C59B27;
            animation: pulse 1.6s ease-out infinite; }
          @keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(107,23,54,0.55); } 100% { box-shadow: 0 0 0 16px rgba(107,23,54,0); } }
          .leaflet-popup-content { font-family: system-ui, -apple-system, sans-serif; font-size: 12px; }
          .leaflet-popup-content h4 { margin: 0 0 4px 0; color: #6B1736; font-size: 13px; }
          .mode-badge {
            position: absolute; top: 10px; right: 10px; z-index: 1000;
            background: rgba(107, 23, 54, 0.9); color: #fff; padding: 6px 12px;
            border-radius: 20px; font-family: sans-serif; font-size: 11px; font-weight: bold;
            box-shadow: 0 2px 8px rgba(0,0,0,0.25);
          }
        </style>
      </head>
      <body>
        <div id="map"></div>
        ${isEditMode ? '<div class="mode-badge">📍 Toca el mapa para marcar punto</div>' : ''}

        <script>
          const origin = ${originJson};
          const dest = ${destJson};
          const meetingPoints = ${pointsJson};
          const isEditMode = ${isEditMode};
          const selectedId = ${selectedJson};
          const joinPoint = ${joinJson};
          const pointsClickable = ${pointsClickable};
          // Textos que vienen de usuarios o del buscador: se escapan antes de ponerlos en HTML.
          const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
          // En el teléfono (WebView) se usa ReactNativeWebView; en la web, el iframe avisa a la página.
          const send = (msg) => {
            const txt = JSON.stringify(msg);
            if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(txt);
            else window.parent.postMessage(txt, '*');
          };

          // Inicializar mapa centrado en el promedio o en el origen
          const map = L.map('map', { zoomControl: true, scrollWheelZoom: false }).setView([origin.lat, origin.lng], 13);

          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap',
            maxZoom: 19
          }).addTo(map);

          // Iconos personalizados con estilos institucionales
          const iconOrigin = L.divIcon({
            className: 'custom-div-icon marker-origin',
            html: '<span class="pt"></span>',
            iconSize: [24, 24],
            iconAnchor: [12, 12]
          });

          const iconDest = L.divIcon({
            className: 'custom-div-icon marker-dest',
            html: '<span class="pt"></span>',
            iconSize: [24, 24],
            iconAnchor: [12, 12]
          });

          const bounds = L.latLngBounds();

          const mOrigin = L.marker([origin.lat, origin.lng], { icon: iconOrigin })
            .addTo(map)
            .bindPopup('<h4>Origen</h4>' + esc(origin.text));
          bounds.extend([origin.lat, origin.lng]);

          const mDest = L.marker([dest.lat, dest.lng], { icon: iconDest })
            .addTo(map)
            .bindPopup('<h4>Destino</h4>' + esc(dest.text));
          bounds.extend([dest.lat, dest.lng]);

          meetingPoints.forEach((mp, index) => {
            const num = mp.order || (index + 1);
            const isSelected = selectedId && mp.id === selectedId;
            const size = isSelected ? 34 : 26;
            const iconMp = L.divIcon({
              className: 'custom-div-icon ' + (isSelected ? 'marker-mp-selected' : 'marker-mp'),
              html: num.toString(),
              iconSize: [size, size],
              iconAnchor: [size / 2, size / 2]
            });
            const marker = L.marker([mp.lat, mp.lng], { icon: iconMp, zIndexOffset: isSelected ? 1000 : 0 })
              .addTo(map)
              .bindPopup('<h4>Punto de Encuentro #' + num + (isSelected ? ' · Elegido' : '') + '</h4><b>' + esc(mp.name || 'Sin nombre') + '</b><br>' + esc(mp.description || ''));
            if (pointsClickable) {
              marker.on('click', function() {
                send({ type: 'MAP_POINT', id: mp.id });
              });
            }
            bounds.extend([mp.lat, mp.lng]);
          });

          // Punto propuesto por el pasajero
          if (joinPoint) {
            const iconJoin = L.divIcon({ className: 'custom-div-icon marker-join', html: '<svg class="person" viewBox="0 0 24 24" aria-hidden="true"><path fill="#F3E5AB" d="M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm0 10c4.4 0 8 1.8 8 4v2H4v-2c0-2.2 3.6-4 8-4z"/></svg>', iconSize: [32, 32], iconAnchor: [16, 16] });
            L.marker([joinPoint.lat, joinPoint.lng], { icon: iconJoin, zIndexOffset: 1000 })
              .addTo(map)
              .bindPopup('<h4>Tu punto de unión</h4>' + esc(joinPoint.name || 'Punto propuesto'));
            bounds.extend([joinPoint.lat, joinPoint.lng]);
          }

          // Trazar ruta con OSRM y fallback a línea recta
          const osrmUrl = 'https://router.project-osrm.org/route/v1/driving/' + origin.lng + ',' + origin.lat + ';' + dest.lng + ',' + dest.lat + '?overview=full&geometries=geojson';

          fetch(osrmUrl)
            .then(res => res.json())
            .then(data => {
              if (data && data.routes && data.routes[0]) {
                const route = data.routes[0];
                const routeLine = L.geoJSON(route.geometry, {
                  style: { color: '#6B1736', weight: 5, opacity: 0.85 }
                }).addTo(map);
                map.fitBounds(routeLine.getBounds().extend(bounds), { padding: [35, 35] }); // incluye los puntos de encuentro
              } else {
                throw new Error('Sin ruta OSRM');
              }
            })
            .catch(() => {
              // Fallback matemático línea recta con estilo de acento dorado
              const fallbackLine = L.polyline([
                [origin.lat, origin.lng],
                [dest.lat, dest.lng]
              ], { color: '#C59B27', weight: 4, dashArray: '6, 8', opacity: 0.9 }).addTo(map);
              map.fitBounds(fallbackLine.getBounds(), { padding: [35, 35] });
            });

          if (bounds.isValid()) {
            map.fitBounds(bounds, { padding: [35, 35] });
          }

          // Escucha de toques/clics sobre el mapa en modo edición
          if (isEditMode) {
            map.on('click', function(e) {
              send({ type: 'MAP_CLICK', lat: e.latlng.lat, lng: e.latlng.lng });
            });
          }
        </script>
      </body>
      </html>
    `;
  };

  return (
    <View style={[styles.container, { height }]}>
      {Platform.OS === 'web' ? (
        <iframe
          ref={iframeRef}
          srcDoc={generateLeafletHtml()}
          style={{ width: '100%', height: '100%', border: 'none', borderRadius: 12 }}
          title="Mapa Interactivo EcoRuta"
        />
      ) : (
        // Android / iOS: el mismo mapa Leaflet dentro de un WebView (antes era un recuadro sin mapa).
        <MapWebView html={generateLeafletHtml()} onMessage={handleData} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    backgroundColor: '#E2E8F0',
    borderRadius: THEME.borderRadius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: THEME.colors.border,
    marginVertical: 12,
  },
});

