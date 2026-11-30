/**
 * Direcciones para el registro de rutas.
 *   - Buscar una dirección (GET /api/geo/buscar): la API consulta OpenStreetMap
 *     dentro de la zona de Morelia, con caché y respetando su límite de uso.
 *   - Ubicación actual: expo-location (Android, iOS y web) + GET /api/geo/inversa
 *     para mostrarla como dirección legible.
 */
import * as Location from 'expo-location';
import { apiRequest } from './apiClient';
import type { Place } from '../types/api';

export interface GeoResult extends Place {
  detail: string;
}

export const searchPlaces = (q: string) =>
  apiRequest<{ results: GeoResult[] }>(`/api/geo/buscar?q=${encodeURIComponent(q)}`).then((r) => r.results);

export const reversePlace = (lat: number, lng: number) =>
  apiRequest<{ place: GeoResult | null; inServiceArea: boolean }>(`/api/geo/inversa?lat=${lat}&lng=${lng}`);

/** Error con un mensaje listo para mostrar al usuario. */
export class LocationError extends Error {
  constructor(public readonly reason: 'denied' | 'disabled' | 'timeout' | 'unavailable', message: string) {
    super(message);
  }
}

const TIMEOUT_MS = 15_000;

/** Coordenadas actuales del dispositivo, con mensajes claros si no se puede. */
export async function getCurrentCoords(): Promise<{ lat: number; lng: number; accuracyM: number | null }> {
  const permiso = await Location.requestForegroundPermissionsAsync();
  if (!permiso.granted) {
    throw new LocationError('denied', permiso.canAskAgain
      ? 'No diste permiso para usar tu ubicación. Puedes buscar la dirección a mano.'
      : 'El permiso de ubicación está bloqueado. Actívalo en la configuración del dispositivo o busca la dirección a mano.');
  }
  const activa = await Location.hasServicesEnabledAsync().catch(() => true);
  if (!activa) throw new LocationError('disabled', 'La ubicación del dispositivo está apagada. Actívala o busca la dirección a mano.');

  let limite: ReturnType<typeof setTimeout> | undefined;
  try {
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<never>((_, reject) => {
        limite = setTimeout(() => reject(new LocationError('timeout', 'Tardó demasiado en obtener tu ubicación. Intenta de nuevo al aire libre o busca la dirección.')), TIMEOUT_MS);
      }),
    ]);
    return { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracyM: pos.coords.accuracy ?? null };
  } catch (err) {
    if (err instanceof LocationError) throw err;
    throw new LocationError('unavailable', 'No se pudo obtener tu ubicación. Intenta de nuevo o busca la dirección a mano.');
  } finally {
    if (limite) clearTimeout(limite);
  }
}

/** Distancia en línea recta (km). */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
