/**
 * Bottom nav: pill con los tabs (ícono arriba, label abajo) y un círculo
 * aparte a la derecha (`trailing`, ej. menú). El tab activo se marca con un
 * fondo hundido más oscuro que se desliza entre tabs (timing, sin rebote).
 * Se renderiza en el flujo (no absoluto) para que ninguna lista quede tapada.
 */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { BottomTabBarProps } from 'expo-router/tabs';

import { fonts, palette, softUI, spacing } from '@/theme';

type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];

export interface TabItemConfig {
  label: string;
  icon: IoniconsName;
  iconActive: IoniconsName;
  /** Ícono custom (ej. avatar del usuario). Reemplaza a icon/iconActive. */
  renderIcon?: (focused: boolean) => React.ReactNode;
  /** Indicador sobre el ícono (ej. punto de no leídos). Se renderiza como elemento: puede usar hooks. */
  badge?: React.ReactNode;
}

export const BAR_H = 62;
const INSET = 5;
/** Espacio que las pantallas con tabs dejan abajo para que nada quede tapado por la barra (sin contar safe area). */
export const TAB_BAR_SPACE = BAR_H + 28;
/** Ancho de cada ítem de la pill (= alto interno, como el círculo de la derecha). */
const ITEM_W = BAR_H + 8;
const TIMING = { duration: 220, easing: Easing.out(Easing.cubic) };

export function FloatingTabBar({
  state,
  emitter,
  navigateToTab,
  insets,
  items,
  trailing,
}: BottomTabBarProps & {
  /** Solo se muestran las rutas que están en este mapa. */
  items: Record<string, TabItemConfig>;
  /** Botón circular a la derecha de la pill. Recibe si la ruta activa no está en la pill. */
  trailing?: React.ReactNode | ((outsideActive: { routeName: string | undefined }) => React.ReactNode);
}) {
  const visible = state.routes.filter((r) => items[r.name]);
  const activeKey = state.routes[state.index]?.key;
  const foundIdx = visible.findIndex((r) => r.key === activeKey);
  // Ruta activa fuera de la pill (ej. Perfil, que vive en el círculo): sin indicador.
  const activeIdx = Math.max(0, foundIdx);

  // Todos los ítems (tabs y círculo de la derecha) miden lo mismo: ITEM_W.
  const itemW = ITEM_W;
  const x = useSharedValue(0);
  const ready = React.useRef(false);
  useEffect(() => {
    // La primera vez se posiciona sin animar; después se desliza.
    x.value = ready.current ? withTiming(activeIdx * itemW, TIMING) : activeIdx * itemW;
    ready.current = true;
  }, [activeIdx, itemW, x]);
  const indicatorStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View pointerEvents="box-none" style={[styles.wrapper, { paddingBottom: Math.max(insets.bottom, spacing(3)) }]}>
      <View style={styles.bar}>
        <Gloss />
        {foundIdx >= 0 ? <Animated.View style={[styles.indicator, { width: itemW }, indicatorStyle]} /> : null}

        {visible.map((route) => {
          const item = items[route.name]!;
          const focused = route.key === activeKey;

          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          const onLongPress = () => emitter.emit({ type: 'tabLongPress', target: route.key });

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={item.label}
              onPress={onPress}
              onLongPress={onLongPress}
              style={({ pressed }) => [styles.item, { opacity: pressed ? 0.7 : 1 }]}
            >
              <View>
                {item.renderIcon ? (
                  item.renderIcon(focused)
                ) : (
                  <Ionicons name={focused ? item.iconActive : item.icon} size={26} color={softUI.textPrimary} />
                )}
                {item.badge ? <View style={styles.badgeSlot}>{item.badge}</View> : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      {typeof trailing === 'function' ? trailing({ routeName: state.routes[state.index]?.name }) : trailing}
    </View>
  );
}

/** Brillo sutil de arriba hacia abajo (efecto relieve). */
function Gloss() {
  return (
    <LinearGradient
      pointerEvents="none"
      colors={[`${softUI.textPrimary}14`, `${softUI.textPrimary}00`]}
      style={[StyleSheet.absoluteFill, { borderRadius: BAR_H / 2 }]}
    />
  );
}

/** Círculo para poner al lado de la pill (mismo relieve). */
export function TabBarCircleButton({
  icon,
  accessibilityLabel,
  onPress,
  children,
  bare,
}: {
  icon?: IoniconsName;
  accessibilityLabel: string;
  onPress: () => void;
  /** Contenido custom (ej. avatar). Reemplaza al ícono. */
  children?: React.ReactNode;
  /** Sin fondo ni brillo (el contenido es el botón, ej. el avatar). */
  bare?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [bare ? styles.circleBare : styles.circle, { opacity: pressed ? 0.75 : 1 }]}
    >
      {bare ? null : <Gloss />}
      {children ?? (icon ? <Ionicons name={icon} size={30} color={softUI.textPrimary} /> : null)}
    </Pressable>
  );
}

/** Punto de notificación para `TabItemConfig.badge`. */
export function TabDot({ color }: { color: string }) {
  return <View style={[styles.dot, { backgroundColor: color }]} />;
}

const raised = {
  backgroundColor: softUI.bgCardHover,
  borderWidth: StyleSheet.hairlineWidth,
  borderColor: `${softUI.textPrimary}26`,
  shadowColor: palette.pozo,
  shadowOpacity: 0.6,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 8,
} as const;

const styles = StyleSheet.create({
  wrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    // Tabs contra el borde izquierdo, perfil contra el derecho.
    justifyContent: 'space-between',
    // Flota transparente sobre el contenido (las pantallas reservan TAB_BAR_SPACE abajo).
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'transparent',
    paddingTop: spacing(2),
    paddingHorizontal: spacing(4),
  },
  bar: {
    ...raised,
    height: BAR_H,
    flexDirection: 'row',
    alignItems: 'center',
    padding: INSET,
    borderRadius: BAR_H / 2,
  },
  indicator: {
    position: 'absolute',
    top: INSET,
    left: INSET,
    bottom: INSET,
    borderRadius: (BAR_H - INSET * 2) / 2,
    backgroundColor: softUI.bgMain,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
  },
  item: {
    width: ITEM_W,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 0,
  },
  badgeSlot: {
    position: 'absolute',
    top: -3,
    right: -6,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: softUI.bgCardHover,
  },
  circle: {
    ...raised,
    width: BAR_H,
    height: BAR_H,
    borderRadius: BAR_H / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleBare: {
    width: BAR_H,
    height: BAR_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
