/**
 * Selector de hora con ruedas (como el de la alarma del teléfono): hora,
 * minutos y a. m./p. m. se deslizan con el dedo; el usuario nunca escribe.
 * Devuelve la hora en formato "HH:MM" (24 h), el mismo que ya usaba el
 * formulario, así las validaciones no cambian.
 *
 * Si se da `minDateTime` (por ejemplo, ahora + 30 min cuando el viaje es hoy),
 * las horas anteriores se ven en gris y «Listo» avisa que no están disponibles.
 * Funciona igual en Android, iOS y web (sin librerías nativas).
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { THEME } from '../constants/theme';
import { Button, Sheet } from './trust/ui';
import { WheelColumn, WHEEL_ITEM_H, type WheelItem } from './WheelColumn';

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
const MINUTOS = Array.from({ length: 60 }, (_, i) => i);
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
  const [h12, setH12] = useState(7);
  const [min, setMin] = useState(30);
  const [pm, setPm] = useState(false);

  /** ¿La hora h24:mm del día seleccionado ya no se permite? */
  const bloqueada = (h24: number, mm: number) => {
    if (!minDateTime || !selectedDate) return false;
    const t = new Date(selectedDate);
    t.setHours(h24, mm, 0, 0);
    return t.getTime() < minDateTime.getTime();
  };

  const abrir = () => {
    const p = partes(value) ?? { h12: 7, m: 30, pm: false };
    setH12(p.h12);
    setMin(p.m);
    setPm(p.pm);
    setOpen(true);
  };

  const elegido = `${dos(a24(h12, pm))}:${dos(min)}`;
  const elegidoInvalido = bloqueada(a24(h12, pm), min);

  const itemsHora: WheelItem[] = HORAS.map((h) => ({
    key: `h${h}`, label: String(h), disabled: MINUTOS.every((mm) => bloqueada(a24(h, pm), mm)),
  }));
  const itemsMin: WheelItem[] = MINUTOS.map((mm) => ({ key: `m${mm}`, label: dos(mm), disabled: bloqueada(a24(h12, pm), mm) }));
  const itemsAmPm: WheelItem[] = [
    { key: 'am', label: 'a. m.', disabled: HORAS.every((h) => MINUTOS.every((mm) => bloqueada(a24(h, false), mm))) },
    { key: 'pm', label: 'p. m.' },
  ];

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
        {open ? (
          <View style={s.wheels}>
            {/* Franja de la opción elegida, detrás de las ruedas */}
            <View pointerEvents="none" style={s.band} />
            <WheelColumn
              accessibilityLabel="Hora"
              items={itemsHora}
              selectedIndex={HORAS.indexOf(h12)}
              onChange={(i) => setH12(HORAS[i])}
            />
            <Text style={s.colon}>:</Text>
            <WheelColumn
              accessibilityLabel="Minutos"
              items={itemsMin}
              selectedIndex={min}
              onChange={(i) => setMin(MINUTOS[i])}
            />
            <WheelColumn
              accessibilityLabel="a. m. o p. m."
              width={92}
              items={itemsAmPm}
              selectedIndex={pm ? 1 : 0}
              onChange={(i) => setPm(i === 1)}
            />
          </View>
        ) : null}
        <Text style={s.hint}>
          Desliza cada rueda o toca un número.
          {minDateTime && selectedDate ? ' Las horas en gris ya no están disponibles para este día.' : ''}
        </Text>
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
  wheels: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4, marginVertical: 6 },
  band: {
    position: 'absolute', left: 0, right: 0, height: WHEEL_ITEM_H, top: WHEEL_ITEM_H * 2,
    borderRadius: 12, backgroundColor: THEME.colors.primarySoft, borderWidth: 1, borderColor: THEME.colors.border,
  },
  colon: { fontSize: 24, fontWeight: '700', color: THEME.colors.textPrimary, marginHorizontal: -4 },
  hint: { fontSize: 12, color: THEME.colors.textSecondary, textAlign: 'center', marginTop: 6 },
});
