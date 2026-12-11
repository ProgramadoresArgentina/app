/**
 * Loading mientras se abre la galería / cámara / selector de archivos.
 * El selector del sistema tarda un momento en aparecer y sin feedback parece
 * que el botón no anda. Envolvé la llamada con `withPickerLoading` y el
 * overlay (montado en el layout raíz) se ve hasta que el selector vuelve.
 */
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { create } from 'zustand';

import { fonts, softUI, spacing } from '@/theme';

const usePickerLoading = create<{ label: string | null }>(() => ({ label: null }));

export async function withPickerLoading<T>(open: () => Promise<T>, label = 'Abriendo galería…'): Promise<T> {
  usePickerLoading.setState({ label });
  try {
    return await open();
  } finally {
    usePickerLoading.setState({ label: null });
  }
}

export function PickerLoadingHost() {
  const label = usePickerLoading((s) => s.label);
  if (!label) return null;
  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(120)}
      style={styles.backdrop}
      accessibilityLiveRegion="polite"
      accessibilityLabel={label}
    >
      <View style={styles.card}>
        <ActivityIndicator color={softUI.textPrimary} />
        <Text style={styles.text}>{label}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `${softUI.bgMain}99`,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(5),
    height: 52,
    borderRadius: 26,
    backgroundColor: softUI.bgCard,
  },
  text: {
    fontFamily: fonts.bodyMedium,
    fontSize: 15,
    color: softUI.textPrimary,
  },
});
