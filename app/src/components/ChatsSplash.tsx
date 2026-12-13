/**
 * Pantalla de carga del Muro. Layout de la referencia: tres cards inclinadas
 * flotando arriba (vista previa de lo que trae la app), una forma "puffy" 3D
 * girando en el centro, título, subtítulo y spinner. En la paleta oscura de
 * la app. Se muestra al menos MIN_SHOW_MS y se desvanece al terminar.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fonts, softUI, spacing } from '@/theme';

const MIN_SHOW_MS = 1600;

interface Props {
  visible: boolean;
}

/** Card inclinada que flota suavemente. */
function FloatingCard({
  rotate,
  offsetX,
  delay,
  selected,
  title,
  subtitle,
  trailing,
}: {
  rotate: number;
  offsetX: number;
  delay: number;
  selected?: boolean;
  title: string;
  subtitle: string;
  trailing?: string;
}) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withDelay(
      delay,
      withRepeat(withSequence(withTiming(-6, { duration: 1400 }), withTiming(0, { duration: 1400 })), -1, true)
    );
  }, [delay, y]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: offsetX }, { translateY: y.value }, { rotate: `${rotate}deg` }],
  }));

  return (
    <Animated.View style={[styles.card, style]}>
      <View style={[styles.radio, selected && styles.radioOn]}>
        {selected ? <Ionicons name="checkmark" size={13} color={softUI.bgMain} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.cardTitle} numberOfLines={1}>{title}</Text>
        <Text style={styles.cardSub} numberOfLines={1}>{subtitle}</Text>
      </View>
      {trailing ? <Text style={styles.cardTrailing}>{trailing}</Text> : null}
    </Animated.View>
  );
}

const PETALS = 8;
const PUFF = 132;
const PETAL = 50;

/** Forma "puffy" (flor de 8 pétalos con agujero) que gira lento. */
function PuffyShape() {
  const spin = useSharedValue(0);
  useEffect(() => {
    spin.value = withRepeat(withTiming(360, { duration: 9000, easing: Easing.linear }), -1, false);
  }, [spin]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }] }));

  const r = (PUFF - PETAL) / 2;
  return (
    <Animated.View style={[{ width: PUFF, height: PUFF }, style]}>
      {Array.from({ length: PETALS }, (_, i) => {
        const a = (i / PETALS) * Math.PI * 2;
        return (
          <LinearGradient
            key={i}
            colors={[softUI.textPrimary, softUI.iconMuted]}
            start={{ x: 0.2, y: 0.1 }}
            end={{ x: 0.9, y: 1 }}
            style={[
              styles.petal,
              { left: r + Math.cos(a) * r, top: r + Math.sin(a) * r },
            ]}
          />
        );
      })}
      {/* agujero central */}
      <View style={styles.hole} />
    </Animated.View>
  );
}

export function ChatsSplash({ visible }: Props) {
  const insets = useSafeAreaInsets();
  const shownAt = useRef(Date.now());
  const opacity = useSharedValue(1);
  const [mounted, setMounted] = useState(true);

  useEffect(() => {
    if (visible) return;
    const delay = Math.max(0, MIN_SHOW_MS - (Date.now() - shownAt.current));
    opacity.value = withDelay(
      delay,
      withTiming(0, { duration: 420 }, (done) => {
        if (done) runOnJS(setMounted)(false);
      })
    );
  }, [visible, opacity]);

  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));

  if (!mounted) return null;

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.container, fade]}
      pointerEvents={visible ? 'auto' : 'none'}
    >
      <View style={{ paddingTop: insets.top + spacing(10), gap: spacing(1), alignItems: 'center' }}>
        <FloatingCard rotate={6} offsetX={30} delay={0} title="Nueva publicación" subtitle="de alguien que seguís" trailing="ahora" />
        <FloatingCard rotate={-4} offsetX={-14} delay={300} selected title="General" subtitle="12 mensajes nuevos" trailing="12" />
        <FloatingCard rotate={-11} offsetX={24} delay={600} title="Meetup del viernes" subtitle="Eventos · 19 h" />
      </View>

      <View style={styles.center}>
        <PuffyShape />
        <Text style={styles.title}>Cargando tu muro</Text>
        <Text style={styles.subtitle}>Un segundo — trayendo lo último{'\n'}de la comunidad</Text>
        <ActivityIndicator color={softUI.textPrimary} style={{ marginTop: spacing(8) }} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    zIndex: 999,
    backgroundColor: softUI.bgMain,
  },
  card: {
    width: 270,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    backgroundColor: softUI.bgCard,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3.5),
    shadowColor: softUI.bgMain,
    shadowOpacity: 0.6,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: softUI.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: {
    backgroundColor: softUI.accent,
    borderColor: softUI.accent,
  },
  cardTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 14.5,
    color: softUI.textPrimary,
  },
  cardSub: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  cardTrailing: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: softUI.textPrimary,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: spacing(10),
  },
  petal: {
    position: 'absolute',
    width: PETAL,
    height: PETAL,
    borderRadius: PETAL / 2,
  },
  hole: {
    position: 'absolute',
    left: PUFF / 2 - 18,
    top: PUFF / 2 - 18,
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: softUI.bgMain,
    transform: [{ rotate: '45deg' }],
  },
  title: {
    marginTop: spacing(8),
    fontFamily: fonts.display,
    fontSize: 26,
    color: softUI.textPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: spacing(2),
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    color: softUI.textSecondary,
    textAlign: 'center',
  },
});
