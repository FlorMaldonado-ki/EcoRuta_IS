import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SectionList,
  RefreshControl,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Header } from '../components/Header';
import { TripCard } from '../components/TripCard';
import { SelectModalField } from '../components/SelectModalField';
import { THEME } from '../constants/theme';
import { CAMPUS_REFERENCE_POINTS, MORELIA_ZONES } from '../constants/options';
import { searchTrips, errorMessage, localYmd, type TripSearchFilters } from '../services/tripService';
import { getDriverRoute } from '../services/tripStorage';
import { getMyRoute } from '../services/routeService';
import { getCurrentCoords } from '../services/geoService';
import type { TripDTO, TripDirection, UserDTO } from '../types/api';
import { useNotifications } from '../hooks/useNotifications';

interface PassengerSearchScreenProps {
  currentUser: UserDTO;
  onSelectTrip: (trip: TripDTO) => void;
  onBackToHome: () => void;
}

type DateFilter = 'today' | 'tomorrow' | 'week';
const WEEK_DAYS = 7;
/** Radio máximo que acepta la API; es el valor por defecto al ordenar por cercanía. */
const MAX_RADIUS = 15;
/** Espera máxima por el GPS antes de mostrar la lista sin cercanía. */
const GPS_WAIT_MS = 4000;

/**
 * Punto desde el que se mide la cercanía. Sale solo de la ruta habitual guardada
 * o del GPS; el pasajero puede cambiarlo por una zona o quitarlo.
 */
interface Anchor {
  source: 'ruta' | 'gps' | 'zona';
  label: string;
  lat: number;
  lng: number;
}

/** Fechas (AAAA-MM-DD, hora local) que cubre cada opción del filtro. */
function datesFor(filter: DateFilter): string[] {
  const now = Date.now();
  const day = (offset: number) => localYmd(new Date(now + offset * 24 * 3600_000));
  if (filter === 'today') return [day(0)];
  if (filter === 'tomorrow') return [day(1)];
  return Array.from({ length: WEEK_DAYS }, (_, i) => day(i));
}

const weekdayShort = (offsetDays: number) =>
  new Date(Date.now() + offsetDays * 24 * 3600_000)
    .toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric' })
    .replace(/\./g, '')
    .replace(',', '');

// "Mañana" solo significa el día siguiente; los horarios van en horas para no confundirse.
const DATE_OPTIONS: { key: DateFilter; label: string }[] = [
  { key: 'week', label: `Próximos ${WEEK_DAYS} días` },
  { key: 'today', label: 'Hoy' },
  { key: 'tomorrow', label: `Mañana · ${weekdayShort(1)}` },
];

const TIME_OPTIONS = [
  { key: 'all', label: 'Cualquier hora', from: undefined, to: undefined },
  { key: 'morning', label: '6 – 12 h', from: '06:00', to: '12:00' },
  { key: 'afternoon', label: '12 – 18 h', from: '12:00', to: '18:00' },
  { key: 'evening', label: '18 – 22 h', from: '18:00', to: '22:00' },
] as const;
type TimeKey = (typeof TIME_OPTIONS)[number]['key'];

const RADIUS_OPTIONS = [1, 3, 5, MAX_RADIUS];

const ANCHOR_NONE = 'Sin ordenar por cercanía';
const ANCHOR_ROUTE = 'Mi ruta habitual';
const ANCHOR_GPS = 'Mi ubicación actual';

/** "2 con lugar · 1 lleno": los llenos no cuentan como disponibles. */
function resultsSummary(list: TripDTO[]): string {
  const full = list.filter((t) => t.seatsAvailable <= 0).length;
  const open = list.length - full;
  const openText = `${open} ${open === 1 ? 'viaje con lugar' : 'viajes con lugar'}`;
  return full > 0 ? `${openText} · ${full} ${full === 1 ? 'lleno' : 'llenos'}` : openText;
}

