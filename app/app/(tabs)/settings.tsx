/**
 * Ajustes: perfil, privacidad, bloqueados, moderación, sesión.
 * Dark soft UI — ver src/components/SoftUI.
 */
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { Avatar } from '@/components/ui';
import { PageHeader } from '@/components/PageHeader';
import {
  SoftCard,
  SoftPillButton,
  SoftRow,
  SoftScreen,
  SoftSectionLabel,
} from '@/components/SoftUI';
import { fonts, softUI, spacing } from '@/theme';
import { useSession } from '@/stores/session';
import { supabase } from '@/lib/supabase';
import { useMediaUrl } from '@/lib/media';
import { clearAll } from '@/lib/db';
import { queryClient } from '@/lib/queryClient';
import { errorMessage } from '@/features/community/hooks';

export default function SettingsScreen() {
  const router = useRouter();
  const profile = useSession((s) => s.profile);
  const avatar = useMediaUrl(profile?.avatar_key);

  const [error, setError] = useState<string | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const signOut = async () => {
    setError(null);
    setSigningOut(true);
    const { error: err } = await supabase.auth.signOut();
    setSigningOut(false);
    if (err) setError(errorMessage(err));
  };

  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <SoftScreen style={{ paddingTop: 0 }}>
      <PageHeader title="Ajustes" titleColor={softUI.textPrimary} />

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: softUI.screenPadding, paddingBottom: spacing(6) }}
        showsVerticalScrollIndicator={false}
      >
        {error ? (
          <View style={{
            backgroundColor: `${softUI.danger}1A`,
            borderWidth: 1,
            borderColor: softUI.danger,
            borderRadius: softUI.radiusCard,
            padding: 14,
            marginBottom: 16,
          }}>
            <Text style={{ fontFamily: fonts.body, fontSize: 13, color: softUI.danger }}>{error}</Text>
          </View>
        ) : null}

        {profile ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Editar mi perfil"
            onPress={() => router.push('/settings/edit-profile')}
            style={({ pressed }) => [
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                backgroundColor: pressed ? softUI.bgCardHover : softUI.bgCard,
                borderRadius: softUI.radiusCard,
                borderWidth: 1,
                borderColor: softUI.borderSoft,
                padding: 14,
                marginBottom: 20,
              },
            ]}
          >
            <Avatar name={profile.display_name} uri={avatar.url} size={52} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontFamily: fonts.displayMedium, fontSize: 16, color: softUI.textPrimary }}>
                  {profile.display_name}
                </Text>
                {profile.looking_for_work ? (
                  <Ionicons name="briefcase" size={14} color={softUI.accent} />
                ) : null}
              </View>
              {profile.tech_stack?.[0] ? (
                <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: softUI.textSecondary, marginTop: 2 }}>
                  {profile.tech_stack[0]}
                </Text>
              ) : null}
            </View>
            <Ionicons name="chevron-forward" size={16} color={softUI.iconMuted} />
          </Pressable>
        ) : null}

        <SoftSectionLabel>Privacidad</SoftSectionLabel>
        <SoftCard>
          <SoftRow
            icon="lock-closed-outline"
            label="Usuarios bloqueados"
            onPress={() => router.push('/settings/blocked')}
          />
        </SoftCard>

        {profile?.is_global_admin ? (
          <>
            <SoftSectionLabel>Moderación</SoftSectionLabel>
            <SoftCard>
              <SoftRow
                icon="shield-checkmark-outline"
                label="Cola de reportes"
                onPress={() => router.push('/moderation')}
              />
            </SoftCard>
          </>
        ) : null}

        <SoftSectionLabel>Almacenamiento</SoftSectionLabel>
        <SoftCard>
          <SoftRow
            icon="trash-outline"
            label={clearingCache ? 'Limpiando…' : 'Limpiar caché local'}
            onPress={async () => {
              setClearingCache(true);
              await clearAll();
              queryClient.clear();
              setClearingCache(false);
            }}
          />
        </SoftCard>

        <Text style={{
          fontFamily: fonts.body,
          fontSize: 12,
          color: softUI.textSecondary,
          textAlign: 'center',
          marginTop: 28,
        }}>
          Programadores Argentina v{version}
        </Text>
      </ScrollView>

      <View style={{ paddingBottom: 12, paddingTop: 4 }}>
        <SoftPillButton
          label={signingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
          icon="power-outline"
          tintColor={softUI.danger}
          loading={signingOut}
          onPress={signOut}
        />
      </View>
    </SoftScreen>
  );
}
