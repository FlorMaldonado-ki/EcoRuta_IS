/**
 * Piezas del inicio en modo agenda ("El Aventón del Tec"): saludo y panel de
 * calificación dentro del encabezado guinda, selector de rol tenue, tarjeta del
 * próximo viaje, accesos de buscar/publicar con el mismo peso, la semana y el
 * impacto compacto. Ver DESIGN.md (Weight Diet, Border or Shadow).
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { THEME } from '../../constants/theme';
import { InteractiveMap } from '../InteractiveMap';
import { formatKg, formatNumber } from '../../utils/format';
import type { AgendaRole, AgendaTrip } from '../../hooks/useHomeAgenda';
import type { CommunityImpactDTO, MyImpactDTO, UserDTO } from '../../types/api';

const C = THEME.colors;
const EASE = Easing.bezier(0.23, 1, 0.32, 1);
type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

/* ── Formato ─────────────────────────────────────────────────────────── */

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: true });

function dayOf(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  if (d.toDateString() === today.toDateString()) return 'Hoy';
  if (d.toDateString() === tomorrow.toDateString()) return 'Mañana';
  const w = d.toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '');
  return w.charAt(0).toUpperCase() + w.slice(1);
}

const initialsOf = (name: string) => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = Array.from(words[0] ?? '?')[0] ?? '?';
  const second = words.length > 1 ? Array.from(words[1])[0] : '';
  return (first + (second ?? '')).toUpperCase();
};

/* ── Toque con respuesta (escala 0.97, 160ms) ───────────────────────── */

