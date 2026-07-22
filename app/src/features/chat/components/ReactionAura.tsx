/**
 * Aura permanente de reacción sobre una burbuja de mensaje.
 *
 * El mensaje toma la animación del emoji DOMINANTE (el que más reacciones
 * tiene; empate → el de reacción más reciente) y la mantiene para siempre,
 * en loop, confinada a la burbuja y detrás del contenido:
 *   👍 confetti cayendo · ❤️ corazones subiendo · 😂 caritas riendo
 *   😮 destellos titilando · 😢 lluvia de lágrimas · 🔥 llamas y brasas
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import type { MessageReaction } from '@/lib/types';
import { palette, softUI } from '@/theme';

// ---------------------------------------------------------------------------

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)] as T;

/** Mínimo de reacciones del emoji dominante para que la burbuja tenga aura. */
export const AURA_MIN_REACTIONS = 3;

/**
 * Emoji con más reacciones; empate → el de reacción más reciente.
 * Devuelve null si el ganador no llega a AURA_MIN_REACTIONS.
 */
export function dominantReaction(reactions: MessageReaction[] | undefined): string | null {
  if (!reactions || reactions.length === 0) return null;
  const groups = new Map<string, { count: number; latest: string }>();
  for (const r of reactions) {
    const g = groups.get(r.emoji) ?? { count: 0, latest: '' };
    g.count++;
    if (r.created_at > g.latest) g.latest = r.created_at;
    groups.set(r.emoji, g);
  }
  let best: string | null = null;
  let bestCount = 0;
  let bestLatest = '';
  for (const [emoji, g] of groups) {
    if (g.count > bestCount || (g.count === bestCount && g.latest > bestLatest)) {
      best = emoji;
      bestCount = g.count;
      bestLatest = g.latest;
    }
  }
  return bestCount >= AURA_MIN_REACTIONS ? best : null;
}

// ---------------------------------------------------------------------------
// Partícula en loop: trayectoria lineal + vaivén + giro, repetida infinito.

interface ParticleSpec {
  key: number;
  delay: number;
  duration: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  swayAmp: number;
  swayCycles: number;
  spinDeg: number;
  scaleFrom: number;
  scaleTo: number;
  fadeInEnd: number;
  fadeOutStart: number;
  node: React.ReactNode;
}

