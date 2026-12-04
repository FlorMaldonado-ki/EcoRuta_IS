import React, { useState, useEffect, useMemo } from 'react';
import {
  Linking,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Header } from '../components/Header';
import { DriverAvatar } from '../components/DriverAvatar';
import { formatDay, formatTime } from '../utils/format';
import { THEME } from '../constants/theme';
import {
  getDriverReservations,
  acceptReservationRequest,
  rejectReservationRequest,
  errorMessage,
  isWaitlisted,
} from '../services/tripService';
import type { ReservationDTO, UserDTO } from '../types/api';
import { useNotifications } from '../hooks/useNotifications';
import { ReportUserModal } from '../components/trust/ReportUserModal';

interface DriverRequestsScreenProps {
  currentUser: UserDTO;
  onBack: () => void;
}

type TabFilter = 'pendiente' | 'aceptada' | 'rechazada';

// Tres pestañas que sí caben en pantallas de 320 px ("Todas" se quitó).
const TABS: { key: TabFilter; label: string }[] = [
  { key: 'pendiente', label: 'Pendientes' },
  { key: 'aceptada', label: 'Aceptadas' },
  { key: 'rechazada', label: 'Rechazadas' },
];

/** "hace 5 min", "hace 3 h", "ayer", "3 dic". */
function hace(fecha: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(fecha).getTime()) / 60_000));
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  if (h < 48) return 'ayer';
  return new Date(fecha).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace('.', '');
}

