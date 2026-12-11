import React, { useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { signInWithGoogle } from '@/lib/googleAuth';
import { brandColors, fonts, palette, softUI, spacing } from '@/theme';

// Ilustración 9:16 que ya trae su propio fundido a oscuro en la parte de abajo.
const BACKGROUND = require('../../assets/login-bg.jpg');
const LOGO = require('../../assets/logo-white.png');

// Legales en el sitio (la política de privacidad de la app vive en /privacidad).
const PRIVACY_URL = 'https://programadoresargentina.com/privacidad';
const TERMS_URL = 'https://programadoresargentina.com/terminos-app';

// Color en el que termina la ilustración: si la pantalla es más ancha que 9:16
// y sobra alto, el resto queda de este color sin corte visible.
const BOTTOM_BG = palette.nocheLogin;

function GoogleIcon({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path
        fill={brandColors.googleRed}
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <Path
        fill={brandColors.googleBlue}
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <Path
        fill={brandColors.googleYellow}
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <Path
        fill={brandColors.googleGreen}
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </Svg>
  );
}

export default function Login() {
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
      // Si salió bien, el AuthGate de app/_layout.tsx redirige solo.
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pudimos iniciar sesión con Google.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <StatusBar style="light" />

      <Image
        source={BACKGROUND}
        contentFit="cover"
        contentPosition="top"
        style={StyleSheet.absoluteFill}
      />

      <View style={[styles.content, { paddingBottom: insets.bottom + spacing(6) }]}>
        <View style={styles.brand}>
          <Image source={LOGO} style={styles.logo} contentFit="contain" accessibilityLabel="Logo de Programadores Argentina" />
          <Text style={styles.wordmark}>IT Argentina</Text>
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={() => void onGoogle()}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel="Continuar con Google"
            style={({ pressed }) => [styles.googleButton, { opacity: pressed || loading ? 0.85 : 1 }]}
          >
            {loading ? (
              <ActivityIndicator color={softUI.bgMain} />
            ) : (
              <>
                <GoogleIcon />
                <Text style={styles.googleLabel}>Continuar con Google</Text>
              </>
            )}
          </Pressable>

          {error ? <Text style={styles.error}>{error}</Text> : null}
        </View>

        <Text style={styles.accept}>Al continuar aceptás los Términos de uso y la Política de privacidad.</Text>
        <View style={[styles.legal, { marginTop: spacing(3) }]}>
          <Pressable onPress={() => void Linking.openURL(PRIVACY_URL)} hitSlop={8}>
            <Text style={styles.legalLink}>Política de privacidad</Text>
          </Pressable>
          <Pressable onPress={() => void Linking.openURL(TERMS_URL)} hitSlop={8}>
            <Text style={styles.legalLink}>Términos del servicio</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BOTTOM_BG,
  },
  content: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: spacing(8),
  },
  brand: {
    alignItems: 'center',
    marginBottom: spacing(14),
  },
  logo: {
    width: 56,
    height: 56,
    marginBottom: spacing(3),
  },
  wordmark: {
    fontFamily: fonts.displayMedium,
    fontSize: 40,
    letterSpacing: -1,
    color: softUI.textPrimary,
  },
  actions: {
    gap: spacing(3),
  },
  googleButton: {
    height: 52,
    borderRadius: softUI.radiusPill,
    backgroundColor: palette.papel,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(2),
  },
  googleLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: 17,
    color: softUI.bgMain,
  },
  error: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: softUI.danger,
    textAlign: 'center',
  },
  accept: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: softUI.textSecondary,
    textAlign: 'center',
    marginTop: spacing(14),
    paddingHorizontal: spacing(4),
  },
  legal: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing(6),
    marginTop: spacing(14),
  },
  legalLink: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: softUI.iconMuted,
  },
});
