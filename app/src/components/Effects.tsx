/**
 * Efectos reutilizables para todo el layout.
 *
 * - <ParticleBurst burstKey={n} />: cada vez que cambia `burstKey` (y no es 0)
 *   lanza una tanda de partículas (por defecto corazones) que suben flotando
 *   como burbujas, con deriva lateral, escala y fade. Se posiciona absoluto
 *   sobre su contenedor (el padre no debe recortar: overflow visible).
 *   Uso típico: me gusta → `setBurst((b) => b + 1)` solo al dar like.
 * - <Skeleton style={...} />: bloque que late suavemente mientras algo carga.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { palette, softUI } from '@/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface Particle {
  id: number;
  dx: number;
  rise: number;
  size: number;
  delay: number;
  duration: number;
  rotate: number;
}

function ParticleView({ p, icon, color, onDone }: { p: Particle; icon: IconName; color: string; onDone: () => void }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(p.delay, withTiming(1, { duration: p.duration, easing: Easing.out(Easing.quad) }));
    const id = setTimeout(onDone, p.delay + p.duration + 50);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const style = useAnimatedStyle(() => {
    const v = t.value;
    // Vaivén lateral tipo burbuja + deriva.
    const sway = Math.sin(v * Math.PI * 2.2) * 6;
    return {
      opacity: v < 0.1 ? v * 10 : 1 - Math.max(0, (v - 0.55) / 0.45),
      transform: [
        { translateX: p.dx * v + sway },
        { translateY: -p.rise * v },
        { scale: 0.4 + Math.min(1, v * 2.5) * 0.7 },
        { rotate: `${p.rotate * v}deg` },
      ],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.particle, style]}>
      <Ionicons name={icon} size={p.size} color={color} />
    </Animated.View>
  );
}

export function ParticleBurst({
  burstKey,
  icon = 'heart',
  color = palette.rojo,
  count = 8,
}: {
  /** Cambiarlo (≠ 0) dispara una tanda. */
  burstKey: number;
  icon?: IconName;
  color?: string;
  count?: number;
}) {
  const [particles, setParticles] = useState<Particle[]>([]);
  const seq = useRef(0);

  useEffect(() => {
    if (!burstKey) return;
    const batch: Particle[] = Array.from({ length: count }, (_, i) => ({
      id: ++seq.current,
      dx: (Math.random() - 0.5) * 70,
      rise: 70 + Math.random() * 70,
      size: 12 + Math.random() * 10,
      delay: i * 45 + Math.random() * 60,
      duration: 900 + Math.random() * 500,
      rotate: (Math.random() - 0.5) * 50,
    }));
    setParticles((prev) => [...prev, ...batch]);
  }, [burstKey, count]);

  if (particles.length === 0) return null;
  return (
    <View pointerEvents="none" style={styles.layer}>
      {particles.map((p) => (
        <ParticleView
          key={p.id}
          p={p}
          icon={icon}
          color={color}
          onDone={() => setParticles((prev) => prev.filter((x) => x.id !== p.id))}
        />
      ))}
    </View>
  );
}

/** Bloque "esqueleto" que late mientras carga. */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const o = useSharedValue(0.55);
  useEffect(() => {
    o.value = withRepeat(
      withSequence(withTiming(1, { duration: 700 }), withTiming(0.55, { duration: 700 })),
      -1,
      false
    );
    return () => cancelAnimation(o);
  }, [o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ backgroundColor: softUI.bgCardHover }, style, anim]} />;
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  particle: {
    position: 'absolute',
  },
});
