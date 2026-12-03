/** Lista de accesos de las pestañas Seguridad y Perfil. */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { THEME } from '../../constants/theme';
import { SectionBadge } from '../SectionBadge';

const C = THEME.colors;
type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

export function HubSection({ title, children }: { title: string; children: React.ReactNode }) {
  const items = React.Children.toArray(children).filter(Boolean);
  if (items.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.card}>
        {items.map((child, i) => (
          <View key={i} style={i > 0 ? styles.divider : undefined}>
            {child}
          </View>
        ))}
      </View>
    </View>
  );
}

export function HubRow({
  icon,
  title,
  sub,
  status,
  badge = 0,
  critical = false,
  tone = 'default',
  onPress,
}: {
  icon: IconName;
  title: string;
  sub?: string;
  /** Estado a la derecha (p. ej. "Configurado"). */
  status?: { text: string; ok: boolean };
  badge?: number;
  critical?: boolean;
  tone?: 'default' | 'danger';
  onPress: () => void;
}) {
  const danger = tone === 'danger';
  return (
    <TouchableOpacity
      style={styles.row}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={[title, sub, status?.text, badge > 0 ? `${badge} avisos` : null].filter(Boolean).join(', ')}
    >
      <View style={[styles.icon, danger && styles.iconDanger]}>
        <MaterialCommunityIcons name={icon} size={20} color={danger ? C.error : C.primary} />
      </View>
      <View style={styles.text}>
        <Text style={[styles.title, danger && styles.titleDanger]}>{title}</Text>
        {!!sub && (
          <Text style={styles.sub} numberOfLines={2}>
            {sub}
          </Text>
        )}
      </View>
      {status && (
        <View style={[styles.status, status.ok ? styles.statusOk : styles.statusWarn]}>
          <Text style={[styles.statusText, { color: status.ok ? C.success : C.textPrimary }]}>{status.text}</Text>
        </View>
      )}
      <SectionBadge count={badge} critical={critical} variant="inline" />
      {!danger && <MaterialCommunityIcons name="chevron-right" size={20} color={C.textMuted} />}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: C.textSecondary, paddingHorizontal: 4 },
  card: {
    backgroundColor: C.surface,
    borderRadius: THEME.borderRadius.lg,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 14,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.borderSubtle },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 10 },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: C.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconDanger: { backgroundColor: C.errorBg },
  text: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '600', color: C.textPrimary },
  titleDanger: { color: C.error },
  sub: { fontSize: 13, color: C.textSecondary, lineHeight: 18 },
  status: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  statusOk: { backgroundColor: C.successBg },
  statusWarn: { backgroundColor: C.warningBg },
  statusText: { fontSize: 12, fontWeight: '600' },
});
