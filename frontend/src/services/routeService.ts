/**
 * Ruta habitual del conductor en la API: sigue a la cuenta en cualquier teléfono
 * o navegador (antes solo vivía en el dispositivo).
 *   GET    /api/me/ruta  → { route: DriverRoute | null }
 *   PUT    /api/me/ruta  → { route }   crea o reemplaza
 */
import { apiRequest } from './apiClient';
import type { DriverRoute } from '../types/api';

export const getMyRoute = async (): Promise<DriverRoute | null> =>
  (await apiRequest<{ route: DriverRoute | null }>('/api/me/ruta')).route;

export const saveMyRoute = async (route: DriverRoute): Promise<DriverRoute> =>
  (await apiRequest<{ route: DriverRoute }>('/api/me/ruta', {
    method: 'PUT',
    body: {
      direction: route.direction,
      campusPoint: route.campusPoint,
      origin: route.origin,
      destination: route.destination,
      meetingPoints: route.meetingPoints.map((p) => ({
        name: p.name, description: p.description, lat: p.lat, lng: p.lng, order: p.order,
      })),
      notes: route.notes || undefined,
      distanceKm: route.distanceKm,
      durationMin: route.durationMin,
    },
  })).route;