export const DriverRequestsScreen: React.FC<DriverRequestsScreenProps> = ({
  currentUser,
  onBack,
}) => {
  const [activeTab, setActiveTab] = useState<TabFilter>('pendiente');
  const [reservations, setReservations] = useState<ReservationDTO[]>([]);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const { showAlert, summary } = useNotifications();
  const [feedbackMessage, setFeedbackMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  // Solicitud cuyo pasajero se está reportando (RF-28)
  const [reportTarget, setReportTarget] = useState<ReservationDTO | null>(null);

  const loadRequests = async () => {
    setIsLoading(true);
    try {
      setReservations(await getDriverReservations(currentUser));
    } catch (err) {
      setFeedbackMessage({ text: errorMessage(err), type: 'error' });
    } finally {
      setIsLoading(false);
    }
  };

  // Recarga al entrar y cada vez que cambia el número de solicitudes pendientes (llegó una nueva).
  useEffect(() => {
    loadRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser.id, summary.pendingRequests]);

  const filteredReservations = useMemo(() => {
    if (activeTab === 'pendiente') {
      return reservations.filter((r) => r.status === 'pendiente' || r.status === 'solicitada');
    }
    return reservations.filter((r) => r.status === activeTab);
  }, [reservations, activeTab]);

  // Agrupadas por viaje (el más próximo primero), para saber de qué viaje es cada solicitud.
  const groups = useMemo(() => {
    const map = new Map<string, { trip: ReservationDTO['trip']; items: ReservationDTO[] }>();
    for (const r of filteredReservations) {
      const g = map.get(r.tripId) ?? { trip: r.trip, items: [] };
      g.items.push(r);
      map.set(r.tripId, g);
    }
    return [...map.entries()]
      .map(([tripId, g]) => ({ tripId, ...g }))
      .sort((a, b) => new Date(a.trip?.departureAt ?? 0).getTime() - new Date(b.trip?.departureAt ?? 0).getTime());
  }, [filteredReservations]);

  const pendingCount = useMemo(() => {
    return reservations.filter((r) => r.status === 'pendiente' || r.status === 'solicitada').length;
  }, [reservations]);

  const respond = async (reservationId: string, action: 'accept' | 'reject') => {
    const passenger = reservations.find((r) => r.id === reservationId)?.passengerName ?? 'El pasajero';
    setActionLoadingId(reservationId);
    setFeedbackMessage(null);
    try {
      if (action === 'accept') {
        await acceptReservationRequest(reservationId);
        setFeedbackMessage({ text: 'Solicitud aceptada y lugar asignado.', type: 'success' });
        showAlert({ tone: 'success', title: 'Pasajero aceptado', message: `${passenger} ya tiene su lugar y fue notificado.` });
      } else {
        await rejectReservationRequest(reservationId);
        setFeedbackMessage({ text: 'Solicitud rechazada.', type: 'success' });
        showAlert({ tone: 'warning', title: 'Solicitud rechazada', message: `Avisamos a ${passenger} para que busque otro viaje.` });
      }
      await loadRequests();
    } catch (err) {
      setFeedbackMessage({ text: errorMessage(err), type: 'error' });
      showAlert({ tone: 'warning', title: 'No se pudo responder la solicitud', message: errorMessage(err) });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleAccept = (reservationId: string) => respond(reservationId, 'accept');
  const handleReject = (reservationId: string) => respond(reservationId, 'reject');

  const getStatusBadge = (status: ReservationDTO['status']) => {
    switch (status) {
      case 'solicitada':
      case 'pendiente':
        return {
          label: 'Pendiente',
          bg: THEME.colors.warningBg,
          color: THEME.colors.warning,
          icon: 'clock-outline',
        };
      case 'aceptada':
        return {
          label: 'Aceptada',
          bg: THEME.colors.successBg,
          color: THEME.colors.success,
          icon: 'check-circle-outline',
        };
      case 'rechazada':
        return {
          label: 'Rechazada',
          bg: THEME.colors.errorBg,
          color: THEME.colors.error,
          icon: 'close-circle-outline',
        };
      case 'cancelada':
      default:
        return {
          label: 'Cancelada',
          bg: THEME.colors.surfaceAlt,
          color: THEME.colors.textMuted,
          icon: 'cancel',
        };
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Header compact subtitle="Solicitudes" />
      <View style={styles.navBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack} activeOpacity={0.8} accessibilityRole="button">
          <MaterialCommunityIcons name="arrow-left" size={20} color={THEME.colors.primary} />
          <Text style={styles.backBtnText}>Volver</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.body}>

        {feedbackMessage && (
          <View
            style={[
              styles.feedbackBox,
              feedbackMessage.type === 'success' ? styles.feedbackSuccess : styles.feedbackError,
            ]}
          >
            <MaterialCommunityIcons
              name={feedbackMessage.type === 'success' ? 'check-circle' : 'alert-circle'}
              size={18}
              color={feedbackMessage.type === 'success' ? THEME.colors.success : THEME.colors.error}
            />
            <Text
              style={[
                styles.feedbackText,
                feedbackMessage.type === 'success'
                  ? { color: THEME.colors.success }
                  : { color: THEME.colors.error },
              ]}
            >
              {feedbackMessage.text}
            </Text>
          </View>
        )}

        <View style={[styles.tabsScroll, styles.tabsContainer]} accessibilityRole="tablist">
          {TABS.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tab, active && styles.tabActive]}
                onPress={() => setActiveTab(tab.key)}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]} numberOfLines={1}>
                  {tab.label}
                </Text>
                {tab.key === 'pendiente' && pendingCount > 0 && (
                  <View style={styles.tabBadge}>
                    <Text style={styles.tabBadgeText}>{pendingCount}</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {isLoading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={THEME.colors.primary} />
          </View>
        ) : filteredReservations.length === 0 ? (
          <View style={styles.emptyCard}>
            <MaterialCommunityIcons
              name="inbox-outline"
              size={48}
              color={THEME.colors.textMuted}
            />
            <Text style={styles.emptyTitle}>No hay solicitudes</Text>
            <Text style={styles.emptySubtitle}>
              {activeTab === 'pendiente'
                ? 'No tienes solicitudes pendientes por responder en este momento.'
                : `No hay solicitudes ${TABS.find((t) => t.key === activeTab)?.label.toLowerCase()}.`}
            </Text>
          </View>
        ) : (
          groups.map((g) => (
          <View key={g.tripId} style={styles.group}>
            {g.trip ? (
              <View style={styles.groupHeader}>
                <Text style={styles.groupWhen}>
                  {formatDay(g.trip.departureAt)} · {formatTime(g.trip.departureAt)}
                </Text>
                <Text style={styles.groupRoute} numberOfLines={2}>
                  {g.trip.origin.text} → {g.trip.destination.text}
                </Text>
                <Text style={[styles.groupSeats, g.trip.seatsAvailable <= 0 && styles.groupSeatsFull]}>
                  {g.trip.seatsAvailable <= 0
                    ? 'Viaje lleno'
                    : `${g.trip.seatsAvailable} de ${g.trip.seatsTotal} ${g.trip.seatsTotal === 1 ? 'lugar libre' : 'lugares libres'}`}
                </Text>
              </View>
            ) : null}
          {g.items.map((res) => {
            const waiting = res.trip ? isWaitlisted(res.status, res.trip) : false;
            const badge = waiting
              ? { label: 'En espera', bg: THEME.colors.warningBg, color: THEME.colors.warning, icon: 'account-clock' }
              : getStatusBadge(res.status);
            const isActing = actionLoadingId === res.id;
            const jp = res.joinPoint;
            const isPending = res.status === 'pendiente' || res.status === 'solicitada';

            return (
              <View key={res.id} style={styles.requestCard}>
                <View style={styles.cardTopRow}>
                  <View style={styles.passengerRow}>
                    <DriverAvatar fullName={res.passengerName} photoUrl={res.passengerPhoto ?? null} size={44} />
                    <View style={styles.passengerDetails}>
                      <Text style={styles.passengerName} numberOfLines={2}>{res.passengerName}</Text>
                      <Text style={styles.passengerAffiliation} numberOfLines={1}>
                        {res.passengerAffiliation || 'TecNM Campus Morelia'}
                      </Text>
                      <Text style={styles.requestedAgo}>Solicitó {hace(res.requestedAt || res.createdAt)}</Text>
                    </View>
                  </View>

                  {/* En la pestaña Pendientes la etiqueta "Pendiente" sobra; se deja "En espera". */}
                  {isPending && !waiting ? null : (
                  <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                    <MaterialCommunityIcons
                      name={badge.icon as any}
                      size={14}
                      color={badge.color}
                    />
                    <Text style={[styles.statusBadgeText, { color: badge.color }]} numberOfLines={1}>
                      {badge.label}
                    </Text>
                  </View>
                  )}
                </View>

                {jp ? (
                  <View style={[styles.joinBox, jp.type === 'proposed' && styles.joinBoxProposed]}>
                    <MaterialCommunityIcons
                      name={jp.type === 'driver' ? 'map-marker-check' : 'map-marker-star'}
                      size={20}
                      color={jp.type === 'driver' ? THEME.colors.primary : THEME.colors.accentDark}
                    />
                    <View style={styles.joinBody}>
                      <Text style={styles.joinLabel}>
                        {jp.type === 'driver' ? 'Se une en tu punto de encuentro' : 'Propone otro punto de la ruta'}
                      </Text>
                      <Text style={styles.joinName} numberOfLines={2}>{jp.name}</Text>
                      {jp.note ? <Text style={styles.joinNote} numberOfLines={3}>“{jp.note}”</Text> : null}
                      {jp.type === 'proposed' && (
                        <TouchableOpacity
                          onPress={() => Linking.openURL(`https://www.openstreetmap.org/?mlat=${jp.lat}&mlon=${jp.lng}#map=18/${jp.lat}/${jp.lng}`)}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.joinMapLink}>Ver punto en el mapa ›</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ) : null}

                {waiting && (
                  <View style={styles.metaRow}>
                    <MaterialCommunityIcons name="information-outline" size={16} color={THEME.colors.warning} />
                    <Text style={[styles.metaText, { color: THEME.colors.warning }]}>
                      Viaje lleno: podrás aceptarlo si alguien cancela. Ya avisamos al pasajero.
                    </Text>
                  </View>
                )}

                {res.status === 'aceptada' && res.passengerPhone ? (
                  <View style={styles.metaRow}>
                    <MaterialCommunityIcons name="phone" size={16} color={THEME.colors.textMuted} />
                    <Text style={styles.metaText} numberOfLines={1}>Teléfono: {res.passengerPhone}</Text>
                  </View>
                ) : null}


                {(res.status === 'pendiente' || res.status === 'solicitada') && (
                  <View style={styles.actionButtonsRow}>
                    <TouchableOpacity
                      style={[styles.rejectBtn, isActing && styles.btnDisabled]}
                      onPress={() => handleReject(res.id)}
                      disabled={isActing}
                      activeOpacity={0.8}
                    >
                      {isActing ? (
                        <ActivityIndicator size="small" color={THEME.colors.error} />
                      ) : (
                        <>
                          <MaterialCommunityIcons
                            name="close"
                            size={18}
                            color={THEME.colors.error}
                          />
                          <Text style={styles.rejectBtnText} numberOfLines={1}>Rechazar</Text>
                        </>
                      )}
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.acceptBtn, (isActing || waiting) && styles.btnDisabled]}
                      onPress={() => handleAccept(res.id)}
                      disabled={isActing || waiting}
                      activeOpacity={0.8}
                    >
                      {isActing ? (
                        <ActivityIndicator size="small" color={THEME.colors.textInverse} />
                      ) : (
                        <>
                          <MaterialCommunityIcons
                            name={waiting ? 'account-clock' : 'check'}
                            size={18}
                            color={THEME.colors.textInverse}
                          />
                          <Text style={styles.acceptBtnText} numberOfLines={1}>{waiting ? 'Viaje lleno' : 'Aceptar'}</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                )}
                {res.trip ? (
                  <TouchableOpacity
                    style={styles.reportLink}
                    onPress={() => setReportTarget(res)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={`Reportar a ${res.passengerName}`}
                  >
                    <MaterialCommunityIcons name="flag-outline" size={14} color={THEME.colors.textSecondary} />
                    <Text style={styles.reportLinkText}>Reportar pasajero</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })}
          </View>
          ))
        )}
      </View>

      <ReportUserModal
        visible={!!reportTarget}
        tripId={reportTarget?.tripId ?? ''}
        trip={reportTarget?.trip ? {
          origin: reportTarget.trip.origin.text,
          destination: reportTarget.trip.destination.text,
          departureAt: reportTarget.trip.departureAt,
        } : null}
        user={reportTarget ? {
          id: reportTarget.passengerId,
          fullName: reportTarget.passengerName,
          photoUrl: reportTarget.passengerPhoto ?? null,
          affiliation: reportTarget.passengerAffiliation ?? null,
        } : null}
        role="passenger"
        onClose={() => setReportTarget(null)}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  reportLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'center',
    minHeight: 40,
    marginTop: 6,
    paddingHorizontal: 8,
  },
  // Discreto y lejos de Aceptar/Rechazar: no compite con la decisión.
  reportLinkText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.textSecondary,
  },
  joinBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 10,
    marginBottom: 12,
    borderRadius: THEME.borderRadius.md,
    backgroundColor: THEME.colors.primarySoft,
    borderWidth: 1,
    borderColor: 'rgba(107, 23, 54, 0.2)',
  },
  joinBoxProposed: {
    backgroundColor: '#FDF8E8',
    borderColor: THEME.colors.accentLight,
  },
  joinBody: {
    flex: 1,
    minWidth: 0,
  },
  joinLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: THEME.colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  joinName: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
    marginTop: 1,
  },
  joinNote: {
    fontSize: 12,
    fontStyle: 'italic',
    color: THEME.colors.textSecondary,
    marginTop: 2,
  },
  joinMapLink: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.primary,
    marginTop: 4,
  },
  loadingBox: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  container: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
  content: {
    paddingBottom: 40,
  },
  body: {
    padding: 16,
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
  },
  navBar: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: THEME.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.border,
  },
  group: { marginBottom: 8 },
  groupHeader: { marginBottom: 10, paddingHorizontal: 4 },
  groupWhen: { fontSize: 15, fontWeight: '700', color: THEME.colors.textPrimary },
  groupRoute: { fontSize: 14, color: THEME.colors.textSecondary, marginTop: 2 },
  groupSeats: { fontSize: 13, fontWeight: '700', color: THEME.colors.success, marginTop: 4 },
  groupSeatsFull: { color: THEME.colors.textSecondary },
  requestedAgo: { fontSize: 12, color: THEME.colors.textSecondary, marginTop: 2 },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
  feedbackError: {
    backgroundColor: THEME.colors.errorBg,
    borderColor: THEME.colors.errorBorder,
  },
  feedbackText: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  tabsScroll: {
    flexGrow: 0,
    marginBottom: 16,
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.borderRadius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  tabsContainer: {
    flexGrow: 1,
    flexDirection: 'row',
    padding: 4,
    gap: 4,
  },
  // Se reparten el ancho según su texto: las tres caben aun en 320 px.
  tab: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: THEME.borderRadius.md,
    gap: 4,
  },
  tabActive: {
    backgroundColor: THEME.colors.primary,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.textSecondary,
  },
  tabTextActive: {
    color: THEME.colors.textInverse,
  },
  tabBadge: {
    backgroundColor: THEME.colors.accent,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
  },
  tabBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    color: THEME.colors.textPrimary,
  },
  emptyCard: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.borderRadius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    padding: 36,
    alignItems: 'center',
    gap: 10,
    marginTop: 20,
    ...THEME.shadows.card,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
  },
  emptySubtitle: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 320,
  },
  requestCard: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.borderRadius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    padding: 16,
    marginBottom: 14,
    ...THEME.shadows.card,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 12,
  },
  passengerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  passengerDetails: {
    flex: 1,
    minWidth: 0,
  },
  passengerName: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
  },
  passengerAffiliation: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    marginTop: 2,
  },
  statusBadge: {
    flexShrink: 0,
    maxWidth: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: THEME.borderRadius.full,
    gap: 5,
  },
  statusBadgeText: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  metaText: {
    flexShrink: 1,
    fontSize: 13,
    color: THEME.colors.textSecondary,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  rejectBtn: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: THEME.borderRadius.md,
    borderWidth: 1.5,
    borderColor: THEME.colors.errorBorder,
    backgroundColor: THEME.colors.surface,
    gap: 6,
  },
  rejectBtnText: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '700',
    color: THEME.colors.error,
  },
  acceptBtn: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: THEME.borderRadius.md,
    backgroundColor: THEME.colors.primary,
    gap: 6,
    ...THEME.shadows.card,
  },
  acceptBtnText: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '800',
    color: THEME.colors.textInverse,
  },
  btnDisabled: {
    opacity: 0.5,
  },
});