function LoopParticle({ spec }: { spec: ParticleSpec }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = 0;
    progress.value = withDelay(
      spec.delay,
      withRepeat(withTiming(1, { duration: spec.duration, easing: Easing.linear }), -1, false)
    );
  }, []);

  const style = useAnimatedStyle(() => {
    const p = progress.value;
    const x =
      spec.fromX +
      (spec.toX - spec.fromX) * p +
      Math.sin(p * Math.PI * 2 * spec.swayCycles) * spec.swayAmp;
    const y = spec.fromY + (spec.toY - spec.fromY) * p;
    const opacity =
      p <= 0
        ? 0
        : p < spec.fadeInEnd
          ? p / spec.fadeInEnd
          : p > spec.fadeOutStart
            ? Math.max(0, (1 - p) / (1 - spec.fadeOutStart))
            : 1;
    return {
      opacity,
      transform: [
        { translateX: x },
        { translateY: y },
        { rotate: `${p * spec.spinDeg}deg` },
        { scale: spec.scaleFrom + (spec.scaleTo - spec.scaleFrom) * p },
      ],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.particle, style]}>
      {spec.node}
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Nodos SVG estáticos (el movimiento lo hace el wrapper animado)

const CONFETTI_COLORS = [
  palette.celeste,
  palette.sol,
  palette.verde,
  softUI.accent,
  palette.glitchRed,
  palette.glitchCyan,
] as const;

function ConfettiPiece({ size, color, variant }: { size: number; color: string; variant: number }) {
  if (variant === 0) {
    return (
      <Svg width={size} height={size * 1.6} viewBox="0 0 10 16">
        <Rect x={0.5} y={0.5} width={9} height={15} rx={2} fill={color} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 10 10">
      <Circle cx={5} cy={5} r={4.5} fill={color} />
    </Svg>
  );
}

const HEART_PATH =
  'M12 21s-6.7-4.35-9.33-8.11C.9 10.2 2.07 6.5 5.4 5.6c1.9-.5 3.9.2 5.1 1.8 1.2-1.6 3.2-2.3 5.1-1.8 3.33.9 4.5 4.6 2.73 7.29C18.7 16.65 12 21 12 21z';

const HEART_COLORS = [palette.rojo, palette.glitchRed, `${palette.glitchRed}B3`] as const;

function Heart({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={HEART_PATH} fill={color} />
    </Svg>
  );
}

function LaughFace({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={10} fill={palette.sol} />
      <Path d="M6 10c1.1-1.9 3-1.9 4.1 0" stroke={palette.tinta} strokeWidth={1.6} strokeLinecap="round" fill="none" />
      <Path d="M13.9 10c1.1-1.9 3-1.9 4.1 0" stroke={palette.tinta} strokeWidth={1.6} strokeLinecap="round" fill="none" />
      <Path d="M6.5 13.5h11a5.5 5.5 0 0 1-11 0z" fill={palette.tinta} />
      <Circle cx={3.2} cy={12.6} r={1.9} fill={palette.celesteTick} />
      <Circle cx={20.8} cy={12.6} r={1.9} fill={palette.celesteTick} />
    </Svg>
  );
}

const TEAR_PATH = 'M12 2C12 2 5 10.5 5 15a7 7 0 0 0 14 0C19 10.5 12 2 12 2z';

const TEAR_COLORS = [palette.celeste, palette.celesteTick, `${palette.celeste}99`] as const;

function Teardrop({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size * 1.2} viewBox="0 0 24 24">
      <Path d={TEAR_PATH} fill={color} />
    </Svg>
  );
}

const SPARK_PATH = 'M12 0L14.5 9.5L24 12L14.5 14.5L12 24L9.5 14.5L0 12L9.5 9.5Z';

const SPARK_COLORS = [palette.sol, palette.celeste, palette.niebla] as const;

function Spark({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={SPARK_PATH} fill={color} />
    </Svg>
  );
}

const FLAME_PATH =
  'M13.6 0.8C14.2 5.2 19 8 19 13.2a7 7 0 0 1-14 0c0-2.9 1.5-4.9 3.1-6.5-.1 1.9.4 3.2 1.7 3.8C9.3 7.2 11 3.6 13.6 0.8z';

function Flame({ size, id }: { size: number; id: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id={id} x1="0" y1="1" x2="0" y2="0">
          <Stop offset="0" stopColor={palette.rojo} />
          <Stop offset="0.55" stopColor={palette.sol} />
          <Stop offset="1" stopColor={softUI.accent} />
        </LinearGradient>
      </Defs>
      <Path d={FLAME_PATH} fill={`url(#${id})`} />
    </Svg>
  );
}

// ---------------------------------------------------------------------------
// Escenas por emoji, escaladas al tamaño de la burbuja (w × h).

function buildConfetti(w: number, h: number): ParticleSpec[] {
  return Array.from({ length: 7 }, (_, i) => {
    const size = rand(5, 9);
    const x = rand(0, w - 8);
    return {
      key: i,
      delay: rand(0, 2200),
      duration: rand(2400, 3400),
      fromX: x,
      fromY: -12,
      toX: x + rand(-10, 10),
      toY: h + 6,
      swayAmp: rand(3, 8),
      swayCycles: rand(1, 2),
      spinDeg: rand(-540, 540),
      scaleFrom: 1,
      scaleTo: rand(0.7, 1),
      fadeInEnd: 0.15,
      fadeOutStart: 0.8,
      node: <ConfettiPiece size={size} color={pick(CONFETTI_COLORS)} variant={i % 2} />,
    };
  });
}

function buildHearts(w: number, h: number): ParticleSpec[] {
  return Array.from({ length: 6 }, (_, i) => {
    const size = rand(9, 15);
    const x = rand(0, w - 16);
    return {
      key: i,
      delay: rand(0, 2400),
      duration: rand(2600, 3600),
      fromX: x,
      fromY: h + 4,
      toX: x + rand(-8, 8),
      toY: -14,
      swayAmp: rand(3, 8),
      swayCycles: rand(1, 2),
      spinDeg: rand(-20, 20),
      scaleFrom: rand(0.6, 0.8),
      scaleTo: rand(1, 1.2),
      fadeInEnd: 0.15,
      fadeOutStart: 0.75,
      node: <Heart size={size} color={pick(HEART_COLORS)} />,
    };
  });
}

function buildLaugh(w: number, h: number): ParticleSpec[] {
  return Array.from({ length: 6 }, (_, i) => {
    const size = rand(11, 17);
    const x = rand(0, w - 18);
    return {
      key: i,
      delay: rand(0, 2400),
      duration: rand(2600, 3600),
      fromX: x,
      fromY: -16,
      toX: x + rand(-8, 8),
      toY: h + 6,
      swayAmp: rand(3, 7),
      swayCycles: rand(1, 1.5),
      spinDeg: rand(-120, 120),
      scaleFrom: 1,
      scaleTo: 1,
      fadeInEnd: 0.15,
      fadeOutStart: 0.8,
      node: <LaughFace size={size} />,
    };
  });
}

function buildWow(w: number, h: number): ParticleSpec[] {
  // Destellos que titilan en posiciones fijas (pulso de escala + fade).
  return Array.from({ length: 7 }, (_, i) => {
    const size = rand(7, 14);
    const x = rand(0, w - 14);
    const y = rand(0, h - 14);
    return {
      key: i,
      delay: rand(0, 2000),
      duration: rand(1600, 2600),
      fromX: x,
      fromY: y,
      toX: x,
      toY: y - rand(2, 8),
      swayAmp: 0,
      swayCycles: 0,
      spinDeg: rand(-90, 90),
      scaleFrom: 0.3,
      scaleTo: 1.15,
      fadeInEnd: 0.35,
      fadeOutStart: 0.65,
      node: <Spark size={size} color={pick(SPARK_COLORS)} />,
    };
  });
}

function buildRain(w: number, h: number): ParticleSpec[] {
  return Array.from({ length: 7 }, (_, i) => {
    const size = rand(7, 12);
    const x = rand(0, w - 10);
    return {
      key: i,
      delay: rand(0, 2000),
      duration: rand(1400, 2200),
      fromX: x,
      fromY: -12,
      toX: x + rand(3, 10),
      toY: h + 6,
      swayAmp: rand(0, 3),
      swayCycles: 1,
      spinDeg: rand(-8, 8),
      scaleFrom: 1,
      scaleTo: 1,
      fadeInEnd: 0.15,
      fadeOutStart: 0.82,
      node: <Teardrop size={size} color={pick(TEAR_COLORS)} />,
    };
  });
}

function buildFire(w: number, h: number, idSeed: number): ParticleSpec[] {
  const flames: ParticleSpec[] = Array.from({ length: 5 }, (_, i) => {
    const size = rand(12, 19);
    const x = rand(0, w - 20);
    return {
      key: i,
      delay: rand(0, 1800),
      duration: rand(1800, 2800),
      fromX: x,
      fromY: h - size * 0.4,
      toX: x + rand(-6, 6),
      toY: rand(h * 0.1, h * 0.45),
      swayAmp: rand(2, 5),
      swayCycles: rand(1.5, 2.5),
      spinDeg: rand(-14, 14),
      scaleFrom: rand(0.8, 1),
      scaleTo: rand(0.25, 0.45),
      fadeInEnd: 0.2,
      fadeOutStart: 0.65,
      node: <Flame size={size} id={`aura-flame-${idSeed}-${i}`} />,
    };
  });
  const embers: ParticleSpec[] = Array.from({ length: 4 }, (_, i) => {
    const size = rand(3, 6);
    const x = rand(0, w - 6);
    return {
      key: 100 + i,
      delay: rand(200, 2200),
      duration: rand(1800, 2800),
      fromX: x,
      fromY: h,
      toX: x + rand(-10, 10),
      toY: rand(-6, h * 0.3),
      swayAmp: rand(3, 8),
      swayCycles: rand(2, 3),
      spinDeg: 0,
      scaleFrom: 1,
      scaleTo: 0.3,
      fadeInEnd: 0.2,
      fadeOutStart: 0.6,
      node: (
        <Svg width={size} height={size} viewBox="0 0 10 10">
          <Circle cx={5} cy={5} r={4.5} fill={palette.sol} />
        </Svg>
      ),
    };
  });
  return [...flames, ...embers];
}

// Contador global para que los ids de gradiente SVG no colisionen entre burbujas.
let auraSeq = 0;

function buildScene(emoji: string, w: number, h: number, idSeed: number): ParticleSpec[] {
  switch (emoji) {
    case '❤️': return buildHearts(w, h);
    case '😂': return buildLaugh(w, h);
    case '😮': return buildWow(w, h);
    case '😢': return buildRain(w, h);
    case '🔥': return buildFire(w, h, idSeed);
    default: return buildConfetti(w, h); // 👍 y cualquier emoji nuevo
  }
}

// ---------------------------------------------------------------------------

/**
 * Capa absoluta dentro de la burbuja (renderizar como PRIMER hijo, así queda
 * detrás del contenido). Recorta al borde redondeado y no captura toques.
 */
export function ReactionAura({
  emoji,
  isMine,
}: {
  emoji: string;
  isMine: boolean;
}) {
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const idSeed = useMemo(() => auraSeq++, []);

  const specs = useMemo(
    () => (box ? buildScene(emoji, box.w, box.h, idSeed) : []),
    [emoji, box?.w, box?.h, idSeed]
  );

  return (
    <View
      pointerEvents="none"
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        // Redondeo para no regenerar la escena por cambios sub-pixel.
        setBox({ w: Math.round(width), h: Math.round(height) });
      }}
      style={[
        styles.aura,
        {
          borderTopRightRadius: isMine ? 5 : 20,
          borderTopLeftRadius: isMine ? 20 : 5,
        },
      ]}
    >
      {specs.map((spec) => (
        <LoopParticle key={`${emoji}-${spec.key}`} spec={spec} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  aura: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 20,
    overflow: 'hidden',
    opacity: 0.5, // sutil: el texto del mensaje sigue siendo lo principal
  },
  particle: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
});
