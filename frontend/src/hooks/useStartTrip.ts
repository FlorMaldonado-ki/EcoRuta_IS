/**
 * RF-31 · Iniciar un viaje (publicado → en curso) con confirmación.
 * Lo usan Mis viajes › Conductor y el detalle del viaje; al terminar abre la
 * pantalla «Viaje en curso».
 */
import { useState } from 'react';
import { canStartTrip, startTrip, START_WINDOW_MIN } from '../services/trackingService';
import { errorMessage } from '../services/tripService';
import { confirmAction, notify } from '../utils/notify';
import { useNotifications } from './useNotifications';
import type { TripDTO } from '../types/api';

const horaLocal = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });

export function useStartTrip(onStarted: (trip: TripDTO) => void) {
  const { showAlert } = useNotifications();
  const [startingId, setStartingId] = useState<string | null>(null);

  const run = async (trip: TripDTO) => {
    setStartingId(trip.id);
    try {
      await startTrip(trip.id);
      showAlert({ tone: 'live', title: 'Viaje iniciado', message: 'Tus pasajeros ya pueden seguirte en el mapa.', icon: 'car-connected' });
      onStarted({ ...trip, status: 'in_progress' });
    } catch (err) {
      showAlert({ tone: 'warning', title: 'No se pudo iniciar el viaje', message: errorMessage(err) });
    } finally {
      setStartingId(null);
    }
  };

  const requestStart = (trip: TripDTO) => {
    if (!canStartTrip(trip)) {
      notify('Aún no puedes iniciar', `Podrás iniciar este viaje ${START_WINDOW_MIN} minutos antes de la salida (${horaLocal(trip.departureAt)}).`);
      return;
    }
    const aceptados = trip.acceptedPassengers ?? 0;
    confirmAction(
      '¿Iniciar viaje?',
      aceptados > 0
        ? `Tus ${aceptados} pasajero${aceptados === 1 ? '' : 's'} verán tu ubicación en vivo mientras tengas esta pantalla abierta.`
        : 'Compartirás tu ubicación en vivo mientras tengas esta pantalla abierta.',
      'Iniciar viaje',
      () => { run(trip); },
    );
  };

  return { requestStart, startingId };
}
