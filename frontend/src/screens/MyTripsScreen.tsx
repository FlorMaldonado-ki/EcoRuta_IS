import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Header } from '../components/Header';
import { formatDay, formatTime } from '../utils/format';
import { THEME } from '../constants/theme';
import {
  getMyTrips,
  cancelReservation,
  cancelTripByDriver,
  errorMessage,
  isWaitlisted,
  canEditTrip,
  canFinishTrip,
  type MyTrips,
} from '../services/tripService';
import type { TripDTO, UserDTO } from '../types/api';
import { useNotifications } from '../hooks/useNotifications';
import { useFinishTrip } from '../hooks/useFinishTrip';
import { useStartTrip } from '../hooks/useStartTrip';
import { canStartTrip } from '../services/trackingService';
import { TripImpactBadge } from '../components/TripImpactBadge';
import { DriverAvatar } from '../components/DriverAvatar';
import { confirmAction } from '../utils/notify';

interface MyTripsScreenProps {
  currentUser: UserDTO;
  /** Pestaña de estado con la que abre (desde Seguridad > Reportar: "Completados"). */
  initialStatusFilter?: 'active' | 'finished';
  /** Sin onBack (pestaña Viajes de la barra inferior) no se muestra "Volver". */
  onBack?: () => void;
  onSelectTripDetail: (trip: TripDTO) => void;
  onGoToRequests: () => void;
  onGoToPublishTrip: () => void;
  onEditTrip: (trip: TripDTO) => void;
  /** RF-31 · abrir el seguimiento en vivo de un viaje en curso */
  onOpenLive?: (trip: TripDTO) => void;
}

type RoleMode = 'passenger' | 'driver';
type StatusFilter = 'active' | 'finished' | 'cancelled';