/** Encabezado de cada día: "Hoy · vie 4 dic", "Mañana · sáb 5 dic", "lun 7 dic". */
function dayLabel(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const pretty = date
    .toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })
    .replace(/\./g, '')
    .replace(',', '');
  if (ymd === localYmd(new Date())) return `Hoy · ${pretty}`;
  if (ymd === localYmd(new Date(Date.now() + 24 * 3600_000))) return `Mañana · ${pretty}`;
  return pretty;
}

/** El extremo de la ruta habitual que no es el campus: donde vive o sale la persona. */
async function anchorFromRoute(): Promise<Anchor | null> {
  const route = getDriverRoute() ?? (await getMyRoute().catch(() => null));
  if (!route) return null;
  const home = route.direction === 'to_campus' ? route.origin : route.destination;
  if (typeof home?.lat !== 'number' || typeof home?.lng !== 'number') return null;
  return { source: 'ruta', label: home.text || 'tu ruta habitual', lat: home.lat, lng: home.lng };
}

async function anchorFromGps(): Promise<Anchor | null> {
  try {
    const c = await Promise.race([
      getCurrentCoords(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), GPS_WAIT_MS)),
    ]);
    return c ? { source: 'gps', label: 'tu ubicación', lat: c.lat, lng: c.lng } : null;
  } catch {
    return null; // sin permiso o sin señal: se ordena solo por horario
  }
}

