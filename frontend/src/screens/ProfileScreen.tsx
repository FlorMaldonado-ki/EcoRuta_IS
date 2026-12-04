/**
 * Pestaña Perfil: tu cuenta y tu lado de conductor. Reúne lo que antes estaba en el
 * menú lateral: vehículo, ruta habitual, documentos, impacto, administración y salir.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Header } from '../components/Header';
import { CameraCaptureModal } from '../components/CameraCaptureModal';
import { NotificationBell } from '../components/NotificationBell';
import { HubRow, HubSection } from '../components/nav/HubList';
import { THEME } from '../constants/theme';
import { getDriverPhoto, getDriverRoute, saveDriverPhoto } from '../services/tripStorage';
import { uploadProfilePhoto } from '../services/authService';
import { errorMessage } from '../services/tripService';
import { getMyVehicles } from '../services/vehicleService';
import { useNotifications } from '../hooks/useNotifications';
import { useImpact } from '../hooks/useImpact';
import { formatKg } from '../utils/format';
import type { UserDTO } from '../types/api';

const C = THEME.colors;

interface Props {
  currentUser: UserDTO;
  onOpenNotifications: () => void;
  onOpenVehicle: () => void;
  onOpenRoute: () => void;
  onOpenRequests: () => void;
  onOpenDocuments: () => void;
  onOpenImpact: () => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
}

const initialsOf = (name: string) => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((Array.from(words[0] ?? '?')[0] ?? '?') + (words[1] ? Array.from(words[1])[0] : '')).toUpperCase();
};

export const ProfileScreen: React.FC<Props> = ({
  currentUser,
  onOpenNotifications,
  onOpenVehicle,
  onOpenRoute,
  onOpenRequests,
  onOpenDocuments,
  onOpenImpact,
  onOpenAdmin,
  onLogout,
}) => {
  const { badges } = useNotifications();
  const { mine } = useImpact();
  const isAlumno = currentUser.userType === 'alumno';
  const isAdmin = currentUser.role === 'admin';
  const route = getDriverRoute();
  const routeReady = !!route && (route.meetingPoints ?? []).length > 0;
  // Foto de perfil: cámara de la app o galería; se sube al confirmar.
  const [photoUrl, setPhotoUrl] = useState<string | null>(currentUser.photoUrl || getDriverPhoto() || null);
  const [showCamera, setShowCamera] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const handlePhotoCaptured = async (dataUrl: string) => {
    setPhotoUrl(dataUrl);
    saveDriverPhoto(dataUrl);
    setPhotoError(null);
    setPhotoUploading(true);
    try {
      const user = await uploadProfilePhoto(dataUrl);
      if (user.photoUrl) setPhotoUrl(user.photoUrl);
    } catch (err) {
      setPhotoError(`No se pudo guardar la foto: ${errorMessage(err)}`);
    } finally {
      setPhotoUploading(false);
    }
  };
  // undefined = cargando; null = no tiene vehículo activo.
  const [vehicle, setVehicle] = useState<{ brand: string; model: string; color: string } | null | undefined>(undefined);
  useEffect(() => {
    let vigente = true;
    getMyVehicles()
      .then((list) => vigente && setVehicle(list[0] ?? null))
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, []);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Header showCampusBadge={false} rightElement={<NotificationBell onPress={onOpenNotifications} />} />

      <View style={styles.body}>
        <View style={styles.identity}>
          <TouchableOpacity
            onPress={() => setShowCamera(true)}
            disabled={photoUploading}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={photoUrl ? 'Cambiar foto de perfil' : 'Agregar foto de perfil'}
          >
            <View style={styles.avatar}>
              {photoUrl ? (
                <Image source={{ uri: photoUrl }} style={styles.avatarImg} />
              ) : (
                <Text style={styles.avatarText}>{initialsOf(currentUser.fullName)}</Text>
              )}
            </View>
            <View style={styles.cameraBadge}>
              {photoUploading ? (
                <ActivityIndicator size="small" color={C.textInverse} />
              ) : (
                <MaterialCommunityIcons name="camera" size={14} color={C.textInverse} />
              )}
            </View>
          </TouchableOpacity>
          <View style={styles.identityText}>
            <Text style={styles.name} accessibilityRole="header">
              {currentUser.fullName}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {currentUser.email}
            </Text>
            {!!(currentUser.career ?? currentUser.department) && (
              <Text style={styles.meta} numberOfLines={2}>
                {currentUser.career ?? currentUser.department}
              </Text>
            )}
            <View style={styles.verified}>
              <MaterialCommunityIcons name="check-decagram" size={13} color={C.success} />
              <Text style={styles.verifiedText}>{isAlumno ? 'Alumno verificado' : 'Docente verificado'}</Text>
            </View>
            <TouchableOpacity
              style={styles.photoLink}
              onPress={() => setShowCamera(true)}
              disabled={photoUploading}
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={styles.photoLinkText}>
                {photoUploading ? 'Guardando foto…' : photoUrl ? 'Cambiar foto' : 'Agregar foto'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        {photoError ? <Text style={styles.photoError}>{photoError}</Text> : null}

        <HubSection title="Como conductor">
          <HubRow
            icon="car-outline"
            title="Mi vehículo"
            sub={
              vehicle
                ? `${vehicle.brand} ${vehicle.model} · ${vehicle.color}`
                : vehicle === null
                  ? 'Registra tu auto para publicar viajes'
                  : 'Tu auto y tu perfil de conductor'
            }
            status={vehicle === null ? { text: 'Pendiente', ok: false } : undefined}
            onPress={onOpenVehicle}
          />
          <HubRow
            icon="routes"
            title="Mi ruta habitual"
            sub={routeReady ? 'Con puntos de encuentro' : 'Define tus puntos de encuentro; la necesitas para publicar'}
            status={routeReady ? { text: 'Lista', ok: true } : { text: 'Pendiente', ok: false }}
            onPress={onOpenRoute}
          />
          <HubRow
            icon="account-multiple-check-outline"
            title="Solicitudes de pasajeros"
            sub="Acepta o rechaza a quien pide lugar"
            badge={badges.requests.count}
            onPress={onOpenRequests}
          />
        </HubSection>

        <HubSection title="Mi cuenta">
          <HubRow
            icon="file-document-outline"
            title="Mis documentos"
            sub="Tu retícula u horario y su revisión"
            badge={badges.documents.count}
            critical={badges.documents.critical}
            onPress={onOpenDocuments}
          />
          <HubRow
            icon="leaf"
            title="Mi impacto"
            sub={mine ? `${formatKg(mine.co2TotalKg)} de CO₂ ahorrado` : 'El CO₂ que has ahorrado al compartir'}
            onPress={onOpenImpact}
          />
          {isAdmin && (
            <HubRow
              icon="shield-account-outline"
              title="Panel de administración"
              sub="Documentos, reportes y usuarios"
              onPress={onOpenAdmin}
            />
          )}
        </HubSection>

        <HubSection title="Sesión">
          <HubRow icon="logout" title="Cerrar sesión" tone="danger" onPress={onLogout} />
        </HubSection>
      </View>
      <CameraCaptureModal
        visible={showCamera}
        onClose={() => setShowCamera(false)}
        onPhotoCaptured={handlePhotoCaptured}
      />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  content: { paddingBottom: 24 },
  body: { padding: 16, gap: 18 },
  identity: {
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
    padding: 16,
    borderRadius: THEME.borderRadius.lg,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    overflow: 'hidden',
    backgroundColor: C.primarySoft,
    borderWidth: 1.5,
    borderColor: 'rgba(197,155,39,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: { width: '100%', height: '100%' },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: C.primary,
    borderWidth: 2,
    borderColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoLink: { alignSelf: 'flex-start', marginTop: 8, minHeight: 24, justifyContent: 'center' },
  photoLinkText: { fontSize: 14, fontWeight: '700', color: C.primary },
  photoError: { fontSize: 13, color: C.error, lineHeight: 18, marginTop: -8 },
  avatarText: { fontSize: 22, fontWeight: '700', color: C.primary },
  identityText: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 18, fontWeight: '700', color: C.textPrimary },
  meta: { fontSize: 13, color: C.textSecondary, lineHeight: 18 },
  verified: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: C.successBg,
  },
  verifiedText: { fontSize: 12, fontWeight: '600', color: C.success },
});
