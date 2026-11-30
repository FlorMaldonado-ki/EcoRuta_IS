/**
 * En la web el mapa se dibuja con un <iframe> dentro de InteractiveMap;
 * react-native-webview no funciona en navegador. Este archivo solo existe para
 * que la importación resuelva (Metro usa MapWebView.native.tsx en el teléfono).
 */
import type React from 'react';

export interface MapWebViewProps {
  html: string;
  onMessage: (data: string) => void;
}

export const MapWebView: React.FC<MapWebViewProps> = () => null;
