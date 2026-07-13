/**
 * Header de página compartido: banner full-bleed con imagen de fondo,
 * degradado y marca "Comunidad Programadores Argentina", más el título
 * de la pantalla debajo. Usado en Chats, Espacios y Empleos.
 */
import React from 'react';
import { Dimensions, StyleSheet, Text, TextStyle, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, spacing, useTheme } from '@/theme';

const SCREEN_W = Dimensions.get('window').width;
const TITLE_SIZE = Math.min(Math.max(SCREEN_W * 0.038, 12), 15);
const TITLE_LETTER_SPACING = TITLE_SIZE * 0.04;

const STROKE_OFFSETS: [number, number][] = [
  [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5],
];
const PAD = 1;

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

export function PageHeader({
  title,
  rightActions,
  titleColor,
}: {
  title: string;
  rightActions?: React.ReactNode;
  titleColor?: string;
}) {
  const t = useTheme();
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
      <View style={{ width: '100%', height: insets.top + 64 + TITLE_SIZE + 4, paddingTop: insets.top + spacing(4), paddingBottom: spacing(1), paddingHorizontal: spacing(5) }}>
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

        {rightActions ? (
          <View style={{
            position: 'absolute', top: insets.top, bottom: 0, right: spacing(4),
            flexDirection: 'row', gap: spacing(3), alignItems: 'center',
          }}>
            {rightActions}
          </View>
        ) : null}
      </View>

      <Text style={{ fontFamily: fonts.display, fontSize: 28, color: titleColor ?? t.colors.text, paddingHorizontal: spacing(4), paddingTop: 0, paddingBottom: spacing(1) }}>
        {title}
      </Text>
    </>
  );
}