export const PassengerSearchScreen: React.FC<PassengerSearchScreenProps> = ({
  onSelectTrip,
  onBackToHome,
}) => {
  const [selectedDirection, setSelectedDirection] = useState<'all' | TripDirection>('all');
  const [selectedCampus, setSelectedCampus] = useState<string>('all');
  const [selectedDateFilter, setSelectedDateFilter] = useState<DateFilter>('week');
  const [selectedTimeRange, setSelectedTimeRange] = useState<TimeKey>('all');
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [anchorReady, setAnchorReady] = useState(false);
  const [routeAnchor, setRouteAnchor] = useState<Anchor | null>(null);
  const [selectedRadius, setSelectedRadius] = useState<number>(MAX_RADIUS);
  const [isFilterExpanded, setIsFilterExpanded] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [trips, setTrips] = useState<TripDTO[]>([]);
  const requestId = useRef(0);
  const { summary, markSectionSeen } = useNotifications();

  const campusOptions = useMemo(
    () => ['Todos los campus', ...CAMPUS_REFERENCE_POINTS.map((c) => c.shortName)],
    []
  );

  // Cercanía por defecto: la ruta habitual y, si no hay, el GPS. Sin ninguno, solo horario.
  useEffect(() => {
    let vivo = true;
    (async () => {
      const ruta = await anchorFromRoute();
      const elegido = ruta ?? (await anchorFromGps());
      if (!vivo) return;
      setRouteAnchor(ruta);
      setAnchor(elegido);
      setAnchorReady(true);
    })();
    return () => {
      vivo = false;
    };
  }, []);

  const buildFilters = useCallback((): TripSearchFilters => {
    const time = TIME_OPTIONS.find((t) => t.key === selectedTimeRange);
    return {
      direction: selectedDirection === 'all' ? undefined : selectedDirection,
      campusPoint: selectedCampus === 'all' ? undefined : selectedCampus,
      dates: datesFor(selectedDateFilter),
      timeFrom: time?.from,
      timeTo: time?.to,
      lat: anchor?.lat,
      lng: anchor?.lng,
      radiusKm: anchor ? selectedRadius : undefined,
    };
  }, [selectedDirection, selectedCampus, selectedDateFilter, selectedTimeRange, anchor, selectedRadius]);

  const fetchTrips = useCallback(
    async (mode: 'load' | 'refresh') => {
      const id = ++requestId.current;
      if (mode === 'load') setIsLoading(true);
      else setIsRefreshing(true);
      setLoadError(null);
      try {
        const results = await searchTrips(buildFilters());
        if (id === requestId.current) setTrips(results);
      } catch (err) {
        if (id === requestId.current) {
          setTrips([]);
          setLoadError(errorMessage(err));
        }
      } finally {
        if (id === requestId.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [buildFilters]
  );

  // Se espera a saber desde dónde medir para no pintar la lista dos veces.
  useEffect(() => {
    if (anchorReady) fetchTrips('load');
  }, [fetchTrips, anchorReady]);

  // Si se publica un viaje mientras estás en la búsqueda, la lista se actualiza sola.
  useEffect(() => {
    if (summary.newTrips > 0 && anchorReady) {
      fetchTrips('refresh');
      markSectionSeen('search');
    }
  }, [summary.newTrips, fetchTrips, markSectionSeen, anchorReady]);

  const chooseAnchor = async (value: string) => {
    if (value === ANCHOR_NONE) return setAnchor(null);
    if (value === ANCHOR_ROUTE) return setAnchor(routeAnchor);
    if (value === ANCHOR_GPS) {
      const gps = await anchorFromGps();
      if (gps) setAnchor(gps);
      return;
    }
    const zone = MORELIA_ZONES.find((z) => z.name === value);
    if (zone) setAnchor({ source: 'zona', label: zone.name, lat: zone.lat, lng: zone.lng });
  };

  const handleResetFilters = () => {
    setSelectedDirection('all');
    setSelectedCampus('all');
    setSelectedDateFilter('week');
    setSelectedTimeRange('all');
    setSelectedRadius(MAX_RADIUS);
  };

  const campusLabel = Object.keys(CAMPUS_MAP).find((k) => CAMPUS_MAP[k] === selectedCampus) || 'Todos los campus';
  const dateLabel = DATE_OPTIONS.find((d) => d.key === selectedDateFilter)!.label;
  const timeLabel = TIME_OPTIONS.find((t) => t.key === selectedTimeRange)!.label;

  // Filtros que recortan la lista (la cercanía va aparte: ordena y se ve siempre).
  const activeFilters: { key: string; label: string; clear: () => void }[] = [
    ...(selectedDateFilter !== 'week' ? [{ key: 'date', label: dateLabel, clear: () => setSelectedDateFilter('week') }] : []),
    ...(selectedTimeRange !== 'all' ? [{ key: 'time', label: timeLabel, clear: () => setSelectedTimeRange('all') }] : []),
    ...(selectedCampus !== 'all' ? [{ key: 'campus', label: campusLabel, clear: () => setSelectedCampus('all') }] : []),
    ...(anchor && selectedRadius !== MAX_RADIUS
      ? [{ key: 'radius', label: `Hasta ${selectedRadius} km`, clear: () => setSelectedRadius(MAX_RADIUS) }]
      : []),
  ];
  const filterCount = activeFilters.length;

  const sections = useMemo(() => {
    const byDay = new Map<string, TripDTO[]>();
    for (const t of trips) {
      const ymd = localYmd(new Date(t.departureAt));
      byDay.set(ymd, [...(byDay.get(ymd) ?? []), t]);
    }
    return [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([ymd, list]) => ({
        key: ymd,
        title: dayLabel(ymd),
        // En cada día, primero lo que sí se puede reservar; los llenos al final.
        data: [...list].sort((a, b) => Number(a.seatsAvailable <= 0) - Number(b.seatsAvailable <= 0)),
      }));
  }, [trips]);

  const anchorSelectValue = !anchor
    ? ANCHOR_NONE
    : anchor.source === 'ruta'
      ? ANCHOR_ROUTE
      : anchor.source === 'gps'
        ? ANCHOR_GPS
        : anchor.label;
  const anchorOptions = [
    ...(routeAnchor ? [ANCHOR_ROUTE] : []),
    ANCHOR_GPS,
    ...MORELIA_ZONES.map((z) => z.name),
    ANCHOR_NONE,
  ];

  const directionTab = (key: 'all' | TripDirection, label: string, icon?: 'school' | 'home') => {
    const active = selectedDirection === key;
    return (
      <TouchableOpacity
        key={key}
        style={[styles.dirTab, active && styles.dirTabActive]}
        onPress={() => setSelectedDirection(key)}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
      >
        {icon && <MaterialCommunityIcons name={icon} size={14} color={active ? THEME.colors.textInverse : THEME.colors.primary} />}
        <Text style={[styles.dirTabText, active && styles.dirTabTextActive]}>{label}</Text>
      </TouchableOpacity>
    );
  };

  const optionChip = (label: string, active: boolean, onPress: () => void, key: string) => (
    <TouchableOpacity
      key={key}
      style={[styles.chip, active && styles.chipActive]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: active }}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );

  const listHeader = (
    <View>
      <View style={styles.directionTabs} accessibilityRole="tablist">
        {directionTab('all', 'Todos')}
        {directionTab('to_campus', 'Al campus', 'school')}
        {directionTab('from_campus', 'Del campus', 'home')}
      </View>

      {/* Desde dónde se mide la cercanía + filtros activos, siempre a la vista. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.activeRow}
        contentContainerStyle={styles.activeRowContent}
      >
        {anchor ? (
          <View style={styles.anchorChip}>
            <MaterialCommunityIcons
              name={anchor.source === 'gps' ? 'crosshairs-gps' : anchor.source === 'ruta' ? 'home-map-marker' : 'map-marker'}
              size={14}
              color={THEME.colors.primary}
            />
            <Text style={styles.anchorChipText} numberOfLines={1}>
              Cerca de {anchor.label}
            </Text>
            <TouchableOpacity
              onPress={() => setAnchor(null)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={`Dejar de ordenar por cercanía a ${anchor.label}`}
            >
              <MaterialCommunityIcons name="close" size={14} color={THEME.colors.primary} />
            </TouchableOpacity>
          </View>
        ) : anchorReady ? (
          <TouchableOpacity
            style={styles.anchorAdd}
            onPress={() => setIsFilterExpanded(true)}
            accessibilityRole="button"
            accessibilityHint="Abre los filtros para elegir desde dónde medir la cercanía"
          >
            <MaterialCommunityIcons name="map-marker-plus-outline" size={14} color={THEME.colors.textSecondary} />
            <Text style={styles.anchorAddText}>Ver cercanía</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.anchorAdd}>
            <MaterialCommunityIcons name="crosshairs" size={14} color={THEME.colors.textSecondary} />
            <Text style={styles.anchorAddText}>Buscando tu ubicación…</Text>
          </View>
        )}
        {activeFilters.map((f) => (
          <TouchableOpacity
            key={f.key}
            style={styles.activeChip}
            onPress={f.clear}
            accessibilityRole="button"
            accessibilityLabel={`Quitar filtro ${f.label}`}
          >
            <Text style={styles.activeChipText}>{f.label}</Text>
            <MaterialCommunityIcons name="close" size={13} color={THEME.colors.textSecondary} />
          </TouchableOpacity>
        ))}
      </ScrollView>

      {isFilterExpanded && (
        <View style={styles.filterCard}>
          <Text style={styles.filterSubLabel}>Día</Text>
          <View style={styles.chipWrap} accessibilityRole="radiogroup">
            {DATE_OPTIONS.map((d) => optionChip(d.label, selectedDateFilter === d.key, () => setSelectedDateFilter(d.key), d.key))}
          </View>

          <Text style={styles.filterSubLabel}>Hora de salida</Text>
          <View style={styles.chipWrap} accessibilityRole="radiogroup">
            {TIME_OPTIONS.map((t) => optionChip(t.label, selectedTimeRange === t.key, () => setSelectedTimeRange(t.key), t.key))}
          </View>

          <SelectModalField
            label="Campus"
            placeholder="Campus 1, 2 o Metalurgia"
            iconName="school-outline"
            required={false}
            options={campusOptions}
            value={campusLabel}
            onSelect={(val) => setSelectedCampus(CAMPUS_MAP[val] || 'all')}
          />

          <SelectModalField
            label="Medir cercanía desde"
            placeholder="Tu ruta, tu ubicación o una zona"
            iconName="crosshairs-gps"
            required={false}
            options={anchorOptions}
            value={anchorSelectValue}
            onSelect={(val) => void chooseAnchor(val)}
          />

          {anchor && (
            <>
              <Text style={styles.filterSubLabel}>Distancia máxima a la salida</Text>
              <View style={styles.chipWrap} accessibilityRole="radiogroup">
                {RADIUS_OPTIONS.map((rad) =>
                  optionChip(`${rad} km`, selectedRadius === rad, () => setSelectedRadius(rad), `r${rad}`)
                )}
              </View>
            </>
          )}

          {filterCount > 0 && (
            <TouchableOpacity style={styles.resetBtn} onPress={handleResetFilters} accessibilityRole="button">
              <MaterialCommunityIcons name="filter-remove-outline" size={16} color={THEME.colors.primary} />
              <Text style={styles.resetBtnText}>Quitar filtros</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Sin resultados el estado vacío ya lo explica: no se repite "0 viajes". */}
      {!isLoading && trips.length > 0 && (
        <View style={styles.resultsHeader}>
          <Text style={styles.resultsCount}>{resultsSummary(trips)}</Text>
          <Text style={styles.orderLabel}>{anchor ? 'Por horario · con distancia a la salida' : 'Por horario'}</Text>
        </View>
      )}
    </View>
  );

  const filtersButton = (
    <TouchableOpacity
      style={[styles.filterToggleBtn, (isFilterExpanded || filterCount > 0) && styles.filterToggleBtnActive]}
      onPress={() => setIsFilterExpanded(!isFilterExpanded)}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ expanded: isFilterExpanded }}
      accessibilityLabel={filterCount > 0 ? `Filtros, ${filterCount} activos` : 'Filtros'}
    >
      <MaterialCommunityIcons name="tune-variant" size={18} color={THEME.colors.textInverse} />
      <Text style={styles.filterToggleText}>Filtros</Text>
      {filterCount > 0 && (
        <View style={styles.filterCountBadge}>
          <Text style={styles.filterCountText}>{filterCount}</Text>
        </View>
      )}
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <Header subtitle="Buscar viaje" compact onBack={onBackToHome} rightElement={filtersButton} />

      <SectionList
        style={styles.list}
        sections={isLoading || loadError ? [] : sections}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <TripCard trip={item} onPress={() => onSelectTrip(item)} showDate={false} proximityFrom={anchor?.source} />
        )}
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionHeader} accessibilityRole="header">
            {section.title}
          </Text>
        )}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={listHeader}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => fetchTrips('refresh')}
            colors={[THEME.colors.primary]}
            tintColor={THEME.colors.primary}
          />
        }
        ListEmptyComponent={
          isLoading ? (
            <View accessibilityLabel="Buscando viajes" accessibilityRole="progressbar">
              {[0, 1, 2].map((i) => (
                <View key={i} style={styles.skeletonCard}>
                  <View style={[styles.skeletonLine, { width: 110 }]} />
                  <View style={[styles.skeletonLine, { width: '80%', marginTop: 14 }]} />
                  <View style={[styles.skeletonLine, { width: '45%', marginTop: 8 }]} />
                  <View style={styles.skeletonFooter}>
                    <View style={styles.skeletonAvatar} />
                    <View style={[styles.skeletonLine, { width: 140 }]} />
                  </View>
                </View>
              ))}
            </View>
          ) : loadError ? (
            <View style={styles.emptyContainer}>
              <MaterialCommunityIcons name="alert-circle-outline" size={44} color={THEME.colors.textSecondary} />
              <Text style={styles.emptyTitle}>No se pudieron cargar los viajes</Text>
              <Text style={styles.emptySubtitle}>{loadError}</Text>
              <TouchableOpacity style={styles.emptyResetBtn} onPress={() => fetchTrips('load')} accessibilityRole="button">
                <Text style={styles.emptyResetBtnText}>Reintentar</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.emptyContainer}>
              <MaterialCommunityIcons name="car-off" size={44} color={THEME.colors.textMuted} />
              <Text style={styles.emptyTitle}>
                {filterCount > 0 || anchor ? 'No hay viajes con estos filtros' : 'Todavía no hay viajes publicados'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {filterCount > 0
                  ? 'Prueba con otro día u horario, o quita los filtros.'
                  : anchor
                    ? `Ningún viaje sale a menos de ${selectedRadius} km de ${anchor.label}.`
                    : 'Desliza hacia abajo para buscar otra vez en un rato.'}
              </Text>
              {(filterCount > 0 || anchor) && (
                <TouchableOpacity
                  style={styles.emptyResetBtn}
                  onPress={() => {
                    handleResetFilters();
                    setAnchor(null);
                  }}
                  accessibilityRole="button"
                >
                  <Text style={styles.emptyResetBtnText}>Ver todos los viajes</Text>
                </TouchableOpacity>
              )}
            </View>
          )
        }
      />
    </View>
  );
};

