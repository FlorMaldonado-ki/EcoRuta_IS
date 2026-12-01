/**
 * Selector de hora tipo reloj: el usuario toca la hora, los minutos (de 5 en 5)
 * y a. m./p. m.; nunca escribe. Devuelve la hora en formato "HH:MM" (24 h),
 * el mismo que ya usaba el formulario, así las validaciones no cambian.
 *
 * Si se da `minDateTime` (por ejemplo, ahora + 30 min cuando el viaje es hoy),
 * las horas anteriores aparecen deshabilitadas.
 * Funciona igual en Android, iOS y web (sin librerías nativas).
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { THEME } from '../constants/theme';
import { Button, Sheet } from './trust/ui';

interface Props {
  label: string;
  /** "HH:MM" en 24 h, o '' si aún no se elige. */
  value: string;
  onChange: (hhmm: string) => void;
  /** Fecha y hora mínimas permitidas para el día seleccionado (null = sin límite). */
  minDateTime?: Date | null;
  /** Día seleccionado (para comparar con minDateTime). */
  selectedDate?: Date | null;
}

const HORAS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTOS = Array.from({ length: 12 }, (_, i) => i * 5);
const dos = (n: number) => String(n).padStart(2, '0');

/** "HH:MM" → { h12, m, pm } */
function partes(hhmm: string) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const h = Number(m[1]);
  return { h12: h % 12 === 0 ? 12 : h % 12, m: Number(m[2]), pm: h >= 12 };
}
const a24 = (h12: number, pm: boolean) => (h12 % 12) + (pm ? 12 : 0);

/** Texto amigable: «7:30 a. m.» */
export function formatHora(hhmm: string) {
  const p = partes(hhmm);
  if (!p) return '';
  return `${p.h12}:${dos(p.m)} ${p.pm ? 'p. m.' : 'a. m.'}`;
}

