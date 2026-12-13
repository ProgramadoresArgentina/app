import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { useQuery } from '@tanstack/react-query';
import { format, formatDistanceToNowStrict } from 'date-fns';
import { es } from 'date-fns/locale';

import { Body, ErrorBanner } from '@/components/ui';
import { Composer } from '@/features/chat/components/Composer';
import { DaySeparator, dayLabel } from '@/features/chat/components/DaySeparator';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { MessageBubble } from '@/features/chat/components/MessageBubble';
import { TypingIndicator } from '@/features/chat/components/TypingIndicator';
import { usePresence, useTyping } from '@/features/chat/presence';
import { isMembershipMuted, useChats } from '@/features/chat/useChats';
import { useMessages, useReceipts } from '@/features/chat/useMessages';
import { queryClient, queryKeys } from '@/lib/queryClient';
import { setActiveConversationId } from '@/lib/push';
import { sendTextMessage } from '@/lib/sendQueue';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { fonts, softUI, spacing, useTheme } from '@/theme';
import type { ChatListItem, Conversation, ConversationMember, MessageWithMeta, Profile } from '@/lib/types';
import { useCloseExpanded } from '@/components/ExpandFromOrigin';

interface MemberWithProfile extends ConversationMember {
  profile: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_key' | 'last_seen_at' | 'show_presence'>;
}

function useConversation(id: string) {
  return useQuery({
    queryKey: queryKeys.conversation(id),
    queryFn: async (): Promise<Conversation> => {
      const { data, error } = await supabase.from('conversations').select('*').eq('id', id).single();
      if (error) throw new Error(error.message);
      return data as Conversation;
    },
  });
}

function useMembers(id: string) {
  return useQuery({
    queryKey: queryKeys.members(id),
    queryFn: async (): Promise<MemberWithProfile[]> => {
      const { data, error } = await supabase
        .from('conversation_members')
        .select(
          '*, profile:profiles!conversation_members_user_id_fkey(id, username, display_name, avatar_key, last_seen_at, show_presence)'
        )
        .eq('conversation_id', id);
      if (error) throw new Error(error.message);
      return data as unknown as MemberWithProfile[];
    },
  });
}

function UnreadDivider({ count }: { count: number }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2), marginVertical: spacing(2), paddingHorizontal: spacing(4) }}>
      <View style={{ flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: t.colors.primary }} />
      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12, color: t.colors.primary }}>
        {count} mensaje{count !== 1 ? 's' : ''} nuevo{count !== 1 ? 's' : ''}
      </Text>
      <View style={{ flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: t.colors.primary }} />
    </View>
  );
}

/**
 * Texto del mensaje fijado: si no entra en una línea, se desliza de a poco
 * (pausa al inicio → scroll al final → pausa → vuelve) para poder leerlo
 * completo sin cortar con "…". Si entra, queda quieto.
 */
function PinnedBannerText({ text, color }: { text: string; color: string }) {
  const [containerW, setContainerW] = useState(0);
  const [textW, setTextW] = useState(0);
  const offset = useSharedValue(0);
  const overflow = Math.max(0, textW - containerW);

  useEffect(() => {
    if (overflow <= 0) {
      offset.value = 0;
      return;
    }
    const duration = Math.max(1200, overflow * 22);
    offset.value = 0;
    offset.value = withRepeat(
      withSequence(
        withDelay(1100, withTiming(-overflow, { duration, easing: Easing.inOut(Easing.ease) })),
        withDelay(1100, withTiming(0, { duration, easing: Easing.inOut(Easing.ease) }))
      ),
      -1,
      false
    );
    return () => cancelAnimation(offset);
  }, [overflow, offset]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value }],
  }));

  return (
    <View
      style={{ overflow: 'hidden', alignItems: 'flex-start' }}
      onLayout={(e) => setContainerW(e.nativeEvent.layout.width)}
    >
      <Animated.Text
        onLayout={(e) => setTextW(e.nativeEvent.layout.width)}
        numberOfLines={1}
        style={[{ fontFamily: fonts.body, fontSize: 13, color }, animatedStyle]}
      >
        {text}
      </Animated.Text>
    </View>
  );
}