const CAMPUS_MAP: Record<string, string> = {
  'Todos los campus': 'all',
  'Campus 1': 'campus_1',
  'Campus 2': 'campus_2',
  Metalurgia: 'metalurgia',
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
  // Sobre guinda: contorno blanco tenue; con filtros activos, relleno dorado suave.
  filterToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: THEME.borderRadius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  filterToggleBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderColor: THEME.colors.accent,
  },
  filterToggleText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.colors.textInverse,
  },
  filterCountBadge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: THEME.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterCountText: {
    fontSize: 11,
    fontWeight: '800',
    color: THEME.colors.primaryDark,
    fontVariant: ['tabular-nums'],
  },
  directionTabs: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 8,
  },
  dirTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    borderRadius: THEME.borderRadius.md,
    backgroundColor: THEME.colors.surface,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  dirTabActive: {
    backgroundColor: THEME.colors.primary,
    borderColor: THEME.colors.primary,
  },
  dirTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.textPrimary,
  },
  dirTabTextActive: {
    color: THEME.colors.textInverse,
    fontWeight: '700',
  },
  activeRow: {
    flexGrow: 0,
  },
  activeRowContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 8,
    alignItems: 'center',
  },
  anchorChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 280,
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: THEME.borderRadius.pill,
    backgroundColor: THEME.colors.primarySoft,
    borderWidth: 1,
    borderColor: 'rgba(107, 23, 54, 0.25)',
  },
  anchorChipText: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  anchorAdd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: THEME.borderRadius.pill,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: THEME.colors.borderSubtle,
  },
  anchorAddText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.textSecondary,
  },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: THEME.borderRadius.pill,
    backgroundColor: THEME.colors.surface,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  activeChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.textPrimary,
  },
  filterCard: {
    backgroundColor: THEME.colors.surface,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 16,
    borderRadius: THEME.borderRadius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: THEME.borderRadius.pill,
    backgroundColor: THEME.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  chipActive: {
    backgroundColor: THEME.colors.primarySoft,
    borderColor: THEME.colors.primary,
  },
  chipText: {
    fontSize: 13,
    color: THEME.colors.textPrimary,
    fontWeight: '600',
  },
  chipTextActive: {
    color: THEME.colors.primary,
    fontWeight: '700',
  },
  // Mismo estilo que la etiqueta de los selectores (Campus, Medir cercanía desde).
  filterSubLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: THEME.colors.textPrimary,
    marginBottom: 8,
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
  },
  resetBtnText: {
    fontSize: 13,
    color: THEME.colors.primary,
    fontWeight: '700',
  },
  // Si no cabe en una línea, el orden pasa abajo en lugar de partir ambos textos.
  resultsHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 12,
    rowGap: 2,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  resultsCount: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
  },
  orderLabel: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
  },
  sectionHeader: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 4,
    fontSize: 13,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 32,
    flexGrow: 1,
  },
  skeletonCard: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.borderRadius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
  },
  skeletonLine: {
    height: 12,
    borderRadius: 6,
    backgroundColor: THEME.colors.border,
  },
  skeletonFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
  },
  skeletonAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: THEME.colors.border,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingTop: 48,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
    marginTop: 14,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 19,
  },
  emptyResetBtn: {
    marginTop: 18,
    backgroundColor: THEME.colors.primary,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 20,
    borderRadius: THEME.borderRadius.md,
  },
  emptyResetBtnText: {
    color: THEME.colors.textInverse,
    fontWeight: '700',
    fontSize: 14,
  },
});
