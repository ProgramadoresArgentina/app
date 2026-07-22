/**
 * Header de página compartido: banner full-bleed con imagen de fondo,
 * degradado y marca "Comunidad Programadores Argentina", más el título
 * de la pantalla debajo. Usado en Chats, Espacios, Empleos y Ajustes.
 */
import React, { useEffect, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, TextStyle, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { fonts, softUI, spacing } from '@/theme';

const SCREEN_W = Dimensions.get('window').width;
const TITLE_SIZE = Math.min(Math.max(SCREEN_W * 0.038, 12), 15);
const TITLE_LETTER_SPACING = TITLE_SIZE * 0.04;
/** Alto del banner sin contar el inset superior. Para anclar popups debajo del header. */
export const PAGE_HEADER_BANNER_HEIGHT = 64 + TITLE_SIZE + 4;
// Padding lateral único para banner, título y acciones (mismo eje visual).
const H_PAD = spacing(5);

// 8 copias en un radio de 0.5px (ejes + diagonales): contorno continuo
// sin huecos en curvas, manteniendo el trazo fino.
const STROKE_OFFSETS: [number, number][] = [
  [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5],
  [0.35, 0.35], [0.35, -0.35], [-0.35, 0.35], [-0.35, -0.35],
];
const PAD = 2;

/** Letras huecas: copias desplazadas forman un borde fino, el centro es del color del overlay. */
export function OutlinedText({ children, style }: { children: string; style: TextStyle | TextStyle[] }) {
  const flat = StyleSheet.flatten(style) as TextStyle;
  return (
    <View style={{ paddingHorizontal: PAD, paddingVertical: PAD, marginHorizontal: -PAD }}>
      {STROKE_OFFSETS.map(([dx, dy], i) => (
        <Text key={i} style={[flat, { position: 'absolute', color: 'rgba(255,255,255,0.55)', left: dx + PAD, top: dy + PAD }]}>
          {children}
        </Text>
      ))}
      <Text style={[flat, { color: 'rgba(13,10,16,0.92)' }]}>{children}</Text>
    </View>
  );
}

type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];

// ── Marquee del título ─────────────────────────────────────────────

const MARQUEE_FONT_SIZE = 13;
const MARQUEE_GAP = 28;
const MARQUEE_SPEED_PX_S = 30; // desplazamiento lento, constante

/**
 * Palabra repetida desplazándose en loop infinito (estilo letrero tech).
 * Dos segmentos idénticos lado a lado: al recorrer el ancho de uno,
 * el translateX vuelve a 0 sin salto visible.
 */
function TitleMarquee({ text, color }: { text: string; color: string }) {
  const [segmentWidth, setSegmentWidth] = useState(0);
  const offset = useSharedValue(0);

  useEffect(() => {
    if (segmentWidth <= 0) return;
    offset.value = 0;
    offset.value = withRepeat(
      withTiming(-segmentWidth, {
        duration: (segmentWidth / MARQUEE_SPEED_PX_S) * 1000,
        easing: Easing.linear,
      }),
      -1,
      false
    );
    return () => cancelAnimation(offset);
  }, [segmentWidth, text, offset]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value }],
  }));

  const word = text.toUpperCase();
  const renderSegment = (measure: boolean) => (
    <View
      style={{ flexDirection: 'row' }}
      onLayout={measure ? (e) => setSegmentWidth(Math.round(e.nativeEvent.layout.width)) : undefined}
    >
      {Array.from({ length: 6 }).map((_, i) => (
        <Text
          key={i}
          numberOfLines={1}
          style={{
            fontFamily: fonts.pixel,
            fontSize: MARQUEE_FONT_SIZE,
            color,
            marginRight: MARQUEE_GAP,
            includeFontPadding: false,
          }}
        >
          {word}
        </Text>
      ))}
    </View>
  );

  return (
    <View style={{ overflow: 'hidden' }} pointerEvents="none">
      <Animated.View style={[{ flexDirection: 'row' }, animatedStyle]}>
        {renderSegment(true)}
        {renderSegment(false)}
      </Animated.View>
    </View>
  );
}

/**
 * Botón de acción del header: círculo "glass" translúcido sobre el banner.
 * Usarlo para todas las acciones de rightActions así quedan consistentes.
 */
