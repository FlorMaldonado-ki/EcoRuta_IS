/**
 * RF-31 · Seguimiento del viaje en tiempo real.
 *
 *   POST /api/viajes/:id/iniciar      el conductor inicia (publicado → en curso)
 *   POST /api/viajes/:id/ubicacion    el conductor envía su GPS (cada ~3 s)
 *   GET  /api/viajes/:id/seguimiento  conductor o pasajero aceptado consultan
 *   POST /api/viajes/:id/simulacion   modo presentación (solo administradores)
 */
import { apiRequest } from './apiClient';
import type { TripDTO } from '../types/api';

export type TrackingStage = 'on_the_way' | 'arriving' | 'on_trip' | 'arrived';

export interface TrackingPlace { text: string; lat: number; lng: number }
export interface TrackingPoint { name: string; lat: number; lng: number }

export interface TrackingManeuver {
  text: string;            // "Gira a la derecha en Av. Acueducto"
  type: string;            // tipo de OSRM: turn, roundabout, fork, arrive, waypoint…
  modifier: string | null; // left, right, slight right, uturn…
  street: string | null;
  distanceM: number;       // metros que faltan para la maniobra
}

export interface TrackingDTO {
  tripId: string;
  status: 'in_progress';
  direction: 'to_campus' | 'from_campus';
  viewer: 'driver' | 'passenger';
  serverTime: string;
  origin: TrackingPlace;
  destination: TrackingPlace;
  route: { coordinates: [number, number][]; distanceKm: number; durationMin: number; source: 'osrm' | 'haversine' };
  stops: { id: string; name: string; lat: number; lng: number; passengers?: string[]; done?: boolean }[];
  driverPosition: {
    lat: number; lng: number; heading: number | null; speedKmh: number | null; accuracyM: number | null;
    updatedAt: string; secondsAgo: number;
  } | null;
  progress: { traveledKm: number; remainingKm: number; etaMin: number; fraction: number };
  simulation: boolean;
  /** Solo para el conductor: próxima maniobra (indicaciones dentro de la app, con datos de OSRM). */
  nextManeuver?: TrackingManeuver | null;
  /** Solo para el conductor */
  nextStop?: {
    name: string; kind: 'pickup' | 'destination'; lat: number; lng: number;
    etaMin: number; distanceKm: number; passengers: string[];
  };
  /** Solo para el pasajero */
  passenger?: {
    pickup: TrackingPoint | null;
    dropoff: TrackingPoint | null;
    stage: TrackingStage;
    etaMin: number;
    distanceKm: number;
    driverAtPickup: boolean;
    pickedUp: boolean;
  };
}

export interface LocationReading {
  lat: number;
  lng: number;
  heading?: number | null;
  speed?: number | null;
  accuracy?: number | null;
}

export const startTrip = (tripId: string) =>
  apiRequest<TrackingDTO>(`/api/viajes/${tripId}/iniciar`, { method: 'POST' });

export const getTracking = (tripId: string) =>
  apiRequest<TrackingDTO>(`/api/viajes/${tripId}/seguimiento`);

export const sendLocation = (tripId: string, reading: LocationReading) =>
  apiRequest<{ accepted: boolean; reason: string | null; tracking: TrackingDTO }>(
    `/api/viajes/${tripId}/ubicacion`,
    { method: 'POST', body: reading },
  );

export const setSimulation = (tripId: string, active: boolean) =>
  apiRequest<TrackingDTO>(`/api/viajes/${tripId}/simulacion`, { method: 'POST', body: { active } });

/** Minutos antes de la salida desde los que se puede iniciar (igual que la API). */
export const START_WINDOW_MIN = 60;

/** ¿El conductor ya puede iniciar este viaje? Publicado y a ≤ 60 min de la salida (o ya pasó). */
export const canStartTrip = (trip: Pick<TripDTO, 'status' | 'departureAt'>, now = Date.now()) => {
  if (trip.status !== 'published') return false;
  const salida = new Date(trip.departureAt).getTime();
  return salida - now <= START_WINDOW_MIN * 60_000 && now - salida <= 12 * 3_600_000;
};

/** Texto de cada etapa para la barra del pasajero. */
export const STAGES: { key: TrackingStage; label: string }[] = [
  { key: 'on_the_way', label: 'Conductor en camino' },
  { key: 'arriving', label: 'Llegando a tu punto' },
  { key: 'on_trip', label: 'En viaje' },
  { key: 'arrived', label: 'Llegaste' },
];
