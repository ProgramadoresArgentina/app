/**
 * Perfil público de un usuario.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Body, Button, Centered, ErrorBanner, Input, Screen, Title } from '@/components/ui';
import { spacing, useTheme } from '@/theme';
import { useSession } from '@/stores/session';
import { useMediaUrl } from '@/lib/media';
import { provinceColor } from '@/lib/itRoles';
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
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useSession((s) => s.profile);
  const profile = usePublicProfile(id);
  const blocked = useBlockedUsers();
  const blockUser = useBlockUser();
  const unblockUser = useUnblockUser();
  const avatar = useMediaUrl(profile.data?.avatar_key);

  const [reportOpen, setReportOpen] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const isMe = !!me && me.id === id;
  const isBlocked = (blocked.data ?? []).some((b) => b.blocked_id === id);

  const startDm = () => {
    if (!id) return;
    setActionError(null);
    router.push(`/chat/pending-dm/${id}`);
  };

  const toggleBlock = () => {
    if (!id) return;
    setActionError(null);
    if (isBlocked) {
      unblockUser.mutate(id, { onError: (err) => setActionError(errorMessage(err)) });
      return;
    }
    setConfirmBlock(true);
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Perfil' }} />
      {profile.isLoading ? (
        <Centered>
          <ActivityIndicator color={t.colors.primary} />
          <Body muted>Cargando perfil…</Body>
        </Centered>
      ) : profile.isError ? (
        <ErrorBanner
          message={`No pudimos cargar el perfil: ${errorMessage(profile.error)}`}
          onRetry={() => profile.refetch()}
        />
      ) : profile.data ? (
        <ScrollView contentContainerStyle={{ padding: spacing(5), gap: spacing(4) }}>
          {actionError ? <ErrorBanner message={actionError} /> : null}

          <View style={{ alignItems: 'center', gap: spacing(3) }}>
            <Avatar name={profile.data.display_name} uri={avatar.url} size={96} />
            <View style={{ alignItems: 'center', gap: spacing(1) }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2) }}>
                <Title>{profile.data.display_name}</Title>
                {profile.data.looking_for_work ? (
                  <Ionicons name="briefcase" size={20} color="#4CAF50" accessibilityLabel="Buscando trabajo" />
                ) : null}
              </View>
              {profile.data.tech_stack?.[0] ? (
                <Body muted style={{ fontSize: 13, fontFamily: 'SpaceGrotesk-Medium' }}>
                  {profile.data.tech_stack[0]}
                </Body>
              ) : null}
              {null}
              {profile.data.province ? (
                <Body
                  style={{
                    fontSize: 13,
                    color: provinceColor(profile.data.province),
                    fontFamily: 'SpaceGrotesk-Medium',
                  }}
                >
                  📍 {profile.data.province}
                </Body>
              ) : null}
              {profile.data.show_presence && profile.data.last_seen_at ? (
                <Body muted style={{ fontSize: 13 }}>
                  Última vez{' '}
                  {formatDistanceToNow(new Date(profile.data.last_seen_at), {
                    addSuffix: true,
                    locale: es,
                  })}
                </Body>
              ) : null}
            </View>
          </View>

          {profile.data.bio ? (
            <Body style={{ textAlign: 'center', lineHeight: 22 }}>{profile.data.bio}</Body>
          ) : null}


          {isMe ? (
            <Button label="Editar mi perfil" onPress={() => router.push('/settings/edit-profile')} />
          ) : (
            <View style={{ gap: spacing(3) }}>
              <Button
                label="Enviar mensaje"
                onPress={startDm}
                disabled={isBlocked}
              />
              {isBlocked ? (
                <Body muted style={{ textAlign: 'center', fontSize: 13 }}>
                  Bloqueaste a esta persona. Desbloqueala para enviarle mensajes.
                </Body>
              ) : null}

              {confirmBlock ? (
                <View style={{ gap: spacing(2) }}>
                  <Body muted style={{ textAlign: 'center' }}>
                    ¿Bloquear a @{profile.data.username}? No va a poder iniciar conversaciones con
                    vos.
                  </Body>
                  <View style={{ flexDirection: 'row', gap: spacing(3) }}>
                    <Button
                      label="Cancelar"
                      variant="secondary"
                      onPress={() => setConfirmBlock(false)}
                      style={{ flex: 1 }}
                    />
                    <Button
                      label="Sí, bloquear"
                      variant="danger"
                      loading={blockUser.isPending}
                      onPress={() =>
                        blockUser.mutate(id as string, {
                          onSuccess: () => setConfirmBlock(false),
                          onError: (err) => setActionError(errorMessage(err)),
                        })
                      }
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              ) : (
                <Button
                  label={isBlocked ? 'Desbloquear' : 'Bloquear'}
                  variant="secondary"
                  loading={unblockUser.isPending}
                  onPress={toggleBlock}
                />
              )}

              <Button label="Reportar" variant="ghost" onPress={() => setReportOpen(true)} />
            </View>
          )}

          {id ? (
            <ReportModal
              visible={reportOpen}
              targetUserId={id}
              onClose={() => setReportOpen(false)}
            />
          ) : null}
        </ScrollView>
      ) : null}
    </Screen>
  );
}