export function HeaderActionButton({
  icon,
  onPress,
  accessibilityLabel,
  iconSize = 18,
  variant = 'glass',
  label,
  badge,
}: {
  icon: IoniconsName;
  onPress: () => void;
  accessibilityLabel: string;
  iconSize?: number;
  /** 'glass' translúcido (default) o 'accent' lima — para la acción principal. */
  variant?: 'glass' | 'accent';
  /** Texto junto al ícono: el botón pasa de círculo a pill. */
  label?: string;
  /** Contador chico arriba a la derecha (ej. no leídas). Se omite si es 0/undefined. */
  badge?: number;
}) {
  const accent = variant === 'accent';
  const fg = accent ? softUI.bgMain : '#fff';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${accessibilityLabel}, ${badge} sin leer` : accessibilityLabel}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.actionButtonBase,
        label ? styles.actionButtonPill : styles.actionButtonCircle,
        accent && { backgroundColor: softUI.accent, borderColor: 'transparent' },
        pressed && { backgroundColor: accent ? `${softUI.accent}CC` : 'rgba(255,255,255,0.28)' },
      ]}
    >
      <Ionicons name={icon} size={iconSize} color={fg} />
      {label ? (
        <Text
          style={{
            fontFamily: fonts.pixel,
            fontSize: 10,
            letterSpacing: 0.5,
            textTransform: 'uppercase',
            color: fg,
          }}
        >
          {label}
        </Text>
      ) : null}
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
  titleColor,
  accentColor,
}: {
  /** Título del marquee. Si se omite, no se muestra la franja. */
  title?: string;
  rightActions?: React.ReactNode;
  /** Color del texto del título. Default: oscuro (sobre la franja de acento). */
  titleColor?: string;
  /** Color de fondo de la franja del título. Default: lima (softUI.accent). */
  accentColor?: string;
}) {
  const insets = useSafeAreaInsets();

  const titleStyle: TextStyle = {
    fontFamily: fonts.display,
    fontSize: TITLE_SIZE,
    lineHeight: TITLE_SIZE,
    letterSpacing: TITLE_LETTER_SPACING,
  };
  const tightTop = { marginTop: -(TITLE_SIZE * 0.2) };

  return (
    <>
      {/* Hero banner — full-bleed, no top padding */}
      <View style={{ width: '100%', height: insets.top + 64 + TITLE_SIZE + 4, paddingTop: insets.top + spacing(4), paddingBottom: spacing(1), paddingHorizontal: H_PAD }}>
        <Image
          source={require('../../assets/banner-bg-dark.png')}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition="center"
        />
        <LinearGradient
          colors={['rgba(0,0,0,0.65)', 'rgba(13,10,16,0.15)']}
          locations={[0, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View>
          <Text style={[titleStyle, { color: '#ffffff' }]}>Comunidad</Text>
          <View style={tightTop}>
            <OutlinedText style={[titleStyle, { fontStyle: 'italic' }]}>Programadores</OutlinedText>
          </View>
          <View style={[{ flexDirection: 'row', alignItems: 'center' }, tightTop]}>
            <Text style={[titleStyle, { color: '#ffffff' }]}>Argentina{' '}</Text>
            <Image
              source={require('../../assets/argentina-flag.webp')}
              style={{ width: TITLE_SIZE * 1.2, height: TITLE_SIZE * 0.85, marginTop: TITLE_SIZE * 0.06 }}
              contentFit="cover"
            />
          </View>
        </View>

        {rightActions ? (
          <View style={{
            position: 'absolute', top: insets.top, bottom: 0, right: H_PAD,
            flexDirection: 'row', gap: spacing(2.5), alignItems: 'center',
          }}>
            {rightActions}
          </View>
        ) : null}
      </View>

      {/* Franja del título: bloque lima full-width con marquee pixelado, sin margen abajo. */}
      {title ? (
        <View style={{ backgroundColor: accentColor ?? softUI.accent, paddingVertical: spacing(1.5) }}>
          <TitleMarquee text={title} color={titleColor ?? softUI.bgMain} />
        </View>
      ) : null}
    </>
  );
}

/**
 * Botón de volver chico, en pill, flotando abajo de la pantalla (no en el
 * header). Usarlo en pantallas pusheadas en vez de onBack en PageHeader.
 */
export function BackButton({
  onPress,
  bottomOffset,
}: {
  onPress: () => void;
  /** Distancia desde abajo. Default: insets.bottom + spacing(3). Subir el valor cuando la pantalla ya tiene una barra fija abajo. */
  bottomOffset?: number;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: bottomOffset ?? insets.bottom + spacing(3),
        alignItems: 'center',
        zIndex: 20,
        elevation: 20,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Volver"
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          backgroundColor: softUI.bgCardHover,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: softUI.borderSoft,
          borderRadius: 999,
          paddingHorizontal: spacing(4),
          paddingVertical: spacing(1.5),
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Ionicons name="chevron-back" size={14} color={softUI.textPrimary} />
        <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12.5, color: softUI.textPrimary }}>
          Volver
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  actionButtonBase: {
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  actionButtonCircle: {
    width: 34,
    borderRadius: 17,
  },
  actionButtonPill: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: softUI.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: softUI.bgMain,
  },
  badgeText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 9,
    lineHeight: 11,
    color: softUI.bgMain,
  },
});
