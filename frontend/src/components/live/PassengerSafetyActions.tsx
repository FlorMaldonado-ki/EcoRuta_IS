/**
 * Acciones de seguridad del pasajero durante el viaje en vivo:
 *  - Compartir viaje: manda conductor, auto, placas, ruta y hora estimada de llegada
 *    (hoja de compartir del teléfono; en web, WhatsApp con su contacto si lo tiene).
 *  - Mi contacto: llama al contacto de emergencia; si no hay, lleva a registrarlo.
 *  - 911: pide confirmación y abre la llamada.
 */
import React, { useEffect, useState } from 'react';
import { Linking, Platform, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { THEME } from '../../constants/theme';
import { getEmergencyContact } from '../../services/trustService';
import { confirmAction, notify } from '../../utils/notify';
import { formatTime } from '../../utils/format';
import type { TripDTO } from '../../types/api';
import type { EmergencyContact } from '../../types/trust';

interface Props {
  trip: TripDTO;
  /** Minutos que faltan para llegar al destino (del seguimiento). */
  etaMin: number | null;
  onAddContact: () => void;
}

function shareMessage(trip: TripDTO, etaMin: number | null): string {
  const auto = [trip.vehicle.brand, trip.vehicle.model].filter(Boolean).join(' ');
  const color = trip.vehicle.color ? ` ${trip.vehicle.color}` : '';
  const placas = trip.vehicle.plates ? `, placas ${trip.vehicle.plates}` : '';
  const llegada = etaMin !== null && etaMin > 0 ? ` Llego aprox. a las ${formatTime(new Date(Date.now() + etaMin * 60_000))}.` : '';
  return `Voy en EcoRuta Escolar con ${trip.driver.fullName} en un ${auto}${color}${placas}. `
    + `Ruta: ${trip.origin.text} → ${trip.destination.text}.${llegada}`;
}

export const PassengerSafetyActions: React.FC<Props> = ({ trip, etaMin, onAddContact }) => {
  // undefined = cargando; null = no tiene contacto registrado.
  const [contact, setContact] = useState<EmergencyContact | null | undefined>(undefined);
  useEffect(() => {
    let vivo = true;
    getEmergencyContact()
      .then((r) => vivo && setContact(r.contact))
      .catch(() => vivo && setContact(null));
    return () => {
      vivo = false;
    };
  }, []);

  const llamar = (numero: string) =>
    Linking.openURL(`tel:${numero}`).catch(() =>
      notify('No se pudo abrir la llamada', `Marca al ${numero} desde tu teléfono.`),
    );

  const compartir = async () => {
    const message = shareMessage(trip, etaMin);
    if (Platform.OS === 'web') {
      const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { share?: (d: { text: string }) => Promise<void> }) : null;
      if (nav?.share) {
        await nav.share({ text: message }).catch(() => {});
        return;
      }
      const destino = contact ? `52${contact.phone}` : '';
      window.open(`https://wa.me/${destino}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
      return;
    }
    await Share.share({ message }).catch(() => {});
  };

  const llamarContacto = () => {
    if (!contact) {
      onAddContact();
      return;
    }
    confirmAction(`Llamar a ${contact.name}`, `Tu contacto de emergencia (${contact.relationshipLabel}).`, 'Llamar', () => void llamar(contact.phone));
  };

  const llamar911 = () =>
    confirmAction('Llamar al 911', 'Se abrirá la llamada a emergencias.', 'Llamar al 911', () => void llamar('911'));

  const contactoLabel = contact === undefined ? 'Mi contacto' : contact ? contact.name.split(' ')[0] : 'Agregar contacto';

  return (
    <View style={styles.row}>
      <TouchableOpacity style={styles.action} onPress={compartir} accessibilityRole="button" accessibilityLabel="Compartir mi viaje">
        <MaterialCommunityIcons name="share-variant" size={20} color={THEME.colors.primary} />
        <Text style={styles.label} numberOfLines={1}>Compartir</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.action}
        onPress={llamarContacto}
        disabled={contact === undefined}
        accessibilityRole="button"
        accessibilityLabel={contact ? `Llamar a ${contact.name}, tu contacto de emergencia` : 'Agregar contacto de emergencia'}
      >
        <MaterialCommunityIcons name={contact === null ? 'account-plus-outline' : 'phone-outline'} size={20} color={THEME.colors.primary} />
        <Text style={styles.label} numberOfLines={1}>{contactoLabel}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={[styles.action, styles.sos]} onPress={llamar911} accessibilityRole="button" accessibilityLabel="Llamar al 911">
        <MaterialCommunityIcons name="phone-alert" size={20} color={THEME.colors.error} />
        <Text style={[styles.label, styles.sosLabel]}>911</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, marginTop: 14 },
  // Ícono arriba y texto abajo: así "Compartir" cabe también en pantallas de 320 px.
  action: {
    flex: 1,
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: THEME.borderRadius.md,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    backgroundColor: THEME.colors.surface,
  },
  label: { fontSize: 13, fontWeight: '600', color: THEME.colors.primary, textAlign: 'center' },
  // flexGrow/flexShrink/flexBasis explícitos: con `flex: 0` el botón se colapsa en web.
  sos: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', paddingHorizontal: 18, borderColor: THEME.colors.errorBorder, backgroundColor: THEME.colors.errorBg },
  sosLabel: { color: THEME.colors.error, fontWeight: '700' },
});
