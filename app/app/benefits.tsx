/**
 * Revisita el intro "por qué esta app" (mismo contenido del onboarding),
 * accesible en cualquier momento desde Ajustes → Beneficios.
 */
import React from 'react';
import { Pressable } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { Screen } from '@/components/ui';
import { BenefitsIntro } from '@/components/BenefitsIntro';
import { softUI, spacing, useTheme } from '@/theme';

export default function BenefitsScreen() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false }} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cerrar"
        onPress={() => router.back()}
        hitSlop={8}
        style={{
          position: 'absolute',
          top: insets.top + spacing(3),
          right: spacing(4),
          zIndex: 10,
          width: 34,
          height: 34,
          borderRadius: 17,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: t.colors.surfaceHigh,
        }}
      >
        <Ionicons name="close" size={18} color={softUI.textPrimary} />
      </Pressable>
      <BenefitsIntro onDone={() => router.back()} doneLabel="Cerrar" />
    </Screen>
  );
}
