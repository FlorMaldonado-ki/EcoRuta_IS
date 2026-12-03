/**
 * Pestaña Seguridad: lo que ayuda a viajar con confianza. Reúne el contacto de
 * emergencia, las calificaciones y cómo reportar a alguien (antes en el menú lateral).
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Header } from '../components/Header';
import { NotificationBell } from '../components/NotificationBell';
import { ActiveTripBanner } from '../components/ActiveTripBanner';
import { HubRow, HubSection } from '../components/nav/HubList';
import { THEME } from '../constants/theme';
import { getEmergencyContact, getMyReceivedRatings } from '../services/trustService';
import { formatNumber } from '../utils/format';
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
            sub="Abre el viaje en que coincidieron y usa Reportar en «Tu conductor» o «Tus pasajeros»."
            onPress={onOpenMyTrips}
          />
        </HubSection>

        <View style={styles.note}>
          <MaterialCommunityIcons name="phone-alert-outline" size={20} color={THEME.colors.error} />
          <Text style={styles.noteText}>
            En una emergencia llama al <Text style={styles.noteStrong}>911</Text>. EcoRuta no sustituye a los servicios de
            emergencia.
          </Text>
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
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    padding: 14,
    borderRadius: THEME.borderRadius.lg,
    backgroundColor: THEME.colors.errorBg,
  },
  noteText: { flex: 1, fontSize: 13, color: THEME.colors.textPrimary, lineHeight: 18 },
  noteStrong: { fontWeight: '700' },
});
