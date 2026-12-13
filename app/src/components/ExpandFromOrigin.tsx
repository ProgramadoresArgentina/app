/**
 * Contenedor de pantallas que se abren "desde lo que tocaste" (detalle de
 * evento, chat, publicación, perfil): arranca con el tamaño, la posición y el
 * color de la card tocada y se expande a pantalla completa (el contenido
 * aparece a mitad de camino). Al cerrar hace el camino inverso y vuelve a
 * la card. Deslizar desde el borde izquierdo lo achica siguiendo el dedo
 * (como el "volver" de iOS); si soltás pasada la cuarta parte, se cierra.
 * Sin origen (deep link, notificación) crece desde una card centrada.
 *
 * La ruta usa presentation 'transparentModal' + animation 'none' (ver
 * EXPAND_SCREEN_OPTIONS en app/_layout.tsx) para que la pantalla de atrás se
 * vea durante la animación.
 */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, useWindowDimensions } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { takeExpandOrigin } from '@/lib/expandTransition';
import { softUI } from '@/theme';

const CloseCtx = createContext<(() => void) | null>(null);
/**
 * Cerrar con la animación de vuelta a la card (usalo en vez de router.back()).
 * Fuera de un ExpandFromOrigin cae a router.back().
 */
export function useCloseExpanded(): () => void {
  const ctx = useContext(CloseCtx);
  const router = useRouter();
  return ctx ?? (() => router.back());
}

const OPEN_EASING = Easing.bezier(0.2, 0.9, 0.1, 1);
const CLOSE_EASING = Easing.bezier(0.4, 0, 0.2, 1);

export function ExpandFromOrigin({
  bg,
  fallbackHref = '/(tabs)/chats',
  children,
}: {
  bg: string;
  /** A dónde ir al cerrar si no hay pantalla atrás (entraste por un link). */
  fallbackHref?: Href;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { width: W, height: H } = useWindowDimensions();
  const [o] = useState(
    () =>
      takeExpandOrigin() ?? { x: W * 0.08, y: H * 0.2, width: W * 0.84, height: H * 0.6, color: bg, radius: 32 }
  );
  const p = useSharedValue(0);
  const drag = useSharedValue(0);
  const closing = useRef(false);

  useEffect(() => {
    p.value = withTiming(1, { duration: 440, easing: OPEN_EASING });
  }, [p]);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(fallbackHref);
  }, [router, fallbackHref]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    drag.value = withTiming(0, { duration: 260, easing: CLOSE_EASING });
    p.value = withTiming(0, { duration: 340, easing: CLOSE_EASING }, (done) => {
      if (done) runOnJS(goBack)();
    });
  }, [drag, p, goBack]);

  // Android: botón atrás con la misma animación.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [close]);

  const edgeSwipe = Gesture.Pan()
    .hitSlop({ left: 0, width: 28 })
    .activeOffsetX(12)
    .failOffsetY([-14, 14])
    .onUpdate((e) => {
      drag.value = Math.min(1, Math.max(0, e.translationX / W));
    })
    .onEnd((e) => {
      if (drag.value > 0.25 || e.velocityX > 900) runOnJS(close)();
      else drag.value = withSpring(0, { damping: 18, stiffness: 220 });
    });

  const backdrop = useAnimatedStyle(() => ({
    opacity: p.value * (1 - drag.value) * 0.65,
  }));

  const card = useAnimatedStyle(() => {
    const t = p.value;
    const d = drag.value;
    const lerp = (a: number, b: number) => a + (b - a) * t;
    return {
      left: lerp(o.x, 0),
      top: lerp(o.y, 0),
      width: lerp(o.width, W),
      height: lerp(o.height, H),
      borderRadius: lerp(o.radius, 0) + d * 32,
      backgroundColor: interpolateColor(t, [0, 0.55], [o.color, bg]),
      transform: [{ translateX: d * W * 0.4 }, { scale: 1 - d * 0.16 }],
    };
  });

  const content = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0.35, 0.85], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: (1 - p.value) * 28 }],
  }));

  return (
    <CloseCtx.Provider value={close}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]} />
      <GestureDetector gesture={edgeSwipe}>
        <Animated.View style={[styles.card, card]}>
          <Animated.View style={[{ width: W, height: H }, content]}>{children}</Animated.View>
        </Animated.View>
      </GestureDetector>
    </CloseCtx.Provider>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: softUI.bgMain,
  },
  card: {
    position: 'absolute',
    overflow: 'hidden',
  },
});
