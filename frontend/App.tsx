import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { RegisterScreen } from './src/screens/RegisterScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { AuthenticatedHomeScreen } from './src/screens/AuthenticatedHomeScreen';
import { THEME } from './src/constants/theme';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ApiError, setAuthToken, setUnauthorizedHandler } from './src/services/apiClient';
import { getMe } from './src/services/authService';
import { loadLocalState, resetLocalState } from './src/services/tripStorage';
import { borrarSesion, guardarToken, leerToken } from './src/services/sessionStorage';
import { NotificationsProvider } from './src/hooks/useNotifications';
import { ImpactProvider } from './src/hooks/useImpact';
import { AlertBanner } from './src/components/AlertBanner';
import { NotificationsCenterModal } from './src/screens/NotificationsCenterModal';
import type { Session } from './src/types/api';

type ScreenType = 'login' | 'register' | 'authenticated';

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<ScreenType>('login');
  const [session, setSession] = useState<Session | null>(null);
  // En web, si quedó un token guardado, primero se valida antes de mostrar el inicio de sesión.
  const [restoring, setRestoring] = useState<boolean>(() => leerToken() !== null);

  const startSession = useCallback(async (newSession: Session) => {
    resetLocalState();
    setAuthToken(newSession.token);
    // Se espera la ruta guardada para que Perfil, Publicar y el inicio ya la vean al entrar.
    await loadLocalState(newSession.user.id);
    setSession(newSession);
    setCurrentScreen('authenticated');
  }, []);

  const handleLoginSuccess = (newSession: Session) => {
    guardarToken(newSession.token);
    void startSession(newSession);
  };

  const handleLogout = useCallback(() => {
    borrarSesion();
    resetLocalState();
    setAuthToken(null);
    setSession(null);
    setCurrentScreen('login');
  }, []);

  // Si la API rechaza el token (venció), se cierra la sesión en lugar de dejar la app a medias.
  useEffect(() => {
    setUnauthorizedHandler(handleLogout);
    return () => setUnauthorizedHandler(null);
  }, [handleLogout]);

  // Recargar la página (Expo Web) ya no cierra la sesión: se recupera con el token guardado.
  useEffect(() => {
    const token = leerToken();
    if (!token) return;
    let vigente = true;
    getMe(token)
      .then(async (user) => {
        if (vigente) await startSession({ token, user });
      })
      .catch((err) => {
        // Solo un 401/403 invalida el token; sin red se conserva para el siguiente intento.
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) borrarSesion();
      })
      .finally(() => {
        if (vigente) setRestoring(false);
      });
    return () => {
      vigente = false;
    };
  }, [startSession]);

  if (restoring) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={[styles.container, styles.restoring]} edges={['top', 'left', 'right']}>
          <StatusBar style="light" />
          <ActivityIndicator size="large" color={THEME.colors.accent} accessibilityLabel="Recuperando tu sesión" />
          <Text style={styles.restoringText}>Recuperando tu sesión…</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        <StatusBar style="light" />

        {currentScreen !== 'authenticated' && (
          <View style={styles.navBar}>
            <TouchableOpacity
              style={[
                styles.navTab,
                currentScreen === 'register' && styles.navTabActive,
              ]}
              onPress={() => setCurrentScreen('register')}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name="account-plus"
                size={16}
                color={
                  currentScreen === 'register'
                    ? THEME.colors.accent
                    : 'rgba(255, 255, 255, 0.65)'
                }
              />
              <Text
                style={[
                  styles.navTabText,
                  currentScreen === 'register' && styles.navTabTextActive,
                ]}
              >
                Registro
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.navTab,
                currentScreen === 'login' && styles.navTabActive,
              ]}
              onPress={() => setCurrentScreen('login')}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name="login"
                size={16}
                color={
                  currentScreen === 'login'
                    ? THEME.colors.accent
                    : 'rgba(255, 255, 255, 0.65)'
                }
              />
              <Text
                style={[
                  styles.navTabText,
                  currentScreen === 'login' && styles.navTabTextActive,
                ]}
              >
                Iniciar Sesión
              </Text>
            </TouchableOpacity>

          </View>
        )}

        <View style={styles.content}>
          {currentScreen === 'register' && (
            <RegisterScreen onNavigateToLogin={() => setCurrentScreen('login')} />
          )}

          {currentScreen === 'login' && (
            <LoginScreen
              onNavigateToRegister={() => setCurrentScreen('register')}
              onLoginSuccess={handleLoginSuccess}
            />
          )}

          {currentScreen === 'authenticated' && session && (
            // key: al cambiar de usuario se reinicia la bandeja y las alertas
            <NotificationsProvider key={session.user.id}>
              {/* Impacto compartido: se actualiza al finalizar un viaje */}
              <ImpactProvider>
                <AuthenticatedHomeScreen user={session.user} onLogout={handleLogout} />
                <NotificationsCenterModal />
                <AlertBanner />
              </ImpactProvider>
            </NotificationsProvider>
          )}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.primaryDark,
  },
  restoring: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  restoringText: {
    color: THEME.colors.textInverse,
    fontSize: 15,
    fontWeight: '600',
  },
  navBar: {
    flexDirection: 'row',
    backgroundColor: THEME.colors.primaryDark,
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(197, 155, 39, 0.25)',
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
  navTab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 20,
    gap: 6,
  },
  navTabActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(197, 155, 39, 0.5)',
  },
  navTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.65)',
  },
  navTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  content: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
});
