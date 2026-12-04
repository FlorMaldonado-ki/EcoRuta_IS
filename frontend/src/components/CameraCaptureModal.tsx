import React, { useState, useEffect, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Platform,
  Image,
  ActivityIndicator,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { THEME } from '../constants/theme';

interface CameraCaptureModalProps {
  visible: boolean;
  onClose: () => void;
  onPhotoCaptured: (photoDataUrl: string) => void;
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  visible,
  onClose,
  onPhotoCaptured,
}) => {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(false);
  // true si la foto en vista previa viene de la galería (no es captura en vivo).
  const [fromGallery, setFromGallery] = useState(false);
  const [galleryError, setGalleryError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!visible) {
      detenerCamara();
      setCapturedPhoto(null);
      setErrorMessage(null);
      setFromGallery(false);
      setGalleryError(null);
      return;
    }

    iniciarCamara();

    return () => {
      detenerCamara();
    };
  }, [visible]);

  const iniciarCamara = async () => {
    setIsInitializing(true);
    setErrorMessage(null);
    setCapturedPhoto(null);

    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.mediaDevices) {
      try {
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
          audio: false,
        });
        setStream(mediaStream);
        setHasPermission(true);

        // Conectar stream al elemento video en el siguiente ciclo
        setTimeout(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = mediaStream;
            videoRef.current.play().catch(() => {});
          }
        }, 100);
      } catch (err: any) {
        console.warn('Error al acceder a la cámara:', err);
        setHasPermission(false);
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setErrorMessage('No diste permiso para usar la cámara. Puedes permitirlo y reintentar, o elegir una foto de tu galería.');
        } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
          setErrorMessage('No se encontró ninguna cámara conectada en tu dispositivo.');
        } else {
          setErrorMessage('No se pudo inicializar la cámara: ' + (err.message || 'Error desconocido'));
        }
      } finally {
        setIsInitializing(false);
      }
    } else {
      // Entorno nativo sin WebRTC directo: permiso concedido
      setHasPermission(true);
      setIsInitializing(false);
    }
  };

  const detenerCamara = () => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
  };

  const tomarFoto = () => {
    if (Platform.OS === 'web' && videoRef.current) {
      const video = videoRef.current;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 480;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // Modo espejo para cámara frontal
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setCapturedPhoto(dataUrl);
        setFromGallery(false);
        detenerCamara();
      }
    } else {
      void tomarFotoNativa();
    }
  };

  // iOS / Android: cámara real del sistema (frontal, recorte cuadrado).
  const tomarFotoNativa = async () => {
    setGalleryError(null);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setErrorMessage('No diste permiso para usar la cámara. Puedes permitirlo en los ajustes del teléfono o elegir una foto de tu galería.');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        cameraType: ImagePicker.CameraType.front,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });
      if (res.canceled || !res.assets?.[0]?.uri) return;
      setCapturedPhoto(res.assets[0].uri);
      setFromGallery(false);
    } catch (err: any) {
      setErrorMessage('No se pudo abrir la cámara: ' + (err?.message || 'error desconocido'));
    }
  };

  const repetirCaptura = () => {
    setCapturedPhoto(null);
    setFromGallery(false);
    iniciarCamara();
  };

  // Galería: recorte cuadrado y calidad media para que la subida sea ligera.
  const elegirDeGaleria = async () => {
    setGalleryError(null);
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          setGalleryError('Necesitamos permiso para abrir tu galería. Puedes darlo en los ajustes del teléfono.');
          return;
        }
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });
      if (res.canceled || !res.assets?.[0]?.uri) return;
      detenerCamara();
      setErrorMessage(null);
      setCapturedPhoto(res.assets[0].uri);
      setFromGallery(true);
    } catch (err: any) {
      setGalleryError('No se pudo abrir la galería: ' + (err?.message || 'error desconocido'));
    }
  };

  const galleryButton = (
    <TouchableOpacity
      style={styles.galleryBtn}
      onPress={elegirDeGaleria}
      activeOpacity={0.8}
      accessibilityRole="button"
    >
      <MaterialCommunityIcons name="image-multiple-outline" size={20} color="#FFFFFF" />
      <Text style={styles.galleryBtnText}>Elegir de la galería</Text>
    </TouchableOpacity>
  );
  const galleryErrorText = galleryError ? <Text style={styles.galleryError}>{galleryError}</Text> : null;

  const confirmarFoto = () => {
    if (capturedPhoto) {
      onPhotoCaptured(capturedPhoto);
      detenerCamara();
      onClose();
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="Cerrar cámara">
            <MaterialCommunityIcons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Foto de perfil</Text>
          <View style={{ width: 40 }} />
        </View>

        <View style={styles.content}>
          {isInitializing ? (
            <View style={styles.centered}>
              <ActivityIndicator size="large" color={THEME.colors.accent} />
              <Text style={styles.statusText}>Iniciando cámara del dispositivo...</Text>
            </View>
          ) : errorMessage ? (
            <View style={styles.errorContainer}>
              <MaterialCommunityIcons name="camera-off" size={64} color={THEME.colors.error} />
              <Text style={styles.errorTitle}>Cámara no disponible</Text>
              <Text style={styles.errorDescription}>{errorMessage}</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={iniciarCamara}>
                <MaterialCommunityIcons name="refresh" size={18} color="#FFFFFF" />
                <Text style={styles.retryBtnText}>Reintentar acceso a cámara</Text>
              </TouchableOpacity>
              {galleryButton}
              {galleryErrorText}
            </View>
          ) : capturedPhoto ? (
            <View style={styles.previewContainer}>
              <Text style={styles.previewTitle}>Vista previa de tu foto</Text>
              <Text style={styles.previewSubtitle}>Verifica que tu rostro sea claramente visible</Text>
              <View style={styles.photoWrapper}>
                <Image source={{ uri: capturedPhoto }} style={styles.previewImage} />
                {!fromGallery && (
                  <View style={styles.verifiedBadge}>
                    <MaterialCommunityIcons name="check-decagram" size={20} color={THEME.colors.accent} />
                    <Text style={styles.verifiedBadgeText}>Foto en vivo</Text>
                  </View>
                )}
              </View>

              <View style={styles.previewActions}>
                <TouchableOpacity
                  style={styles.retakeBtn}
                  onPress={fromGallery ? elegirDeGaleria : repetirCaptura}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons
                    name={fromGallery ? 'image-multiple-outline' : 'camera-retake'}
                    size={20}
                    color={THEME.colors.textPrimary}
                  />
                  <Text style={styles.retakeBtnText}>{fromGallery ? 'Elegir otra' : 'Repetir foto'}</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.confirmBtn} onPress={confirmarFoto} activeOpacity={0.8}>
                  <MaterialCommunityIcons name="check" size={20} color="#FFFFFF" />
                  <Text style={styles.confirmBtnText}>Confirmar y guardar</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.viewfinderContainer}>
              <Text style={styles.instructionsText}>
                Ubica tu rostro dentro del círculo guía. Los pasajeros verán esta foto en tus viajes.
              </Text>

              <View style={styles.viewfinderBox}>
                {Platform.OS === 'web' ? (
                  // @ts-ignore
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      transform: 'scaleX(-1)', // efecto espejo
                    }}
                  />
                ) : (
                  <View style={styles.nativeCameraPlaceholder}>
                    <MaterialCommunityIcons name="camera" size={60} color="#FFFFFF" />
                    <Text style={styles.nativeCameraText}>Toca el botón para abrir la cámara</Text>
                  </View>
                )}

                {/* Guía circular de alineación facial */}
                <View style={styles.faceGuideOverlay}>
                  <View style={styles.faceOval} />
                </View>
              </View>

              <View style={styles.shutterContainer}>
                <TouchableOpacity style={styles.shutterBtn} onPress={tomarFoto} activeOpacity={0.7}>
                  <View style={styles.shutterInner} />
                </TouchableOpacity>
                <Text style={styles.shutterHint}>Presiona para capturar</Text>
              </View>
              {galleryButton}
              {galleryErrorText}
            </View>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: THEME.colors.primary,
  },
  closeBtn: {
    padding: 6,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusText: {
    color: '#CBD5E1',
    marginTop: 12,
    fontSize: 14,
  },
  errorContainer: {
    alignItems: 'center',
    padding: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 16,
    maxWidth: 380,
  },
  errorTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    marginTop: 12,
  },
  errorDescription: {
    color: '#FDA4AF',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },
  errorNote: {
    color: '#94A3B8',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 12,
    fontStyle: 'italic',
  },
  galleryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 20,
    marginTop: 16,
    borderRadius: THEME.borderRadius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.5)',
  },
  galleryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
  galleryError: {
    color: '#FDA4AF',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 10,
    maxWidth: 320,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: THEME.colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: THEME.borderRadius.pill,
    marginTop: 20,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  viewfinderContainer: {
    width: '100%',
    alignItems: 'center',
    flex: 1,
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  instructionsText: {
    color: '#E2E8F0',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 12,
    paddingHorizontal: 20,
  },
  viewfinderBox: {
    width: 300,
    height: 300,
    borderRadius: 150,
    overflow: 'hidden',
    backgroundColor: '#000000',
    borderWidth: 4,
    borderColor: THEME.colors.accent,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    boxShadow: '0 0 25px rgba(197, 155, 39, 0.4)',
  },
  faceGuideOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    pointerEvents: 'none',
  },
  faceOval: {
    width: 200,
    height: 250,
    borderRadius: 100,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 255, 255, 0.6)',
  },
  nativeCameraPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativeCameraText: {
    color: '#FFFFFF',
    fontSize: 14,
    marginTop: 8,
  },
  shutterContainer: {
    alignItems: 'center',
    marginTop: 20,
  },
  shutterBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: THEME.colors.accent,
  },
  shutterInner: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: THEME.colors.primary,
  },
  shutterHint: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 8,
  },
  previewContainer: {
    alignItems: 'center',
    width: '100%',
    maxWidth: 380,
  },
  previewTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  previewSubtitle: {
    color: '#94A3B8',
    fontSize: 13,
    marginTop: 4,
    marginBottom: 20,
  },
  photoWrapper: {
    position: 'relative',
    marginBottom: 28,
  },
  previewImage: {
    width: 240,
    height: 240,
    borderRadius: 120,
    borderWidth: 4,
    borderColor: THEME.colors.accent,
  },
  verifiedBadge: {
    position: 'absolute',
    bottom: 6,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1E293B',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: THEME.colors.accent,
  },
  verifiedBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  previewActions: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    justifyContent: 'center',
  },
  retakeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E2E8F0',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: THEME.borderRadius.md,
  },
  retakeBtnText: {
    color: THEME.colors.textPrimary,
    fontWeight: '700',
    fontSize: 14,
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: THEME.colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: THEME.borderRadius.md,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
});
