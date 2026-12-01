/**
 * RF-31 · Aviso en el inicio cuando hay un viaje en curso: lleva directo al
 * seguimiento en vivo (conductor o pasajero aceptado). Se revisa cada 20 s.
 */
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { THEME } from '../constants/theme';
import { getInProgressTrips } from '../services/tripService';
import type { TripDTO, UserDTO } from '../types/api';

interface Props {
  currentUser: UserDTO;
  onOpen: (trip: TripDTO) => void;
}

export const ActiveTripBanner: React.FC<Props> = ({ currentUser, onOpen }) => {
  const [active, setActive] = useState<{ trip: TripDTO; role: 'driver' | 'passenger' } | null>(null);
  const [pulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let vivo = true;
    const revisar = () => {
      getInProgressTrips(currentUser)
        .then((lista) => { if (vivo) setActive(lista[0] ?? null); })
        .catch(() => { /* sin conexión: se reintenta en el siguiente ciclo */ });
    };
    revisar();
    const id = setInterval(revisar, 20_000);
    return () => { vivo = false; clearInterval(id); };
  }, [currentUser]);

  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.in(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  if (!active) return null;
  const isDriver = active.role === 'driver';
  return (
    <TouchableOpacity
      style={styles.card}
      onPress={() => onOpen(active.trip)}
      activeOpacity={0.88}
      accessibilityRole="button"
      accessibilityLabel={isDriver ? 'Volver a tu viaje en curso' : 'Seguir tu viaje en vivo'}
    >
      <View style={styles.iconWrap}>
        <Animated.View style={[styles.halo, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.5] }) }] }]} />
        <MaterialCommunityIcons name="car-connected" size={24} color={THEME.colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{isDriver ? 'Tienes un viaje en curso' : 'Tu viaje está en curso'}</Text>
        <Text style={styles.sub} numberOfLines={1}>
          {isDriver ? 'Toca para volver a compartir tu ubicación' : `Sigue a ${active.trip.driver.fullName.split(' ')[0]} en el mapa en vivo`}
        </Text>
      </View>
      <View style={styles.cta}>
        <Text style={styles.ctaText}>{isDriver ? 'Abrir' : 'Seguir'}</Text>
        <MaterialCommunityIcons name="chevron-right" size={18} color="#3A2A00" />
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: THEME.colors.primary,
    borderRadius: THEME.borderRadius.lg, padding: 14, marginBottom: 16, ...THEME.shadows.hover,
  },
  iconWrap: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 44, height: 44, borderRadius: 22, backgroundColor: THEME.colors.accent },
  title: { color: '#fff', fontSize: 15, fontWeight: '800' },
  sub: { color: '#F3E5AB', fontSize: 12, marginTop: 2 },
  cta: { flexDirection: 'row', alignItems: 'center', backgroundColor: THEME.colors.accent, borderRadius: THEME.borderRadius.pill, paddingLeft: 12, paddingRight: 6, paddingVertical: 6 },
  ctaText: { color: '#3A2A00', fontWeight: '800', fontSize: 13 },
});
