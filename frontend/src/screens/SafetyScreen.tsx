/**
 * Pestaña Seguridad: lo que ayuda a viajar con confianza. Reúne el contacto de
 * emergencia, las calificaciones y cómo reportar a alguien (antes en el menú lateral).
 */
import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Header } from '../components/Header';
import { NotificationBell } from '../components/NotificationBell';
import { ActiveTripBanner } from '../components/ActiveTripBanner';
import { HubRow, HubSection } from '../components/nav/HubList';
import { THEME } from '../constants/theme';
import { getEmergencyContact, getMyReceivedRatings } from '../services/trustService';
import { formatNumber } from '../utils/format';
import { confirmAction, notify } from '../utils/notify';
import type { EmergencyContact } from '../types/trust';
import type { TripDTO, UserDTO } from '../types/api';

interface Props {
  currentUser: UserDTO;
  onOpenNotifications: () => void;
  onOpenEmergencyContact: () => void;
  onOpenRatings: () => void;
  onOpenMyTrips: () => void;
  onOpenLive: (trip: TripDTO) => void;
}

export const SafetyScreen: React.FC<Props> = ({
  currentUser,
  onOpenNotifications,
  onOpenEmergencyContact,
  onOpenRatings,
  onOpenMyTrips,
  onOpenLive,
}) => {
  // undefined = cargando; null = no tiene.
  const [contact, setContact] = useState<EmergencyContact | null | undefined>(undefined);
  const [rating, setRating] = useState<{ average: number | null; count: number } | null>(null);

  useEffect(() => {
    let vigente = true;
    getEmergencyContact()
      .then((r) => vigente && setContact(r.contact))
      .catch(() => vigente && setContact(undefined));
    getMyReceivedRatings(1)
      .then((r) => vigente && setRating({ average: r.summary.average, count: r.summary.count }))
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, []);

  const contactSub =
    contact === undefined
      ? 'A quién avisamos si algo pasa en un viaje'
      : contact
        ? `${contact.name} · ${contact.relationshipOther ?? contact.relationshipLabel}`
        : 'Aún no lo registras. Toma un minuto.';

  const ratingSub = rating
    ? rating.average != null
      ? `★ ${formatNumber(rating.average, 1)} de promedio · ${rating.count} ${rating.count === 1 ? 'calificación' : 'calificaciones'}`
      : 'Todavía nadie te ha calificado'
    : 'Lo que opinan quienes viajaron contigo';

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Header showCampusBadge={false} rightElement={<NotificationBell onPress={onOpenNotifications} />} />

      <View style={styles.body}>
        <View style={styles.intro}>
          <Text style={styles.title} accessibilityRole="header">
            Seguridad
          </Text>
          <Text style={styles.lead}>
            Todos en EcoRuta están verificados con su correo del Tec y un documento. Aquí cuidas lo demás.
          </Text>
        </View>

        <ActiveTripBanner currentUser={currentUser} onOpen={onOpenLive} />

        <HubSection title="Antes de viajar">
          <HubRow
            icon="account-heart-outline"
            title="Contacto de emergencia"
            sub={contactSub}
            status={contact === undefined ? undefined : contact ? { text: 'Listo', ok: true } : { text: 'Pendiente', ok: false }}
            onPress={onOpenEmergencyContact}
          />
        </HubSection>

        <HubSection title="Confianza">
          <HubRow icon="star-outline" title="Mis calificaciones" sub={ratingSub} onPress={onOpenRatings} />
          <HubRow
            icon="flag-outline"
            title="Reportar a alguien"
            sub="Elige el viaje y la persona en tus viajes completados."
            onPress={onOpenMyTrips}
          />
        </HubSection>

        {/* El 911 a un toque (con confirmación), igual que en el viaje en vivo. */}
        <View style={styles.note}>
          <TouchableOpacity
            style={styles.sosBtn}
            onPress={() =>
              confirmAction('Llamar al 911', 'Se abrirá la llamada a emergencias.', 'Llamar al 911', () => {
                void Linking.openURL('tel:911').catch(() => notify('No se pudo abrir la llamada', 'Marca al 911 desde tu teléfono.'));
              })
            }
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Llamar al 911"
          >
            <MaterialCommunityIcons name="phone-alert" size={20} color={THEME.colors.textInverse} />
            <Text style={styles.sosBtnText}>Llamar al 911</Text>
          </TouchableOpacity>
          <Text style={styles.noteText}>EcoRuta no sustituye a los servicios de emergencia.</Text>
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.background },
  content: { paddingBottom: 24 },
  body: { padding: 16, gap: 18 },
  intro: { gap: 4 },
  title: { fontSize: 22, fontWeight: '700', color: THEME.colors.textPrimary },
  lead: { fontSize: 14, color: THEME.colors.textSecondary, lineHeight: 20 },
  note: {
    gap: 10,
    alignItems: 'stretch',
    padding: 14,
    borderRadius: THEME.borderRadius.lg,
    backgroundColor: THEME.colors.errorBg,
  },
  noteText: { fontSize: 13, color: THEME.colors.textSecondary, lineHeight: 18, textAlign: 'center' },
  sosBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48,
    borderRadius: THEME.borderRadius.md, backgroundColor: THEME.colors.error,
  },
  sosBtnText: { fontSize: 16, fontWeight: '700', color: THEME.colors.textInverse },
});
