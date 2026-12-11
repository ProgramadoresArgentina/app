/**
 * Header de página compartido (sistema neutro dark): título grande a la
 * izquierda y acciones en botones circulares a la derecha. Sin banner ni
 * franja de color. Usado en todas las pantallas principales.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fonts, softUI, spacing } from '@/theme';

/** Alto de la fila del header sin contar el inset superior. Para anclar popups debajo. */
export const PAGE_HEADER_BANNER_HEIGHT = 56;
const H_PAD = spacing(5);
const ACTION_SIZE = 40;

type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * Botón de acción del header: círculo oscuro con ícono claro. Usarlo para
 * todas las acciones de rightActions así quedan consistentes.
 */
export function HeaderActionButton({
  icon,
  onPress,
  accessibilityLabel,
  iconSize = 19,
  variant = 'glass',
  label,
  badge,
}: {
  icon: IoniconsName;
  onPress: () => void;
  accessibilityLabel: string;
  iconSize?: number;
  /** 'glass' = círculo oscuro (default); 'accent' = pill blanca, para la acción principal. */
  variant?: 'glass' | 'accent';
  /** Texto junto al ícono: el botón pasa de círculo a pill. */
  label?: string;
  /** Contador chico arriba a la derecha (ej. no leídas). Se omite si es 0/undefined. */
  badge?: number;
}) {
  const accent = variant === 'accent';
  const fg = accent ? softUI.bgMain : softUI.textPrimary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${accessibilityLabel}, ${badge} sin leer` : accessibilityLabel}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        styles.actionBase,
        label ? styles.actionPill : styles.actionCircle,
        accent && styles.actionAccent,
        { opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Ionicons name={icon} size={iconSize} color={fg} />
      {label ? <Text style={[styles.actionLabel, { color: fg }]}>{label}</Text> : null}
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function PageHeader({
  title,
  rightActions,
  onBack,
}: {
  /** Título grande de la pantalla. Si se omite, la fila solo muestra las acciones. */
  title?: string;
  /** Muestra el botón de volver (círculo) a la izquierda del título. */
  onBack?: () => void;
  rightActions?: React.ReactNode;
  /** @deprecated Sin efecto en el sistema neutro (antes: color del marquee). */
  titleColor?: string;
  /** @deprecated Sin efecto en el sistema neutro (antes: color de la franja). */
  accentColor?: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + spacing(2) }]}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Volver"
          onPress={onBack}
          hitSlop={6}
          style={({ pressed }) => [styles.backBtn, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name="chevron-back" size={22} color={softUI.textPrimary} />
        </Pressable>
      ) : null}
      <Text numberOfLines={1} style={[styles.title, onBack && styles.titleWithBack]}>
        {title ?? ''}
      </Text>
      {rightActions ? <View style={styles.actions}>{rightActions}</View> : null}
    </View>
  );
}


const styles = StyleSheet.create({
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing(3),
  },
  titleWithBack: {
    fontSize: 22,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: H_PAD,
    paddingBottom: spacing(3),
    minHeight: PAGE_HEADER_BANNER_HEIGHT,
    backgroundColor: softUI.bgMain,
  },
  title: {
    flex: 1,
    fontFamily: fonts.display,
    fontSize: 28,
    letterSpacing: -0.6,
    color: softUI.textPrimary,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
  },
  actionBase: {
    height: ACTION_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: softUI.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
  },
  actionCircle: {
    width: ACTION_SIZE,
    borderRadius: ACTION_SIZE / 2,
  },
  actionPill: {
    flexDirection: 'row',
    gap: spacing(1.5),
    paddingHorizontal: spacing(4),
    borderRadius: softUI.radiusPill,
  },
  actionAccent: {
    backgroundColor: softUI.accent,
    borderColor: 'transparent',
  },
  actionLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: softUI.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 2,
    borderColor: softUI.bgMain,
  },
  badgeText: {
    fontFamily: fonts.bodyBold,
    fontSize: 9,
    lineHeight: 11,
    color: softUI.bgMain,
  },
});
