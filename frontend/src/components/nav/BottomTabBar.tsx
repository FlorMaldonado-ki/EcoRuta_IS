/**
 * Barra inferior de la app: Inicio, Viajes, Nuevo (centro), Seguridad y Perfil.
 * Reemplaza al menú lateral. El botón central no favorece a ningún rol: abre una
 * hoja con "Buscar un viaje" y "Publicar un viaje" con el mismo peso.
 */
import React, { useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { THEME } from '../../constants/theme';
import { useNotifications } from '../../hooks/useNotifications';

const C = THEME.colors;
const EASE = Easing.bezier(0.23, 1, 0.32, 1);
type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

export type TabKey = 'home' | 'trips' | 'safety' | 'profile';

const TABS: { key: TabKey; label: string; icon: IconName; iconActive: IconName }[] = [
  { key: 'home', label: 'Inicio', icon: 'home-variant-outline', iconActive: 'home-variant' },
  { key: 'trips', label: 'Viajes', icon: 'map-marker-path', iconActive: 'map-marker-path' },
  { key: 'safety', label: 'Seguridad', icon: 'shield-check-outline', iconActive: 'shield-check' },
  { key: 'profile', label: 'Perfil', icon: 'account-circle-outline', iconActive: 'account-circle' },
];

interface Props {
  active: TabKey;
  onSelect: (tab: TabKey) => void;
  onSearch: () => void;
  onPublish: () => void;
}

export const BottomTabBar: React.FC<Props> = ({ active, onSelect, onSearch, onPublish }) => {
  const insets = useSafeAreaInsets();
  const { badges } = useNotifications();
  const [sheetOpen, setSheetOpen] = useState(false);

  // Viajes junta lo que antes vivía en "Mis viajes" y "Solicitudes"; Perfil, los documentos.
  const tabBadge: Record<TabKey, { count: number; critical: boolean }> = {
    home: { count: 0, critical: false },
    trips: {
      count: badges.myTrips.count + badges.requests.count,
      critical: badges.myTrips.critical,
    },
    safety: { count: 0, critical: false },
    profile: { count: badges.documents.count, critical: badges.documents.critical },
  };

  const renderTab = (t: (typeof TABS)[number]) => {
    const isActive = active === t.key;
    const b = tabBadge[t.key];
    return (
      <Pressable
        key={t.key}
        style={styles.tab}
        onPress={() => onSelect(t.key)}
        accessibilityRole="tab"
        accessibilityState={{ selected: isActive }}
        accessibilityLabel={b.count > 0 ? `${t.label}, ${b.count} ${b.count === 1 ? 'aviso' : 'avisos'}` : t.label}
      >
        <View>
          <MaterialCommunityIcons
            name={isActive ? t.iconActive : t.icon}
            size={24}
            color={isActive ? C.primary : C.textSecondary}
          />
          {b.count > 0 && (
            <View style={[styles.badge, b.critical && styles.badgeCritical]}>
              <Text style={styles.badgeText}>{b.count > 9 ? '9+' : b.count}</Text>
            </View>
          )}
        </View>
        <Text style={[styles.label, isActive && styles.labelActive]} numberOfLines={1}>
          {t.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <>
      <View
        style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}
        accessibilityRole="tablist"
      >
        {renderTab(TABS[0])}
        {renderTab(TABS[1])}
        <View style={styles.tab}>
          <ScaleButton onPress={() => setSheetOpen(true)} style={styles.fab} label="Nuevo viaje" hint="Elige buscar o publicar un viaje">
            <MaterialCommunityIcons name="plus" size={28} color={C.accent} />
          </ScaleButton>
          <Text style={styles.label}>Nuevo</Text>
        </View>
        {renderTab(TABS[2])}
        {renderTab(TABS[3])}
      </View>

      <NewTripSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSearch={() => {
          setSheetOpen(false);
          onSearch();
        }}
        onPublish={() => {
          setSheetOpen(false);
          onPublish();
        }}
        searchBadge={badges.search.count}
      />
    </>
  );
};

function ScaleButton({
  onPress,
  style,
  containerStyle,
  label,
  hint,
  children,
}: {
  onPress: () => void;
  style?: object;
  containerStyle?: object;
  label: string;
  hint?: string;
  children: React.ReactNode;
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

function NewTripSheet({
  visible,
  onClose,
  onSearch,
  onPublish,
  searchBadge,
}: {
  visible: boolean;
  onClose: () => void;
  onSearch: () => void;
  onPublish: () => void;
  searchBadge: number;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Cerrar" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.grabber} />
        <Text style={styles.sheetTitle} accessibilityRole="header">
          ¿Qué quieres hacer?
        </Text>
        <View style={styles.sheetRow}>
          <SheetOption
            icon="magnify"
            title="Buscar un viaje"
            sub={searchBadge > 0 ? `${searchBadge} ${searchBadge === 1 ? 'viaje nuevo' : 'viajes nuevos'}` : 'Encuentra lugar con alguien del Tec'}
            onPress={onSearch}
          />
          <SheetOption icon="car-arrow-right" title="Publicar un viaje" sub="Ofrece tus lugares libres" onPress={onPublish} />
        </View>
      </View>
    </Modal>
  );
}

function SheetOption({ icon, title, sub, onPress }: { icon: IconName; title: string; sub: string; onPress: () => void }) {
  return (
    <ScaleButton onPress={onPress} label={title} style={styles.sheetOption} containerStyle={styles.sheetOptionOuter}>
      <View style={styles.sheetIcon}>
        <MaterialCommunityIcons name={icon} size={24} color={C.primary} />
      </View>
      <Text style={styles.sheetOptionTitle}>{title}</Text>
      <Text style={styles.sheetOptionSub}>{sub}</Text>
    </ScaleButton>
  );
}

/** Alto de la barra sin la zona segura (para reservar espacio si hace falta). */
export const TAB_BAR_HEIGHT = 64;

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: C.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.borderSubtle,
    paddingTop: 6,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', minHeight: 52, gap: 2 },
  label: { fontSize: 11, fontWeight: '500', color: C.textSecondary },
  labelActive: { color: C.primary, fontWeight: '700' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: C.primary,
    borderWidth: 2,
    borderColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeCritical: { backgroundColor: C.error },
  badgeText: { fontSize: 10, fontWeight: '700', color: C.textInverse, fontVariant: ['tabular-nums'] },
  fab: {
    width: 56,
    height: 56,
    marginTop: -26,
    borderRadius: 28,
    backgroundColor: C.primary,
    borderWidth: 2,
    borderColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    ...THEME.shadows.hover,
  },

  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(15,23,42,0.4)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: C.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 14,
  },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: C.borderSubtle },
  sheetTitle: { fontSize: 18, fontWeight: '700', color: C.textPrimary },
  sheetRow: { flexDirection: 'row', gap: 12 },
  sheetOptionOuter: { flex: 1 },
  sheetOption: {
    padding: 14,
    borderRadius: THEME.borderRadius.lg,
    borderWidth: 1,
    borderColor: C.border,
    gap: 6,
  },
  sheetIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: C.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  sheetOptionTitle: { fontSize: 15, fontWeight: '700', color: C.textPrimary },
  sheetOptionSub: { fontSize: 13, color: C.textSecondary, lineHeight: 18 },
});
