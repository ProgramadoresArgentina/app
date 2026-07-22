import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';

import { Avatar, Body, Button, Input, Screen, Tag, Title } from '@/components/ui';
import { BenefitsIntro } from '@/components/BenefitsIntro';
import { uploadAvatar } from '@/lib/avatar';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { spacing, useTheme } from '@/theme';
import type { Profile } from '@/lib/types';
import { IT_ROLES, ARGENTINA_PROVINCES } from '@/lib/itRoles';

function randomUsername(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < 10; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

export default function Onboarding() {
  const t = useTheme();
  const session = useSession((s) => s.session);
  const setProfile = useSession((s) => s.setProfile);

  const [showIntro, setShowIntro] = useState(true);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<string | null>(null);
  const [province, setProvince] = useState<string>('');
  const [provincePickerOpen, setProvincePickerOpen] = useState(false);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ name?: string }>({});
  const [saving, setSaving] = useState(false);

  // Generar username único al montar
  useEffect(() => {
    const generate = async () => {
      let candidate = randomUsername();
      // Reintentar si ya existe (raro, pero posible)
      for (let i = 0; i < 5; i++) {
        const { data } = await supabase
          .from('profiles')
          .select('id')
          .eq('username', candidate)
          .maybeSingle();
        if (!data) break;
        candidate = randomUsername();
      }
      setUsername(candidate);
    };
    void generate();
  }, []);

  const pickAvatar = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
    });
    const asset = result.assets?.[0];
    if (!result.canceled && asset) setAvatarUri(asset.uri);
  };

  const submit = async () => {
    if (!session) return;
    const newErrors: typeof errors = {};
    if (displayName.trim().length < 1) newErrors.name = 'Contanos cómo te llamás.';
    setErrors(newErrors);
    if (Object.keys(newErrors).length > 0) return;

    setSaving(true);
    try {
      let avatarKey: string | null = null;
      if (avatarUri) {
        try {
          avatarKey = await uploadAvatar(avatarUri);
        } catch {
          Alert.alert('Foto', 'No pudimos subir tu foto, podés cargarla después desde Ajustes.');
        }
      }

      const { data, error } = await supabase
        .from('profiles')
        .insert({
          id: session.user.id,
          username,
          display_name: displayName.trim(),
          tech_stack: role ? [role] : [],
          province,
          avatar_key: avatarKey,
        })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      setProfile(data as Profile);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'No pudimos crear tu perfil.');
    } finally {
      setSaving(false);
    }
  };

  if (showIntro) {
    return (
      <Screen>
        <BenefitsIntro onDone={() => setShowIntro(false)} doneLabel="Empezar" />
      </Screen>
    );
  }

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: spacing(6), gap: spacing(5) }}>
          <Title>Armá tu perfil</Title>
          <Body muted>Así te va a ver el resto de la comunidad.</Body>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Elegir foto de perfil"
            onPress={() => void pickAvatar()}
            style={{ alignSelf: 'center', alignItems: 'center', gap: spacing(2) }}
          >
            <Avatar name={displayName || '?'} uri={avatarUri} size={96} />
            <Body style={{ color: t.colors.primary }}>
              {avatarUri ? 'Cambiar foto' : 'Agregar foto'}
            </Body>
          </Pressable>

          <Input
            label="Nombre"
            placeholder="Ada Lovelace"
            value={displayName}
            onChangeText={setDisplayName}
            error={errors.name}
          />

          <View style={{ gap: spacing(3) }}>
            <Body muted>Tu rol</Body>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) }}>
              {IT_ROLES.map((r) => (
                <Pressable
                  key={r}
                  accessibilityRole="button"
                  accessibilityLabel={r}
                  onPress={() => setRole(role === r ? null : r)}
                  style={{ opacity: role === null || role === r ? 1 : 0.35 }}
                >
                  <Tag label={role === r ? `${r} ✓` : r} />
                </Pressable>
              ))}
            </View>
          </View>

          <View style={{ gap: spacing(1.5) }}>
            <Body muted>Tu provincia</Body>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Seleccionar provincia"
              onPress={() => setProvincePickerOpen(true)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: t.colors.surface,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: t.colors.border,
                paddingHorizontal: spacing(3),
                paddingVertical: spacing(3),
              }}
            >
              <Body style={!province ? { opacity: 0.4 } : undefined}>
                {province || 'Seleccioná tu provincia'}
              </Body>
              <Ionicons name="chevron-down" size={18} color={t.colors.textMuted} />
            </Pressable>
          </View>

          <Modal
            visible={provincePickerOpen}
            animationType="slide"
            transparent
            onRequestClose={() => setProvincePickerOpen(false)}
          >
            <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000088' }}>
              <View style={{ backgroundColor: t.colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '70%' }}>
                <View style={{ padding: spacing(4), borderBottomWidth: 1, borderBottomColor: t.colors.border }}>
                  <Body style={{ fontFamily: 'SpaceGrotesk-Medium', textAlign: 'center' }}>Seleccioná tu provincia</Body>
                </View>
                <ScrollView keyboardShouldPersistTaps="handled">
                  {ARGENTINA_PROVINCES.map((p) => (
                    <Pressable
                      key={p}
                      accessibilityRole="button"
                      onPress={() => { setProvince(p); setProvincePickerOpen(false); }}
                      style={{
                        paddingHorizontal: spacing(4),
                        paddingVertical: spacing(3),
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        borderBottomWidth: 1,
                        borderBottomColor: t.colors.border,
                      }}
                    >
                      <Body>{p}</Body>
                      {province === p ? <Ionicons name="checkmark" size={18} color={t.colors.primary} /> : null}
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            </View>
          </Modal>

          <Button
            label="Listo, entrar"
            onPress={() => void submit()}
            loading={saving}
            disabled={!username}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
