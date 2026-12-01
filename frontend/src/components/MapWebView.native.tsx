/**
 * Mapa Leaflet en Android/iOS: el mismo HTML que en la web, dentro de un WebView.
 * Antes, en el teléfono solo había un recuadro de texto y "marcar punto" ponía un
 * punto al azar; ahora se toca el mapa real.
 *
 * `baseUrl` da al HTML un origen https: los mosaicos de OpenStreetMap rechazan
 * peticiones sin Referer.
 *
 * `innerRef` (opcional) da acceso al WebView para mandarle datos sin recargar el
 * mapa (`injectJavaScript`), como hace el seguimiento en vivo (RF-31).
 */
import React from 'react';
import { WebView, type WebViewProps } from 'react-native-webview';

/** Lo que el seguimiento usa del WebView (sus tipos no declaran el ref, aunque sí lo acepta). */
export interface MapWebViewHandle { injectJavaScript: (js: string) => void }
const WebViewConRef = WebView as unknown as React.ComponentType<WebViewProps & { ref?: React.Ref<MapWebViewHandle> }>;

const BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://ecoruta-escolar.hopto.org';

export interface MapWebViewProps {
  html: string;
  onMessage: (data: string) => void;
  innerRef?: React.Ref<MapWebViewHandle>;
  accessibilityLabel?: string;
}

export const MapWebView: React.FC<MapWebViewProps> = ({ html, onMessage, innerRef, accessibilityLabel }) => (
  <WebViewConRef
    ref={innerRef}
    originWhitelist={['*']}
    source={{ html, baseUrl: BASE_URL }}
    onMessage={(e) => onMessage(e.nativeEvent.data)}
    javaScriptEnabled
    domStorageEnabled
    setSupportMultipleWindows={false}
    style={{ flex: 1, backgroundColor: '#E2E8F0' }}
    accessibilityLabel={accessibilityLabel ?? 'Mapa interactivo EcoRuta'}
  />
);