export const MyTripsScreen: React.FC<MyTripsScreenProps> = ({
  currentUser,
  initialStatusFilter,
  onBack,
  onSelectTripDetail,
  onGoToRequests,
  onGoToPublishTrip,
  onEditTrip,
  onOpenLive,
}) => {
  const [roleMode, setRoleMode] = useState<RoleMode>('passenger');
  // Teléfonos angostos (iPhone SE, Android de 320–359 pt): textos y columnas más compactos.
  const narrow = useWindowDimensions().width < 360;
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialStatusFilter ?? 'active');

  const [driverTrips, setDriverTrips] = useState<MyTrips['asDriver']>([]);
  const [passengerTrips, setPassengerTrips] = useState<MyTrips['asPassenger']>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const { showAlert } = useNotifications();
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' | 'warning' } | null>(null);

  // Confirmación de cancelación; avisa si faltan menos de 20 min para la salida.
  const [cancelReservationTarget, setCancelReservationTarget] = useState<{
    reservationId: string;
    trip: TripDTO;
    isLate: boolean;
  } | null>(null);

  const [cancelTripTarget, setCancelTripTarget] = useState<TripDTO | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const { asDriver, asPassenger } = await getMyTrips(currentUser);
      setDriverTrips(asDriver);
      setPassengerTrips(asPassenger);
    } catch (err) {
      setFeedback({ text: errorMessage(err), type: 'error' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser.id]);

  // Al finalizar se muestra el resumen del CO₂ y se recarga la lista.
  const { requestFinish, finishingId } = useFinishTrip(currentUser, () => { loadData(); });
  // RF-31: al iniciar, se abre directo la pantalla «Viaje en curso».
  const { requestStart, startingId } = useStartTrip((t) => { loadData(); onOpenLive?.(t); });

  /** Con pasajeros aceptados no se edita; se sugiere cancelar y publicar de nuevo. */
  const handleEdit = (trip: TripDTO) => {
    if (canEditTrip(trip)) {
      onEditTrip(trip);
      return;
    }
    confirmAction(
      'No se puede editar',
      'Este viaje ya tiene pasajeros aceptados. Si necesitas cambiar la hora o el punto, cancélalo (se avisará a los pasajeros) y publica uno nuevo.',
      'Cancelar viaje',
      () => setCancelTripTarget(trip),
    );
  };

  const filteredPassengerList = useMemo(() => {
    return passengerTrips.filter((item) => {
      const resStatus = item.reservation.status;
      const isCancelled =
        resStatus === 'cancelada' || resStatus === 'rechazada' || item.trip.status === 'cancelled';
      if (statusFilter === 'active') return item.bucket !== 'history' && !isCancelled;
      if (statusFilter === 'finished') return item.bucket === 'history' && !isCancelled;
      return isCancelled;
    });
  }, [passengerTrips, statusFilter]);

  const filteredDriverList = useMemo(() => {
    return driverTrips
      .filter(({ trip, bucket }) => {
        const isCancelled = trip.status === 'cancelled';
        // Un viaje cuya hora ya pasó pero no se ha finalizado sigue "activo": falta finalizarlo.
        const pendingFinish = trip.status === 'published' || trip.status === 'in_progress';
        if (statusFilter === 'active') return (bucket !== 'history' || pendingFinish) && !isCancelled;
        if (statusFilter === 'finished') return trip.status === 'finished';
        return isCancelled;
      })
      .map(({ trip }) => trip);
  }, [driverTrips, statusFilter]);

  // La cancelación cuenta como tardía solo si la reserva ya estaba aceptada.
  const handlePromptCancelReservation = (reservationId: string, trip: TripDTO, wasAccepted: boolean) => {
    const minutesToDeparture = (new Date(trip.departureAt).getTime() - Date.now()) / 60_000;
    setCancelReservationTarget({ reservationId, trip, isLate: wasAccepted && minutesToDeparture < 20 });
  };

  const handleConfirmCancelReservation = async () => {
    if (!cancelReservationTarget) return;
    const { reservationId } = cancelReservationTarget;

    setActionLoadingId(reservationId);
    setFeedback(null);
    setCancelReservationTarget(null);
    try {
      const res = await cancelReservation(reservationId);
      setFeedback({ text: res.message, type: res.lateCancellation ? 'warning' : 'success' });
      showAlert({
        tone: 'critical',
        title: res.lateCancellation ? 'Cancelación tardía registrada' : 'Reservación cancelada',
        message: `${res.message} El conductor ya fue notificado.`,
      });
      await loadData();
    } catch (err) {
      setFeedback({ text: errorMessage(err), type: 'error' });
      showAlert({ tone: 'warning', title: 'No se pudo cancelar', message: errorMessage(err) });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleConfirmCancelTrip = async () => {
    if (!cancelTripTarget) return;
    const tripId = cancelTripTarget.id;

    setActionLoadingId(tripId);
    setFeedback(null);
    setCancelTripTarget(null);
    try {
      const res = await cancelTripByDriver(tripId);
      setFeedback({ text: res.message, type: 'success' });
      showAlert({ tone: 'critical', title: 'Viaje cancelado', message: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ text: errorMessage(err), type: 'error' });
      showAlert({ tone: 'warning', title: 'No se pudo cancelar el viaje', message: errorMessage(err) });
    } finally {
      setActionLoadingId(null);
    }
  };

  const formatDateTime = (isoDate: string) => {
    const d = new Date(isoDate);
    const time = formatTime(d);
    const date = formatDay(d);
    return { time, date };
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Header subtitle="Mis viajes" compact />

      <View style={styles.body}>
        {onBack && (
          <TouchableOpacity style={styles.backBtn} onPress={onBack} activeOpacity={0.8}>
            <MaterialCommunityIcons name="arrow-left" size={20} color={THEME.colors.primary} />
            <Text style={styles.backBtnText}>Volver</Text>
          </TouchableOpacity>
        )}

        {feedback && (
          <View
            style={[
              styles.feedbackBox,
              feedback.type === 'success'
                ? styles.feedbackSuccess
                : feedback.type === 'warning'
                ? styles.feedbackWarning
                : styles.feedbackError,
            ]}
          >
            <MaterialCommunityIcons
              name={
                feedback.type === 'success'
                  ? 'check-circle'
                  : feedback.type === 'warning'
                  ? 'alert'
                  : 'alert-circle'
              }
              size={18}
              color={
                feedback.type === 'success'
                  ? THEME.colors.success
                  : feedback.type === 'warning'
                  ? THEME.colors.warning
                  : THEME.colors.error
              }
            />
            <Text
              style={[
                styles.feedbackText,
                {
                  color:
                    feedback.type === 'success'
                      ? THEME.colors.success
                      : feedback.type === 'warning'
                      ? THEME.colors.warning
                      : THEME.colors.error,
                },
              ]}
            >
              {feedback.text}
            </Text>
          </View>
        )}

        {/* Selector de Rol Principal */}
        <View style={styles.roleTabsContainer}>
          <TouchableOpacity
            style={[styles.roleTab, roleMode === 'passenger' && styles.roleTabActive]}
            onPress={() => setRoleMode('passenger')}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons
              name="account-search"
              size={18}
              color={roleMode === 'passenger' ? THEME.colors.primary : THEME.colors.textMuted}
            />
            <Text
              style={[
                styles.roleTabText,
                roleMode === 'passenger' && styles.roleTabTextActive,
              ]}
            >
              Como pasajero
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.roleTab, roleMode === 'driver' && styles.roleTabActive]}
            onPress={() => setRoleMode('driver')}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons
              name="steering"
              size={18}
              color={roleMode === 'driver' ? THEME.colors.primary : THEME.colors.textMuted}
            />
            <Text
              style={[
                styles.roleTabText,
                roleMode === 'driver' && styles.roleTabTextActive,
              ]}
            >
              Como conductor
            </Text>
          </TouchableOpacity>
        </View>

        {/* Sub-Filtros de Estado */}
        <View style={styles.statusFiltersRow}>
          <TouchableOpacity
            style={[
              styles.statusChip,
              statusFilter === 'active' && styles.statusChipActive,
            ]}
            onPress={() => setStatusFilter('active')}
          >
            <Text
              style={[
                styles.statusChipText,
                statusFilter === 'active' && styles.statusChipTextActive,
              ]}
            >
              Próximos
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.statusChip,
              statusFilter === 'finished' && styles.statusChipActive,
            ]}
            onPress={() => setStatusFilter('finished')}
          >
            <Text
              style={[
                styles.statusChipText,
                statusFilter === 'finished' && styles.statusChipTextActive,
              ]}
            >
              Completados
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.statusChip,
              statusFilter === 'cancelled' && styles.statusChipActive,
            ]}
            onPress={() => setStatusFilter('cancelled')}
          >
            <Text
              style={[
                styles.statusChipText,
                statusFilter === 'cancelled' && styles.statusChipTextActive,
              ]}
            >
              Cancelados
            </Text>
          </TouchableOpacity>
        </View>

        {isLoading && (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={THEME.colors.primary} />
          </View>
        )}

        {/* ── Vista como pasajero ── */}
        {!isLoading && roleMode === 'passenger' && (
          <View>
            {filteredPassengerList.length === 0 ? (
              <View style={styles.emptyCard}>
                <MaterialCommunityIcons
                  name="ticket-outline"
                  size={46}
                  color={THEME.colors.textMuted}
                />
                <Text style={styles.emptyTitle}>Sin reservaciones</Text>
                <Text style={styles.emptySubtitle}>
                  {statusFilter === 'active'
                    ? 'No tienes viajes próximos reservados. ¡Explora los viajes disponibles!'
                    : 'No hay viajes registrados en este filtro.'}
                </Text>
              </View>
            ) : (
              filteredPassengerList.map(({ trip, reservation }) => {
                const { time, date } = formatDateTime(trip.departureAt);
                const isAccepted = reservation.status === 'aceptada';
                const isPending = reservation.status === 'pendiente' || reservation.status === 'solicitada';
                const waiting = isWaitlisted(reservation.status, trip);
                const isActing = actionLoadingId === reservation.id;

                return (
                  <View key={reservation.id} style={styles.tripCard}>
                    <View style={styles.tripCardHeader}>
                      <DriverAvatar fullName={trip.driver.fullName} photoUrl={trip.driver.photoUrl} size={42} />
                      <View style={styles.driverCol}>
                        <Text style={styles.driverName} numberOfLines={2}>{trip.driver.fullName}</Text>
                        <Text style={styles.driverCar} numberOfLines={2}>
                          {trip.vehicle.brand} {trip.vehicle.model} · {trip.vehicle.color}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.badgePill,
                          isAccepted
                            ? { backgroundColor: THEME.colors.successBg }
                            : isPending
                            ? { backgroundColor: THEME.colors.warningBg }
                            : { backgroundColor: THEME.colors.surfaceAlt },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgePillText,
                            isAccepted
                              ? { color: THEME.colors.success }
                              : isPending
                              ? { color: THEME.colors.warning }
                              : { color: THEME.colors.textMuted },
                          ]}
                        >
                          {isAccepted
                            ? 'Confirmado'
                            : waiting
                            ? 'En espera · lleno'
                            : isPending
                            ? 'Pendiente'
                            : reservation.status === 'rechazada'
                            ? 'Rechazado'
                            : 'Cancelado'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.platesContainer}>
                      {isAccepted ? (
                        <View style={styles.platesConfirmedRow}>
                          <MaterialCommunityIcons name="car-info" size={16} color={THEME.colors.primary} />
                          <Text style={styles.platesConfirmedText}>
                            Placas autorizadas: <Text style={styles.platesCode}>{trip.vehicle.plates}</Text>
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.platesProtectedRow}>
                          <MaterialCommunityIcons name="lock-outline" size={14} color={THEME.colors.textMuted} />
                          <Text style={styles.platesProtectedText}>
                            Placas protegidas · Visibles al ser aceptado
                          </Text>
                        </View>
                      )}
                    </View>

                    {/* Dónde se une */}
                    {reservation.joinPoint && (isAccepted || isPending) ? (
                      <View style={styles.joinRow}>
                        <MaterialCommunityIcons name="map-marker-account" size={15} color={THEME.colors.primary} />
                        <Text style={styles.joinRowText} numberOfLines={1}>
                          Te unes en: {reservation.joinPoint.name}
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.tripRouteBox}>
                      <View style={styles.routeItemRow}>
                        <View style={[styles.miniDot, { backgroundColor: THEME.colors.success }]} />
                        <Text style={styles.routeItemText} numberOfLines={1}>
                          {trip.origin.text}
                        </Text>
                      </View>
                      <View style={styles.routeItemRow}>
                        <View style={[styles.miniDot, { backgroundColor: THEME.colors.primary }]} />
                        <Text style={styles.routeItemText} numberOfLines={1}>
                          {trip.destination.text}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.timeRow}>
                      <View style={styles.timeTag}>
                        <MaterialCommunityIcons name="clock-outline" size={14} color={THEME.colors.primary} />
                        <Text style={styles.timeTagText}>{time}</Text>
                      </View>
                      <View style={styles.timeTag}>
                        <MaterialCommunityIcons name="calendar" size={14} color={THEME.colors.primary} />
                        <Text style={styles.timeTagText}>{date}</Text>
                      </View>
                    </View>

                    {trip.status === 'finished' && trip.impact && isAccepted ? (
                      <TripImpactBadge impact={trip.impact} asPassenger compact />
                    ) : null}

                    {trip.status === 'in_progress' && isAccepted && onOpenLive ? (
                      <TouchableOpacity
                        style={styles.liveBtn}
                        onPress={() => onOpenLive(trip)}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel="Seguir el viaje en vivo"
                      >
                        <View style={styles.liveDot} />
                        <Text style={styles.liveBtnText}>Seguir en vivo</Text>
                        <MaterialCommunityIcons name="map-marker-path" size={18} color="#fff" />
                      </TouchableOpacity>
                    ) : null}

                    {/* Botones de acción del pasajero */}
                    <View style={styles.tripCardActions}>
                      <TouchableOpacity
                        style={styles.detailBtn}
                        onPress={() => onSelectTripDetail(trip)}
                        activeOpacity={0.8}
                      >
                        <MaterialCommunityIcons name="map-search-outline" size={16} color={THEME.colors.textInverse} />
                        <Text style={styles.detailBtnText}>Ver detalle</Text>
                      </TouchableOpacity>

                      {(isAccepted || isPending) && trip.status === 'published' && (
                        <TouchableOpacity
                          style={styles.cancelSeatBtn}
                          onPress={() => handlePromptCancelReservation(reservation.id, trip, isAccepted)}
                          disabled={isActing}
                          activeOpacity={0.8}
                        >
                          <MaterialCommunityIcons name="close-circle-outline" size={16} color={THEME.colors.error} />
                          <Text style={styles.cancelSeatBtnText}>Cancelar lugar</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* ── Vista como conductor ── */}
        {!isLoading && roleMode === 'driver' && (
          <View>
            {/* Acceso directo a solicitudes y registrar */}
            <View style={styles.driverShortcutsRow}>
              <TouchableOpacity
                style={styles.shortcutBtn}
                onPress={onGoToRequests}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="account-clock" size={20} color={THEME.colors.primary} />
                <Text style={styles.shortcutBtnText} numberOfLines={1}>
                  {narrow ? 'Solicitudes' : 'Solicitudes recibidas'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.shortcutBtn, { backgroundColor: THEME.colors.primary }]}
                onPress={onGoToPublishTrip}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons name="plus-circle-outline" size={20} color={THEME.colors.textInverse} />
                <Text style={[styles.shortcutBtnText, { color: THEME.colors.textInverse }]} numberOfLines={1}>
                  Publicar viaje
                </Text>
              </TouchableOpacity>
            </View>

            {filteredDriverList.length === 0 ? (
              <View style={styles.emptyCard}>
                <MaterialCommunityIcons
                  name="car-off"
                  size={46}
                  color={THEME.colors.textMuted}
                />
                <Text style={styles.emptyTitle}>Sin viajes publicados</Text>
                <Text style={styles.emptySubtitle}>
                  {statusFilter === 'active'
                    ? 'No tienes viajes activos programados. ¡Crea uno nuevo para compartir tu trayecto!'
                    : 'No hay viajes en esta sección.'}
                </Text>
              </View>
            ) : (
              filteredDriverList.map((trip) => {
                const { time, date } = formatDateTime(trip.departureAt);
                const isActing = actionLoadingId === trip.id;
                const isFinishing = finishingId === trip.id;
                const isUpcoming = trip.status === 'published' && new Date(trip.departureAt).getTime() > Date.now();
                const readyToFinish = canFinishTrip(trip);
                const pending = trip.pendingRequests ?? 0;
                const accepted = trip.acceptedPassengers ?? 0;

                return (
                  <TouchableOpacity
                    key={trip.id}
                    style={styles.tripCard}
                    onPress={() => onSelectTripDetail(trip)}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={`Viaje ${trip.direction === 'to_campus' ? 'hacia el campus' : 'desde el campus'} del ${date} a las ${time}`}
                    accessibilityHint="Abre el detalle del viaje"
                  >
                    <View style={styles.tripCardHeader}>
                      <View style={styles.driverCol}>
                        <Text style={styles.driverName}>
                          {trip.direction === 'to_campus' ? 'Hacia el campus' : 'Desde el campus'}
                        </Text>
                        <Text style={styles.driverCar}>
                          {trip.seatsAvailable} de {trip.seatsTotal} lugares libres
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.badgePill,
                          readyToFinish
                            ? { backgroundColor: THEME.colors.warningBg }
                            : trip.status === 'published'
                            ? { backgroundColor: THEME.colors.successBg }
                            : trip.status === 'finished'
                            ? { backgroundColor: THEME.colors.surfaceAlt }
                            : { backgroundColor: THEME.colors.errorBg },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgePillText,
                            readyToFinish
                              ? { color: THEME.colors.warning }
                              : trip.status === 'published'
                              ? { color: THEME.colors.success }
                              : trip.status === 'finished'
                              ? { color: THEME.colors.textMuted }
                              : { color: THEME.colors.error },
                          ]}
                        >
                          {readyToFinish
                            ? 'Por finalizar'
                            : trip.status === 'published'
                            ? 'Publicado'
                            : trip.status === 'finished'
                            ? 'Completado'
                            : 'Cancelado'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.tripRouteBox}>
                      <View style={styles.routeItemRow}>
                        <View style={[styles.miniDot, { backgroundColor: THEME.colors.success }]} />
                        <Text style={styles.routeItemText} numberOfLines={1}>
                          {trip.origin.text}
                        </Text>
                      </View>
                      <View style={styles.routeItemRow}>
                        <View style={[styles.miniDot, { backgroundColor: THEME.colors.primary }]} />
                        <Text style={styles.routeItemText} numberOfLines={1}>
                          {trip.destination.text}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.timeRow}>
                      <View style={styles.timeTag}>
                        <MaterialCommunityIcons name="clock-outline" size={14} color={THEME.colors.primary} />
                        <Text style={styles.timeTagText}>{time}</Text>
                      </View>
                      <View style={styles.timeTag}>
                        <MaterialCommunityIcons name="calendar" size={14} color={THEME.colors.primary} />
                        <Text style={styles.timeTagText}>{date}</Text>
                      </View>
                      {/* Si hay botón "Revisar solicitud", la etiqueta lo repetiría. */}
                      {!(isUpcoming && pending > 0) && (
                        <View style={styles.timeTag}>
                          <MaterialCommunityIcons name="account-clock" size={14} color={THEME.colors.accentDark} />
                          <Text style={styles.timeTagText}>
                            {pending} {pending === 1 ? 'solicitud' : 'solicitudes'}
                          </Text>
                        </View>
                      )}
                      <View style={styles.timeTag}>
                        <MaterialCommunityIcons name="account-check" size={14} color={THEME.colors.success} />
                        <Text style={styles.timeTagText}>
                          {accepted} {accepted === 1 ? 'aceptado' : 'aceptados'}
                        </Text>
                      </View>
                    </View>

                    {trip.status === 'finished' ? (
                      trip.impact ? (
                        <TripImpactBadge impact={trip.impact} compact />
                      ) : (
                        <Text style={styles.noImpactText}>Sin pasajeros aceptados: no se registró CO₂ ahorrado.</Text>
                      )
                    ) : null}

                    {/* Viaje finalizado: el detalle lleva a calificar, reportar y ver el perfil de tus pasajeros */}
                    {trip.status === 'finished' ? (
                      <View style={styles.tripCardActions}>
                        <TouchableOpacity
                          style={styles.secondaryBtn}
                          onPress={() => onSelectTripDetail(trip)}
                          activeOpacity={0.8}
                          accessibilityRole="button"
                        >
                          <MaterialCommunityIcons name="account-group-outline" size={16} color={THEME.colors.primary} />
                          <Text style={styles.secondaryBtnText}>Calificar y ver pasajeros</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}

                    {/* RF-31 · Iniciar / volver al viaje en curso */}
                    {canStartTrip(trip) && onOpenLive ? (
                      <TouchableOpacity
                        style={styles.liveBtn}
                        onPress={() => requestStart(trip)}
                        disabled={startingId === trip.id}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel="Iniciar viaje"
                      >
                        {startingId === trip.id ? <ActivityIndicator size="small" color="#fff" /> : (
                          <MaterialCommunityIcons name="steering" size={20} color="#fff" />
                        )}
                        <Text style={styles.liveBtnText}>Iniciar viaje</Text>
                      </TouchableOpacity>
                    ) : null}
                    {trip.status === 'in_progress' && onOpenLive ? (
                      <TouchableOpacity
                        style={styles.liveBtn}
                        onPress={() => onOpenLive(trip)}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel="Abrir el viaje en curso"
                      >
                        <View style={styles.liveDot} />
                        <Text style={styles.liveBtnText}>Viaje en curso · Abrir mapa</Text>
                        <MaterialCommunityIcons name="map-marker-path" size={18} color="#fff" />
                      </TouchableOpacity>
                    ) : null}

                    {/* Acciones de Conductor: con solicitudes, revisarlas es lo principal; editar es secundario
                        y cancelar queda como texto (pide confirmación). El detalle se abre tocando la tarjeta. */}
                    {isUpcoming && pending > 0 && (
                      <TouchableOpacity
                        style={[styles.detailBtn, styles.requestsBtn]}
                        onPress={onGoToRequests}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel={`Revisar ${pending} ${pending === 1 ? 'solicitud' : 'solicitudes'}`}
                      >
                        <MaterialCommunityIcons name="account-multiple-check-outline" size={18} color={THEME.colors.textInverse} />
                        <Text style={styles.detailBtnText}>
                          Revisar {pending === 1 ? 'solicitud' : `${pending} solicitudes`}
                        </Text>
                      </TouchableOpacity>
                    )}
                    {isUpcoming && (
                      <View style={styles.tripCardActions}>
                        <TouchableOpacity
                          style={[styles.secondaryBtn, styles.secondaryBtnWide]}
                          onPress={() => handleEdit(trip)}
                          disabled={isActing}
                          activeOpacity={0.8}
                          accessibilityRole="button"
                          accessibilityLabel="Editar viaje"
                        >
                          <MaterialCommunityIcons name="pencil-outline" size={16} color={THEME.colors.primary} />
                          <Text style={styles.secondaryBtnText}>Editar</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.cancelSeatBtn}
                          onPress={() => setCancelTripTarget(trip)}
                          disabled={isActing}
                          activeOpacity={0.8}
                          accessibilityRole="button"
                          accessibilityLabel="Cancelar viaje"
                        >
                          {isActing ? (
                            <ActivityIndicator size="small" color={THEME.colors.error} />
                          ) : (
                            <MaterialCommunityIcons name="close-circle-outline" size={16} color={THEME.colors.error} />
                          )}
                          <Text style={styles.cancelSeatBtnText}>Cancelar</Text>
                        </TouchableOpacity>
                      </View>
                    )}

                    {/* Finalizar solo aparece cuando ya se puede; antes, una pista de cuándo. */}
                    {readyToFinish ? (
                      <View style={styles.finishRow}>
                        <TouchableOpacity
                          style={styles.finishBtn}
                          onPress={() => requestFinish(trip)}
                          disabled={isFinishing}
                          activeOpacity={0.8}
                          accessibilityRole="button"
                          accessibilityLabel="Finalizar viaje"
                        >
                          {isFinishing ? (
                            <ActivityIndicator size="small" color={THEME.colors.textInverse} />
                          ) : (
                            <MaterialCommunityIcons name="flag-checkered" size={16} color={THEME.colors.textInverse} />
                          )}
                          <Text style={styles.finishBtnText}>Finalizar viaje</Text>
                        </TouchableOpacity>
                      </View>
                    ) : isUpcoming ? (
                      <Text style={styles.finishHint}>
                        Podrás finalizarlo {date === 'Hoy' ? 'hoy' : date === 'Mañana' ? 'mañana' : `el ${date}`} a partir de las {time}
                      </Text>
                    ) : null}
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        )}
      </View>

      <Modal visible={!!cancelReservationTarget} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.warningIconCircle}>
              <MaterialCommunityIcons name="alert-outline" size={36} color={THEME.colors.warning} />
            </View>

            <Text style={styles.modalTitle}>¿Cancelar reservación?</Text>

            {cancelReservationTarget?.isLate ? (
              <View style={styles.lateNoticeBox}>
                <MaterialCommunityIcons name="clock-alert" size={18} color={THEME.colors.error} />
                <Text style={styles.lateNoticeText}>
                  <Text style={{ fontWeight: '700' }}>Cancelación tardía:</Text> Faltan menos de 20 minutos para la salida programada del viaje. Esta cancelación se registrará como aviso tardío.
                </Text>
              </View>
            ) : (
              <Text style={styles.modalMessage}>
                ¿Estás seguro de que deseas cancelar tu lugar? Tu asiento se liberará de inmediato para otro compañero de la comunidad.
              </Text>
            )}

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setCancelReservationTarget(null)}
              >
                <Text style={styles.modalCancelBtnText}>Conservar lugar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalConfirmBtn}
                onPress={handleConfirmCancelReservation}
              >
                <Text style={styles.modalConfirmBtnText}>Sí, cancelar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!cancelTripTarget} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.errorIconCircle}>
              <MaterialCommunityIcons name="car-off" size={36} color={THEME.colors.error} />
            </View>

            <Text style={styles.modalTitle}>¿Cancelar viaje publicado?</Text>
            <Text style={styles.modalMessage}>
              Al cancelar este viaje se cancelarán las solicitudes y lugares de todos los pasajeros inscritos, y el viaje dejará de aparecer en la búsqueda.
            </Text>

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setCancelTripTarget(null)}
              >
                <Text style={styles.modalCancelBtnText}>No cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalConfirmBtn, { backgroundColor: THEME.colors.error }]}
                onPress={handleConfirmCancelTrip}
              >
                <Text style={styles.modalConfirmBtnText}>Cancelar viaje</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  liveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: THEME.colors.primary, borderRadius: THEME.borderRadius.lg,
    paddingVertical: 12, marginTop: 12, borderWidth: 2, borderColor: THEME.colors.accent,
  },
  liveBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  liveDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#86EFAC' },
  container: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
  content: {
    paddingBottom: 40,
  },
  joinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  joinRowText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  loadingBox: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  body: {
    padding: 16,
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 14,
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  feedbackBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: THEME.borderRadius.md,
    padding: 12,
    gap: 8,
    marginBottom: 14,
    borderWidth: 1,
  },
  feedbackSuccess: {
    backgroundColor: THEME.colors.successBg,
    borderColor: THEME.colors.successBorder,
  },
  feedbackWarning: {
    backgroundColor: THEME.colors.warningBg,
    borderColor: THEME.colors.warningBorder,
  },
  feedbackError: {
    backgroundColor: THEME.colors.errorBg,
    borderColor: THEME.colors.errorBorder,
  },
  feedbackText: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  roleTabsContainer: {
    flexDirection: 'row',
    backgroundColor: THEME.colors.surface,
    padding: 4,
    borderRadius: THEME.borderRadius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    marginBottom: 14,
    gap: 6,
  },
  roleTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: THEME.borderRadius.md,
    gap: 6,
  },
  roleTabActive: {
    backgroundColor: THEME.colors.primarySoft,
  },
  roleTabText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.colors.textSecondary,
  },
  roleTabTextActive: {
    color: THEME.colors.primary,
  },
  statusFiltersRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 16,
  },
  statusChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: THEME.borderRadius.sm,
    backgroundColor: THEME.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    alignItems: 'center',
  },
  statusChipActive: {
    borderColor: THEME.colors.primary,
    backgroundColor: THEME.colors.primary,
  },
  statusChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.colors.textSecondary,
  },
  statusChipTextActive: {
    color: THEME.colors.textInverse,
  },
  driverShortcutsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  shortcutBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.colors.surface,
    borderWidth: 1.5,
    borderColor: THEME.colors.primary,
    borderRadius: THEME.borderRadius.md,
    paddingVertical: 10,
    gap: 6,
    ...THEME.shadows.card,
  },
  shortcutBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  emptyCard: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.borderRadius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    padding: 36,
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
    ...THEME.shadows.card,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
  },
  emptySubtitle: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 320,
  },
  tripCard: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.borderRadius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    padding: 16,
    marginBottom: 14,
    ...THEME.shadows.card,
  },
  tripCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  driverCol: {
    flex: 1,
  },
  driverName: {
    fontSize: 15,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
  },
  driverCar: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    marginTop: 2,
  },
  badgePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: THEME.borderRadius.full,
  },
  badgePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  platesContainer: {
    marginBottom: 10,
  },
  platesConfirmedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.colors.surfaceAlt,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: THEME.borderRadius.sm,
    gap: 6,
    alignSelf: 'flex-start',
  },
  platesConfirmedText: {
    fontSize: 11,
    color: THEME.colors.textPrimary,
  },
  platesCode: {
    fontWeight: '700',
    letterSpacing: 1,
    color: THEME.colors.primary,
  },
  platesProtectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.colors.surfaceAlt,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: THEME.borderRadius.sm,
    gap: 6,
    alignSelf: 'flex-start',
  },
  platesProtectedText: {
    fontSize: 10,
    color: THEME.colors.textSecondary,
    fontStyle: 'italic',
  },
  tripRouteBox: {
    backgroundColor: THEME.colors.surfaceAlt,
    padding: 10,
    borderRadius: THEME.borderRadius.sm,
    gap: 6,
    marginBottom: 10,
  },
  routeItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  miniDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  routeItemText: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    fontWeight: '600',
    flex: 1,
  },
  timeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  timeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: THEME.borderRadius.sm,
  },
  timeTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  tripCardActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.border,
    paddingTop: 12,
  },
  // "Ver detalle" es la acción principal; cancelar queda como acción secundaria de texto
  // (pide confirmación), para que no pese lo mismo que la principal.
  detailBtn: {
    flex: 1,
    minWidth: 150,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: THEME.borderRadius.md,
    backgroundColor: THEME.colors.primary,
    gap: 6,
  },
  detailBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.colors.textInverse,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: THEME.borderRadius.md,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    backgroundColor: THEME.colors.surface,
    gap: 6,
  },
  // Editar no ocupa toda la fila: deja junto a él la acción de texto "Cancelar".
  secondaryBtnWide: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
    paddingHorizontal: 20,
  },
  requestsBtn: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
    marginBottom: 10,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: THEME.colors.primary,
  },
  finishHint: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    marginTop: 8,
  },
  cancelSeatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 12,
    gap: 6,
  },
  cancelSeatBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: THEME.colors.error,
  },
  finishRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  finishBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: THEME.borderRadius.md,
    backgroundColor: THEME.colors.success,
    gap: 6,
  },
  finishBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.textInverse,
  },
  noImpactText: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    marginTop: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.borderRadius.xl,
    padding: 24,
    maxWidth: 420,
    width: '100%',
    alignItems: 'center',
    ...THEME.shadows.hover,
  },
  warningIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: THEME.colors.warningBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  errorIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: THEME.colors.errorBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
    textAlign: 'center',
    marginBottom: 8,
  },
  modalMessage: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
  },
  lateNoticeBox: {
    flexDirection: 'row',
    backgroundColor: THEME.colors.errorBg,
    borderRadius: THEME.borderRadius.md,
    borderWidth: 1,
    borderColor: THEME.colors.errorBorder,
    padding: 12,
    gap: 8,
    marginBottom: 18,
  },
  lateNoticeText: {
    fontSize: 12,
    color: THEME.colors.error,
    flex: 1,
    lineHeight: 16,
  },
  modalActionsRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  modalCancelBtn: {
    flex: 1,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: THEME.borderRadius.md,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  modalCancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.colors.textSecondary,
  },
  modalConfirmBtn: {
    flex: 1,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: THEME.borderRadius.md,
    backgroundColor: THEME.colors.error,
  },
  modalConfirmBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.colors.textInverse,
  },
});
