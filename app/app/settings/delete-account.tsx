/**
 * Eliminar cuenta (requisito de Google Play / App Store): explica qué se
 * borra, pide escribir ELIMINAR y llama a la función `delete-account`, que
 * borra el usuario de auth (el resto cae en cascada). Después cierra sesión.
 */
import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageHeader } from '@/components/PageHeader';
import { invokeFunction, supabase } from '@/lib/supabase';
import { fonts, palette, softUI, spacing } from '@/theme';

const WORD = 'ELIMINAR';

const WHAT: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string }[] = [
  { icon: 'person-outline', text: 'Tu perfil, foto, portada y datos personales.' },
  { icon: 'chatbubbles-outline', text: 'Tus mensajes, notas de voz y archivos enviados.' },
  { icon: 'newspaper-outline', text: 'Tus posts, comentarios y likes del Muro.' },
  { icon: 'people-outline', text: 'A quién seguís y quién te sigue, y tus eventos guardados.' },
];

export default function DeleteAccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = text.trim().toUpperCase() === WORD && !busy;

  const remove = async () => {
    setError(null);
    setBusy(true);
    try {
      await invokeFunction<{ ok: boolean }>('delete-account', { confirm: WORD });
      await supabase.auth.signOut().catch(() => {});
    } catch {
      setError('No pudimos eliminar la cuenta. Probá de nuevo en un rato.');
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <Stack.Screen options={{ headerShown: false }} />
      <PageHeader title="Eliminar cuenta" onBack={() => router.back()} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={{ padding: spacing(4), gap: spacing(5), paddingBottom: insets.bottom + spacing(8) }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.warn}>
            <Ionicons name="warning-outline" size={22} color={palette.rojo} />
            <Text style={styles.warnText}>
              Esta acción es permanente. No vas a poder recuperar tu cuenta ni su contenido.
            </Text>
          </View>

          <View style={{ gap: spacing(3) }}>
            <Text style={styles.section}>Qué se elimina</Text>
            <View style={styles.card}>
              {WHAT.map((w, i) => (
                <View key={w.text} style={[styles.row, i > 0 && styles.rowSep]}>
                  <Ionicons name={w.icon} size={18} color={softUI.textPrimary} />
                  <Text style={styles.rowText}>{w.text}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.note}>
              El borrado se hace en el momento. Las copias de seguridad se eliminan en un plazo máximo de 30 días.
            </Text>
          </View>

          <View style={{ gap: spacing(2) }}>
            <Text style={styles.section}>Para confirmar, escribí {WORD}</Text>
            <TextInput
              value={text}
              onChangeText={setText}
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!busy}
              placeholder={WORD}
              placeholderTextColor={softUI.textSecondary}
              selectionColor={softUI.textPrimary}
              accessibilityLabel={`Escribí ${WORD} para confirmar`}
              style={styles.input}
            />
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Eliminar mi cuenta definitivamente"
            accessibilityState={{ disabled: !ready }}
            disabled={!ready}
            onPress={() => void remove()}
            style={({ pressed }) => [styles.cta, { opacity: !ready ? 0.4 : pressed ? 0.85 : 1 }]}
          >
            {busy ? <ActivityIndicator color={softUI.textPrimary} /> : <Text style={styles.ctaText}>Eliminar mi cuenta</Text>}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  warn: {
    flexDirection: 'row',
    gap: spacing(3),
    padding: spacing(4),
    borderRadius: softUI.radiusCard,
    backgroundColor: `${palette.rojo}1F`,
  },
  warnText: {
    flex: 1,
    fontFamily: fonts.bodyMedium,
    fontSize: 15,
    lineHeight: 21,
    color: softUI.textPrimary,
  },
  section: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: softUI.textPrimary,
  },
  card: {
    backgroundColor: softUI.bgCard,
    borderRadius: softUI.radiusCard,
    paddingHorizontal: spacing(4),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingVertical: spacing(3.5),
  },
  rowSep: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: softUI.dividerSoft,
  },
  rowText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14.5,
    lineHeight: 20,
    color: softUI.textPrimary,
  },
  note: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: softUI.textSecondary,
  },
  input: {
    height: 52,
    borderRadius: 26,
    paddingHorizontal: spacing(5),
    backgroundColor: softUI.bgCard,
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    letterSpacing: 1,
    color: softUI.textPrimary,
  },
  error: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: palette.rojo,
  },
  cta: {
    height: 54,
    borderRadius: 27,
    backgroundColor: palette.rojo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: softUI.textPrimary,
  },
});