export const TimePickerField: React.FC<Props> = ({ label, value, onChange, minDateTime = null, selectedDate = null }) => {
  const [open, setOpen] = useState(false);
  const inicial = partes(value) ?? { h12: 7, m: 30, pm: false };
  const [h12, setH12] = useState(inicial.h12);
  const [min, setMin] = useState(inicial.m - (inicial.m % 5));
  const [pm, setPm] = useState(inicial.pm);

  /** ¿La hora h24:mm del día seleccionado ya no se permite? */
  const bloqueada = (h24: number, mm: number) => {
    if (!minDateTime || !selectedDate) return false;
    const t = new Date(selectedDate);
    t.setHours(h24, mm, 0, 0);
    return t.getTime() < minDateTime.getTime();
  };
  const horaBloqueada = (h: number, esPm: boolean) => MINUTOS.every((mm) => bloqueada(a24(h, esPm), mm));

  const abrir = () => {
    const p = partes(value) ?? inicial;
    setH12(p.h12);
    setMin(p.m - (p.m % 5));
    setPm(p.pm);
    setOpen(true);
  };

  const elegido = `${dos(a24(h12, pm))}:${dos(min)}`;
  const elegidoInvalido = bloqueada(a24(h12, pm), min);

  return (
    <View style={s.wrap}>
      <Text style={s.label}>{label}</Text>
      <TouchableOpacity
        style={s.field}
        onPress={abrir}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? formatHora(value) : 'sin elegir'}. Toca para cambiarla.`}
      >
        <MaterialCommunityIcons name="clock-time-four-outline" size={20} color={THEME.colors.primary} />
        <Text style={[s.fieldText, !value && s.placeholder]}>{value ? formatHora(value) : 'Elige la hora'}</Text>
        <MaterialCommunityIcons name="chevron-down" size={20} color={THEME.colors.textSecondary} />
      </TouchableOpacity>

      <Sheet
        visible={open}
        title="Hora de salida"
        icon="clock-time-four-outline"
        onClose={() => setOpen(false)}
        footer={(
          <Button
            label={elegidoInvalido ? 'Esa hora ya no está disponible' : `Listo · ${formatHora(elegido)}`}
            icon="check"
            disabled={elegidoInvalido}
            onPress={() => { onChange(elegido); setOpen(false); }}
          />
        )}
      >
        <Text style={s.preview} accessibilityLiveRegion="polite">{formatHora(elegido)}</Text>

        <View style={s.ampm}>
          {[false, true].map((esPm) => (
            <TouchableOpacity
              key={esPm ? 'pm' : 'am'}
              style={[s.ampmBtn, pm === esPm && s.chipOn]}
              onPress={() => setPm(esPm)}
              accessibilityRole="button"
              accessibilityState={{ selected: pm === esPm }}
            >
              <Text style={[s.ampmText, pm === esPm && s.chipTextOn]}>{esPm ? 'p. m.' : 'a. m.'}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={s.group}>Hora</Text>
        <View style={s.grid}>
          {HORAS.map((h) => {
            const off = horaBloqueada(h, pm);
            const on = h === h12;
            return (
              <TouchableOpacity
                key={h}
                style={[s.chip, on && s.chipOn, off && s.chipOff]}
                onPress={() => setH12(h)}
                disabled={off}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled: off }}
                accessibilityLabel={`${h} ${pm ? 'p. m.' : 'a. m.'}`}
              >
                <Text style={[s.chipText, on && s.chipTextOn, off && s.chipTextOff]}>{h}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={s.group}>Minutos</Text>
        <View style={s.grid}>
          {MINUTOS.map((mm) => {
            const off = bloqueada(a24(h12, pm), mm);
            const on = mm === min;
            return (
              <TouchableOpacity
                key={mm}
                style={[s.chip, on && s.chipOn, off && s.chipOff]}
                onPress={() => setMin(mm)}
                disabled={off}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled: off }}
                accessibilityLabel={`${mm} minutos`}
              >
                <Text style={[s.chipText, on && s.chipTextOn, off && s.chipTextOff]}>:{dos(mm)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {minDateTime && selectedDate ? (
          <Text style={s.hint}>Las horas en gris ya no están disponibles para este día.</Text>
        ) : null}
      </Sheet>
    </View>
  );
};

const s = StyleSheet.create({
  wrap: { marginBottom: 14 },
  label: { fontSize: 13, fontWeight: '700', color: THEME.colors.textPrimary, marginBottom: 8 },
  field: {
    flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderColor: THEME.colors.border,
    borderRadius: THEME.borderRadius.md, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: THEME.colors.surface,
  },
  fieldText: { flex: 1, fontSize: 16, fontWeight: '700', color: THEME.colors.textPrimary },
  placeholder: { color: THEME.colors.textSecondary, fontWeight: '400' },
  preview: { fontSize: 34, fontWeight: '800', color: THEME.colors.primary, textAlign: 'center', marginBottom: 12 },
  ampm: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  ampmBtn: {
    flex: 1, paddingVertical: 10, borderRadius: THEME.borderRadius.md, borderWidth: 1.5,
    borderColor: THEME.colors.border, alignItems: 'center', backgroundColor: THEME.colors.surfaceAlt,
  },
  ampmText: { fontSize: 15, fontWeight: '700', color: THEME.colors.textPrimary },
  group: { fontSize: 13, fontWeight: '700', color: THEME.colors.textSecondary, marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: {
    width: '22%', paddingVertical: 10, borderRadius: THEME.borderRadius.md, borderWidth: 1.5,
    borderColor: THEME.colors.border, alignItems: 'center', backgroundColor: THEME.colors.surfaceAlt,
  },
  chipOn: { backgroundColor: THEME.colors.primary, borderColor: THEME.colors.primary },
  chipOff: { opacity: 0.35 },
  chipText: { fontSize: 15, fontWeight: '700', color: THEME.colors.textPrimary },
  chipTextOn: { color: '#fff' },
  chipTextOff: { color: THEME.colors.textSecondary },
  hint: { fontSize: 12, color: THEME.colors.textSecondary, textAlign: 'center' },
});
