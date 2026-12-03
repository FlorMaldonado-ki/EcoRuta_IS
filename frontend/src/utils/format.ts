/**
 * Formato de números para la app (independiente de Intl, que no siempre está
 * completo en Android): separador de miles "," y decimales ".", como en es-MX.
 */

/** 12450.7 → "12,451" · 1.2286 → "1.229" (decimales máximos, sin ceros sobrantes). */
export function formatNumber(value: number, maxDecimals = 0): string {
  if (!Number.isFinite(value)) return '0';
  const factor = 10 ** maxDecimals;
  const rounded = Math.round((Math.abs(value) + Number.EPSILON) * factor) / factor;
  const [int, dec = ''] = rounded.toFixed(maxDecimals).split('.');
  const withThousands = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const decimals = dec.replace(/0+$/, '');
  return `${value < 0 && rounded !== 0 ? '-' : ''}${withThousands}${decimals ? `.${decimals}` : ''}`;
}

/** Kilogramos de CO₂: 3 decimales si es poco (1.229 kg), 1 si es mediano, enteros si es mucho (12,450 kg). */
export function formatKg(kg: number): string {
  const abs = Math.abs(kg);
  const decimals = abs < 100 ? 3 : abs < 10_000 ? 1 : 0;
  return `${formatNumber(kg, decimals)} kg`;
}

/** Kilómetros: 1 decimal (12,345.6 km). */
export const formatKm = (km: number) => `${formatNumber(km, 1)} km`;

/**
 * Hora en formato de 12 horas como se escribe en español: "1:03 a. m.".
 * No depende del ICU del dispositivo (que varía entre "a.m.", "a. m." y "a.\u202fm.").
 * Usa espacios duros para que la hora no se parta en dos líneas.
 */
export function formatTime(value: string | number | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m}\u00A0${h < 12 ? 'a.\u00A0m.' : 'p.\u00A0m.'}`;
}

/**
 * Día relativo para viajes: "Hoy", "Mañana" o "jue 4 dic". El mismo criterio en la
 * búsqueda, el inicio y Mis viajes.
 */
export function formatDay(value: string | number | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  if (d.toDateString() === today.toDateString()) return 'Hoy';
  if (d.toDateString() === tomorrow.toDateString()) return 'Mañana';
  return d
    .toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })
    .replace(/\./g, '')
    .replace(',', '');
}
