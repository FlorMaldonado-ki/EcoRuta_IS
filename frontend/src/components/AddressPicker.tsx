/**
 * Selector del punto de salida/llegada de la ruta del conductor.
 *   1. "Usar mi ubicación actual": permiso → GPS → dirección legible.
 *   2. "Buscar una dirección": sugerencias de OpenStreetMap en la zona de Morelia.
 * El punto elegido siempre trae coordenadas reales (antes una dirección escrita
 * se guardaba con las del Centro de Morelia y la distancia salía mal). El nombre
 * se puede ajustar sin perder las coordenadas.
 */
import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { THEME } from '../constants/theme';
import { InputField } from './InputField';
import { ApiError } from '../services/apiClient';
import { errorMessage } from '../services/tripService';
import {
  distanceKm, getCurrentCoords, LocationError, reversePlace, searchPlaces, type GeoResult,
} from '../services/geoService';
import type { Place } from '../types/api';

/** Lejos del campus no tiene sentido un carpool escolar (y la API limita la distancia). */
export const MAX_KM_FROM_CAMPUS = 50;
const MIN_KM_FROM_CAMPUS = 0.2;

interface AddressPickerProps {
  value: Place | null;
  onChange: (place: Place | null) => void;
  campus: { lat: number; lng: number; name: string };
  /** "Punto de partida" o "Punto de llegada" */
  label: string;
  error?: string | null;
}