function ForwardModal({
  message,
  onClose,
}: {
  message: MessageWithMeta | null;
  onClose: () => void;
}) {
  const t = useTheme();
  const { data: chats } = useChats();

  const forward = async (targetId: string) => {
    if (!message) return;
    const body = message.body ?? '📎 [Adjunto reenviado no disponible]';
    try {
      await sendTextMessage(targetId, body, { forwardOfId: message.id });
      onClose();
    } catch {
      Alert.alert('Error', 'No pudimos reenviar el mensaje.');
    }
  };

  return (
    <Modal visible={!!message} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: t.colors.surface }]} onPress={() => {}}>
          <Body style={{ fontFamily: fonts.bodyBold, marginBottom: spacing(2) }}>Reenviar a…</Body>
          <FlatList
            data={chats ?? []}
            keyExtractor={(c) => c.conversation.id}
            style={{ maxHeight: 380 }}
            renderItem={({ item }) => {
              const title =
                item.conversation.type === 'dm'
                  ? (item.other_member?.display_name ?? 'Usuario')
                  : (item.conversation.title ?? 'Grupo');
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Reenviar a ${title}`}
                  onPress={() => void forward(item.conversation.id)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: spacing(3),
                    paddingVertical: spacing(2.5),
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  <KeyAvatar
                    name={title}
                    avatarKey={
                      item.conversation.type === 'dm'
                        ? item.other_member?.avatar_key
                        : item.conversation.avatar_key
                    }
                    size={40}
                  />
                  <Body>{title}</Body>
                </Pressable>
              );
            }}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/**
 * Espacio inferior que sigue al teclado cuadro a cuadro (react-native-keyboard-controller).
 * Alto = max(teclado, home indicator): al abrir/cerrar el teclado la barra de
 * escritura se mueve en un solo movimiento continuo, sin saltos.
 */
function KeyboardSpacer() {
  const insets = useSafeAreaInsets();
  const bottomInset = insets.bottom;
  const { height } = useReanimatedKeyboardAnimation(); // 0 → -altoTeclado
  const style = useAnimatedStyle(() => ({
    height: Math.max(-height.value, bottomInset),
  }));
  return <Animated.View style={style} />;
}

function RequestAccessBar({ conversationId }: { conversationId: string }) {
  const t = useTheme();
  const [status, setStatus] = useState<'idle' | 'pending' | 'done' | 'error'>('idle');

  const request = async () => {
    setStatus('pending');
    const { error } = await supabase.rpc('request_group_access', { p_conversation_id: conversationId });
    if (error) {
      if (error.message?.includes('pending')) { setStatus('done'); return; }
      setStatus('error');
    } else {
      setStatus('done');
    }
  };

  return (
    <View
      style={{
        paddingHorizontal: spacing(4),
        paddingTop: spacing(3),
        paddingBottom: 12, // el home indicator lo cubre KeyboardSpacer
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: t.colors.border,
        backgroundColor: t.colors.surface,
        alignItems: 'center',
        gap: spacing(2),
      }}
    >
      <Body muted style={{ fontSize: 13, textAlign: 'center' }}>
        Este grupo requiere aprobación de los admins para ingresar.
      </Body>
      {status === 'done' ? (
        <Body style={{ color: t.colors.primary, fontSize: 13 }}>
          Solicitud enviada — te avisaremos cuando sea revisada.
        </Body>
      ) : (
        <Pressable
          onPress={() => void request()}
          disabled={status === 'pending'}
          style={({ pressed }) => ({
            backgroundColor: t.colors.primary,
            borderRadius: 22,
            paddingHorizontal: spacing(6),
            paddingVertical: spacing(2.5),
            opacity: status === 'pending' || pressed ? 0.7 : 1,
          })}
        >
          <Body style={{ fontFamily: fonts.bodyMedium, color: '#0D0F1C' }}>
            {status === 'error' ? 'Reintentar' : 'Solicitar acceso'}
          </Body>
        </Pressable>
      )}
    </View>
  );
}

export default function ChatRoom() {
  return (
    <>
      <ChatRoomContent />
    </>
  );
}

function ChatRoomContent() {
  const closeExpanded = useCloseExpanded();
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id, scrollTo } = useLocalSearchParams<{ id: string; scrollTo?: string }>();
  const conversationId = id ?? '';
  const userId = useSession((s) => s.session?.user.id);
  const myProfile = useSession((s) => s.profile);

  const { data: conversation } = useConversation(conversationId);
  const { data: members } = useMembers(conversationId);
  const messagesQuery = useMessages(conversationId);
  const { data: receipts } = useReceipts(conversationId);
  const online = usePresence(conversationId);
  const { typingNames, notifyTyping } = useTyping(conversationId);
  const { data: chats } = useChats();

  const [replyTo, setReplyTo] = useState<MessageWithMeta | null>(null);
  const [editing, setEditing] = useState<MessageWithMeta | null>(null);
  const [forwarding, setForwarding] = useState<MessageWithMeta | null>(null);
  const [localPinnedId, setLocalPinnedId] = useState<string | null | undefined>(undefined);
  const [atBottom, setAtBottom] = useState(true);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listRef = useRef<FlatList<MessageWithMeta>>(null);
  const markedReadRef = useRef(false);
  const didInitialScroll = useRef(false);

  // Badge de "X nuevos" — se limpia en cuanto el usuario ve los mensajes.
  const [unreadBadge, setUnreadBadge] = useState(
    () => chats?.find((c) => c.conversation.id === conversationId)?.membership.unread_count ?? 0
  );

  const messages = useMemo(
    () => messagesQuery.data?.pages.flatMap((p) => p.items) ?? [],
    [messagesQuery.data]
  );

  const isGroup = conversation?.type !== 'dm';
  const myMembership = members?.find((m) => m.user_id === userId);
  const canModerate =
    myProfile?.is_global_admin ||
    (myMembership && ['owner', 'admin', 'moderator'].includes(myMembership.role)) ||
    false;
  const isAdmin =
    myProfile?.is_global_admin ||
    (myMembership && ['owner', 'admin'].includes(myMembership.role)) ||
    false;
  const isMuted = isMembershipMuted(myMembership ?? null);

  // El pin efectivo: primero el valor local optimista, luego el del server.
  // Si ya venció (pinned_message_expires_at pasado), lo tratamos como
  // desfijado del lado del cliente sin esperar al cron de limpieza.
  const pinExpired =
    !!conversation?.pinned_message_expires_at &&
    new Date(conversation.pinned_message_expires_at) <= new Date();
  const pinnedMessageId =
    localPinnedId !== undefined ? localPinnedId : (pinExpired ? null : conversation?.pinned_message_id ?? null);

  const pinnedMessage = useMemo(
    () => (pinnedMessageId ? messages.find((m) => m.id === pinnedMessageId) ?? null : null),
    [pinnedMessageId, messages]
  );

  const handlePin = useCallback(
    async (messageId: string | null, expiresAt?: string | null) => {
      setLocalPinnedId(messageId); // optimista
      const { error } = await supabase.rpc('pin_message', {
        p_conversation_id: conversationId,
        p_message_id: messageId,
        p_expires_at: messageId ? expiresAt ?? null : null,
      });
      if (error) {
        setLocalPinnedId(undefined); // revert
        Alert.alert('Error', 'No pudimos fijar el mensaje.');
      } else {
        void queryClient.invalidateQueries({ queryKey: queryKeys.conversation(conversationId) });
      }
    },
    [conversationId]
  );
  const otherMember = !isGroup ? members?.find((m) => m.user_id !== userId) : undefined;

  const subtitle = useMemo(() => {
    if (isGroup) {
      const n = members?.length ?? 0;
      return typingNames.length > 0
        ? `${typingNames.join(', ')} está escribiendo…`
        : `${n} ${n === 1 ? 'miembro' : 'miembros'}`;
    }
    if (typingNames.length > 0) return 'escribiendo…';
    const other = otherMember?.profile;
    if (!other?.show_presence || !myProfile?.show_presence) return '';
    if (online.has(other.id)) return 'en línea';
    if (other.last_seen_at) {
      return `últ. vez ${format(new Date(other.last_seen_at), "d MMM HH:mm", { locale: es })}`;
    }
    return '';
  }, [isGroup, members, typingNames, otherMember, online, myProfile?.show_presence]);

  const scrollToMessage = useCallback(
    async (messageId: string) => {
      let index = messages.findIndex((m) => m.id === messageId);
      let attempts = 0;
      while (index < 0 && messagesQuery.hasNextPage && attempts < 5) {
        const res = await messagesQuery.fetchNextPage();
        const all = res.data?.pages.flatMap((p) => p.items) ?? [];
        index = all.findIndex((m) => m.id === messageId);
        attempts++;
      }
      if (index >= 0) {
        listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
        if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
        setHighlightedMessageId(messageId);
        highlightTimerRef.current = setTimeout(() => setHighlightedMessageId(null), 1000);
      }
    },
    [messages, messagesQuery]
  );

  // Tocar el nombre de un miembro abre su perfil (portfolio público).
  const handleOpenProfile = useCallback(
    (targetUserId: string) => {
      if (!targetUserId) return;
      router.push(`/user/${targetUserId}`);
    },
    [router]
  );

  // Scroll inicial al primer mensaje no leído (solo la primera vez que cargan datos).
  useEffect(() => {
    if (didInitialScroll.current || unreadBadge <= 0 || messages.length === 0) return;
    const target = Math.min(unreadBadge, messages.length - 1);
    if (target <= 0) return;
    const timer = setTimeout(() => {
      try {
        listRef.current?.scrollToIndex({ index: target, viewPosition: 0, animated: false });
      } catch {}
      didInitialScroll.current = true;
    }, 120);
    return () => clearTimeout(timer);
  }, [messages.length, unreadBadge]);

  // Navegar a un mensaje específico desde la pantalla de info.
  useEffect(() => {
    if (!scrollTo || messages.length === 0) return;
    const timer = setTimeout(() => void scrollToMessage(scrollTo), 200);
    return () => clearTimeout(timer);
  }, [scrollTo, messages.length > 0]); // eslint-disable-line

  // Suprimir notificaciones mientras esta pantalla está activa.
  useFocusEffect(
    useCallback(() => {
      setActiveConversationId(conversationId);
      return () => setActiveConversationId(null);
    }, [conversationId])
  );

  const markRead = useCallback(() => {
    if (markedReadRef.current) return;
    markedReadRef.current = true;
    setUnreadBadge(0);
    // Optimistic: pone unread_count = 0 en el cache de la lista inmediatamente.
    queryClient.setQueryData<ChatListItem[]>(queryKeys.chats, (old) =>
      old?.map((c) =>
        c.conversation.id === conversationId
          ? { ...c, membership: { ...c.membership, unread_count: 0 } }
          : c
      )
    );
    void supabase
      .rpc('mark_read', { p_conversation_id: conversationId })
      .then(() => queryClient.invalidateQueries({ queryKey: queryKeys.chats }));
    setTimeout(() => { markedReadRef.current = false; }, 3000);
  }, [conversationId]);

  // Mark read immediately on focus — user is already at the bottom on entry
  useFocusEffect(
    useCallback(() => {
      markedReadRef.current = false; // allow markRead to fire fresh on focus
      markRead();
    }, [markRead])
  );

  const handleScroll = useCallback(
    (e: { nativeEvent: { contentOffset: { y: number } } }) => {
      const y = e.nativeEvent.contentOffset.y;
      const isNearBottom = y < 120;
      setAtBottom(isNearBottom);
      if (isNearBottom) markRead();
    },
    [markRead]
  );

  const title = isGroup
    ? (conversation?.title ?? 'Grupo')
    : (otherMember?.profile.display_name ?? 'Chat');

  const mentionCandidates = useMemo(
    () =>
      (members ?? [])
        .filter((m) => m.user_id !== userId)
        .map((m) => ({
          id: m.profile.id,
          username: m.profile.username,
          display_name: m.profile.display_name,
        })),
    [members, userId]
  );

  const renderItem = useCallback(
    ({ item, index }: { item: MessageWithMeta; index: number }) => {
      const older = messages[index + 1];
      const showDay = !older || dayLabel(item.created_at) !== dayLabel(older.created_at);
      // Divisor de no leídos: justo encima del primer mensaje no leído.
      const showUnreadDivider = unreadBadge > 0 && index === unreadBadge - 1;
      return (
        <View>
          {showUnreadDivider ? <UnreadDivider count={unreadBadge} /> : null}
          {showDay ? <DaySeparator dateISO={item.created_at} /> : null}
          <MessageBubble
            message={item}
            isGroup={isGroup}
            canModerate={canModerate}
            pinnedMessageId={pinnedMessageId}
            receipts={receipts}
            highlighted={highlightedMessageId === item.id}
            onReply={(m) => {
              setEditing(null);
              setReplyTo(m);
            }}
            onEdit={(m) => {
              setReplyTo(null);
              setEditing(m);
            }}
            onForward={setForwarding}
            onPin={(mid, expiresAt) => void handlePin(mid, expiresAt)}
            onPressReply={(mid) => void scrollToMessage(mid)}
            onPressSender={isGroup ? handleOpenProfile : undefined}
          />
        </View>
      );
    },
    [messages, isGroup, canModerate, pinnedMessageId, receipts, scrollToMessage, unreadBadge, highlightedMessageId, handlePin, handleOpenProfile]
  );

  const showFab = !atBottom;
  const unreadLeft = atBottom ? 0 : unreadBadge;


  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header: volver a la izquierda y, pegado a él, nombre + estado
          (alineados a la izquierda); avatar a la derecha. Nombre y avatar abren la info de la conversación. */}
      <View style={[styles.header, { paddingTop: insets.top + spacing(1) }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Volver"
          onPress={closeExpanded}
          hitSlop={8}
          style={({ pressed }) => [styles.headerCircle, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name="chevron-back" size={22} color={softUI.textPrimary} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ver información de la conversación"
          onPress={() => router.push(`/chat/${conversationId}/info`)}
          style={{ flex: 1, alignItems: 'flex-start', justifyContent: 'center', gap: 2 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%' }}>
            <Text numberOfLines={1} style={styles.headerTitle}>
              {title}
            </Text>
            {isMuted ? (
              <Ionicons name="notifications-off-outline" size={14} color={softUI.textSecondary} />
            ) : null}
          </View>
          {isGroup && conversation ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons
                name={conversation.is_public ? 'globe-outline' : 'lock-closed-outline'}
                size={11}
                color={softUI.textSecondary}
              />
              <Text numberOfLines={1} style={styles.headerSubtitle}>
                {conversation.is_public ? 'Público' : 'Privado'}
                {subtitle ? ` · ${subtitle}` : ''}
              </Text>
            </View>
          ) : subtitle ? (
            <Text numberOfLines={1} style={styles.headerSubtitle}>
              {subtitle}
            </Text>
          ) : null}
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ver información de la conversación"
          onPress={() => router.push(`/chat/${conversationId}/info`)}
          hitSlop={6}
        >
          <KeyAvatar
            name={title}
            avatarKey={isGroup ? conversation?.avatar_key : otherMember?.profile.avatar_key}
            size={40}
          />
        </Pressable>
      </View>

      {/* Banner de mensaje fijado — siempre arriba de la lista; el texto
          se desliza solo si no entra completo en una línea. */}
      {pinnedMessage ? (
        <Pressable
          onPress={() => void scrollToMessage(pinnedMessage.id)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: softUI.bgCard,
            borderRadius: 18,
            marginHorizontal: spacing(3),
            marginBottom: spacing(2),
            paddingHorizontal: spacing(4),
            paddingVertical: spacing(2.5),
            gap: spacing(3),
          }}
        >
          <Ionicons name="pin" size={16} color={softUI.textPrimary} />
          <View style={{ flex: 1, gap: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12, color: softUI.textPrimary }}>
                Mensaje fijado
              </Text>
              {conversation?.pinned_message_expires_at ? (
                <Text style={{ fontFamily: fonts.body, fontSize: 10.5, color: t.colors.textMuted }}>
                  · vence {formatDistanceToNowStrict(new Date(conversation.pinned_message_expires_at), { locale: es, addSuffix: true })}
                </Text>
              ) : null}
            </View>
            <PinnedBannerText
              text={pinnedMessage.deleted_at ? 'Mensaje eliminado' : (pinnedMessage.body ?? '📎 Adjunto')}
              color={t.colors.textMuted}
            />
          </View>
          {canModerate ? (
            <Pressable
              hitSlop={8}
              onPress={() => void handlePin(null)}
            >
              <Ionicons name="close" size={18} color={t.colors.textMuted} />
            </Pressable>
          ) : null}
        </Pressable>
      ) : null}

      {messagesQuery.error && messages.length === 0 ? (
        <ErrorBanner
          message="Sin conexión · no hay mensajes guardados para este chat."
          onRetry={() => void messagesQuery.refetch()}
        />
      ) : messagesQuery.error && messages.length > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2), backgroundColor: softUI.bgCard, borderRadius: 999, alignSelf: 'center', marginBottom: spacing(2), paddingHorizontal: spacing(4), paddingVertical: spacing(1.5) }}>
          <Ionicons name="cloud-offline-outline" size={13} color={softUI.textSecondary} />
          <Text style={{ fontFamily: fonts.body, fontSize: 12, color: softUI.textSecondary }}>
            Sin conexión · mostrando historial guardado
          </Text>
        </View>
      ) : null}

      <View style={{ flex: 1 }}>
        <View style={{ flex: 1 }}>
          <FlatList
            ref={listRef}
            inverted
            data={messages}
            keyExtractor={(m) => m.client_id ?? m.id}
            renderItem={renderItem}
            onScroll={handleScroll}
            scrollEventThrottle={100}
            onEndReached={() => {
              if (messagesQuery.hasNextPage && !messagesQuery.isFetchingNextPage) {
                void messagesQuery.fetchNextPage();
              }
            }}
            onEndReachedThreshold={0.4}
            onScrollToIndexFailed={({ index }) => {
              setTimeout(() => listRef.current?.scrollToIndex({ index, viewPosition: 0.5 }), 350);
            }}
            ListEmptyComponent={
              messagesQuery.isLoading ? null : (
                <ChatStart
                  title={title}
                  avatarKey={isGroup ? conversation?.avatar_key : otherMember?.profile.avatar_key}
                  isGroup={isGroup}
                  onSend={(text) => void sendTextMessage(conversationId, text)}
                />
              )
            }
            contentContainerStyle={{ paddingVertical: spacing(2), flexGrow: 1 }}
          />

          {/* FAB */}
          {showFab ? (
          <View
            style={{
              position: 'absolute',
              bottom: 16,
              right: 16,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ir al último mensaje"
              onPress={() => {
                listRef.current?.scrollToIndex({ index: 0, animated: true });
                markRead();
              }}
              style={({ pressed }) => ({
                backgroundColor: t.colors.primary,
                borderRadius: 999,
                paddingHorizontal: spacing(3),
                paddingVertical: spacing(1.5),
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing(1),
                opacity: pressed ? 0.85 : 1,
                shadowColor: softUI.bgMain,
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.5,
                shadowRadius: 8,
                elevation: 6,
              })}
            >
              <Ionicons name="chevron-down" size={16} color={softUI.bgMain} />
              {unreadLeft > 0 ? (
                <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: softUI.bgMain }}>
                  {unreadLeft > 99 ? '99+' : unreadLeft} nuevo{unreadLeft !== 1 ? 's' : ''}
                </Text>
              ) : null}
            </Pressable>
          </View>
          ) : null}
        </View>

        {typingNames.length > 0 ? <TypingIndicator names={typingNames} /> : null}

        {isGroup && myMembership === undefined && conversation?.requires_approval ? (
          <RequestAccessBar conversationId={conversationId} />
        ) : (
          <Composer
            conversationId={conversationId}
            isGroup={isGroup}
            isAdmin={isAdmin}
            members={mentionCandidates}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(null)}
            editing={editing}
            onCancelEdit={() => setEditing(null)}
            onTyping={notifyTyping}
          />
        )}
      </View>

      <KeyboardSpacer />

      <ForwardModal message={forwarding} onClose={() => setForwarding(null)} />
    </View>
  );
}

const STARTERS_DM = ['👋 ¡Hola!', '¿Cómo va?', '¿Charlamos un rato?'];
const STARTERS_GROUP = ['👋 ¡Hola a todos!', '¿Cómo andan?', 'Recién llego, ¡un gusto!'];

/**
 * Chat sin mensajes: la cara del chat y saludos rápidos que se mandan con un
 * toque. La lista es `inverted`, así que se da vuelta con scaleY.
 */
function ChatStart({
  title,
  avatarKey,
  isGroup,
  onSend,
}: {
  title: string;
  avatarKey: string | null | undefined;
  isGroup: boolean;
  onSend: (text: string) => void;
}) {
  const first = title.split(' ')[0];
  return (
    <View style={[styles.start, { transform: [{ scaleY: -1 }] }]}>
      <KeyAvatar name={title} avatarKey={avatarKey} size={88} />
      <Text style={styles.startTitle} numberOfLines={2}>
        {isGroup ? title : `Charlá con ${first}`}
      </Text>
      <Text style={styles.startText}>
        {isGroup ? 'Todavía no hay mensajes. Saludá al grupo:' : 'Todavía no se escribieron. Mandale un saludo:'}
      </Text>
      <View style={styles.startChips}>
        {(isGroup ? STARTERS_GROUP : STARTERS_DM).map((text) => (
          <Pressable
            key={text}
            accessibilityRole="button"
            accessibilityLabel={`Enviar: ${text}`}
            onPress={() => onSend(text)}
            style={({ pressed }) => [styles.startChip, pressed && { backgroundColor: softUI.bgCardHover }]}
          >
            <Text style={styles.startChipText}>{text}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  start: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing(8),
    gap: spacing(2),
  },
  startTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 20,
    color: softUI.textPrimary,
    textAlign: 'center',
    marginTop: spacing(3),
  },
  startText: {
    fontFamily: fonts.body,
    fontSize: 14.5,
    lineHeight: 20,
    color: softUI.textSecondary,
    textAlign: 'center',
  },
  startChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing(2),
    marginTop: spacing(4),
  },
  startChip: {
    height: 40,
    paddingHorizontal: spacing(4),
    borderRadius: 20,
    backgroundColor: softUI.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
    justifyContent: 'center',
  },
  startChipText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14.5,
    color: softUI.textPrimary,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(3),
    backgroundColor: softUI.bgMain,
  },
  headerCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: softUI.textPrimary,
    flexShrink: 1,
  },
  headerSubtitle: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: softUI.textSecondary,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 36,
  },
});
