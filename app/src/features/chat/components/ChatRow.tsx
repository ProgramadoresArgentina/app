/**
 * Fila de la lista de chats: un único formato de fila compacta para DMs y
 * grupos (mismo layout, solo cambia el avatar). Incluye swipe actions
 * (silenciar / salir-eliminar) y el tick de estado del último mensaje propio.
 */
import React, { useEffect, useRef } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { Body } from '@/components/ui';
import { CountBadge, MentionBadge } from '@/components/Badge';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { useTypingListener } from '@/features/chat/presence';
import {
  TYPE_PREVIEW,
  chatPreview,
  chatTitle,
  isGroupChat,
  isMutedChat,
  isPinnedChat,
} from '@/features/chat/chatList';
import { getOutbox } from '@/lib/db';
import { formatChatTime } from '@/lib/chatTime';
import { supabase } from '@/lib/supabase';
import { fonts, palette, softUI, spacing, useTheme } from '@/theme';
import type { ChatListItem } from '@/lib/types';

export const AVATAR_SIZE = 52;

/**
 * Avatar de la fila (DM o grupo): un flash "RGB split" (glitch tech) cuando
 * llega un mensaje nuevo — sube el conteo de no leídos — y, solo en DMs,
 * el punto de presencia en línea. El shared value viene de ChatRow para
 * sincronizar el mismo flash con el nombre.
 */
