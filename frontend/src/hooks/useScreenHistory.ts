/**
 * Botón "atrás" del sistema para la navegación interna de la app.
 *
 * La app cambia de pantalla con estado (no con rutas), así que el navegador no sabía
 * que había pantallas: en web, el botón atrás del celular salía de la app y cerraba la
 * pestaña. Este hook lleva una pila de las pantallas visitadas y:
 *  - Web: agrega una entrada al historial del navegador por pantalla; "atrás" y
 *    "adelante" del navegador mueven la app por esa pila.
 *  - Android: el botón atrás físico regresa a la pantalla anterior; en la primera
 *    deja que el sistema haga lo de siempre (salir).
 * Cuando el "Volver" de la propia app lleva a la pantalla anterior, se retrocede en el
 * historial en lugar de agregar otra entrada, para que no se acumulen.
 */
import { useEffect, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';

type Ref<T> = { current: T };

/** Solo marca "viene del historial" si de verdad cambia la pantalla (si no, el efecto no corre). */
function irDesdeHistorial<S>(pantalla: S, current: Ref<S>, fromHistory: Ref<boolean>, goTo: Ref<(s: S) => void>) {
  if (pantalla === current.current) return;
  fromHistory.current = true;
  goTo.current(pantalla);
}

export function useScreenHistory<S extends string>(activeScreen: S, goTo: (screen: S) => void) {
  const stack = useRef<S[]>([activeScreen]);
  const index = useRef(0);
  // La pantalla cambió por el historial (no hay que registrarla otra vez).
  const fromHistory = useRef(false);
  // Llamamos history.back() nosotros: ignorar el popstate que provoca.
  const ignoreNextPop = useRef(false);
  const goToRef = useRef(goTo);
  const current = useRef(activeScreen);
  useEffect(() => {
    goToRef.current = goTo;
    current.current = activeScreen;
  });

  const isWeb = Platform.OS === 'web' && typeof window !== 'undefined' && !!window.history;

  // Entrada inicial del historial.
  useEffect(() => {
    if (isWeb) window.history.replaceState({ ecoIdx: 0 }, '');
  }, [isWeb]);

  // Cada cambio de pantalla hecho por la app.
  useEffect(() => {
    if (fromHistory.current) {
      fromHistory.current = false;
      return;
    }
    const i = index.current;
    if (stack.current[i] === activeScreen) return;
    if (i > 0 && stack.current[i - 1] === activeScreen) {
      // "Volver" de la app a la pantalla anterior: retroceder en lugar de apilar.
      index.current = i - 1;
      if (isWeb) {
        ignoreNextPop.current = true;
        window.history.back();
      }
      return;
    }
    stack.current = [...stack.current.slice(0, i + 1), activeScreen];
    index.current = i + 1;
    if (isWeb) window.history.pushState({ ecoIdx: index.current }, '');
  }, [activeScreen, isWeb]);

  // Web: atrás / adelante del navegador.
  useEffect(() => {
    if (!isWeb) return;
    const onPop = (e: PopStateEvent) => {
      if (ignoreNextPop.current) {
        ignoreNextPop.current = false;
        return;
      }
      const destino = typeof e.state?.ecoIdx === 'number' ? e.state.ecoIdx : 0;
      const pantalla = stack.current[Math.min(destino, stack.current.length - 1)];
      index.current = Math.min(destino, stack.current.length - 1);
      if (pantalla) irDesdeHistorial(pantalla, current, fromHistory, goToRef);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [isWeb]);

  // Android: botón atrás físico.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (index.current === 0) return false; // primera pantalla: el sistema decide (salir)
      index.current -= 1;
      irDesdeHistorial(stack.current[index.current], current, fromHistory, goToRef);
      return true;
    });
    return () => sub.remove();
  }, []);
}
