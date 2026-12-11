/**
 * Toast estándar de la app (estilo "Dynamic Island"): pill negra arriba con
 * ícono/avatar, título, subtítulo y botón de acción. Un trazo alrededor de la
 * pill se va consumiendo mientras el toast sigue visible.
 *
 * Uso: `showToast({ title, subtitle, avatarKey | icon, actionLabel, onAction })`
 * desde cualquier lado. `<ToastHost />` vive una sola vez en el layout raíz.
 * Las notificaciones push que llegan con la app abierta se muestran acá
 * (ver lib/push.ts) en vez del banner del sistema.
 */
import React, { useEffect, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  FadeOutUp,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Rect } from 'react-native-svg';

import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { fonts, palette, softUI, spacing } from '@/theme';

export interface ToastOptions {
  title: string;
  subtitle?: string;
  /** Avatar (storage key) a la izquierda; si no, `icon`. */
  avatarKey?: string | null;
  avatarName?: string;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  actionLabel?: string;
  onAction?: () => void;
  /** ms visible. Default 5000. */
  duration?: number;
}

interface ToastEntry extends ToastOptions {
  id: number;
}

// ── Store mínimo (sin libs) ────────────────────────────────────────
let current: ToastEntry | null = null;
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function showToast(opts: ToastOptions): void {
  current = { ...opts, id: ++seq };
  emit();
}

export function hideToast(id?: number): void {
  if (id !== undefined && current?.id !== id) return;
  current = null;
  emit();
}

function useCurrentToast(): ToastEntry | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current
  );
}

// ── Host ───────────────────────────────────────────────────────────

const H = 58;
const STROKE = 3;
const AnimatedRect = Animated.createAnimatedComponent(Rect);

export function ToastHost() {
  const toast = useCurrentToast();
  if (!toast) return null;
  return <ToastView key={toast.id} toast={toast} />;
}

function ToastView({ toast }: { toast: ToastEntry }) {
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const width = Math.min(screenW - spacing(4), 480);
  const duration = toast.duration ?? 5000;

  // Perímetro de la pill (rect con radio = alto/2).
  const w = width - STROKE;
  const h = H - STROKE;
  const perimeter = 2 * (w - h) + Math.PI * h;

  const progress = useSharedValue(0); // 0 → 1 a lo largo de `duration`
  const translateY = useSharedValue(-H - insets.top);

  useEffect(() => {
    // Entrada sin rebote (timing con ease-out).
    translateY.value = withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) });
    progress.value = withTiming(1, { duration, easing: Easing.linear }, (done) => {
      if (done) runOnJS(hideToast)(toast.id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swipe hacia arriba para descartar.
  const pan = Gesture.Pan()
    .onUpdate((e) => {
      translateY.value = Math.min(0, e.translationY);
    })
    .onEnd((e) => {
      if (e.translationY < -24 || e.velocityY < -400) {
        translateY.value = withTiming(-H - insets.top - 20, { duration: 160 }, () => runOnJS(hideToast)(toast.id));
      } else {
        translateY.value = withTiming(0, { duration: 180, easing: Easing.out(Easing.cubic) });
      }
    });

  const containerStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }] }));
  const strokeProps = useAnimatedProps(() => ({ strokeDashoffset: perimeter * progress.value }));

  const act = () => {
    hideToast(toast.id);
    toast.onAction?.();
  };

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 9999 }]}>
      <GestureDetector gesture={pan}>
        <Animated.View
          exiting={FadeOutUp.duration(180)}
          style={[styles.wrap, { top: insets.top + spacing(1), width }, containerStyle]}
        >
          <Pressable
            accessibilityRole="alert"
            accessibilityLabel={[toast.title, toast.subtitle].filter(Boolean).join('. ')}
            onPress={toast.onAction ? act : () => hideToast(toast.id)}
            style={styles.pill}
          >
            {/* Trazo de tiempo restante */}
            <Svg width={width} height={H} style={StyleSheet.absoluteFill} pointerEvents="none">
              <Rect
                x={STROKE / 2}
                y={STROKE / 2}
                width={w}
                height={h}
                rx={h / 2}
                stroke={softUI.bgCardHover}
                strokeWidth={STROKE}
                fill="none"
              />
              <AnimatedRect
                x={STROKE / 2}
                y={STROKE / 2}
                width={w}
                height={h}
                rx={h / 2}
                stroke={palette.toastProgreso}
                strokeWidth={STROKE}
                strokeLinecap="round"
                strokeDasharray={`${perimeter} ${perimeter}`}
                fill="none"
                animatedProps={strokeProps}
              />
            </Svg>

            <View style={styles.iconCircle}>
              {toast.avatarKey !== undefined ? (
                <KeyAvatar name={toast.avatarName ?? toast.title} avatarKey={toast.avatarKey} size={36} />
              ) : (
                <Ionicons name={toast.icon ?? 'notifications'} size={18} color={softUI.bgMain} />
              )}
            </View>

            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.title} numberOfLines={1}>
                {toast.title}
              </Text>
              {toast.subtitle ? (
                <Text style={styles.subtitle} numberOfLines={1}>
                  {toast.subtitle}
                </Text>
              ) : null}
            </View>

            {toast.actionLabel ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={toast.actionLabel}
                onPress={act}
                hitSlop={6}
                style={({ pressed }) => [styles.action, { opacity: pressed ? 0.7 : 1 }]}
              >
                <Text style={styles.actionText}>{toast.actionLabel}</Text>
              </Pressable>
            ) : null}
          </Pressable>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    alignSelf: 'center',
  },
  pill: {
    height: H,
    borderRadius: H / 2,
    backgroundColor: palette.pozo,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2.5),
    paddingLeft: spacing(2.5),
    paddingRight: spacing(2.5),
    shadowColor: palette.pozo,
    shadowOpacity: 0.5,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: softUI.accent,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  title: {
    fontFamily: fonts.bodyBold,
    fontSize: 13.5,
    color: softUI.textPrimary,
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: softUI.textSecondary,
  },
  action: {
    backgroundColor: softUI.bgCardHover,
    borderRadius: softUI.radiusPill,
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(1.5),
  },
  actionText: {
    fontFamily: fonts.bodyBold,
    fontSize: 12.5,
    color: softUI.textPrimary,
  },
});
