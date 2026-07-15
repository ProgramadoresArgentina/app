/**
 * Perfil público de un usuario: portfolio (foto, tags, bio) + acciones
 * hacia esa persona (mensaje, bloquear, reportar).
 */
import React, { useState } from 'react';
import { Alert, Modal, ScrollView, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Body, Button, Centered, ErrorBanner, Input, Title } from '@/components/ui';
import { CoinLoader } from '@/components/CoinLoader';
import { BackButton, HeaderActionButton, PageHeader } from '@/components/PageHeader';
import { SoftCard, SoftPillButton, SoftRow, SoftScreen } from '@/components/SoftUI';
import { ProfileView } from '@/features/community/components/ProfileView';
import { profileShareBody, ShareToChatSheet } from '@/features/chat/components/ShareToChatSheet';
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
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useSession((s) => s.profile);
  const profile = usePublicProfile(id);
  const blocked = useBlockedUsers();
  const blockUser = useBlockUser();
  const unblockUser = useUnblockUser();
  const avatar = useMediaUrl(profile.data?.avatar_key);

  const [reportOpen, setReportOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const isMe = !!me && me.id === id;
  const isBlocked = (blocked.data ?? []).some((b) => b.blocked_id === id);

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
      <BackButton onPress={() => router.back()} />
      <PageHeader
        rightActions={
          <>
            {profile.data ? (
              <HeaderActionButton
                icon="share-social-outline"
                accessibilityLabel="Compartir perfil en un chat"
                onPress={() => setShareOpen(true)}
              />
            ) : null}
            {isMe ? (
              <HeaderActionButton
                icon="create-outline"
                variant="accent"
                accessibilityLabel="Editar mi perfil"
                onPress={() => router.push('/settings/edit-profile')}
              />
            ) : null}
          </>
        }
      />

      {profile.isLoading ? (
        <Centered>
          <CoinLoader size={90} />
          <Body muted>Cargando perfil…</Body>
        </Centered>
      ) : profile.isError ? (
        <ErrorBanner
          message={`No pudimos cargar el perfil: ${errorMessage(profile.error)}`}
          onRetry={() => profile.refetch()}
        />
      ) : profile.data ? (
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: softUI.screenPadding,
            paddingTop: spacing(5),
            paddingBottom: spacing(8),
          }}
          showsVerticalScrollIndicator={false}
        >
          {actionError ? <ErrorBanner message={actionError} /> : null}

          <ProfileView profile={profile.data} avatarUrl={avatar.url}>
            {!isMe ? (
              <View style={{ gap: 14 }}>
                <SoftPillButton
                  label="Enviar mensaje"
                  icon="chatbubble-outline"
                  onPress={startDm}
                  style={{ marginHorizontal: 0, opacity: isBlocked ? 0.5 : 1 }}
                />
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
        </ScrollView>
      ) : null}

      {profile.data ? (
        <ShareToChatSheet
          visible={shareOpen}
          onClose={() => setShareOpen(false)}
          body={profileShareBody(profile.data)}
        />
      ) : null}
    </SoftScreen>
  );
}
