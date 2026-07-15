import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  interpolate,
  runOnJS,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { format } from 'date-fns';

import { Body, Button, Input } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { deleteFailed, retryMessage } from '@/lib/sendQueue';
import { useSession } from '@/stores/session';
import { useRouter } from 'expo-router';
import { fonts, palette, softUI, spacing, useTheme } from '@/theme';
import { provinceColor } from '@/lib/itRoles';
import type { MessageWithMeta } from '@/lib/types';
import type { Receipts } from '@/features/chat/useMessages';
import { AttachmentView } from './AttachmentView';
import { LinkPreview, extractUrls } from './LinkPreview';
import { VoiceNote } from './VoiceNote';
import { ReactionPicker } from './ReactionPicker';

const SWIPE_THRESHOLD = 58;

const SENDER_COLORS = [palette.celeste, palette.sol, palette.verde, '#C792EA', '#F78C6C', '#82AAFF'];

function senderColor(userId: string): string {
  let h = 0;
  for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) >>> 0;
  return SENDER_COLORS[h % SENDER_COLORS.length] ?? palette.celeste;
}

function Ticks({ message, receipts }: { message: MessageWithMeta; receipts?: Receipts }) {
  const t = useTheme();
  // failed se muestra fuera del bubble, no acá
  if (message.local_status === 'pending' || message.local_status === 'sending') {
    return <Ionicons name="time-outline" size={16} color={t.colors.textMuted} />;
  }
  if (message.local_status === 'failed') return null;
  const read = receipts?.read_until && receipts.read_until >= message.created_at;
  const delivered = receipts?.delivered_until && receipts.delivered_until >= message.created_at;
  return (
    <Ionicons
      name={read || delivered ? 'checkmark-done' : 'checkmark'}
      size={17}
      color={read ? t.colors.primary : t.colors.textMuted}
      accessibilityLabel={read ? 'Leído' : delivered ? 'Entregado' : 'Enviado'}
    />
  );
}

/**
 * Links internos paapp:// → ruta de expo-router. Se navega con router.push
 * (Linking.openURL con scheme propio no funciona en Expo Go).
 */
function appLinkToPath(url: string): string | null {
  const m = url.match(/^paapp:\/\/(user\/[0-9a-f-]{36}|events|jobs)$/i);
  return m ? `/${m[1]}` : null;
}

const APP_LINK_LABEL: [RegExp, string][] = [
  [/^paapp:\/\/user\//i, 'Ver perfil →'],
  [/^paapp:\/\/events$/i, 'Ver eventos →'],
  [/^paapp:\/\/jobs$/i, 'Ver empleos →'],
];

/** Cuerpo del mensaje con @menciones resaltadas y URLs tapeables. */
function MessageBody({ body, mine }: { body: string; mine: boolean }) {
  const t = useTheme();
  const router = useRouter();

  const segments = useMemo(() => {
    const re = /(@[a-z0-9_]{3,24})|(https?:\/\/[^\s<>"']+)|(paapp:\/\/[^\s<>"']+)/gi;
    const result: { text: string; type: 'text' | 'mention' | 'url' | 'applink' }[] = [];
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(body)) !== null) {
      if (m.index > last) result.push({ text: body.slice(last, m.index), type: 'text' });
      result.push({ text: m[0], type: m[1] ? 'mention' : m[2] ? 'url' : 'applink' });
      last = m.index + m[0].length;
    }
    if (last < body.length) result.push({ text: body.slice(last), type: 'text' });
    return result;
  }, [body]);

  return (
    <Text style={{ fontSize: 16, color: '#fff', lineHeight: 22 }}>
      {segments.map((seg, i) => {
        if (seg.type === 'mention')
          return (
            <Text
              key={i}
              style={{
                color: seg.text === '@todos'
                  ? t.colors.danger
                  : mine ? t.colors.accent : t.colors.primary,
                fontFamily: fonts.bodyMedium,
              }}
            >
              {seg.text}
            </Text>
          );
        if (seg.type === 'url')
          return (
            <Text key={i} style={{ color: '#fff', textDecorationLine: 'underline' }} onPress={() => void Linking.openURL(seg.text)}>
              {seg.text}
            </Text>
          );
        if (seg.type === 'applink') {
          const path = appLinkToPath(seg.text);
          if (!path) return seg.text;
          const label = APP_LINK_LABEL.find(([re]) => re.test(seg.text))?.[1] ?? 'Abrir en la app →';
          return (
            <Text
              key={i}
              style={{ color: softUI.accent, fontFamily: fonts.bodyMedium }}
              onPress={() => router.push(path as never)}
            >
              {label}
            </Text>
          );
        }
        return seg.text;
      })}
    </Text>
  );
}

const PARA_THRESHOLD = 3;

function ExpandableBody({ body, mine }: { body: string; mine: boolean }) {
  const t = useTheme();
  const [expanded, setExpanded] = useState(false);

  const paragraphs = body.split(/\n{2,}/).filter((p) => p.trim().length > 0);
  const isLong = paragraphs.length > PARA_THRESHOLD;
  const displayed = isLong && !expanded ? paragraphs.slice(0, PARA_THRESHOLD).join('\n\n') : body;

  return (
    <>
      {extractUrls(body).map((url) => (
        <LinkPreview key={url} url={url} style={{ marginBottom: spacing(2) }} />
      ))}
      <MessageBody body={displayed} mine={mine} />
      {isLong && !expanded ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ver mensaje completo"
          onPress={() => setExpanded(true)}
          hitSlop={8}
        >
          <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: '#fff', marginTop: 2 }}>
            Ver más…
          </Text>
        </Pressable>
      ) : null}
    </>
  );
}