function RowAvatar({
  title,
  avatarKey,
  online,
  showPresence,
  glitch,
}: {
  title: string;
  avatarKey: string | null | undefined;
  online: boolean;
  showPresence: boolean;
  glitch: SharedValue<number>;
}) {
  const t = useTheme();

  const redStyle = useAnimatedStyle(() => ({
    opacity: glitch.value,
    transform: [{ translateX: -2 * glitch.value }, { translateY: 1 * glitch.value }],
  }));
  const cyanStyle = useAnimatedStyle(() => ({
    opacity: glitch.value,
    transform: [{ translateX: 2 * glitch.value }, { translateY: -1 * glitch.value }],
  }));

  return (
    <View style={{ width: AVATAR_SIZE, height: AVATAR_SIZE }}>
      <Animated.View
        pointerEvents="none"
        style={[
          { position: 'absolute', width: AVATAR_SIZE, height: AVATAR_SIZE, borderRadius: AVATAR_SIZE / 2, borderWidth: 2, borderColor: palette.glitchRed },
          redStyle,
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          { position: 'absolute', width: AVATAR_SIZE, height: AVATAR_SIZE, borderRadius: AVATAR_SIZE / 2, borderWidth: 2, borderColor: palette.glitchCyan },
          cyanStyle,
        ]}
      />
      <KeyAvatar name={title} avatarKey={avatarKey} size={AVATAR_SIZE} />
      {online && showPresence ? (
        <View
          accessibilityLabel="En línea"
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: 14,
            height: 14,
            borderRadius: 7,
            backgroundColor: t.colors.success,
            borderWidth: 2,
            borderColor: softUI.bgCard,
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * Nombre del DM con el mismo flash "RGB split" que el avatar (mismo shared
 * value → glitch sincronizado en toda la fila cuando llega un mensaje nuevo).
 */
function GlitchTitle({ title, glitch }: { title: string; glitch: SharedValue<number> }) {
  const baseStyle = { fontFamily: fonts.bodyMedium, fontSize: 16 } as const;

  const redStyle = useAnimatedStyle(() => ({
    opacity: glitch.value,
    transform: [{ translateX: -1.5 * glitch.value }],
  }));
  const cyanStyle = useAnimatedStyle(() => ({
    opacity: glitch.value,
    transform: [{ translateX: 1.5 * glitch.value }],
  }));

  return (
    <View style={{ flex: 1 }}>
      <Animated.Text
        pointerEvents="none"
        numberOfLines={1}
        style={[baseStyle, { position: 'absolute', left: 0, right: 0, color: palette.glitchRed }, redStyle]}
      >
        {title}
      </Animated.Text>
      <Animated.Text
        pointerEvents="none"
        numberOfLines={1}
        style={[baseStyle, { position: 'absolute', left: 0, right: 0, color: palette.glitchCyan }, cyanStyle]}
      >
        {title}
      </Animated.Text>
      <Body numberOfLines={1} style={baseStyle}>{title}</Body>
    </View>
  );
}

// ── Tick de estado del mensaje ─────────────────────────────────────

function MessageStatusIcon({ item, userId }: { item: ChatListItem; userId: string }) {
  const t = useTheme();
  const m = item.last_message;
  if (!m || m.deleted_at || m.sender_id !== userId || m.type === 'system') return null;

  const outboxItem = getOutbox().find((o) => o.client_id === m.id);
  if (outboxItem) {
    if (outboxItem.status === 'failed') {
      return <Ionicons name="alert-circle-outline" size={17} color={t.colors.danger} />;
    }
    return <Ionicons name="time-outline" size={17} color={t.colors.textMuted} />;
  }

  if (item.conversation.type === 'dm' && item.other_member_last_read_at) {
    const isRead = new Date(item.other_member_last_read_at) >= new Date(m.created_at);
    if (isRead) {
      return <Ionicons name="checkmark-done" size={17} color={softUI.accent} />;
    }
  }
  return <Ionicons name="checkmark" size={17} color={t.colors.textMuted} />;
}

// ── Acción de swipe ────────────────────────────────────────────────

function SwipeAction({
  icon,
  label,
  color,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ width: 72, backgroundColor: color, alignItems: 'center', justifyContent: 'center', gap: 4 }}
    >
      <Ionicons name={icon} size={22} color="#fff" />
      <Text style={{ fontFamily: fonts.body, fontSize: 11, color: '#fff' }}>{label}</Text>
    </Pressable>
  );
}

// ── Fila ───────────────────────────────────────────────────────────

export function ChatRow({
  item,
  online,
  tick,
  userId,
  onLongPress,
  selectMode,
  selected,
  onToggleSelect,
  onRefresh,
}: {
  item: ChatListItem;
  online: boolean;
  tick: number;
  userId: string;
  onLongPress: () => void;
  selectMode: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  onRefresh: () => void;
}) {
  const t = useTheme();
  const router = useRouter();
  const typingNames = useTypingListener(item.conversation.id);
  const isDm = item.conversation.type === 'dm';
  const isGroup = isGroupChat(item);
  const title = chatTitle(item);
  const avatarKey = isDm ? item.other_member?.avatar_key : item.conversation.avatar_key;
  const isMuted = isMutedChat(item);
  const isPinned = isPinnedChat(item);
  const selectable = selectMode && isDm;
  const hasUnread = item.membership.unread_count > 0 && !isMuted;
  void tick;

  // Flash "RGB split" (glitch tech) al subir el conteo de no leídos —
  // sincronizado entre el borde del avatar y el nombre.
  const glitch = useSharedValue(0);
  const prevUnread = useRef(item.membership.unread_count);
  useEffect(() => {
    const count = item.membership.unread_count;
    if (count > prevUnread.current) {
      glitch.value = withSequence(
        withTiming(1, { duration: 60 }),
        withTiming(0, { duration: 340, easing: Easing.out(Easing.quad) })
      );
    }
    prevUnread.current = count;
  }, [item.membership.unread_count, glitch]);

  // Outbox: mensajes pendientes/fallidos de esta conversación
  const outboxItems = getOutbox(item.conversation.id);
  const latestOutbox = outboxItems.length > 0 ? outboxItems[outboxItems.length - 1] ?? null : null;
  const showOutbox =
    latestOutbox !== null &&
    (!item.last_message ||
      new Date(latestOutbox.created_at) >= new Date(item.last_message.created_at));
  const outboxPreview = showOutbox && latestOutbox
    ? (latestOutbox.body ?? TYPE_PREVIEW[latestOutbox.type] ?? 'Mensaje')
    : null;
  const outboxStatus = showOutbox ? latestOutbox?.status : null;
  const when = showOutbox && latestOutbox
    ? formatChatTime(latestOutbox.created_at)
    : item.last_message
      ? formatChatTime(item.last_message.created_at)
      : '';

  const swipeableRef = useRef<SwipeableMethods>(null);
  const didLongPress = useRef(false);

  const toggleMute = async () => {
    swipeableRef.current?.close();
    const until = isMuted ? null : new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
    await supabase
      .from('conversation_members')
      .update({ muted_until: until })
      .match({ conversation_id: item.conversation.id, user_id: userId });
    onRefresh();
  };

  const leaveConversation = async () => {
    await supabase
      .from('conversation_members')
      .delete()
      .match({ conversation_id: item.conversation.id, user_id: userId });
    onRefresh();
  };

  const handleSwipeLeaveOrDelete = () => {
    swipeableRef.current?.close();
    if (isGroup) {
      Alert.alert('Salir del grupo', `¿Querés salir de "${title}"?`, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Salir', style: 'destructive', onPress: () => void leaveConversation() },
      ]);
    } else {
      Alert.alert('Eliminar chat', '¿Eliminar esta conversación?', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Eliminar', style: 'destructive', onPress: () => void leaveConversation() },
      ]);
    }
  };

  const renderRightActions = () => (
    <View style={{ flexDirection: 'row' }}>
      <SwipeAction
        icon={isMuted ? 'notifications-outline' : 'notifications-off-outline'}
        label={isMuted ? 'Activar' : 'Silenciar'}
        color={t.colors.neutral}
        onPress={() => void toggleMute()}
      />
      {/* De un grupo obligatorio (General) no se sale: la DB lo bloquea. */}
      {!item.conversation.is_mandatory ? (
        <SwipeAction
          icon={isGroup ? 'exit-outline' : 'trash-outline'}
          label={isGroup ? 'Salir' : 'Eliminar'}
          color={t.colors.danger}
          onPress={handleSwipeLeaveOrDelete}
        />
      ) : null}
    </View>
  );

  const previewText = (outboxPreview ?? chatPreview(item, userId)) || 'Mensaje';

  return (
    // Card redondeada: el swipe y sus acciones quedan recortados adentro.
    <View style={{ marginHorizontal: spacing(4), borderRadius: 20, overflow: 'hidden' }}>
    <ReanimatedSwipeable
      ref={swipeableRef}
      renderRightActions={selectMode ? undefined : renderRightActions}
      rightThreshold={40}
      overshootRight={false}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Chat con ${title}`}
        onPress={() => {
          if (didLongPress.current) { didLongPress.current = false; return; }
          if (selectMode) { if (selectable) onToggleSelect(); return; }
          router.push(`/chat/${item.conversation.id}`);
        }}
        onLongPress={() => { didLongPress.current = true; if (!selectMode) onLongPress(); }}
        delayLongPress={350}
      >
        {({ pressed }) => (
          /* ── Fila unificada (DM y grupo comparten el mismo formato) ── */
          <View style={{
            position: 'relative',
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing(3),
            paddingHorizontal: spacing(4),
            paddingVertical: spacing(3.5),
            backgroundColor: pressed ? softUI.bgCardHover : softUI.bgCard,
          }}>
            {hasUnread ? (
              <View style={{
                position: 'absolute',
                left: 0,
                top: spacing(2),
                bottom: spacing(2),
                width: 3,
                borderRadius: 2,
                backgroundColor: softUI.accent,
              }} />
            ) : null}
            {selectable ? (
              <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={selected ? softUI.accent : t.colors.textMuted} />
            ) : null}
            <RowAvatar
              title={title}
              avatarKey={avatarKey}
              online={isDm && online}
              showPresence={isDm && !!item.other_member?.show_presence}
              glitch={glitch}
            />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(1) }}>
                {isPinned ? <Ionicons name="pin" size={13} color={t.colors.textMuted} style={{ marginRight: 2 }} /> : null}
                <GlitchTitle title={title} glitch={glitch} />
                {isMuted ? <Ionicons name="notifications-off-outline" size={14} color={t.colors.textMuted} /> : null}
                <Body muted style={{ fontSize: 12 }}>{when}</Body>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(1) }}>
                {outboxStatus === 'failed' ? (
                  <Ionicons name="alert-circle-outline" size={17} color={t.colors.danger} />
                ) : outboxStatus === 'sending' || outboxStatus === 'pending' ? (
                  <Ionicons name="time-outline" size={17} color={t.colors.textMuted} />
                ) : (
                  <MessageStatusIcon item={item} userId={userId} />
                )}
                {typingNames.length > 0 ? (
                  <Body numberOfLines={1} style={{ flex: 1, fontSize: 14, fontStyle: 'italic', color: softUI.accent }}>
                    {typingNames.length === 1 ? `${typingNames[0]} está escribiendo…` : typingNames.length === 2 ? `${typingNames[0]} y ${typingNames[1]} están escribiendo…` : 'Varios están escribiendo…'}
                  </Body>
                ) : (
                  <Body
                    numberOfLines={1}
                    muted={!hasUnread}
                    style={{
                      flex: 1,
                      fontSize: 14,
                      fontFamily: hasUnread ? fonts.bodyMedium : fonts.body,
                      fontStyle: (item.last_message?.deleted_at || item.last_message?.type === 'system') ? 'italic' : 'normal',
                      ...(hasUnread ? { color: softUI.accent } : {}),
                      ...(outboxStatus === 'failed' ? { color: t.colors.danger } : {}),
                    }}
                  >
                    {previewText}
                  </Body>
                )}
                {item.membership.mentioned && !isMuted ? (
                  <View style={{ marginRight: item.membership.unread_count > 0 ? 4 : 0 }}>
                    <MentionBadge />
                  </View>
                ) : null}
                <CountBadge count={item.membership.unread_count} muted={isMuted} />
              </View>
            </View>
          </View>
        )}
      </Pressable>
    </ReanimatedSwipeable>
    </View>
  );
}
