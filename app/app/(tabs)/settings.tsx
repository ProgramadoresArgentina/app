/**
 * Tab Perfil: el perfil propio. Arriba: tu @usuario, compartir y cerrar
 * sesión. Acciones: editar perfil; en Publicaciones: completar perfil, el
 * composer del muro y "Seguí también a:". En Info: privacidad, moderación
 * (admin) y almacenamiento.
 */
import { StartCard } from '@/features/social/components/StartCard';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import {
  SoftCard,
  SoftRow,
  SoftScreen,
  SoftSectionLabel,
} from '@/components/SoftUI';
import { shareProfile } from '@/features/social/hooks';
import { GlassButton, ProfileActionButton, ProfileView } from '@/features/community/components/ProfileView';
import { fonts, softUI, spacing } from '@/theme';
import { useSession } from '@/stores/session';
import { supabase } from '@/lib/supabase';
import { useMediaUrl } from '@/lib/media';
import { clearAll } from '@/lib/db';
import { queryClient } from '@/lib/queryClient';
import { errorMessage } from '@/features/community/hooks';
import { TAB_BAR_SPACE } from '@/components/FloatingTabBar';
import { CompleteProfileCard } from '@/features/community/components/CompleteProfileCard';
import { PeopleToFollow } from '@/features/social/components/PeopleToFollow';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';

export default function MyProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((ev) => {
    scrollY.value = ev.contentOffset.y;
  });
  const profile = useSession((s) => s.profile);
  const avatar = useMediaUrl(profile?.avatar_key);

  const [error, setError] = useState<string | null>(null);
  const [clearingCache, setClearingCache] = useState(false);

  const signOut = async () => {
    setError(null);
    const { error: err } = await supabase.auth.signOut();
    if (err) setError(errorMessage(err));
  };

  const confirmSignOut = () =>
    Alert.alert('Cerrar sesión', '¿Querés cerrar sesión en este dispositivo?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Cerrar sesión', style: 'destructive', onPress: () => void signOut() },
    ]);

  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <SoftScreen style={{ paddingTop: 0 }}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + spacing(10) }}
        showsVerticalScrollIndicator={false}
      >
        {error ? (
          <View style={{
            backgroundColor: `${softUI.danger}1A`,
            borderWidth: 1,
            borderColor: softUI.danger,
            borderRadius: softUI.radiusCard,
            padding: 14,
            marginHorizontal: softUI.screenPadding,
            marginTop: insets.top + spacing(2),
          }}>
            <Text style={{ fontFamily: fonts.body, fontSize: 13, color: softUI.danger }}>{error}</Text>
          </View>
        ) : null}

        {profile ? (
          <ProfileView
            scrollY={scrollY}
            profile={profile}
            avatarUrl={avatar.url}
            avatarLoading={avatar.isLoading}
            topLeft={
              profile.username ? (
                <View style={styles.userPill}>
                  <Text style={styles.userPillText} numberOfLines={1}>@{profile.username}</Text>
                </View>
              ) : null
            }
            topRight={
              <>
                <GlassButton
                  icon="share-outline"
                  accessibilityLabel="Compartir mi perfil"
                  onPress={() => void shareProfile(profile)}
                />
                <GlassButton icon="log-out-outline" accessibilityLabel="Cerrar sesión" onPress={confirmSignOut} />
              </>
            }
            actions={<ProfileActionButton label="Editar" gradient onPress={() => router.push('/settings/edit-profile')} />}
            postsHeader={
              <>
                <CompleteProfileCard />
                <StartCard />
                {/* Descubrir gente (mismo margen que las publicaciones) */}
                <View style={{ marginHorizontal: -spacing(4) }}>
                  <PeopleToFollow />
                </View>
              </>
            }
          >
            <View>
              <SoftSectionLabel>Privacidad</SoftSectionLabel>
              <SoftCard>
                <SoftRow
                  icon="lock-closed-outline"
                  label="Usuarios bloqueados"
                  onPress={() => router.push('/settings/blocked')}
                />
                <SoftRow
                  icon="person-remove-outline"
                  label="Eliminar cuenta"
                  danger
                  onPress={() => router.push('/settings/delete-account')}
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
                fontFamily: fonts.body,
                fontSize: 12,
                color: softUI.textSecondary,
                textAlign: 'center',
                marginTop: 28,
              }}>
                IT Argentina v{version}
              </Text>
            </View>
          </ProfileView>
        ) : null}
      </Animated.ScrollView>
    </SoftScreen>
  );
}

const styles = StyleSheet.create({
  userPill: {
    height: 42,
    maxWidth: 200,
    justifyContent: 'center',
    paddingHorizontal: spacing(4),
    borderRadius: 21,
    backgroundColor: `${softUI.bgMain}80`,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: `${softUI.textPrimary}33`,
  },
  userPillText: {
    fontFamily: fonts.bodyBold,
    fontSize: 14.5,
    color: softUI.textPrimary,
  },
});
