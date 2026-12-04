/**
 * Calificación promedio del conductor (RF-27) para decidir con quién viajar.
 * Sin calificaciones todavía muestra "Nuevo en EcoRuta" en lugar de un 0 engañoso.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { THEME } from '../../constants/theme';

interface Props {
  /** La API puede mandarlo como número o como texto ("4.80"). */
  rating: number | string | null | undefined;
  size?: 'sm' | 'md';
  /** Cuántas calificaciones respaldan el promedio (4.8 de 2 no pesa igual que de 40). */
  count?: number;
}

export const parseRating = (r: Props['rating']): number | null => {
  if (r === null || r === undefined || r === '') return null;
  const n = typeof r === 'number' ? r : Number(r);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export const DriverRating: React.FC<Props> = ({ rating, size = 'sm', count }) => {
  const value = parseRating(rating);
  const md = size === 'md';

  if (value === null) {
    return (
      <View style={[styles.newTag, md && styles.newTagMd]} accessibilityLabel="Conductor nuevo, todavía sin calificaciones">
        <Text style={[styles.newText, md && styles.textMd]}>{md ? 'Nuevo en EcoRuta' : 'Nuevo'}</Text>
      </View>
    );
  }

  const shown = value.toLocaleString('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <View
      style={styles.row}
      accessibilityLabel={`Calificación promedio ${shown} de 5${count ? `, ${count} ${count === 1 ? 'calificación' : 'calificaciones'}` : ''}`}
    >
      <MaterialCommunityIcons name="star" size={md ? 16 : 14} color={THEME.colors.accent} />
      <Text style={[styles.value, md && styles.textMd]}>{shown}</Text>
      {count ? (
        <Text style={[styles.count, md && styles.countMd]}>
          {md ? ` · ${count} ${count === 1 ? 'calificación' : 'calificaciones'}` : ` (${count})`}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 2, flexShrink: 0 },
  value: { fontSize: 13, fontWeight: '700', color: THEME.colors.textPrimary, fontVariant: ['tabular-nums'] },
  textMd: { fontSize: 14 },
  count: { fontSize: 12, color: THEME.colors.textSecondary, fontVariant: ['tabular-nums'] },
  countMd: { fontSize: 13 },
  newTag: {
    flexShrink: 0,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: THEME.colors.surfaceAlt,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  newTagMd: { paddingHorizontal: 8, paddingVertical: 3 },
  newText: { fontSize: 11, fontWeight: '600', color: THEME.colors.textSecondary },
});
