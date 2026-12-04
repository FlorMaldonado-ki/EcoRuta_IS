/**
 * RF-31 · «Viaje en curso» — seguimiento en tiempo real estilo Uber.
 *
 * Una sola pantalla para los dos papeles:
 *  - Conductor: comparte su GPS cada ~3 s mientras la pantalla está abierta
 *    (se mantiene encendida), ve la siguiente parada y finaliza el viaje.
 *    Los administradores pueden activar «Simular recorrido» para la demo.
 *  - Pasajero: ve el marcador del Pony acercarse, el tiempo estimado, la etapa
 *    del viaje y recibe avisos con vibración («a 1 minuto», «llegó»).
 *
 * Fase 1: solo con la app abierta (Expo Go y web). Sin segundo plano ni push.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Linking,
  Platform,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { THEME } from '../constants/theme';
import { LiveTripMap } from '../components/LiveTripMap';
import { DriverAvatar } from '../components/DriverAvatar';
import { PassengerSafetyActions } from '../components/live/PassengerSafetyActions';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFinishTrip } from '../hooks/useFinishTrip';
import { useNotifications } from '../hooks/useNotifications';
import { ApiError } from '../services/apiClient';
import { canFinishTrip, errorMessage, getTripById } from '../services/tripService';
import {
  getTracking,
  sendLocation,
  setSimulation,
  STAGES,
  type LocationReading,
  type TrackingDTO,
  type TrackingManeuver,
} from '../services/trackingService';
import { confirmAction } from '../utils/notify';
import { formatKm, formatTime } from '../utils/format';
import type { TripDTO, UserDTO } from '../types/api';

interface LiveTripScreenProps {
  trip: TripDTO;
  currentUser: UserDTO;
  onBack: () => void;
  /** Después de finalizar (conductor) o al cerrar un viaje que ya terminó. */
  onFinished?: () => void;
  /** Pasajero sin contacto de emergencia: lleva a registrarlo y vuelve al viaje. */
  onAddEmergencyContact?: () => void;
}

type GpsState = 'starting' | 'sharing' | 'denied' | 'disabled' | 'error';
type Ended = null | 'finished' | 'cancelled';

/**
 * Abre la parada en Google Maps. Avisa antes: fuera de EcoRuta el teléfono deja de
 * mandar la ubicación (no hay segundo plano todavía) y los pasajeros dejan de verte.
 */
function openDirections(lat: number, lng: number) {
  const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
  confirmAction(
    'Abrir en Google Maps',
    'Mientras estés fuera de EcoRuta, tus pasajeros no verán tu ubicación. Las indicaciones paso a paso ya aparecen arriba del mapa.',
    'Abrir de todos modos',
    () => void Linking.openURL(url).catch(() => {}),
  );
}

/** Ícono de la flecha según la maniobra de OSRM. */
function maneuverIcon(m: TrackingManeuver): keyof typeof MaterialCommunityIcons.glyphMap {
  if (m.type === 'arrive') return 'flag-checkered';
  if (m.type === 'waypoint') return 'map-marker-account';
  if (m.type.includes('roundabout') || m.type.includes('rotary')) return m.modifier?.includes('left') ? 'rotate-left' : 'rotate-right';
  if (m.type === 'merge') return 'call-merge';
  if (m.type === 'fork') return 'call-split';
  switch (m.modifier) {
    case 'uturn': return 'arrow-u-left-top';
    case 'sharp right': return 'arrow-right-bottom';
    case 'sharp left': return 'arrow-left-bottom';
    case 'right': return 'arrow-right-top';
    case 'left': return 'arrow-left-top';
    case 'slight right': return 'arrow-top-right';
    case 'slight left': return 'arrow-top-left';
    default: return 'arrow-up';
  }
}

/** 180 → "180 m"; 1250 → "1.3 km". */
const maneuverDistance = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);

const POLL_MS = 3000;
const SEND_MIN_MS = 2500;
const HEARTBEAT_MS = 6000;
const NO_SIGNAL_S = 30;

/** Punto pulsante (se usa en «En vivo» y en el banner del conductor). */
function usePulse() {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, { toValue: 1, duration: 800, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(value, { toValue: 0, duration: 800, easing: Easing.in(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [value]);
  return value;
}

const LiveDot: React.FC<{ color: string; size?: number }> = ({ color, size = 8 }) => {
  const pulse = usePulse();
  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }),
        transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] }) }],
      }}
    />
  );
};

