/**
 * Perfil público de un usuario: portfolio (foto, tags, bio) + acciones
 * hacia esa persona (mensaje, bloquear, reportar).
 */
import React, { useState } from 'react';
import { Alert, Modal, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Body, Button, ErrorBanner, Input, Title } from '@/components/ui';
import { PageHeader } from '@/components/PageHeader';
import { SoftCard, SoftRow, SoftScreen } from '@/components/SoftUI';
import { GlassButton, ProfileActionButton, ProfileView } from '@/features/community/components/ProfileView';
import { shareProfile, useIsFollowing, useToggleFollow } from '@/features/social/hooks';
import { softUI, spacing, useTheme } from '@/theme';
import { useSession } from '@/stores/session';
import { useMediaUrl } from '@/lib/media';
import {
  errorMessage,
  useBlockedUsers,
  useBlockUser,
  useCreateReport,
  usePublicProfile,
  useUnblockUser,
} from '@/features/community/hooks';
import { ProfileSkeleton } from '@/components/Skeletons';
import { ExpandFromOrigin, useCloseExpanded } from '@/components/ExpandFromOrigin';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';

function ReportModal({
  visible,
  targetUserId,
  onClose,
}: {
  visible: boolean;
  targetUserId: string;
  onClose: () => void;
}) {
  const t = useTheme();
  const createReport = useCreateReport();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = () => {
    setError(null);
    if (reason.trim().length < 3) {
      setError('Contanos brevemente el motivo del reporte.');
      return;
    }
    createReport.mutate(
      { target_user_id: targetUserId, reason: reason.trim() },
      {
        onSuccess: () => setDone(true),
        onError: (err) => setError(errorMessage(err)),
      }
    );
  };

  const close = () => {
    setReason('');
    setError(null);
    setDone(false);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000088' }}>
        <View
          style={{
            backgroundColor: t.colors.background,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            padding: spacing(5),
            gap: spacing(4),
          }}
        >
          {done ? (
            <>
              <Title style={{ fontSize: 20 }}>Reporte enviado</Title>
              <Body muted>
                Gracias por avisar. El equipo de moderación lo va a revisar a la brevedad.
              </Body>
              <Button label="Cerrar" onPress={close} />
            </>
          ) : (
            <>
              <Title style={{ fontSize: 20 }}>Reportar usuario</Title>
              {error ? <ErrorBanner message={error} /> : null}
              <Input
                label="Motivo"
                value={reason}
                onChangeText={setReason}
                placeholder="Contanos qué pasó…"
                multiline
                numberOfLines={4}
                style={{ minHeight: 90, textAlignVertical: 'top' }}
                maxLength={1000}
              />
              <View style={{ flexDirection: 'row', gap: spacing(3) }}>
                <Button label="Cancelar" variant="secondary" onPress={close} style={{ flex: 1 }} />
                <Button
                  label="Enviar reporte"
                  variant="danger"
                  loading={createReport.isPending}
                  onPress={submit}
                  style={{ flex: 1 }}
                />
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

export default function PublicProfileScreen() {
  return (
    <ExpandFromOrigin bg={softUI.bgMain} fallbackHref="/(tabs)/chats">
      <PublicProfileContent />
    </ExpandFromOrigin>
  );
}

function PublicProfileContent() {
  const closeExpanded = useCloseExpanded();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useSession((s) => s.profile);
  const profile = usePublicProfile(id);
  const blocked = useBlockedUsers();
  const blockUser = useBlockUser();
  const unblockUser = useUnblockUser();
  const avatar = useMediaUrl(profile.data?.avatar_key);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((ev) => {
    scrollY.value = ev.contentOffset.y;
  });

  const [reportOpen, setReportOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const isMe = !!me && me.id === id;
  const isBlocked = (blocked.data ?? []).some((b) => b.blocked_id === id);
  const { isFollowing } = useIsFollowing(id);
  const toggleFollow = useToggleFollow();

  const startDm = () => {
    if (!id) return;
    setActionError(null);
    router.push(`/chat/pending-dm/${id}`);
  };

  const toggleBlock = () => {
    if (!id || !profile.data) return;
    setActionError(null);
    if (isBlocked) {
      unblockUser.mutate(id, { onError: (err) => setActionError(errorMessage(err)) });
      return;
    }
    Alert.alert(
      'Bloquear usuario',
      `¿Bloquear a @${profile.data.username}? No va a poder iniciar conversaciones con vos.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Bloquear',
          style: 'destructive',
          onPress: () =>
            blockUser.mutate(id, { onError: (err) => setActionError(errorMessage(err)) }),
        },
      ]
    );
  };

  return (
    <SoftScreen style={{ paddingTop: 0 }}>
      <Stack.Screen options={{ headerShown: false }} />
      {!profile.data ? <PageHeader onBack={closeExpanded} /> : null}

      {profile.isLoading ? (
        <ProfileSkeleton />
      ) : profile.isError ? (
        <ErrorBanner
          message={`No pudimos cargar el perfil: ${errorMessage(profile.error)}`}
          onRetry={() => profile.refetch()}
        />
      ) : profile.data ? (
        <Animated.ScrollView
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{ paddingBottom: spacing(10) }}
          showsVerticalScrollIndicator={false}
        >
          <ProfileView
            scrollY={scrollY}
            profile={profile.data}
            avatarUrl={avatar.url}
            avatarLoading={avatar.isLoading}
            topLeft={
              <GlassButton icon="chevron-back" accessibilityLabel="Volver" onPress={closeExpanded} />
            }
            topRight={
              <GlassButton
                icon="share-outline"
                accessibilityLabel="Compartir perfil"
                onPress={() => void shareProfile(profile.data!)}
              />
            }
            actions={
              isMe ? (
                <ProfileActionButton label="Editar" onPress={() => router.push('/settings/edit-profile')} />
              ) : (
                <>
                  <ProfileActionButton
                    label="Mensaje"
                    icon="chatbubble-outline"
                    onPress={startDm}
                    disabled={isBlocked}
                  />
                  <ProfileActionButton
                    primary={!isFollowing}
                    label={isFollowing ? 'Siguiendo' : 'Seguir'}
                    icon={isFollowing ? 'checkmark' : undefined}
                    onPress={() =>
                      id &&
                      toggleFollow.mutate(
                        { userId: id, follow: !isFollowing },
                        { onError: (err) => setActionError(errorMessage(err)) }
                      )
                    }
                  />
                </>
              )
            }
          >
            {actionError ? <ErrorBanner message={actionError} /> : null}
            {!isMe ? (
              <View style={{ gap: 14 }}>
                {isBlocked ? (
                  <Body muted style={{ textAlign: 'center', fontSize: 13 }}>
                    Bloqueaste a esta persona. Desbloqueala para enviarle mensajes.
                  </Body>
                ) : null}

                <SoftCard>
                  <SoftRow
                    icon={isBlocked ? 'lock-open-outline' : 'lock-closed-outline'}
                    label={isBlocked ? 'Desbloquear' : 'Bloquear'}
                    onPress={toggleBlock}
                  />
                  <SoftRow
                    icon="flag-outline"
                    label="Reportar"
                    danger
                    onPress={() => setReportOpen(true)}
                  />
                </SoftCard>
              </View>
            ) : null}
          </ProfileView>

          {id ? (
            <ReportModal
              visible={reportOpen}
              targetUserId={id}
              onClose={() => setReportOpen(false)}
            />
          ) : null}
        </Animated.ScrollView>
      ) : null}
    </SoftScreen>
  );
}
