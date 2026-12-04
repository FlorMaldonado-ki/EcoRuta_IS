/**
 * Persistencia de la sesión en el navegador (Expo Web).
 *
 * Sin esto, recargar la página borraba el token (vivía solo en memoria) y la app
 * regresaba al inicio de sesión. En web se guarda en localStorage; al abrir la
 * app se valida contra GET /api/me y, si ya no sirve (401), se borra.
 *
 * En Android/iOS la app no se "recarga" como una página: la sesión sigue en
 * memoria mientras la app está abierta (persistirla ahí requeriría expo-secure-store).
 *
 * localStorage puede no existir o lanzar error (modo privado, cuota llena):
 * todas las lecturas y escrituras están protegidas y fallan en silencio.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DriverRoute } from '../types/api';

const CLAVE_TOKEN = 'ecoruta.sesion.token';
/** Formato anterior (una sola ruta, se borraba al cerrar sesión). Solo se lee para migrarla. */
const CLAVE_RUTA_ANTERIOR = 'ecoruta.sesion.ruta';
/** La ruta habitual se guarda por usuario y sobrevive a cerrar sesión, recargar o terminar un viaje. */
const claveRuta = (usuarioId: string) => `ecoruta.ruta.${usuarioId}`;

function almacen(): Storage | null {
  if (Platform.OS !== 'web') return null;
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

function leer(clave: string): string | null {
  try {
    return almacen()?.getItem(clave) ?? null;
  } catch {
    return null;
  }
}

function escribir(clave: string, valor: string | null) {
  try {
    const s = almacen();
    if (!s) return;
    if (valor === null) s.removeItem(clave);
    else s.setItem(clave, valor);
  } catch {
    // sin almacenamiento disponible: la sesión sigue funcionando en memoria
  }
}

/** ¿Este entorno puede recordar la sesión al recargar? */
export const puedePersistirSesion = () => almacen() !== null;

export const guardarToken = (token: string) => escribir(CLAVE_TOKEN, token);
export const leerToken = () => leer(CLAVE_TOKEN);

/**
 * Ruta habitual del conductor, guardada en el dispositivo y ligada al usuario
 * (otra cuenta en el mismo teléfono o navegador no la ve).
 * Web: localStorage. iOS/Android: AsyncStorage (antes solo vivía en memoria y se
 * perdía cada vez que la app se reiniciaba).
 */
export async function guardarRuta(usuarioId: string, ruta: DriverRoute | null): Promise<void> {
  const valor = ruta ? JSON.stringify(ruta) : null;
  if (Platform.OS === 'web') {
    escribir(claveRuta(usuarioId), valor);
    return;
  }
  try {
    if (valor === null) await AsyncStorage.removeItem(claveRuta(usuarioId));
    else await AsyncStorage.setItem(claveRuta(usuarioId), valor);
  } catch {
    // sin almacenamiento: la ruta sigue en memoria durante esta sesión
  }
}

export async function leerRuta(usuarioId: string): Promise<DriverRoute | null> {
  let crudo: string | null = null;
  if (Platform.OS === 'web') {
    crudo = leer(claveRuta(usuarioId));
    if (!crudo) {
      // Migración: la ruta guardada con el formato anterior pasa a la clave del usuario.
      const anterior = leer(CLAVE_RUTA_ANTERIOR);
      if (anterior) {
        try {
          const dato = JSON.parse(anterior) as { usuarioId?: string; ruta?: DriverRoute };
          if (dato.usuarioId === usuarioId && dato.ruta) {
            crudo = JSON.stringify(dato.ruta);
            escribir(claveRuta(usuarioId), crudo);
            escribir(CLAVE_RUTA_ANTERIOR, null);
          }
        } catch {
          // formato dañado: se ignora
        }
      }
    }
  } else {
    try {
      crudo = await AsyncStorage.getItem(claveRuta(usuarioId));
    } catch {
      crudo = null;
    }
  }
  if (!crudo) return null;
  try {
    return JSON.parse(crudo) as DriverRoute;
  } catch {
    return null;
  }
}

/**
 * Cerrar sesión o sesión vencida: se borra el token. La ruta habitual NO se borra:
 * es configuración del conductor y debe seguir ahí cuando vuelva a entrar.
 */
export function borrarSesion() {
  escribir(CLAVE_TOKEN, null);
}