/** Distancias cortas en metros (como Uber): «350 m», «1.2 km». */
const dist = (km: number) => (km < 1 ? `${Math.max(0, Math.round((km * 1000) / 10) * 10)} m` : formatKm(km));

const AWAKE_TAG = 'ecoruta-viaje-en-curso';

/**
 * Pantalla siempre encendida mientras se sigue el viaje. Se usan las funciones
 * (no el hook) para ignorar los navegadores sin «wake lock»: ahí no pasa nada.
 */
function useScreenAwake() {
  useEffect(() => {
    activateKeepAwakeAsync(AWAKE_TAG).catch(() => {});
    return () => {
      Promise.resolve()
        .then(() => deactivateKeepAwake(AWAKE_TAG))
        .catch(() => {});
    };
  }, []);
}

export const LiveTripScreen: React.FC<LiveTripScreenProps> = ({ trip: initialTrip, currentUser, onBack, onFinished, onAddEmergencyContact }) => {
  const insets = useSafeAreaInsets();
  useScreenAwake();
  const isDriver = initialTrip.isMine ?? initialTrip.driver.id === currentUser.id;
  const isAdmin = currentUser.role === 'admin';
  const { showAlert } = useNotifications();

  const [trip, setTrip] = useState<TripDTO>(initialTrip);
  const [tracking, setTracking] = useState<TrackingDTO | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [ended, setEnded] = useState<Ended>(null);
  const [gps, setGps] = useState<GpsState>('starting');
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [simBusy, setSimBusy] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());

  const lastReading = useRef<LocationReading | null>(null);
  const lastSentAt = useRef(0);
  const alerted = useRef({ oneMin: false, atPickup: false, arrived: false });

  const { requestFinish, finishingId } = useFinishTrip(currentUser, () => onFinished?.());
  // Reloj de 30 s: habilita "Finalizar viaje" al llegar la hora de salida sin recargar.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  // Datos frescos del viaje: la salida registrada cambia al iniciar y el pasajero aceptado ve las placas.
  useEffect(() => {
    let vivo = true;
    getTripById(initialTrip.id, currentUser).then((t) => { if (vivo) setTrip(t); }).catch(() => {});
    return () => { vivo = false; };
  }, [initialTrip.id, currentUser]);

  /** Un 409 dice que el viaje ya no está en curso: se muestra la pantalla de cierre. */
  const handleError = useCallback((err: unknown) => {
    if (err instanceof ApiError) {
      if (err.code === 'VIAJE_YA_FINALIZADO') { setEnded('finished'); return; }
      if (err.code === 'VIAJE_CANCELADO') { setEnded('cancelled'); return; }
      if (err.code === 'VIAJE_NO_EN_CURSO' || err.status === 403 || err.status === 404) {
        setLoadError(err.message);
        return;
      }
    }
    setOffline(true);
  }, []);

  // ── Consulta del seguimiento cada 3 s ─────────────────────────────────────
  useEffect(() => {
    if (ended) return undefined;
    let vivo = true;
    const tick = async () => {
      try {
        const t = await getTracking(initialTrip.id);
        if (!vivo) return;
        setTracking(t);
        setOffline(false);
        setLoadError(null);
      } catch (err) {
        if (vivo) handleError(err);
      }
      if (vivo) setNow(Date.now());
    };
    tick();
    const id = setInterval(tick, POLL_MS);
    return () => { vivo = false; clearInterval(id); };
  }, [initialTrip.id, ended, handleError]);

  // ── Conductor: GPS del teléfono → API ─────────────────────────────────────
  const push = useCallback(async (reading: LocationReading) => {
    lastSentAt.current = Date.now();
    try {
      const r = await sendLocation(initialTrip.id, reading);
      setTracking(r.tracking);
      setOffline(false);
    } catch (err) {
      handleError(err);
    }
  }, [initialTrip.id, handleError]);

  useEffect(() => {
    if (!isDriver || ended) return undefined;
    let sub: Location.LocationSubscription | null = null;
    let cancelado = false;

    (async () => {
      try {
        const permiso = await Location.requestForegroundPermissionsAsync();
        if (cancelado) return;
        if (!permiso.granted) {
          setGps('denied');
          setGpsMessage(permiso.canAskAgain
            ? 'Permite el acceso a tu ubicación para que tus pasajeros te vean en el mapa.'
            : 'El permiso de ubicación está bloqueado. Actívalo en Ajustes › EcoRuta › Ubicación.');
          return;
        }
        const activa = await Location.hasServicesEnabledAsync().catch(() => true);
        if (cancelado) return;
        if (!activa) {
          setGps('disabled');
          setGpsMessage('La ubicación del teléfono está apagada. Actívala para compartir tu recorrido.');
          return;
        }
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 3000, distanceInterval: 0 },
          (loc) => {
            const reading: LocationReading = {
              lat: loc.coords.latitude,
              lng: loc.coords.longitude,
              heading: loc.coords.heading !== null && loc.coords.heading >= 0 ? loc.coords.heading : null,
              speed: loc.coords.speed !== null && loc.coords.speed >= 0 ? loc.coords.speed : null,
              accuracy: loc.coords.accuracy ?? null,
            };
            lastReading.current = reading;
            setGps('sharing');
            setGpsMessage(null);
            if (Date.now() - lastSentAt.current >= SEND_MIN_MS) push(reading);
          },
          () => {
            setGps('error');
            setGpsMessage('No se pudo leer tu ubicación. Revisa que el GPS esté encendido.');
          },
        );
        if (cancelado) sub.remove();
      } catch {
        if (!cancelado) {
          setGps('error');
          setGpsMessage('No se pudo iniciar el GPS. Intenta salir y volver a entrar a esta pantalla.');
        }
      }
    })();

    // Latido: aunque el coche esté detenido (semáforo), la posición se reenvía para no parecer «sin señal».
    const latido = setInterval(() => {
      if (lastReading.current && Date.now() - lastSentAt.current >= HEARTBEAT_MS) push(lastReading.current);
    }, 2000);

    return () => {
      cancelado = true;
      clearInterval(latido);
      sub?.remove();
    };
  }, [isDriver, ended, push]);

  // ── Pasajero: avisos con vibración ────────────────────────────────────────
  const passenger = tracking?.passenger;
  useEffect(() => {
    if (isDriver || !passenger || !tracking?.driverPosition) return;
    const plates = trip.vehicle.plates ? ` · Placas ${trip.vehicle.plates}` : '';
    if (passenger.driverAtPickup && !alerted.current.atPickup) {
      alerted.current.atPickup = true;
      alerted.current.oneMin = true;
      Vibration.vibrate(Platform.OS === 'android' ? [0, 350, 150, 350] : 400);
      showAlert({ tone: 'success', title: 'Tu conductor llegó', message: `Te espera en ${passenger.pickup?.name ?? 'tu punto'}${plates}.`, icon: 'map-marker-check' });
    } else if (passenger.stage === 'arriving' && passenger.etaMin <= 1 && !alerted.current.oneMin) {
      alerted.current.oneMin = true;
      Vibration.vibrate(400);
      showAlert({ tone: 'live', title: 'Tu conductor está a 1 minuto', message: `Ve a ${passenger.pickup?.name ?? 'tu punto de encuentro'}${plates}.`, icon: 'car-clock' });
    } else if (passenger.stage === 'arrived' && !alerted.current.arrived) {
      alerted.current.arrived = true;
      Vibration.vibrate(300);
      showAlert({ tone: 'success', title: '¡Llegaste!', message: 'Gracias por viajar con EcoRuta.', icon: 'flag-checkered' });
    }
  }, [isDriver, passenger, tracking?.driverPosition, trip.vehicle.plates, showAlert]);

  // ── Modo presentación (admin) ─────────────────────────────────────────────
  const toggleSimulation = async (active: boolean) => {
    setSimBusy(true);
    try {
      setTracking(await setSimulation(initialTrip.id, active));
    } catch (err) {
      showAlert({ tone: 'warning', title: 'No se pudo cambiar el modo presentación', message: errorMessage(err) });
    } finally {
      setSimBusy(false);
    }
  };

  // ── Estados derivados ─────────────────────────────────────────────────────
  const pos = tracking?.driverPosition ?? null;
  const secondsAgo = pos ? pos.secondsAgo : null;
  const waitingFirst = !pos && now - openedAt > NO_SIGNAL_S * 1000;
  const noSignal = (secondsAgo !== null && secondsAgo > NO_SIGNAL_S) || waitingFirst;
  const simulating = !!tracking?.simulation;
  // Espacio aproximado que tapa el panel (para encuadrar el mapa). El panel mide lo que su contenido.
  const sheetHeight = (isDriver ? (isAdmin ? 260 : 220) : 300) + insets.bottom;

  // ── Pantallas de cierre / error ───────────────────────────────────────────
  if (ended) {
    const finished = ended === 'finished';
    return (
      <View style={styles.endWrap}>
        <View style={styles.endCard}>
          <View style={[styles.endIcon, { backgroundColor: finished ? THEME.colors.successBg : THEME.colors.errorBg }]}>
            <MaterialCommunityIcons name={finished ? 'flag-checkered' : 'close-circle-outline'} size={40} color={finished ? THEME.colors.success : THEME.colors.error} />
          </View>
          <Text style={styles.endTitle}>{finished ? (isDriver ? 'Viaje finalizado' : '¡Llegaste!') : 'Viaje cancelado'}</Text>
          <Text style={styles.endText}>
            {finished
              ? isDriver ? 'Gracias por compartir tu trayecto con la comunidad.' : 'El conductor finalizó el viaje. No olvides calificarlo.'
              : 'Este viaje fue cancelado.'}
          </Text>
          <TouchableOpacity style={[styles.primaryBtn, styles.endBtn]} onPress={onFinished ?? onBack} accessibilityRole="button">
            <Text style={styles.primaryBtnText}>Volver a Mis viajes</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const stageIdx = passenger ? STAGES.findIndex((s) => s.key === passenger.stage) : 0;
  const passengerTitle = (() => {
    if (!passenger) return 'Conectando…';
    if (!pos) return 'Esperando al conductor';
    if (passenger.stage === 'arrived') return '¡Llegaste!';
    if (passenger.driverAtPickup) return 'Tu conductor llegó';
    if (passenger.stage === 'on_trip') return passenger.etaMin > 0 ? `Llegas en ${passenger.etaMin} min` : 'Llegando…';
    return passenger.etaMin > 0 ? `Llega en ${passenger.etaMin} min` : 'Llegando…';
  })();
  const stageLabel = passenger ? STAGES[Math.max(0, stageIdx)].label : '';
  // Segunda línea: dónde te recoge o dónde te deja (antes iba pegado con "·" y no se entendía qué era).
  const stagePlace = passenger
    ? (passenger.stage === 'arriving' || passenger.stage === 'on_the_way') && passenger.pickup
      ? `Te recoge en ${passenger.pickup.name}`
      : passenger.stage === 'on_trip' && passenger.dropoff ? `Te deja en ${passenger.dropoff.name}` : null
    : null;

  return (
    <View style={styles.screen}>
      {/* Barra superior */}
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn} accessibilityRole="button" accessibilityLabel="Regresar">
          <MaterialCommunityIcons name="arrow-left" size={22} color={THEME.colors.textInverse} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>{isDriver ? 'Viaje en curso' : 'Tu viaje en curso'}</Text>
        <View style={styles.livePill}>
          <LiveDot color="#3A2A00" size={7} />
          <Text style={styles.livePillText}>En vivo</Text>
        </View>
      </View>

      {/* Mapa */}
      <View style={styles.mapWrap}>
        <LiveTripMap tracking={tracking} bottomInset={sheetHeight - 10} topInset={isDriver ? 96 : 0} />

        {/* Indicaciones paso a paso: arriba del mapa, como en una app de navegación. */}
        {isDriver && tracking?.nextManeuver ? (
          <View
            style={[styles.maneuver, { top: 10 + (gps !== 'sharing' || simulating ? 44 : 0) }]}
            accessibilityRole="text"
            accessibilityLiveRegion="polite"
            accessibilityLabel={`En ${maneuverDistance(tracking.nextManeuver.distanceM)}, ${tracking.nextManeuver.text}`}
          >
            <MaterialCommunityIcons name={maneuverIcon(tracking.nextManeuver)} size={34} color={THEME.colors.textInverse} />
            <View style={{ flex: 1 }}>
              <Text style={styles.maneuverDist}>{maneuverDistance(tracking.nextManeuver.distanceM)}</Text>
              <Text style={styles.maneuverText} numberOfLines={2}>{tracking.nextManeuver.text}</Text>
            </View>
          </View>
        ) : null}

        {/* "En vivo" ya está en la píldora; la barra solo aparece si hay algo que atender o en la demo. */}
        {isDriver && (gps !== 'sharing' || simulating) ? (
          <View style={[styles.driverBanner, gps === 'sharing' || simulating ? styles.bannerOk : gps === 'starting' ? styles.bannerWait : styles.bannerWarn]}>
            {gps === 'sharing' || simulating ? <LiveDot color="#BBF7D0" /> : (
              <MaterialCommunityIcons name={gps === 'starting' ? 'crosshairs-gps' : 'alert-circle-outline'} size={16} color="#fff" />
            )}
            <Text style={styles.driverBannerText} numberOfLines={2}>
              {simulating
                ? 'Modo presentación: recorrido simulado'
                : gps === 'sharing'
                  ? 'Compartiendo ubicación en vivo'
                  : gps === 'starting'
                    ? 'Activando tu ubicación…'
                    : gpsMessage}
            </Text>
          </View>
        ) : null}

        {!isDriver && (noSignal || offline) ? (
          <View style={styles.signalChip}>
            <MaterialCommunityIcons name="signal-off" size={14} color={THEME.colors.warning} />
            <Text style={styles.signalText}>
              {offline ? 'Reconectando…' : pos ? `Sin señal del conductor desde hace ${secondsAgo} s` : 'Esperando la ubicación del conductor'}
            </Text>
          </View>
        ) : null}

        {loadError ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{loadError}</Text>
          </View>
        ) : null}
      </View>

      {/* Tarjeta inferior */}
      <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
        {!tracking && !loadError ? (
          <ActivityIndicator color={THEME.colors.primary} style={{ marginTop: 24 }} accessibilityLabel="Cargando el seguimiento" />
        ) : isDriver ? (
          <>
            {tracking?.nextStop ? (
              <View style={styles.nextStop}>
                <View style={styles.nextStopIcon}>
                  <MaterialCommunityIcons
                    name={tracking.nextStop.kind === 'pickup' ? 'account-arrow-up' : 'flag-checkered'}
                    size={22}
                    color={THEME.colors.primary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.nextStopLabel}>
                    {tracking.nextStop.kind === 'pickup' ? 'Siguiente parada' : 'Destino'} · {tracking.nextStop.etaMin > 0 ? `${tracking.nextStop.etaMin} min` : 'llegando'} · {dist(tracking.nextStop.distanceKm)}
                  </Text>
                  <Text style={styles.nextStopName} numberOfLines={3}>{tracking.nextStop.name}</Text>
                  {tracking.nextStop.passengers.length ? (
                    <Text style={styles.nextStopSub} numberOfLines={1}>Sube: {tracking.nextStop.passengers.join(', ')}</Text>
                  ) : null}
                </View>
                <TouchableOpacity
                  style={styles.navBtn}
                  onPress={() => openDirections(tracking.nextStop!.lat, tracking.nextStop!.lng)}
                  accessibilityRole="button"
                  accessibilityLabel={`Abrir ${tracking.nextStop.name} en Google Maps`}
                >
                  <MaterialCommunityIcons name="google-maps" size={20} color={THEME.colors.primary} />
                  <Text style={styles.navBtnText}>Abrir en{'\n'}Maps</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <View style={styles.progressRow}>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${Math.round((tracking?.progress.fraction ?? 0) * 100)}%` }]} />
              </View>
              <Text style={styles.progressText}>{dist(tracking?.progress.remainingKm ?? 0)} restantes</Text>
            </View>


            {/* Antes de la hora de salida el botón se ve deshabilitado y dice desde cuándo,
                en lugar de dejar tocarlo y mostrar un aviso. */}
            {canFinishTrip(trip, nowTick) ? (
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => requestFinish(trip)}
                disabled={finishingId === trip.id}
                accessibilityRole="button"
              >
                {finishingId === trip.id ? <ActivityIndicator size="small" color="#fff" /> : (
                  <MaterialCommunityIcons name="flag-checkered" size={18} color="#fff" />
                )}
                <Text style={styles.primaryBtnText}>Finalizar viaje</Text>
              </TouchableOpacity>
            ) : (
              <View style={[styles.primaryBtn, styles.primaryBtnDisabled]} accessibilityRole="text">
                <MaterialCommunityIcons name="clock-outline" size={18} color={THEME.colors.textSecondary} />
                <Text style={styles.primaryBtnDisabledText}>Podrás finalizar a las {formatTime(trip.departureAt)}</Text>
              </View>
            )}
            {isAdmin ? (
              <View style={styles.simRow}>
                <MaterialCommunityIcons name="presentation-play" size={16} color={THEME.colors.textSecondary} />
                <Text style={styles.simLabel}>Simular recorrido (admin)</Text>
                {simBusy ? <ActivityIndicator size="small" color={THEME.colors.accent} /> : null}
                <Switch
                  value={simulating}
                  onValueChange={toggleSimulation}
                  disabled={simBusy}
                  trackColor={{ true: THEME.colors.accent, false: THEME.colors.borderSubtle }}
                  thumbColor="#fff"
                  accessibilityLabel="Simular recorrido"
                />
              </View>
            ) : null}
          </>
        ) : (
          <>
            <View style={styles.etaRow}>
              <Text style={styles.etaText}>{passengerTitle}</Text>
              {passenger && pos && passenger.stage !== 'arrived' && !passenger.driverAtPickup ? (
                <Text style={styles.etaKm}>{dist(passenger.distanceKm)}</Text>
              ) : null}
            </View>
            <View style={styles.stages}>
              {STAGES.map((s, i) => (
                <View key={s.key} style={[styles.stageSeg, i <= stageIdx && pos ? styles.stageOn : null]} />
              ))}
            </View>
            <Text style={styles.stageLabel} numberOfLines={2}>{pos ? stageLabel : 'El viaje ya inició; en cuanto llegue su ubicación lo verás en el mapa.'}</Text>
            {pos && stagePlace ? <Text style={styles.stagePlace} numberOfLines={2}>{stagePlace}</Text> : null}

            <View style={styles.driverRow}>
              <DriverAvatar fullName={trip.driver.fullName} photoUrl={trip.driver.photoUrl} size={46} />
              <View style={{ flex: 1 }}>
                <Text style={styles.driverName} numberOfLines={1}>
                  {trip.driver.fullName}
                  {trip.driver.ratingAverage ? <Text style={styles.rating}>  ★ {Number(trip.driver.ratingAverage).toFixed(1)}</Text> : null}
                </Text>
                <Text style={styles.vehicle} numberOfLines={1}>
                  {[trip.vehicle.brand, trip.vehicle.model].filter(Boolean).join(' ')}{trip.vehicle.color ? ` · ${trip.vehicle.color}` : ''}
                </Text>
              </View>
              {trip.vehicle.plates ? (
                <View style={styles.plates}><Text style={styles.platesText}>{trip.vehicle.plates}</Text></View>
              ) : null}
            </View>

            <PassengerSafetyActions
              trip={trip}
              etaMin={tracking?.progress.etaMin ?? null}
              onAddContact={() => onAddEmergencyContact?.()}
            />
          </>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: THEME.colors.background },
  topBar: {
    backgroundColor: THEME.colors.primary,
    paddingTop: Platform.OS === 'web' ? 14 : 12,
    paddingBottom: 12,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 2,
  },
  backBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, color: THEME.colors.textInverse, fontSize: 17, fontWeight: '700' },
  livePill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: THEME.colors.accent,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: THEME.borderRadius.pill,
  },
  livePillText: { color: '#3A2A00', fontWeight: '700', fontSize: 12 },
  mapWrap: { flex: 1 },
  driverBanner: {
    position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center',
    gap: 8, paddingVertical: 9, paddingHorizontal: 14,
  },
  bannerOk: { backgroundColor: '#15803D' },
  bannerWait: { backgroundColor: '#475569' },
  bannerWarn: { backgroundColor: THEME.colors.warning },
  driverBannerText: { color: '#fff', fontWeight: '600', fontSize: 13, flex: 1 },
  signalChip: {
    position: 'absolute', top: 12, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: THEME.colors.warningBg, borderColor: THEME.colors.warningBorder, borderWidth: 1,
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: THEME.borderRadius.pill,
  },
  signalText: { color: THEME.colors.warning, fontWeight: '600', fontSize: 12 },
  errorBox: {
    position: 'absolute', top: 60, left: 16, right: 16, backgroundColor: THEME.colors.errorBg,
    borderColor: THEME.colors.errorBorder, borderWidth: 1, borderRadius: THEME.borderRadius.md, padding: 12,
  },
  errorText: { color: THEME.colors.error, fontSize: 13, textAlign: 'center' },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: THEME.colors.surface,
    borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingTop: 18,
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 14, shadowOffset: { width: 0, height: -4 }, elevation: 12,
  },
  etaRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  etaText: { fontSize: 24, fontWeight: '800', color: THEME.colors.textPrimary },
  etaKm: { fontSize: 14, color: THEME.colors.textSecondary, fontWeight: '600' },
  stages: { flexDirection: 'row', gap: 5, marginTop: 12, marginBottom: 6 },
  stageSeg: { flex: 1, height: 5, borderRadius: 3, backgroundColor: THEME.colors.border },
  stageOn: { backgroundColor: THEME.colors.primary },
  stageLabel: { color: THEME.colors.primary, fontSize: 14, fontWeight: '700' },
  stagePlace: { color: THEME.colors.textSecondary, fontSize: 14, marginTop: 2, lineHeight: 19 },
  driverRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: THEME.colors.border, paddingTop: 14, marginTop: 14 },
  driverName: { fontSize: 15, fontWeight: '700', color: THEME.colors.textPrimary },
  rating: { color: THEME.colors.accent, fontWeight: '700' },
  vehicle: { fontSize: 13, color: THEME.colors.textSecondary, marginTop: 2 },
  plates: { borderWidth: 1.5, borderColor: THEME.colors.primary, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 4 },
  platesText: { color: THEME.colors.primary, fontWeight: '800', fontSize: 12, letterSpacing: 0.5 },
  nextStop: { flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 12 },
  nextStopIcon: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: THEME.colors.primarySoft, alignItems: 'center', justifyContent: 'center',
  },
  nextStopLabel: { fontSize: 12, color: THEME.colors.textSecondary, fontWeight: '600' },
  nextStopName: { fontSize: 17, fontWeight: '800', color: THEME.colors.textPrimary, marginTop: 1 },
  nextStopSub: { fontSize: 13, color: THEME.colors.primary, fontWeight: '600', marginTop: 2 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  progressTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: THEME.colors.border, overflow: 'hidden' },
  progressFill: { height: 6, backgroundColor: THEME.colors.primary, borderRadius: 3 },
  progressText: { fontSize: 12, color: THEME.colors.textSecondary, fontWeight: '600' },
  // Herramienta de demo para administradores: debajo de "Finalizar viaje" y sin color de marca.
  simRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingHorizontal: 4 },
  simLabel: { flex: 1, fontSize: 13, color: THEME.colors.textSecondary },
  navBtn: {
    alignItems: 'center', justifyContent: 'center', gap: 2, minWidth: 64, minHeight: 52, paddingHorizontal: 8,
    borderRadius: THEME.borderRadius.md, borderWidth: 1, borderColor: THEME.colors.primary,
  },
  navBtnText: { fontSize: 12, fontWeight: '700', color: THEME.colors.primary, textAlign: 'center' },
  maneuver: {
    position: 'absolute', left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: THEME.colors.primary, borderRadius: THEME.borderRadius.lg, paddingVertical: 12, paddingHorizontal: 14,
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
  maneuverDist: { color: THEME.colors.accentLight, fontSize: 20, fontWeight: '700' },
  maneuverText: { color: THEME.colors.textInverse, fontSize: 15, fontWeight: '600', lineHeight: 20 },
  primaryBtn: {
    backgroundColor: THEME.colors.primary, borderRadius: THEME.borderRadius.lg, paddingVertical: 14,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  primaryBtnDisabled: { backgroundColor: THEME.colors.surfaceAlt, borderWidth: 1, borderColor: THEME.colors.border },
  primaryBtnDisabledText: { color: THEME.colors.textSecondary, fontSize: 15, fontWeight: '600' },
  primaryBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  endBtn: { alignSelf: 'stretch' },
  endWrap: { flex: 1, backgroundColor: THEME.colors.background, alignItems: 'center', justifyContent: 'center', padding: 24 },
  endCard: {
    width: '100%', maxWidth: 420, backgroundColor: THEME.colors.surface, borderRadius: 20, padding: 24, alignItems: 'center', gap: 12,
    borderWidth: 1, borderColor: THEME.colors.border,
  },
  endIcon: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  endTitle: { fontSize: 22, fontWeight: '800', color: THEME.colors.textPrimary },
  endText: { fontSize: 14, color: THEME.colors.textSecondary, textAlign: 'center', marginBottom: 8 },
});