const coordsText = (p: { lat: number; lng: number }) => `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;

export const AddressPicker: React.FC<AddressPickerProps> = ({ value, onChange, campus, label, error }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeoResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  /** Revisa que el punto quede dentro de la zona de servicio antes de aceptarlo. */
  const elegir = (p: Place) => {
    const km = distanceKm(p, campus);
    if (km > MAX_KM_FROM_CAMPUS) {
      setMessage(`Ese punto está a ${Math.round(km)} km del campus. Elige uno a menos de ${MAX_KM_FROM_CAMPUS} km.`);
      return;
    }
    if (km < MIN_KM_FROM_CAMPUS) {
      setMessage(`Ese punto es el mismo campus (${campus.name}). Elige tu casa, colonia o un punto de referencia.`);
      return;
    }
    setMessage(null);
    setResults(null);
    setQuery('');
    onChange({ text: p.text.slice(0, 160), lat: p.lat, lng: p.lng });
  };

  const usarUbicacion = async () => {
    setLocating(true);
    setMessage(null);
    setResults(null);
    try {
      const pos = await getCurrentCoords();
      let texto = 'Mi ubicación actual';
      try {
        const r = await reversePlace(pos.lat, pos.lng);
        if (!r.inServiceArea) {
          setMessage('Tu ubicación actual está fuera de la zona de servicio (Morelia y alrededores). Busca la dirección a mano.');
          return;
        }
        if (r.place?.text) texto = r.place.text;
      } catch {
        // Sin dirección legible se guarda la ubicación igual; el nombre se puede escribir abajo.
      }
      elegir({ text: texto, lat: Math.round(pos.lat * 1e6) / 1e6, lng: Math.round(pos.lng * 1e6) / 1e6 });
    } catch (err) {
      setMessage(err instanceof LocationError ? err.message : errorMessage(err));
    } finally {
      setLocating(false);
    }
  };

  const buscar = async () => {
    const q = query.replace(/\s+/g, ' ').trim();
    if (q.length < 3) {
      setMessage('Escribe al menos 3 caracteres (calle, colonia o lugar).');
      return;
    }
    setSearching(true);
    setMessage(null);
    try {
      const lista = await searchPlaces(q);
      setResults(lista);
      if (lista.length === 0) setMessage('No encontramos esa dirección en Morelia. Prueba con calle y colonia, o con un lugar conocido.');
    } catch (err) {
      setResults(null);
      setMessage(err instanceof ApiError && err.code === 'GEO_NO_DISPONIBLE'
        ? 'El buscador de direcciones no responde ahora. Intenta en unos segundos o usa tu ubicación actual.'
        : errorMessage(err));
    } finally {
      setSearching(false);
    }
  };

  if (value) {
    return (
      <View style={[styles.selected, error ? styles.selectedError : null]}>
        <View style={styles.row}>
          <MaterialCommunityIcons name="map-marker-check" size={22} color={THEME.colors.success} />
          <Text style={styles.selectedTitle}>{label} elegido</Text>
          <TouchableOpacity onPress={() => onChange(null)} style={styles.changeBtn} accessibilityRole="button" accessibilityLabel={`Cambiar ${label.toLowerCase()}`}>
            <Text style={styles.changeText}>Cambiar</Text>
          </TouchableOpacity>
        </View>
        <InputField
          label="Nombre o referencia"
          value={value.text}
          onChangeText={(t) => onChange({ ...value, text: t.slice(0, 160) })}
          placeholder="Ej. Casa, Oxxo de Camelinas"
          iconName="pencil"
          helperText={`Puedes ajustar el nombre; la ubicación se conserva (${coordsText(value)} · ${distanceKm(value, campus).toFixed(1)} km del campus).`}
          error={error ?? undefined}
          maxLength={160}
        />
      </View>
    );
  }

  return (
    <View>
      <TouchableOpacity
        style={[styles.gpsBtn, locating && styles.disabled]}
        onPress={usarUbicacion}
        disabled={locating || searching}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Usar mi ubicación actual"
        accessibilityState={{ busy: locating }}
      >
        {locating ? <ActivityIndicator color={THEME.colors.primary} /> : <MaterialCommunityIcons name="crosshairs-gps" size={20} color={THEME.colors.primary} />}
        <Text style={styles.gpsText}>{locating ? 'Obteniendo tu ubicación…' : 'Usar mi ubicación actual'}</Text>
      </TouchableOpacity>

      <View style={styles.divider}>
        <View style={styles.line} />
        <Text style={styles.dividerText}>o busca una dirección</Text>
        <View style={styles.line} />
      </View>

      <InputField
        label="Dirección, colonia o lugar"
        value={query}
        onChangeText={(t) => { setQuery(t.slice(0, 120)); setMessage(null); }}
        onSubmitEditing={buscar}
        returnKeyType="search"
        placeholder="Ej. Av. Camelinas 1500, Félix Ireta"
        iconName="magnify"
        required={false}
      />
      <TouchableOpacity
        style={[styles.searchBtn, (searching || locating) && styles.disabled]}
        onPress={buscar}
        disabled={searching || locating}
        activeOpacity={0.85}
        accessibilityRole="button"
      >
        {searching ? <ActivityIndicator color={THEME.colors.primary} /> : <MaterialCommunityIcons name="magnify" size={18} color={THEME.colors.primary} />}
        <Text style={styles.searchText}>{searching ? 'Buscando…' : 'Buscar'}</Text>
      </TouchableOpacity>

      {results && results.length > 0 ? (
        <View style={styles.results} accessibilityRole="list">
          <Text style={styles.resultsHint}>Elige la dirección correcta:</Text>
          {results.map((r, i) => (
            <TouchableOpacity
              key={`${r.lat},${r.lng},${i}`}
              style={styles.result}
              onPress={() => elegir(r)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={r.text}
            >
              <MaterialCommunityIcons name="map-marker-outline" size={20} color={THEME.colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.resultTitle} numberOfLines={2}>{r.text}</Text>
                <Text style={styles.resultDetail} numberOfLines={1}>{r.detail}</Text>
              </View>
            </TouchableOpacity>
          ))}
          <Text style={styles.attribution}>Direcciones © colaboradores de OpenStreetMap</Text>
        </View>
      ) : null}

      {message || error ? (
        <View style={styles.messageBox} accessibilityRole="alert">
          <MaterialCommunityIcons name="alert-circle-outline" size={18} color={THEME.colors.error} />
          <Text style={styles.messageText}>{message ?? error}</Text>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  selected: { borderWidth: 1.5, borderColor: THEME.colors.successBorder, backgroundColor: THEME.colors.successBg, borderRadius: THEME.borderRadius.md, padding: 12, marginBottom: 12 },
  selectedError: { borderColor: THEME.colors.error, backgroundColor: THEME.colors.errorBg },
  selectedTitle: { flex: 1, fontSize: 14, fontWeight: '800', color: THEME.colors.textPrimary },
  changeBtn: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 8 },
  changeText: { fontSize: 14, fontWeight: '800', color: THEME.colors.primary },
  // Atajo con contorno: el botón guinda sólido de la pantalla es el que avanza.
  gpsBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, borderRadius: THEME.borderRadius.md, borderWidth: 1.5, borderColor: THEME.colors.primary, backgroundColor: THEME.colors.surface, marginBottom: 12 },
  gpsText: { fontSize: 15, fontWeight: '700', color: THEME.colors.primary },
  disabled: { opacity: 0.6 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  line: { flex: 1, height: 1, backgroundColor: THEME.colors.border },
  dividerText: { fontSize: 12, fontWeight: '700', color: THEME.colors.textMuted },
  searchBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, borderRadius: THEME.borderRadius.md, borderWidth: 1.5, borderColor: THEME.colors.primary, marginTop: -4, marginBottom: 12 },
  searchText: { fontSize: 14, fontWeight: '800', color: THEME.colors.primary },
  results: { borderWidth: 1, borderColor: THEME.colors.border, borderRadius: THEME.borderRadius.md, backgroundColor: THEME.colors.surface, marginBottom: 12, overflow: 'hidden' },
  resultsHint: { fontSize: 12, fontWeight: '700', color: THEME.colors.textSecondary, padding: 10, paddingBottom: 4 },
  result: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, minHeight: 56, borderTopWidth: 1, borderTopColor: THEME.colors.border },
  resultTitle: { fontSize: 14, fontWeight: '700', color: THEME.colors.textPrimary },
  resultDetail: { fontSize: 12, color: THEME.colors.textMuted, marginTop: 2 },
  attribution: { fontSize: 10, color: THEME.colors.textMuted, padding: 8, textAlign: 'right' },
  messageBox: { flexDirection: 'row', gap: 8, padding: 10, borderRadius: THEME.borderRadius.md, backgroundColor: THEME.colors.errorBg, borderWidth: 1, borderColor: THEME.colors.errorBorder, marginBottom: 12, alignItems: 'flex-start' },
  messageText: { flex: 1, fontSize: 13, color: THEME.colors.error, lineHeight: 19 },
});