function GroupedReactions({ message }: { message: MessageWithMeta }) {
  const t = useTheme();
  const userId = useSession((s) => s.session?.user.id);
  const groups = useMemo(() => {
    const map = new Map<string, { count: number; mine: boolean }>();
    for (const r of message.reactions ?? []) {
      const g = map.get(r.emoji) ?? { count: 0, mine: false };
      g.count++;
      if (r.user_id === userId) g.mine = true;
      map.set(r.emoji, g);
    }
    return [...map.entries()];
  }, [message.reactions, userId]);

  if (groups.length === 0) return null;

  const toggle = async (emoji: string, mine: boolean) => {
    if (!userId) return;
    // Eliminar cualquier reacción previa del usuario en este mensaje
    await supabase
      .from('message_reactions')
      .delete()
      .eq('message_id', message.id)
      .eq('user_id', userId);
    // Solo agregar si era un emoji diferente (toggle off si es el mismo)
    if (!mine) {
      await supabase
        .from('message_reactions')
        .insert({ message_id: message.id, user_id: userId, emoji });
    }
  };

  return (
    <View style={{ flexDirection: 'row', gap: spacing(1), marginTop: spacing(1), flexWrap: 'wrap' }}>
      {groups.map(([emoji, g]) => (
        <Pressable
          key={emoji}
          accessibilityRole="button"
          accessibilityLabel={`Reacción ${emoji}, ${g.count}`}
          onPress={() => void toggle(emoji, g.mine)}
          style={{
            flexDirection: 'row',
            gap: 3,
            backgroundColor: t.colors.surfaceHigh,
            borderRadius: 999,
            paddingHorizontal: spacing(2),
            paddingVertical: 2,
            borderWidth: g.mine ? 1 : 0,
            borderColor: t.colors.primary,
          }}
        >
          <Text style={{ fontSize: 12 }}>{emoji}</Text>
          <Text style={{ fontSize: 11, color: t.colors.textMuted, fontFamily: fonts.bodyMedium }}>
            {g.count}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function ReactionStats({ message }: { message: MessageWithMeta }) {
  const t = useTheme();
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    const ids = [...new Set((message.reactions ?? []).map((r) => r.user_id))];
    if (ids.length === 0) return;
    supabase
      .from('profiles')
      .select('id, display_name')
      .in('id', ids)
      .then(({ data }) => {
        if (!data) return;
        const map: Record<string, string> = {};
        data.forEach((p) => { map[p.id] = p.display_name; });
        setNames(map);
      });
  }, [message.reactions]);

  const byEmoji = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const r of message.reactions ?? []) {
      const list = map.get(r.emoji) ?? [];
      list.push(names[r.user_id] ?? '…');
      map.set(r.emoji, list);
    }
    return [...map.entries()];
  }, [message.reactions, names]);

  if (byEmoji.length === 0) return null;

  return (
    <View
      style={{
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: t.colors.border,
        paddingTop: 12,
        gap: 6,
      }}
    >
      {byEmoji.map(([emoji, people]) => (
        <View key={emoji} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ fontSize: 18 }}>{emoji}</Text>
          <Body muted style={{ flex: 1, fontSize: 13 }}>
            {people.join(', ')}
          </Body>
        </View>
      ))}
    </View>
  );
}

