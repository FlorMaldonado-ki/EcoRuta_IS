/**
 * Datos del inicio en modo agenda: el próximo viaje de cada rol, lo que sigue en la
 * semana y el promedio de calificaciones. Se recarga cuando cambia `reloadKey`
 * (p. ej. al volver al inicio o cuando el impacto se invalida).
 */
import { useCallback, useEffect, useState } from 'react';
import { getMyTrips, errorMessage } from '../services/tripService';
import { getMyReceivedRatings } from '../services/trustService';
import type { ReservationStatus, TripDTO, UserDTO } from '../types/api';

export type AgendaRole = 'passenger' | 'driver';

export interface AgendaTrip {
  trip: TripDTO;
  role: AgendaRole;
  /** Solo pasajero: estado de su reserva. */
  reservationStatus?: ReservationStatus;
}

export interface HomeAgenda {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  nextPassenger: AgendaTrip | null;
  nextDriver: AgendaTrip | null;
  /** Viajes de los próximos 7 días (ambos roles), sin contar el próximo de cada rol. */
  later: AgendaTrip[];
  rating: { average: number | null; count: number } | null;
  reload: () => void;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** Reservas que siguen vivas: el pasajero todavía cuenta con ese viaje. */
const LIVE_RESERVATION: ReservationStatus[] = ['aceptada', 'solicitada', 'pendiente'];

const byDeparture = (a: AgendaTrip, b: AgendaTrip) =>
  new Date(a.trip.departureAt).getTime() - new Date(b.trip.departureAt).getTime();

export function useHomeAgenda(user: UserDTO, reloadKey: unknown): HomeAgenda {
  const [state, setState] = useState<Omit<HomeAgenda, 'reload'>>({
    status: 'loading',
    error: null,
    nextPassenger: null,
    nextDriver: null,
    later: [],
    rating: null,
  });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let vigente = true;
    const now = Date.now();

    Promise.allSettled([getMyTrips(user), getMyReceivedRatings(1)]).then(([tripsRes, ratingsRes]) => {
      if (!vigente) return;
      const rating =
        ratingsRes.status === 'fulfilled'
          ? { average: ratingsRes.value.summary.average, count: ratingsRes.value.summary.count }
          : null;

      if (tripsRes.status === 'rejected') {
        setState((prev) => ({ ...prev, status: 'error', error: errorMessage(tripsRes.reason), rating }));
        return;
      }

      const { asDriver, asPassenger } = tripsRes.value;
      // Solo lo que todavía no sale: lo que está en curso ya lo muestra el aviso de viaje en curso.
      const upcoming = (t: TripDTO) => t.status === 'published' && new Date(t.departureAt).getTime() > now;

      const driverTrips: AgendaTrip[] = asDriver
        .filter((d) => d.bucket === 'upcoming' && upcoming(d.trip))
        .map((d) => ({ trip: d.trip, role: 'driver' as const }))
        .sort(byDeparture);

      const passengerTrips: AgendaTrip[] = asPassenger
        .filter(
          (p) =>
            p.bucket === 'upcoming' && upcoming(p.trip) && LIVE_RESERVATION.includes(p.reservation.status),
        )
        .map((p) => ({ trip: p.trip, role: 'passenger' as const, reservationStatus: p.reservation.status }))
        .sort(byDeparture);

      const nextDriver = driverTrips[0] ?? null;
      const nextPassenger = passengerTrips[0] ?? null;
      const later = [...driverTrips.slice(1), ...passengerTrips.slice(1)]
        .filter((t) => new Date(t.trip.departureAt).getTime() - now <= WEEK_MS)
        .sort(byDeparture)
        .slice(0, 3);

      setState({ status: 'ready', error: null, nextPassenger, nextDriver, later, rating });
    });

    return () => {
      vigente = false;
    };
  }, [user, reloadKey, tick]);

  return { ...state, reload };
}