export function PressScale({
  onPress,
  style,
  containerStyle,
  children,
  label,
  hint,
}: {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  label: string;
  hint?: string;
}) {
  const [s] = useState(() => new Animated.Value(1));
  const to = (v: number) =>
    Animated.timing(s, { toValue: v, duration: 160, easing: EASE, useNativeDriver: true }).start();
  return (
    <Pressable
      style={containerStyle}
      onPress={onPress}
      onPressIn={() => to(0.97)}
      onPressOut={() => to(1)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
    >
      <Animated.View style={[style, { transform: [{ scale: s }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/* ── Dentro del encabezado guinda ────────────────────────────────────── */

export function HeaderGreeting({ user }: { user: UserDTO }) {
  const firstName = user.fullName.trim().split(/\s+/)[0] ?? user.fullName;
  const isAlumno = user.userType === 'alumno';
  return (
    <View style={styles.greeting}>
      <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {user.photoUrl ? (
          <Image source={{ uri: user.photoUrl }} style={styles.avatarImg} />
        ) : (
          <Text style={styles.avatarText}>{initialsOf(user.fullName)}</Text>
        )}
      </View>
      <View style={styles.greetingText}>
        <Text style={styles.hello} numberOfLines={1} accessibilityRole="header">
          Hola, {firstName}
        </Text>
        <View style={styles.verified}>
          <MaterialCommunityIcons name="check-decagram" size={13} color={C.accent} />
          <Text style={styles.verifiedText}>{isAlumno ? 'Alumno verificado' : 'Docente verificado'}</Text>
        </View>
      </View>
    </View>
  );
}

export function StatsPanel({
  rating,
  mine,
  onPress,
}: {
  rating: { average: number | null; count: number } | null;
  mine: MyImpactDTO | null;
  onPress: () => void;
}) {
  const avg = rating?.average;
  const ratingText = avg != null ? `★ ${formatNumber(avg, 1)}` : '—';
  const trips = mine?.trips ?? 0;
  const co2 = mine ? `${formatNumber(mine.co2TotalKg, 1)} kg` : '—';
  return (
    <PressScale
      onPress={onPress}
      label={`Calificación ${avg != null ? formatNumber(avg, 1) : 'sin calificaciones'}, ${trips} viajes, ${co2} de CO₂ ahorrado`}
      hint="Abre tus calificaciones"
      style={styles.stats}
      containerStyle={styles.statsOuter}
    >
      <Stat value={ratingText} label={rating?.count ? 'calificación' : 'sin calificar'} />
      <View style={styles.statDivider} />
      <Stat value={String(trips)} label={trips === 1 ? 'viaje' : 'viajes'} />
      <View style={styles.statDivider} />
      <Stat value={co2} label="CO₂ ahorrado" />
    </PressScale>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

/* ── Selector de rol (poco contraste a propósito) ───────────────────── */

export function RoleSwitch({ role, onChange }: { role: AgendaRole; onChange: (r: AgendaRole) => void }) {
  const [w, setW] = useState(0);
  const [x] = useState(() => new Animated.Value(role === 'driver' ? 1 : 0));
  useEffect(() => {
    Animated.timing(x, { toValue: role === 'driver' ? 1 : 0, duration: 220, easing: EASE, useNativeDriver: true }).start();
  }, [role, x]);
  const opts: { key: AgendaRole; label: string; icon: IconName }[] = [
    { key: 'passenger', label: 'Pasajero', icon: 'seat-passenger' },
    { key: 'driver', label: 'Conductor', icon: 'steering' },
  ];
  return (
    <View
      style={styles.roleTrack}
      onLayout={(e) => setW((e.nativeEvent.layout.width - 8) / 2)}
      accessibilityRole="tablist"
      accessibilityLabel="Ver mi agenda como"
    >
      {w > 0 && (
        <Animated.View
          style={[
            styles.roleThumb,
            { width: w, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, w] }) }] },
          ]}
        />
      )}
      {opts.map((o) => {
        const active = role === o.key;
        const color = active ? C.primary : C.textSecondary;
        return (
          <Pressable
            key={o.key}
            style={styles.roleOption}
            onPress={() => onChange(o.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`Como ${o.label.toLowerCase()}`}
          >
            <MaterialCommunityIcons name={o.icon} size={18} color={color} />
            <Text style={[styles.roleLabel, { color }, active && styles.roleLabelActive]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ── Próximo viaje ───────────────────────────────────────────────────── */

export function NextTripCard({
  role,
  item,
  status,
  error,
  onOpen,
  onEmptyAction,
  onRetry,
}: {
  role: AgendaRole;
  item: AgendaTrip | null;
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  onOpen: (item: AgendaTrip) => void;
  onEmptyAction: () => void;
  onRetry: () => void;
}) {
  if (status === 'loading' && !item) {
    return (
      <View style={[styles.card, styles.cardCenter]}>
        <ActivityIndicator color={C.primary} accessibilityLabel="Cargando tu próximo viaje" />
      </View>
    );
  }

  if (status === 'error' && !item) {
    return (
      <View style={[styles.card, styles.cardCenter]}>
        <Text style={styles.meta}>{error ?? 'No pudimos cargar tus viajes.'}</Text>
        <PressScale onPress={onRetry} label="Reintentar" style={styles.ghostBtn}>
          <MaterialCommunityIcons name="refresh" size={18} color={C.primary} />
          <Text style={styles.ghostBtnText}>Reintentar</Text>
        </PressScale>
      </View>
    );
  }

  if (!item) {
    const isDriver = role === 'driver';
    return (
      <View style={[styles.card, styles.empty]}>
        <MaterialCommunityIcons name={isDriver ? 'steering' : 'seat-passenger'} size={28} color={C.primary} />
        <Text style={styles.title}>{isDriver ? 'No tienes viajes publicados' : 'No tienes viajes reservados'}</Text>
        <Text style={[styles.meta, styles.centerText]}>
          {isDriver
            ? 'Publica tu trayecto y comparte tus lugares libres con alguien del Tec.'
            : 'Busca quién va hacia el campus a tu hora y reserva tu lugar.'}
        </Text>
        <PressScale onPress={onEmptyAction} label={isDriver ? 'Publicar viaje' : 'Buscar viaje'} style={styles.primaryBtn}>
          <MaterialCommunityIcons name={isDriver ? 'car-arrow-right' : 'magnify'} size={18} color={C.textInverse} />
          <Text style={styles.primaryBtnText}>{isDriver ? 'Publicar viaje' : 'Buscar viaje'}</Text>
        </PressScale>
      </View>
    );
  }

  const { trip } = item;
  const isDriver = item.role === 'driver';
  const confirmed = isDriver || item.reservationStatus === 'aceptada';
  const vehicle = [trip.vehicle.brand, trip.vehicle.model, trip.vehicle.color].filter(Boolean).join(' ');
  const taken = trip.seatsTotal - trip.seatsAvailable;
  const requests = trip.pendingRequests ?? 0;
  const detail = isDriver
    ? `${taken} de ${trip.seatsTotal} lugares reservados${requests > 0 ? ` · ${requests} ${requests === 1 ? 'solicitud' : 'solicitudes'} por revisar` : ''}`
    : `Con ${trip.driver.fullName} · ${vehicle}${trip.vehicle.plates ? ` · Placas ${trip.vehicle.plates.replace(/-/g, '‑')}` : ''}`;

  return (
    <View style={[styles.card, styles.tripCard]}>
      <View style={styles.tripTop}>
        <View>
          <Text style={styles.kicker}>
            {dayOf(trip.departureAt)} · {isDriver ? 'Tu viaje publicado' : 'Tu reserva'}
          </Text>
          <Text style={styles.time}>{timeOf(trip.departureAt)}</Text>
        </View>
        <View style={[styles.pill, confirmed ? styles.pillOk : styles.pillWait]}>
          <Text style={[styles.pillText, { color: confirmed ? C.success : C.warning }]}>
            {isDriver ? 'Publicado' : confirmed ? 'Confirmada' : 'Pendiente'}
          </Text>
        </View>
      </View>
      <Text style={styles.title} numberOfLines={2}>
        {trip.origin.text} → {trip.destination.text}
      </Text>
      <Text style={styles.meta} numberOfLines={2}>
        {detail}
      </Text>
      {/* InteractiveMap ya trae su marco, esquinas y margen vertical. */}
      <InteractiveMap origin={trip.origin} destination={trip.destination} meetingPoints={trip.meetingPoints} height={128} />
      <PressScale onPress={() => onOpen(item)} label="Ver detalle del viaje" style={styles.primaryBtn}>
        <MaterialCommunityIcons name="map-marker-path" size={18} color={C.textInverse} />
        <Text style={styles.primaryBtnText}>Ver detalle</Text>
      </PressScale>
    </View>
  );
}

/* ── Buscar / Publicar con el mismo peso ─────────────────────────────── */

export function ActionTile({
  icon,
  title,
  sub,
  badge = 0,
  onPress,
}: {
  icon: IconName;
  title: string;
  sub: string;
  badge?: number;
  onPress: () => void;
}) {
  return (
    <PressScale
      onPress={onPress}
      label={badge > 0 ? `${title}, ${badge} ${badge === 1 ? 'aviso nuevo' : 'avisos nuevos'}` : title}
      style={styles.tile}
      containerStyle={styles.tileOuter}
    >
      <View>
        <MaterialCommunityIcons name={icon} size={22} color={C.primary} />
        {badge > 0 && <View style={styles.tileDot} />}
      </View>
      <View style={styles.tileText}>
        <Text style={styles.tileTitle}>{title}</Text>
        <Text style={styles.tileSub} numberOfLines={1}>
          {sub}
        </Text>
      </View>
    </PressScale>
  );
}

/* ── Más adelante esta semana ────────────────────────────────────────── */

export function LaterList({ items, onOpen }: { items: AgendaTrip[]; onOpen: (item: AgendaTrip) => void }) {
  if (items.length === 0) return null;
  return (
    <View style={styles.block}>
      <Text style={styles.sectionLabel} accessibilityRole="header">
        Más adelante esta semana
      </Text>
      <View style={styles.card}>
        {items.map((it, i) => {
          const tag = it.role === 'driver' ? 'Publicado' : 'Reserva';
          return (
            <PressScale
              key={`${it.role}-${it.trip.id}`}
              onPress={() => onOpen(it)}
              label={`${dayOf(it.trip.departureAt)} ${timeOf(it.trip.departureAt)}, ${it.trip.origin.text} a ${it.trip.destination.text}, ${tag}`}
              style={[styles.laterRow, i > 0 && styles.laterDivider]}
            >
              <View style={styles.laterWhen}>
                <Text style={styles.laterDay}>{dayOf(it.trip.departureAt)}</Text>
                <Text style={styles.laterTime} numberOfLines={1}>
                  {timeOf(it.trip.departureAt)}
                </Text>
              </View>
              <Text style={styles.laterTitle} numberOfLines={1}>
                {it.trip.origin.text} → {it.trip.destination.text}
              </Text>
              <Text style={styles.laterTag}>{tag}</Text>
            </PressScale>
          );
        })}
      </View>
    </View>
  );
}

/* ── Avisos pendientes (insignias de las secciones) ─────────────────── */

export function PendingRow({
  icon,
  text,
  critical,
  onPress,
}: {
  icon: IconName;
  text: string;
  critical: boolean;
  onPress: () => void;
}) {
  return (
    <PressScale onPress={onPress} label={text} style={[styles.pending, critical && styles.pendingCritical]}>
      <MaterialCommunityIcons name={icon} size={20} color={critical ? C.error : C.accentDark} />
      <Text style={styles.pendingText}>{text}</Text>
      <MaterialCommunityIcons name="chevron-right" size={20} color={C.textSecondary} />
    </PressScale>
  );
}

/* ── Impacto compacto ────────────────────────────────────────────────── */

export function ImpactStrip({
  community,
  status,
  mine,
  onPress,
  onRetry,
}: {
  community: CommunityImpactDTO | null;
  status: 'idle' | 'loading' | 'ready' | 'error' | string;
  mine: MyImpactDTO | null;
  onPress: () => void;
  onRetry: () => void;
}) {
  if (!community && status === 'error') {
    return (
      <PressScale onPress={onRetry} label="Reintentar cargar el impacto de la comunidad" style={styles.impact}>
        <Text style={styles.impactUnit}>No pudimos cargar el impacto de la comunidad.</Text>
        <Text style={styles.impactRetry}>Toca para reintentar</Text>
      </PressScale>
    );
  }
  return (
    <PressScale
      onPress={onPress}
      label={`Impacto de la comunidad: ${formatKg(community?.co2SavedKg ?? 0)} de CO₂ ahorrado`}
      hint="Abre Mi impacto"
      style={styles.impact}
    >
      <View style={styles.impactRow}>
        <MaterialCommunityIcons name="leaf" size={18} color={C.accentLight} />
        <Text style={styles.impactTitle}>Impacto de la comunidad</Text>
      </View>
      {!community ? (
        <ActivityIndicator color={C.accentLight} style={styles.impactLoader} accessibilityLabel="Cargando impacto" />
      ) : (
        <View style={styles.impactNumberRow}>
          <Text style={styles.impactNumber}>{formatKg(community.co2SavedKg)}</Text>
          <Text style={styles.impactUnit}>de CO₂ ahorrado</Text>
        </View>
      )}
      {mine && (
        <View style={styles.impactMine}>
          <Text style={styles.impactMineText}>Tú hoy: {formatKg(mine.co2TodayKg)}</Text>
          <MaterialCommunityIcons name="chevron-right" size={16} color={C.accentLight} />
        </View>
      )}
    </PressScale>
  );
}

/* ── Estilos ─────────────────────────────────────────────────────────── */

const styles = StyleSheet.create({
  greeting: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1.5,
    borderColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarText: { fontSize: 16, fontWeight: '700', color: C.textInverse },
  greetingText: { flex: 1, minWidth: 0, gap: 4 },
  hello: { fontSize: 18, fontWeight: '700', color: C.textInverse },
  verified: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  verifiedText: { fontSize: 12, fontWeight: '600', color: C.textInverse },

  statsOuter: { marginTop: 12 },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: THEME.borderRadius.md,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  statValue: { fontSize: 16, fontWeight: '700', color: C.textInverse, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 11, color: 'rgba(255,255,255,0.8)' },
  statDivider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.2)' },

  roleTrack: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
    backgroundColor: C.surfaceAlt,
    borderWidth: 1,
    borderColor: C.border,
  },
  roleThumb: {
    position: 'absolute',
    top: 4,
    left: 4,
    bottom: 4,
    borderRadius: 9,
    backgroundColor: C.surface,
    ...THEME.shadows.card,
  },
  roleOption: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  roleLabel: { fontSize: 14, fontWeight: '500' },
  roleLabelActive: { fontWeight: '700' },

  card: {
    backgroundColor: C.surface,
    borderRadius: THEME.borderRadius.lg,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
  },
  cardCenter: { alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 120 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 20 },
  centerText: { textAlign: 'center' },
  tripCard: { gap: 6 },
  tripTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  kicker: { fontSize: 12, fontWeight: '600', color: C.textSecondary },
  time: { fontSize: 22, fontWeight: '700', color: C.primary, fontVariant: ['tabular-nums'] },
  title: { fontSize: 16, fontWeight: '700', color: C.textPrimary },
  meta: { fontSize: 13, color: C.textSecondary, lineHeight: 18 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  pillOk: { backgroundColor: C.successBg },
  pillWait: { backgroundColor: C.warningBg },
  pillText: { fontSize: 12, fontWeight: '600' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: THEME.borderRadius.md,
    backgroundColor: C.primary,
  },
  primaryBtnText: { fontSize: 14, fontWeight: '700', color: C.textInverse },
  ghostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: THEME.borderRadius.md,
    borderWidth: 1,
    borderColor: C.border,
  },
  ghostBtnText: { fontSize: 14, fontWeight: '600', color: C.primary },

  tileOuter: { flex: 1 },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 64,
    padding: 12,
    borderRadius: THEME.borderRadius.lg,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  tileDot: {
    position: 'absolute',
    top: -2,
    right: -4,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: C.accent,
    borderWidth: 2,
    borderColor: C.surface,
  },
  tileText: { flex: 1, minWidth: 0 },
  tileTitle: { fontSize: 14, fontWeight: '700', color: C.textPrimary },
  tileSub: { fontSize: 12, color: C.textSecondary },

  block: { gap: 10 },
  sectionLabel: { fontSize: 13, fontWeight: '600', color: C.textSecondary },
  laterRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  laterDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.borderSubtle, marginTop: 8, paddingTop: 8 },
  laterWhen: { minWidth: 84 },
  laterDay: { fontSize: 12, fontWeight: '600', color: C.textSecondary },
  laterTime: { fontSize: 14, fontWeight: '700', color: C.textPrimary, fontVariant: ['tabular-nums'] },
  laterTitle: { flex: 1, minWidth: 0, fontSize: 14, color: C.textPrimary },
  laterTag: { fontSize: 12, fontWeight: '600', color: C.primary },

  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: THEME.borderRadius.lg,
    backgroundColor: C.warningBg,
  },
  pendingCritical: { backgroundColor: C.errorBg },
  pendingText: { flex: 1, fontSize: 14, fontWeight: '500', color: C.textPrimary },

  impact: { backgroundColor: C.primary, borderRadius: THEME.borderRadius.lg, padding: 16, gap: 6 },
  impactRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  impactTitle: { fontSize: 14, fontWeight: '600', color: C.accentLight },
  impactLoader: { alignSelf: 'flex-start', marginVertical: 6 },
  impactNumberRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 6 },
  impactNumber: { fontSize: 26, fontWeight: '800', color: C.textInverse, fontVariant: ['tabular-nums'] },
  impactUnit: { fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  impactRetry: { fontSize: 13, fontWeight: '600', color: C.accentLight },
  impactMine: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  impactMineText: { fontSize: 12, fontWeight: '500', color: C.textInverse, fontVariant: ['tabular-nums'] },
});