function ReportMessageModal({
  message,
  visible,
  onClose,
}: {
  message: MessageWithMeta;
  visible: boolean;
  onClose: () => void;
}) {
  const t = useTheme();
  const userId = useSession((s) => s.session?.user.id);
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (!userId || reason.trim().length < 3) return;
    setSending(true);
    const { error } = await supabase.from('reports').insert({
      reporter_id: userId,
      target_user_id: message.sender_id,
      message_id: message.id,
      conversation_id: message.conversation_id,
      reason: reason.trim(),
    });
    setSending(false);
    if (error) {
      Alert.alert('Error', 'No pudimos enviar el reporte. Probá de nuevo.');
      return;
    }
    setReason('');
    onClose();
    Alert.alert('Gracias', 'Recibimos tu reporte. El equipo de moderación lo va a revisar.');
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: t.colors.surface }]} onPress={() => {}}>
          <Body style={{ fontFamily: fonts.bodyBold }}>Reportar mensaje</Body>
          <Input
            placeholder="Contanos qué pasa con este mensaje…"
            value={reason}
            onChangeText={setReason}
            multiline
          />
          <Button label="Enviar reporte" onPress={() => void submit()} loading={sending} variant="danger" />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export interface MessageBubbleProps {
  message: MessageWithMeta;
  isGroup: boolean;
  canModerate: boolean;
  pinnedMessageId?: string | null;
  receipts?: Receipts;
  onReply: (message: MessageWithMeta) => void;
  onEdit: (message: MessageWithMeta) => void;
  onForward: (message: MessageWithMeta) => void;
  onPin: (messageId: string | null) => void;
  /** Tap en el preview de la respuesta: scrollear al mensaje original. */
  onPressReply: (messageId: string) => void;
  /** Tap en el nombre del remitente en grupos: abrir DM. */
  onPressSender?: (senderId: string) => void;
  /** Resalta el mensaje brevemente (scroll-to-reply). */
  highlighted?: boolean;
}

