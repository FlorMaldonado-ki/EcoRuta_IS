/**
 * Estado de la sesión que las pantallas leen de forma síncrona:
 *   - ruta habitual del conductor y sus puntos de encuentro. La fuente de verdad es la
 *     API (/api/me/ruta); en el dispositivo queda una copia para abrir rápido y sin red.
 *   - vista previa de la foto recién tomada (la definitiva viene en UserDTO.photoUrl)
 * Al cerrar sesión se limpia la memoria (resetLocalState); al entrar se vuelve a cargar
 * la ruta de la cuenta (loadLocalState).
 */
import type { DriverRoute, MeetingPoint } from '../types/api';
import { guardarRuta, leerRuta } from './sessionStorage';
import { getMyRoute, saveMyRoute } from './routeService';

/** Si la API tarda más que esto al entrar, se abre con la copia del dispositivo. */
const ESPERA_API_MS = 6000;
const conTiempo = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('tiempo')), ms))]);

let currentDriverRoute: DriverRoute | null = null;
let currentDriverPhotoUrl: string | null = null;
// Dueño de la ruta: en web se guarda en el navegador para que sobreviva a recargar la página.
let currentUserId: string | null = null;

export function resetLocalState() {
  currentDriverRoute = null;
  currentDriverPhotoUrl = null;
  currentUserId = null;
}

/**
 * Al iniciar (o recuperar) la sesión: trae la ruta de la cuenta desde la API.
 *  - Si la API no tiene ruta pero el dispositivo sí (rutas guardadas antes de este cambio),
 *    se sube para que la cuenta la conserve.
 *  - Sin red, se usa la copia del dispositivo.
 */
export async function loadLocalState(userId: string): Promise<void> {
  currentUserId = userId;
  const copia = await leerRuta(userId);
  let ruta: DriverRoute | null = copia;
  try {
    const remota = await conTiempo(getMyRoute(), ESPERA_API_MS);
    if (remota) ruta = remota;
    else if (copia) ruta = await conTiempo(saveMyRoute(copia), ESPERA_API_MS).catch(() => copia);
    else ruta = null;
  } catch {
    // sin red o API lenta: se queda la copia del dispositivo
  }
  // Si mientras cargaba ya se configuró otra ruta en esta sesión, gana la de memoria.
  if (currentUserId !== userId || currentDriverRoute) return;
  currentDriverRoute = ruta;
  void guardarRuta(userId, ruta);
}

const persistirRuta = () => {
  if (currentUserId) void guardarRuta(currentUserId, currentDriverRoute);
};

export function saveDriverPhoto(photoUrl: string) {
  currentDriverPhotoUrl = photoUrl;
}

export function getDriverPhoto(): string | null {
  return currentDriverPhotoUrl;
}

/** Guarda en memoria y en el dispositivo, y la sube a la cuenta en segundo plano. */
export function saveDriverRoute(route: DriverRoute) {
  currentDriverRoute = route;
  persistirRuta();
  void syncDriverRoute().catch(() => {});
}

/**
 * Sube la ruta actual a la cuenta (PUT /api/me/ruta) y adopta lo que devuelve la API.
 * Lanza el error para que la pantalla avise si no se pudo.
 */
export async function syncDriverRoute(): Promise<DriverRoute | null> {
  const ruta = currentDriverRoute;
  if (!ruta) return null;
  const guardada = await saveMyRoute(ruta);
  if (currentDriverRoute === ruta) {
    currentDriverRoute = guardada;
    persistirRuta();
  }
  return guardada;
}

export function getDriverRoute(): DriverRoute | null {
  return currentDriverRoute;
}

export function updateRouteMeetingPoints(points: MeetingPoint[]) {
  if (!currentDriverRoute) return null;
  currentDriverRoute = {
    ...currentDriverRoute,
    meetingPoints: points,
    isConfigured: points.length > 0,
    updatedAt: new Date().toISOString(),
  };
  persistirRuta();
  return currentDriverRoute;
}
