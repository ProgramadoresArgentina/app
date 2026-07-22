/**
 * Tab "Tú": el perfil propio tipo portfolio (foto, tags, bio) más las
 * acciones que solo el dueño puede hacer: editar perfil, privacidad,
 * moderación (admin), almacenamiento y cerrar sesión.
 */
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { HeaderActionButton, PageHeader } from '@/components/PageHeader';
import { DropdownMenu } from '@/components/DropdownMenu';
import {
  SoftCard,
  SoftRow,
  SoftScreen,
  SoftSectionLabel,
} from '@/components/SoftUI';
import { ProfileView } from '@/features/community/components/ProfileView';
import { profileShareBody, ShareToChatSheet } from '@/features/chat/components/ShareToChatSheet';
import { fonts, softUI, spacing } from '@/theme';
import { useSession } from '@/stores/session';
import { supabase } from '@/lib/supabase';
import { useMediaUrl } from '@/lib/media';
import { clearAll } from '@/lib/db';
import { queryClient } from '@/lib/queryClient';
import { errorMessage } from '@/features/community/hooks';

export default function MyProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const profile = useSession((s) => s.profile);
  const avatar = useMediaUrl(profile?.avatar_key);

  const [error, setError] = useState<string | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const signOut = async () => {
    setError(null);
    const { error: err } = await supabase.auth.signOut();
    if (err) setError(errorMessage(err));
  };

  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <SoftScreen style={{ paddingTop: 0 }}>
      <PageHeader
        rightActions={
          <>
            <HeaderActionButton
              icon="settings-outline"
              variant="accent"
              label="Ajustes"
              accessibilityLabel="Ajustes de mi perfil"
              onPress={() => router.push('/settings/edit-profile')}
            />
            <HeaderActionButton
              icon="ellipsis-vertical"
              accessibilityLabel="Más opciones"
              onPress={() => setMenuVisible(true)}
            />
          </>
        }
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: softUI.screenPadding,
          paddingTop: spacing(5),
          paddingBottom: spacing(6),
        }}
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
          <ProfileView profile={profile} avatarUrl={avatar.url}>
            <View>
              <SoftSectionLabel>Sobre la app</SoftSectionLabel>
              <SoftCard>
                <SoftRow
                  icon="sparkles-outline"
                  label="Beneficios de la app"
                  onPress={() => router.push('/benefits')}
                />
              </SoftCard>

              <SoftSectionLabel>Privacidad</SoftSectionLabel>
              <SoftCard>
                <SoftRow
                  icon="lock-closed-outline"
                  label="Usuarios bloqueados"
                  onPress={() => router.push('/settings/blocked')}
                />
              </SoftCard>

              {profile.is_global_admin ? (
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
                fontFamily: fonts.pixel,
                fontSize: 9,
                letterSpacing: 0.5,
                color: softUI.textSecondary,
                textAlign: 'center',
                marginTop: 28,
                textTransform: 'uppercase',
              }}>
                Programadores Argentina v{version}
              </Text>
            </View>
          </ProfileView>
        ) : null}
      </ScrollView>

      <DropdownMenu
        visible={menuVisible}
        onClose={() => setMenuVisible(false)}
        top={insets.top + spacing(15)}
        items={[
          { label: 'Compartir mi perfil', onPress: () => setShareOpen(true) },
          { label: 'Cerrar sesión', destructive: true, onPress: () => void signOut() },
        ]}
      />

      {profile ? (
        <ShareToChatSheet
          visible={shareOpen}
          onClose={() => setShareOpen(false)}
          body={profileShareBody(profile)}
        />
      ) : null}
    </SoftScreen>
  );
}
