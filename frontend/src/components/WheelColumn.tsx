/**
 * Columna tipo «rueda» (como el selector de la alarma del teléfono): se desliza
 * con el dedo o la rueda del ratón y se detiene sobre la opción del centro.
 * También se puede tocar una opción para llevarla al centro.
 *
 * Funciona igual en Android, iOS y web: en la web no existe el evento de fin de
 * inercia, así que se detecta cuando el desplazamiento se detiene y se acomoda.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, Text, TouchableOpacity, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { THEME } from '../constants/theme';

export const WHEEL_ITEM_H = 44;
const VISIBLES = 5; // opciones visibles (2 arriba, la elegida y 2 abajo)

export interface WheelItem {
  key: string;
  label: string;
  disabled?: boolean;
}

interface Props {
  items: WheelItem[];
  selectedIndex: number;
  onChange: (index: number) => void;
  width?: number;
  accessibilityLabel: string;
}

export const WheelColumn: React.FC<Props> = ({ items, selectedIndex, onChange, width = 72, accessibilityLabel }) => {
  const ref = useRef<ScrollViewRef | null>(null);
  const [scrollY] = useState(() => new Animated.Value(selectedIndex * WHEEL_ITEM_H));
  const quieto = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actual = useRef(selectedIndex);

  // Lleva la rueda a la opción elegida al abrir, y si cambia desde fuera (no por el dedo).
  const montada = useRef(false);
  useEffect(() => {
    if (montada.current && selectedIndex === actual.current) return;
    montada.current = true;
    actual.current = selectedIndex;
    const t = setTimeout(() => ref.current?.scrollTo({ y: selectedIndex * WHEEL_ITEM_H, animated: false }), 0);
    return () => clearTimeout(t);
  }, [selectedIndex]);

  useEffect(() => () => { if (quieto.current) clearTimeout(quieto.current); }, []);

  const asentar = (y: number) => {
    const i = Math.max(0, Math.min(items.length - 1, Math.round(y / WHEEL_ITEM_H)));
    if (Math.abs(y - i * WHEEL_ITEM_H) > 1) ref.current?.scrollTo({ y: i * WHEEL_ITEM_H, animated: true });
    if (i !== actual.current) {
      actual.current = i;
      onChange(i);
    }
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    scrollY.setValue(y);
    if (Platform.OS !== 'web') return;
    // Web: no hay fin de inercia; se acomoda cuando deja de moverse ~120 ms.
    if (quieto.current) clearTimeout(quieto.current);
    quieto.current = setTimeout(() => { quieto.current = null; asentar(y); }, 120);
  };

  return (
    <View style={[s.col, { width, height: WHEEL_ITEM_H * VISIBLES }]} accessibilityLabel={accessibilityLabel}>
      <Animated.ScrollView
        ref={ref as never}
        showsVerticalScrollIndicator={false}
        snapToInterval={WHEEL_ITEM_H}
        decelerationRate="fast"
        scrollEventThrottle={16}
        onScroll={onScroll}
        onMomentumScrollEnd={(e) => asentar(e.nativeEvent.contentOffset.y)}
        onScrollEndDrag={(e) => {
          // Si se suelta sin inercia, no llega onMomentumScrollEnd.
          if (Platform.OS !== 'web' && !e.nativeEvent.velocity?.y) asentar(e.nativeEvent.contentOffset.y);
        }}
        contentContainerStyle={{ paddingVertical: WHEEL_ITEM_H * 2 }}
      >
        {items.map((it, i) => {
          const centro = i * WHEEL_ITEM_H;
          const opacity = scrollY.interpolate({
            inputRange: [centro - WHEEL_ITEM_H * 2, centro - WHEEL_ITEM_H, centro, centro + WHEEL_ITEM_H, centro + WHEEL_ITEM_H * 2],
            outputRange: [0.25, 0.5, 1, 0.5, 0.25],
            extrapolate: 'clamp',
          });
          const scale = scrollY.interpolate({
            inputRange: [centro - WHEEL_ITEM_H * 2, centro, centro + WHEEL_ITEM_H * 2],
            outputRange: [0.82, 1.12, 0.82],
            extrapolate: 'clamp',
          });
          return (
            <TouchableOpacity
              key={it.key}
              activeOpacity={0.6}
              onPress={() => ref.current?.scrollTo({ y: centro, animated: true })}
              accessibilityRole="button"
              accessibilityLabel={it.label}
              accessibilityState={{ selected: i === selectedIndex, disabled: !!it.disabled }}
            >
              <Animated.View style={[s.item, { opacity, transform: [{ scale }] }]}>
                <Text style={[s.text, it.disabled && s.textOff]}>{it.label}</Text>
              </Animated.View>
            </TouchableOpacity>
          );
        })}
      </Animated.ScrollView>
    </View>
  );
};

type ScrollViewRef = { scrollTo: (o: { y: number; animated: boolean }) => void };

const s = StyleSheet.create({
  col: { overflow: 'hidden' },
  item: { height: WHEEL_ITEM_H, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 24, fontWeight: '600', color: THEME.colors.textPrimary, fontVariant: ['tabular-nums'] },
  textOff: { color: THEME.colors.textMuted },
});
