/**
 * Perfil de la otra persona de un viaje finalizado.
 *
 * Se abre solo desde el detalle de un viaje finalizado (pasajero → conductor,
 * conductor → cada pasajero aceptado). No hay buscador ni directorio: la API
 * responde únicamente si ambos compartieron ese viaje.
 *
 * Muestra nombre, foto, calificación, comentarios vigentes y el botón
 * «Reportar usuario», que abre el MISMO formulario de reporte que el detalle del
 * viaje (ReportUserModal), con la persona y el viaje ya identificados. Se puede
 * reportar sin haber calificado antes.
 */
import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { THEME } from '../constants/theme';
import { DriverAvatar } from '../components/DriverAvatar';
import { ReportUserModal } from '../components/trust/ReportUserModal';
import { Button, Card, EmptyState, ErrorState, fecha, LoadingState, Pill, Screen, Stars, styles as ui } from '../components/trust/ui';
import { useLoader } from '../hooks/useLoader';
import { getParticipantProfile } from '../services/trustService';
import type { ParticipantProfile, PersonRef } from '../types/trust';

interface Props {
  tripId: string;
  /** Lo que ya se conoce de la persona (nombre y foto) para mostrar algo mientras carga. */
  person: PersonRef;
  role: 'driver' | 'passenger';
  onBack: () => void;
}

const rolTexto = (role: 'driver' | 'passenger') => (role === 'driver' ? 'Conductor' : 'Pasajero');

