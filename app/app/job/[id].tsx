/**
 * Detalle de una oferta de trabajo.
 */
import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  Text,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { format, formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import { Avatar, Body, Button, Centered, ErrorBanner, Screen, Tag, Title } from '@/components/ui';
import { fonts, spacing, useTheme } from '@/theme';
import { useSession } from '@/stores/session';
import { useChats } from '@/features/chat/useChats';
import { sendTextMessage } from '@/lib/sendQueue';
import {
  errorMessage,
  MODALITY_LABELS,
  SENIORITY_LABELS,
  useDeactivateJob,
  useJob,
} from '@/features/community/hooks';
import type { ChatListItem, Job } from '@/lib/types';

function jobShareText(job: Job): string {
  const lines = [
    `💼 ${job.title} — ${job.company}`,
    `${SENIORITY_LABELS[job.seniority]} · ${MODALITY_LABELS[job.modality]}${job.location ? ` · ${job.location}` : ''}`,
  ];
  if (job.salary_range) lines.push(`💰 ${job.salary_range}`);
  lines.push(`paapp://job/${job.id}`);
  return lines.join('\n');
}

function chatTitle(item: ChatListItem): string {
  if (item.conversation.type === 'dm') return item.other_member?.display_name ?? 'Chat directo';
  return item.conversation.title ?? 'Conversación';
}

function SendToChatModal({
  visible,
  job,
  onClose,
}: {
  visible: boolean;
  job: Job;
  onClose: () => void;
}) {
  const t = useTheme();
  const chats = useChats();
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sentId, setSentId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async (conversationId: string) => {
    setError(null);
    setSendingId(conversationId);
    try {
      await sendTextMessage(conversationId, jobShareText(job));
      setSentId(conversationId);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSendingId(null);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000088' }}>
        <View
          style={{
            backgroundColor: t.colors.background,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            padding: spacing(5),
            gap: spacing(3),
            maxHeight: '75%',
          }}
        >
          <Title style={{ fontSize: 20 }}>Enviar a un chat</Title>
          {error ? <ErrorBanner message={error} /> : null}
          {chats.isLoading ? (
            <ActivityIndicator color={t.colors.primary} />
          ) : (
            <FlatList
              data={chats.data ?? []}
              keyExtractor={(item) => item.conversation.id}
              ListEmptyComponent={<Body muted>Todavía no tenés chats para compartir.</Body>}
              renderItem={({ item }) => {
                const id = item.conversation.id;
                const sent = sentId === id;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Enviar a ${chatTitle(item)}`}
                    disabled={sendingId !== null || sent}
                    onPress={() => send(id)}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: spacing(3),
                      paddingVertical: spacing(2.5),
                      opacity: pressed ? 0.7 : 1,
                    })}
                  >
                    <Avatar name={chatTitle(item)} size={40} />
                    <Body style={{ flex: 1 }} numberOfLines={1}>
                      {chatTitle(item)}
                    </Body>
                    {sendingId === id ? (
                      <ActivityIndicator color={t.colors.primary} />
                    ) : sent ? (
                      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: t.colors.success }}>
                        Enviado ✓
                      </Text>
                    ) : null}
                  </Pressable>
                );
              }}
            />
          )}
          <Button label="Listo" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

export default function JobDetailScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const profile = useSession((s) => s.profile);
  const job = useJob(id);
  const deactivate = useDeactivateJob();
  const [shareOpen, setShareOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  const apply = async (j: Job) => {
    setActionError(null);
    const url = j.apply_url ?? (j.apply_email ? `mailto:${j.apply_email}?subject=${encodeURIComponent(`Postulación: ${j.title}`)}` : null);
    if (!url) {
      setActionError('Esta oferta no tiene un medio de postulación configurado.');
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      setActionError('No pudimos abrir el enlace de postulación.');
    }
  };

  const shareOutside = async (j: Job) => {
    setActionError(null);
    try {
      await Share.share({ message: jobShareText(j) });
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const data: Job | undefined = job.data;
  const canDeactivate =
    !!data && data.is_active && (profile?.is_global_admin || profile?.id === data.posted_by);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Oferta' }} />
      {job.isLoading ? (
        <Centered>
          <ActivityIndicator color={t.colors.primary} />
          <Body muted>Cargando oferta…</Body>
        </Centered>
      ) : job.isError ? (
        <ErrorBanner
          message={`No pudimos cargar la oferta: ${errorMessage(job.error)}`}
          onRetry={() => job.refetch()}
        />
      ) : data ? (
        <ScrollView contentContainerStyle={{ padding: spacing(5), gap: spacing(4) }}>
          {actionError ? <ErrorBanner message={actionError} /> : null}
          {!data.is_active ? (
            <View
              style={{
                backgroundColor: t.colors.surfaceHigh,
                borderRadius: 12,
                padding: spacing(3),
              }}
            >
              <Body muted>Esta oferta ya no está activa.</Body>
            </View>
          ) : null}

          <View style={{ gap: spacing(1) }}>
            <Title>{data.title}</Title>
            <Body muted style={{ fontSize: 17 }}>
              {data.company}
            </Body>
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) }}>
            <Tag label={SENIORITY_LABELS[data.seniority]} />
            <Tag label={MODALITY_LABELS[data.modality]} />
            {data.location ? <Tag label={data.location} /> : null}
          </View>

          {data.stack.length > 0 ? (
            <View style={{ gap: spacing(2) }}>
              <Body muted style={{ fontFamily: fonts.bodyMedium, fontSize: 13 }}>
                Stack
              </Body>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(1.5) }}>
                {data.stack.map((s) => (
                  <Tag key={s} label={s} />
                ))}
              </View>
            </View>
          ) : null}

          {data.salary_range ? (
            <View style={{ gap: spacing(1) }}>
              <Body muted style={{ fontFamily: fonts.bodyMedium, fontSize: 13 }}>
                Salario
              </Body>
              <Body>{data.salary_range}</Body>
            </View>
          ) : null}

          <View style={{ gap: spacing(1) }}>
            <Body muted style={{ fontFamily: fonts.bodyMedium, fontSize: 13 }}>
              Descripción
            </Body>
            <Body style={{ lineHeight: 22 }}>{data.description}</Body>
          </View>

          <Body muted style={{ fontSize: 13 }}>
            Publicada {formatDistanceToNow(new Date(data.created_at), { addSuffix: true, locale: es })}{' '}
            ({format(new Date(data.created_at), "d 'de' MMMM yyyy", { locale: es })})
          </Body>

          <View style={{ gap: spacing(3), marginTop: spacing(2) }}>
            {data.is_active ? (
              <Button label="Postularme" onPress={() => apply(data)} />
            ) : null}
            <View style={{ flexDirection: 'row', gap: spacing(3) }}>
              <Button
                label="Enviar a un chat"
                variant="secondary"
                onPress={() => setShareOpen(true)}
                style={{ flex: 1 }}
              />
              <Button
                label="Compartir afuera"
                variant="secondary"
                onPress={() => shareOutside(data)}
                style={{ flex: 1 }}
              />
            </View>
            {canDeactivate ? (
              confirmDeactivate ? (
                <View style={{ gap: spacing(2) }}>
                  <Body muted style={{ textAlign: 'center' }}>
                    ¿Seguro que querés desactivar esta oferta?
                  </Body>
                  <View style={{ flexDirection: 'row', gap: spacing(3) }}>
                    <Button
                      label="Cancelar"
                      variant="secondary"
                      onPress={() => setConfirmDeactivate(false)}
                      style={{ flex: 1 }}
                    />
                    <Button
                      label="Sí, desactivar"
                      variant="danger"
                      loading={deactivate.isPending}
                      onPress={() =>
                        deactivate.mutate(data.id, {
                          onSuccess: () => setConfirmDeactivate(false),
                          onError: (err) => setActionError(errorMessage(err)),
                        })
                      }
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              ) : (
                <Button
                  label="Desactivar oferta"
                  variant="ghost"
                  onPress={() => setConfirmDeactivate(true)}
                />
              )
            ) : null}
          </View>

          <SendToChatModal visible={shareOpen} job={data} onClose={() => setShareOpen(false)} />
        </ScrollView>
      ) : null}
    </Screen>
  );
}