export function MessageBubble({
  message,
  isGroup,
  canModerate,
  pinnedMessageId,
  receipts,
  onReply,
  onEdit,
  onForward,
  onPin,
  onPressReply,
  onPressSender,
  highlighted,
}: MessageBubbleProps) {
  const t = useTheme();
  const userId = useSession((s) => s.session?.user.id);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const isMine = message.sender_id === userId;

  // ── Animación de entrada ──────────────────────────────────────────
  const mountProgress = useSharedValue(0);
  useEffect(() => {
    mountProgress.value = withSpring(1, { damping: 18, stiffness: 260, mass: 0.7 });
  }, []);
  const enterStyle = useAnimatedStyle(() => ({
    opacity: mountProgress.value,
    transform: [
      { translateY: interpolate(mountProgress.value, [0, 1], [10, 0]) },
      { scale: interpolate(mountProgress.value, [0, 1], [0.94, 1]) },
    ],
  }));

  // ── Swipe-to-reply ────────────────────────────────────────────────
  const translateX = useSharedValue(0);
  const hapticFired = useSharedValue(0);

  const triggerHaptic = () =>
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  const triggerReply = () => onReply(message);

  const panGesture = Gesture.Pan()
    .activeOffsetX([10, 9999])
    .failOffsetY([-8, 8])
    .onUpdate((e) => {
      const x = Math.min(e.translationX, SWIPE_THRESHOLD * 1.3);
      if (x > 0) translateX.value = x;
      if (x >= SWIPE_THRESHOLD && hapticFired.value === 0) {
        hapticFired.value = 1;
        runOnJS(triggerHaptic)();
      }
    })
    .onEnd(() => {
      if (translateX.value >= SWIPE_THRESHOLD) {
        runOnJS(triggerReply)();
      }
      translateX.value = withTiming(0, { duration: 120 });
      hapticFired.value = 0;
    });

  const bubbleSwipeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));
  const replyIconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, SWIPE_THRESHOLD * 0.4, SWIPE_THRESHOLD], [0, 0.3, 1]),
    transform: [
      { scale: interpolate(translateX.value, [0, SWIPE_THRESHOLD], [0.5, 1]) },
    ],
  }));
  const deleted = !!message.deleted_at;
  const time = format(new Date(message.created_at), 'HH:mm');

  if (message.type === 'system') {
    return (
      <View style={{ alignItems: 'center', marginVertical: spacing(2) }}>
        <Body muted style={{ fontSize: 12, fontStyle: 'italic' }}>
          {message.body}
        </Body>
      </View>
    );
  }

  const deleteForAll = () => {
    Alert.alert('Eliminar para todos', '¿Seguro? Esto no se puede deshacer.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          const { error } = isMine
            ? await supabase
                .from('messages')
                .update({ deleted_at: new Date().toISOString(), deleted_by: userId })
                .eq('id', message.id)
            : await supabase.rpc('mod_delete_message', { p_message_id: message.id });
          if (error) Alert.alert('Error', 'No pudimos eliminar el mensaje.');
        },
      },
    ]);
  };

  const onFailedPress = () => {
    if (!message.client_id) return;
    const clientId = message.client_id;
    Alert.alert('No se pudo enviar', '¿Qué querés hacer?', [
      { text: 'Reintentar', onPress: () => retryMessage(clientId) },
      { text: 'Descartar', style: 'destructive', onPress: () => deleteFailed(clientId) },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  const isPinned = pinnedMessageId === message.id;

  const menuActions: { label: string; danger?: boolean; action: () => void }[] = deleted
    ? []
    : [
        { label: 'Responder', action: () => onReply(message) },
        ...(canModerate
          ? [{ label: isPinned ? 'Desfijar mensaje' : 'Fijar mensaje', action: () => onPin(isPinned ? null : message.id) }]
          : []),
        ...(message.body
          ? [{ label: 'Copiar', action: () => void Clipboard.setStringAsync(message.body ?? '') }]
          : []),
        { label: 'Reenviar', action: () => onForward(message) },
        ...(isMine && message.type === 'text' && !message.edited_at &&
            Date.now() - new Date(message.created_at).getTime() < 30 * 60 * 1000
          ? [{ label: 'Editar', action: () => onEdit(message) }]
          : []),
        ...((canModerate || (isMine && Date.now() - new Date(message.created_at).getTime() < 30 * 60 * 1000))
          ? [{ label: 'Eliminar para todos', danger: true, action: deleteForAll }]
          : []),
        ...(!isMine
          ? [{ label: 'Reportar', danger: true, action: () => setReportOpen(true) }]
          : []),
      ];

  const voiceAttachment =
    message.type === 'audio' ? (message.attachments ?? [])[0] : undefined;

  const isFailed = message.local_status === 'failed';

  return (
    <Animated.View
      style={[
        {
          alignItems: isMine ? 'flex-end' : 'flex-start',
          paddingHorizontal: spacing(3),
          marginVertical: 2,
        },
        enterStyle,
      ]}
    >
      <GestureDetector gesture={panGesture}>
        <Animated.View style={[{ width: '100%' }, bubbleSwipeStyle]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2), justifyContent: isMine ? 'flex-end' : 'flex-start' }}>
        {/* Icono de reply que aparece al swipear */}
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: isMine ? undefined : -36,
              right: isMine ? -36 : undefined,
              alignItems: 'center',
              justifyContent: 'center',
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: t.colors.primary,
            },
            replyIconStyle,
          ]}
        >
          <Ionicons name="return-up-back" size={14} color="#0E1116" />
        </Animated.View>

        {isMine && isFailed && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Error al enviar, tocá para reintentar"
            onPress={onFailedPress}
            hitSlop={8}
          >
            <Ionicons name="alert-circle" size={22} color={t.colors.danger} />
          </Pressable>
        )}
      <Pressable
        accessibilityLabel={`Mensaje de ${message.sender?.display_name ?? 'alguien'}`}
        onLongPress={() => {
          if (!deleted) {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
            setMenuOpen(true);
          }
        }}
        onPress={message.local_status === 'failed' ? onFailedPress : undefined}
        style={{
          maxWidth: '80%',
          minWidth: 80,
          backgroundColor: isMine ? '#134D37' : '#1E2B32',
          borderRadius: 20,
          borderTopRightRadius: isMine ? 5 : 20,
          borderTopLeftRadius: isMine ? 20 : 5,
          borderWidth: 0,
          paddingHorizontal: spacing(3),
          paddingTop: spacing(2),
          paddingBottom: spacing(1.5),
          gap: spacing(0.5),
        }}
      >
        {highlighted ? (
          <View
            pointerEvents="none"
            style={{
              ...StyleSheet.absoluteFillObject,
              backgroundColor: 'rgba(255,255,255,0.18)',
              borderRadius: 20,
              borderTopRightRadius: isMine ? 5 : 20,
              borderTopLeftRadius: isMine ? 20 : 5,
            }}
          />
        ) : null}
        {isGroup && !isMine && message.sender ? (
          <Pressable
            onPress={() => onPressSender?.(message.sender_id)}
            hitSlop={4}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(1.5), flexWrap: 'wrap' }}>
              <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: senderColor(message.sender_id) }}>
                {message.sender.display_name}
              </Text>
              {message.sender.looking_for_work ? (
                <Ionicons name="briefcase" size={11} color="#4CAF50" accessibilityLabel="Buscando trabajo" />
              ) : null}
              {message.sender.province ? (
                <Text style={{
                  fontFamily: fonts.bodyMedium,
                  fontSize: 10,
                  color: provinceColor(message.sender.province),
                  opacity: 0.9,
                  backgroundColor: isMine ? t.colors.surfaceHigh : t.colors.surface,
                  paddingHorizontal: 5,
                  paddingVertical: 1,
                  borderRadius: 4,
                  overflow: 'hidden',
                }}>
                  {message.sender.province}
                </Text>
              ) : null}
            </View>
          </Pressable>
        ) : null}

        {message.forward_of_id && !deleted ? (
          <Body muted style={{ fontSize: 12, fontStyle: 'italic' }}>
            ↪ Reenviado
          </Body>
        ) : null}

        {message.reply_to?.id && !deleted ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ver mensaje respondido"
            onPress={() => message.reply_to && onPressReply(message.reply_to.id)}
            style={{
              borderLeftWidth: 3,
              borderLeftColor: t.colors.primary,
              backgroundColor: t.colors.surfaceHigh,
              borderRadius: 8,
              padding: spacing(2),
            }}
          >
            <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12, color: t.colors.primary }}>
              {message.reply_to.sender?.display_name ?? 'Mensaje'}
            </Text>
            <Body muted numberOfLines={2} style={{ fontSize: 13 }}>
              {message.reply_to.deleted_at
                ? 'Mensaje eliminado'
                : (message.reply_to.body ?? '📎 Adjunto')}
            </Body>
          </Pressable>
        ) : null}

        {deleted ? (
          <Body muted style={{ fontStyle: 'italic', fontSize: 14 }}>
            {message.deleted_by && message.deleted_by !== message.sender_id
              ? 'Mensaje eliminado por un admin'
              : 'Mensaje eliminado'}
          </Body>
        ) : (
          <>
            {voiceAttachment ? (
              <VoiceNote attachment={voiceAttachment} />
            ) : (
              (message.attachments ?? []).map((a) => (
                <AttachmentView key={a.id} attachment={a} message={message} />
              ))
            )}
            {message.body ? (
              <ExpandableBody body={message.body} mine={isMine} />
            ) : null}
          </>
        )}

        <View style={{ flexDirection: 'row', gap: 3, alignSelf: 'flex-end', alignItems: 'center' }}>
          {message.edited_at && !deleted ? (
            <Text style={{ fontFamily: fonts.body, fontSize: 10, color: 'rgba(255,255,255,0.6)', fontStyle: 'italic' }}>
              editado
            </Text>
          ) : null}
          <Text style={{ fontFamily: fonts.body, fontSize: 10, color: 'rgba(255,255,255,0.65)' }}>
            {time}
          </Text>
          {isMine && !deleted ? <Ticks message={message} receipts={receipts} /> : null}
        </View>
      </Pressable>
      </View>
        </Animated.View>
      </GestureDetector>

      <GroupedReactions message={message} />

      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setMenuOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: t.colors.surface }]} onPress={() => {}}>
            <ReactionPicker message={message} onDone={() => setMenuOpen(false)} />
            {(message.reactions ?? []).length > 0 && (
              <ReactionStats message={message} />
            )}
            {menuActions.map((a) => (
              <Pressable
                key={a.label}
                accessibilityRole="button"
                onPress={() => {
                  setMenuOpen(false);
                  a.action();
                }}
                style={({ pressed }) => [styles.menuItem, { opacity: pressed ? 0.6 : 1 }]}
              >
                <Body style={a.danger ? { color: t.colors.danger } : undefined}>{a.label}</Body>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      <ReportMessageModal message={message} visible={reportOpen} onClose={() => setReportOpen(false)} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    gap: 12,
    paddingBottom: 36,
  },
  menuItem: {
    paddingVertical: 12,
  },
});