export const UserProfileScreen: React.FC<Props> = ({ tripId, person, role, onBack }) => {
  const [profile, setProfile] = useState<ParticipantProfile | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState(false);

  const fetcher = useCallback(() => getParticipantProfile(tripId, person.id), [tripId, person.id]);
  const { loading, error, load } = useLoader(fetcher, setProfile);

  const user = profile?.user ?? person;
  const userRole = profile?.role ?? role;
  const yaReportado = reported || !!profile?.alreadyReported;
  const rating = profile?.rating;
  const tipo = profile?.user.userType === 'maestro' ? 'Docente' : profile?.user.userType === 'alumno' ? 'Alumno' : null;

  return (
    <Screen
      title="Perfil"
      subtitle={`${rolTexto(userRole)} de tu viaje`}
      onBack={onBack}
      backLabel="Volver al viaje"
      refreshing={loading}
      onRefresh={() => load()}
    >
      {/* Encabezado: foto, nombre y afiliación */}
      <Card>
        <View style={s.head}>
          <DriverAvatar fullName={user.fullName} photoUrl={user.photoUrl} size={84} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.name} numberOfLines={2}>{user.fullName}</Text>
            <View style={s.tags}>
              <Pill label={rolTexto(userRole)} tone="neutral" icon={userRole === 'driver' ? 'steering' : 'account'} />
              {tipo ? <Pill label={tipo} tone="neutral" icon="school-outline" /> : null}
            </View>
            {user.affiliation ? <Text style={ui.small} numberOfLines={2}>{user.affiliation}</Text> : null}
            {!user.photoUrl ? <Text style={ui.muted}>Sin fotografía de perfil.</Text> : null}
          </View>
        </View>
        {profile ? (
          <View style={s.tripRow}>
            <MaterialCommunityIcons name="map-marker-path" size={16} color={THEME.colors.textSecondary} />
            <Text style={ui.small} numberOfLines={2}>
              Viajaron juntos: {profile.trip.origin} → {profile.trip.destination} · {fecha(profile.trip.departureAt)}
            </Text>
          </View>
        ) : null}
      </Card>

      {loading && !profile ? <LoadingState label="Cargando perfil…" /> : null}
      {error ? <ErrorState message={error} onRetry={() => load()} /> : null}

      {profile ? (
        <>
          {/* Calificación */}
          <Card>
            <Text style={s.section}>Calificación</Text>
            {rating && rating.count > 0 && rating.average !== null ? (
              <>
                <View style={s.avgRow}>
                  <Text style={s.average}>{rating.average.toFixed(1)}</Text>
                  <View style={{ gap: 2 }}>
                    <Stars value={rating.average} size={20} />
                    <Text style={ui.small}>{rating.count} {rating.count === 1 ? 'calificación' : 'calificaciones'}</Text>
                  </View>
                </View>
                {rating.distribution ? (
                  <View style={{ gap: 4, marginTop: 8 }}>
                    {(['5', '4', '3', '2', '1'] as const).map((k) => {
                      const n = rating.distribution?.[k] ?? 0;
                      return (
                        <View key={k} style={s.barRow}>
                          <Text style={s.barLabel}>{k}★</Text>
                          <View style={s.barTrack}>
                            <View style={[s.barFill, { width: `${(n / rating.count) * 100}%` }]} />
                          </View>
                          <Text style={s.barCount}>{n}</Text>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </>
            ) : (
              <EmptyState icon="star-outline" title="Aún no tiene calificaciones" message="Cuando otras personas lo califiquen, verás aquí su promedio." />
            )}
            {profile.myRating ? (
              <View style={s.mine}>
                <Pill label="Ya lo calificaste" tone="success" icon="check" />
                <Stars value={profile.myRating.score} size={14} />
              </View>
            ) : null}
          </Card>

          {/* Comentarios vigentes */}
          <Card>
            <Text style={s.section}>Comentarios</Text>
            {profile.comments.length ? (
              <View style={{ gap: 10 }}>
                {profile.comments.map((c) => (
                  <View key={c.id} style={s.comment}>
                    <View style={s.commentHead}>
                      <Stars value={c.score} size={14} />
                      <Text style={ui.small}>{c.authorRole === 'driver' ? 'De un conductor' : 'De un pasajero'} · {fecha(c.createdAt)}</Text>
                    </View>
                    <Text style={s.commentText}>{c.comment}</Text>
                  </View>
                ))}
                <Text style={ui.muted}>Los comentarios se muestran durante {profile.commentValidityDays} días desde que se publican.</Text>
              </View>
            ) : (
              <EmptyState icon="comment-text-outline" title="Sin comentarios por ahora" message={`No hay comentarios publicados en los últimos ${profile.commentValidityDays} días.`} />
            )}
          </Card>
        </>
      ) : null}

      {/* Reportar: siempre visible, independiente de la calificación */}
      <Card>
        <Text style={s.section}>¿Algo salió mal?</Text>
        <Text style={[ui.small, { marginBottom: 10 }]}>
          Puedes reportar a esta persona aunque no la hayas calificado. El equipo de EcoRuta revisará tu reporte.
        </Text>
        <Button
          label={yaReportado ? 'Ya la reportaste en este viaje' : 'Reportar usuario'}
          icon="flag-outline"
          variant="danger"
          disabled={yaReportado}
          onPress={() => setReporting(true)}
        />
      </Card>

      <ReportUserModal
        visible={reporting}
        tripId={tripId}
        trip={profile ? { origin: profile.trip.origin, destination: profile.trip.destination, departureAt: profile.trip.departureAt } : null}
        user={reporting ? { id: user.id, fullName: user.fullName, photoUrl: user.photoUrl } : null}
        role={userRole}
        onClose={() => setReporting(false)}
        onReported={() => setReported(true)}
      />
    </Screen>
  );
};

const s = StyleSheet.create({
  head: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  name: { fontSize: 19, fontWeight: '800', color: THEME.colors.textPrimary },
  tags: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  tripRow: {
    flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 12, paddingTop: 10,
    borderTopWidth: 1, borderTopColor: THEME.colors.border,
  },
  section: { fontSize: 15, fontWeight: '800', color: THEME.colors.primary, marginBottom: 10 },
  avgRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  average: { fontSize: 36, fontWeight: '800', color: THEME.colors.textPrimary },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barLabel: { width: 26, fontSize: 12, color: THEME.colors.textSecondary },
  barTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: THEME.colors.border, overflow: 'hidden' },
  barFill: { height: 6, backgroundColor: THEME.colors.accent },
  barCount: { width: 22, fontSize: 12, color: THEME.colors.textSecondary, textAlign: 'right' },
  mine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  comment: {
    backgroundColor: THEME.colors.background, borderRadius: THEME.borderRadius.md, padding: 12,
    borderWidth: 1, borderColor: THEME.colors.border, gap: 6,
  },
  commentHead: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  commentText: { fontSize: 14, color: THEME.colors.textPrimary, lineHeight: 20 },
});
