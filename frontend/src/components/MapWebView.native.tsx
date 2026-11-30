/**
 * Mapa Leaflet en Android/iOS: el mismo HTML que en la web, dentro de un WebView.
 * Antes, en el teléfono solo había un recuadro de texto y "marcar punto" ponía un
 * punto al azar; ahora se toca el mapa real.
 *
 * `baseUrl` da al HTML un origen https: los mosaicos de OpenStreetMap rechazan
 * peticiones sin Referer.
 */
import React from 'react';
import { WebView } from 'react-native-webview';

const BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://ecoruta-escolar.hopto.org';

export interface MapWebViewProps {
  html: string;
  onMessage: (data: string) => void;
}

export const MapWebView: React.FC<MapWebViewProps> = ({ html, onMessage }) => (
  <WebView
    originWhitelist={['*']}
    source={{ html, baseUrl: BASE_URL }}
    onMessage={(e) => onMessage(e.nativeEvent.data)}
    javaScriptEnabled
    domStorageEnabled
    setSupportMultipleWindows={false}
    style={{ flex: 1, backgroundColor: '#E2E8F0' }}
    accessibilityLabel="Mapa interactivo EcoRuta"
  />
);
