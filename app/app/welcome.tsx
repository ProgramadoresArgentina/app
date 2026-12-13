/**
 * Bienvenida (primer ingreso): elegir usuario, nombre, rol y provincia. Con
 * eso la comunidad te puede encontrar, mencionar y sugerirte gente afín.
 * Todo es opcional (son recomendaciones): "Guardar" siempre está disponible y
 * solo guarda lo que completaste. Se muestra sola una vez (profiles.onboarded_at);
 * después se abre desde "Completá tu perfil".
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { errorMessage, useUpdateProfile } from '@/features/community/hooks';
import { isAutoUsername } from '@/features/community/profileCompletion';
import { ARGENTINA_PROVINCES, IT_ROLES } from '@/lib/itRoles';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { avatarGradient, fonts, palette, softUI, spacing } from '@/theme';
import { showToast } from '@/components/Toast';

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;

function slugFrom(name: string) {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipOn]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const profile = useSession((s) => s.profile);
  const update = useUpdateProfile();

  const [name, setName] = useState(profile?.display_name ?? '');
  const [username, setUsername] = useState(() =>
    isAutoUsername(profile?.username) ? slugFrom(profile?.display_name ?? '') : (profile?.username ?? '')
  );
  const [role, setRole] = useState(profile?.tech_stack?.[0] ?? '');
  const [province, setProvince] = useState(profile?.province && profile.province !== 'Argentina' ? profile.province : '');
  const [taken, setTaken] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  const validFormat = USERNAME_RE.test(username);
  // Disponibilidad del usuario (con pausa mientras escribís).
  useEffect(() => {
    setTaken(null);
    if (!validFormat || username === profile?.username) return;
    const t = setTimeout(async () => {
      const { count } = await supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('username', username);
      setTaken((count ?? 0) > 0);
    }, 400);
    return () => clearTimeout(t);
  }, [username, validFormat, profile?.username]);

  const usernameHint = useMemo(() => {
    if (!username) return 'Así te van a mencionar: @usuario';
    if (!validFormat) return 'De 3 a 24 caracteres: letras minúsculas, números y _';
    if (taken) return 'Ese usuario ya está en uso';
    if (taken === false || username === profile?.username) return '¡Disponible!';
    return 'Revisando…';
  }, [username, validFormat, taken, profile?.username]);

  // Nada es obligatorio: solo no se puede guardar un @usuario mal escrito o ya usado.
  const usernameChanged = !!username && username !== profile?.username;
  const canSave = !update.isPending && !(usernameChanged && (!validFormat || taken === true));

  const save = () => {
    const patch: Record<string, unknown> = {};
    if (name.trim()) patch.display_name = name.trim();
    if (usernameChanged) patch.username = username;
    if (role) patch.tech_stack = [role, ...(profile?.tech_stack ?? []).filter((t) => t !== role)];
    if (province) patch.province = province;
    finish(patch);
  };

  const finish = (patch: Record<string, unknown>) => {
    setError(null);
    update.mutate({ ...patch, onboarded_at: new Date().toISOString() } as never, {
      // Abierta desde "Completá tu perfil": volvés a donde estabas.
      // Primer ingreso (sin pantalla atrás): al Muro.
      onSuccess: () => {
        showToast({ title: 'Perfil guardado', subtitle: 'Ya podés empezar a seguir gente y publicar.', icon: 'checkmark-circle-outline' });
        if (router.canGoBack()) router.back();
        else router.replace('/(tabs)/chats');
      },
      onError: (e) => setError(errorMessage(e)),
    });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: softUI.bgMain }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: router.canGoBack() }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + spacing(6), paddingBottom: insets.bottom + spacing(30) }}
      >
        <View style={styles.head}>
          <LinearGradient colors={avatarGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.avatarRing}>
            <KeyAvatar name={name || '?'} avatarKey={profile?.avatar_key} size={84} />
          </LinearGradient>
          <Text style={styles.title}>¡Bienvenido a la comunidad!</Text>
          <Text style={styles.subtitle}>Contanos quién sos así te encuentran y te sugerimos gente afín. Todo es opcional: completá lo que quieras.</Text>
        </View>

        <Text style={styles.label}>Tu nombre</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          maxLength={60}
          placeholder="Nombre y apellido"
          placeholderTextColor={softUI.textSecondary}
          selectionColor={softUI.textPrimary}
          style={styles.input}
          accessibilityLabel="Tu nombre"
        />

        <Text style={styles.label}>Usuario</Text>
        <View style={styles.input}>
          <Text style={styles.at}>@</Text>
          <TextInput
            value={username}
            onChangeText={(v) => setUsername(v.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
            maxLength={24}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="usuario"
            placeholderTextColor={softUI.textSecondary}
            selectionColor={softUI.textPrimary}
            style={styles.inputInner}
            accessibilityLabel="Usuario"
          />
          {taken === false || (validFormat && username === profile?.username) ? (
            <Ionicons name="checkmark-circle" size={20} color={palette.verde} />
          ) : taken ? (
            <Ionicons name="close-circle" size={20} color={palette.rojo} />
          ) : null}
        </View>
        <Text style={[styles.hint, (taken || (!!username && !validFormat)) && { color: palette.rojo }]}>{usernameHint}</Text>

        <Text style={styles.label}>¿A qué te dedicás?</Text>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {IT_ROLES.map((r) => (
            <Chip key={r} label={r} selected={role === r} onPress={() => setRole((cur) => (cur === r ? '' : r))} />
          ))}
        </View>

        <Text style={styles.label}>¿De dónde sos?</Text>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {ARGENTINA_PROVINCES.map((p) => (
            <Chip key={p} label={p} selected={province === p} onPress={() => setProvince((cur) => (cur === p ? '' : p))} />
          ))}
        </View>

        {error ? <Text style={[styles.hint, { color: palette.rojo, marginTop: spacing(4) }]}>{error}</Text> : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing(3) }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Guardar"
          accessibilityState={{ disabled: !canSave }}
          disabled={!canSave}
          onPress={save}
          style={[styles.cta, !canSave && { opacity: 0.4 }]}
        >
          {update.isPending ? <ActivityIndicator color={softUI.bgMain} /> : <Text style={styles.ctaText}>Guardar</Text>}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  head: {
    alignItems: 'center',
    paddingHorizontal: spacing(6),
    marginBottom: spacing(4),
  },
  avatarRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fonts.bodyBold,
    fontSize: 26,
    letterSpacing: -0.5,
    color: softUI.textPrimary,
    textAlign: 'center',
    marginTop: spacing(5),
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    color: softUI.textSecondary,
    textAlign: 'center',
    marginTop: spacing(2),
  },
  label: {
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    color: softUI.textPrimary,
    marginTop: spacing(6),
    marginBottom: spacing(2.5),
    paddingHorizontal: spacing(5),
  },
  input: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing(5),
    height: 52,
    borderRadius: 18,
    paddingHorizontal: spacing(4),
    backgroundColor: softUI.bgCard,
    fontFamily: fonts.body,
    fontSize: 16,
    color: softUI.textPrimary,
  },
  at: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: softUI.textSecondary,
    marginRight: 2,
  },
  inputInner: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 16,
    color: softUI.textPrimary,
    padding: 0,
  },
  hint: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: softUI.textSecondary,
    marginTop: spacing(2),
    paddingHorizontal: spacing(6),
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing(2),
    paddingHorizontal: spacing(5),
  },
  chip: {
    height: 38,
    paddingHorizontal: spacing(4),
    borderRadius: 19,
    backgroundColor: softUI.bgCard,
    justifyContent: 'center',
  },
  chipOn: {
    backgroundColor: softUI.accent,
  },
  chipText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: softUI.textPrimary,
  },
  chipTextOn: {
    fontFamily: fonts.bodyBold,
    color: softUI.bgMain,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: spacing(3),
    paddingHorizontal: spacing(5),
    paddingTop: spacing(3),
    backgroundColor: softUI.bgMain,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: softUI.borderSoft,
  },
  cta: {
    flex: 1,
    height: 54,
    borderRadius: 27,
    backgroundColor: softUI.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: softUI.bgMain,
  },
});
