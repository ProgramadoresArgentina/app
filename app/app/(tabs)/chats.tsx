import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NetInfo from '@react-native-community/netinfo';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { ChatsSplash } from '@/components/ChatsSplash';
import { PageHeader } from '@/components/PageHeader';
import { getOutbox } from '@/lib/db';
import { Body, Centered, ErrorBanner } from '@/components/ui';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { usePresence, useTypingListener } from '@/features/chat/presence';
import { useChats } from '@/features/chat/useChats';
import { formatChatTime } from '@/lib/chatTime';
import { useChatClock } from '@/lib/useChatClock';
import { initSendQueue, flushOutbox } from '@/lib/sendQueue';
import { registerForPushNotifications, setupNotificationHandlers } from '@/lib/push';
import { queryClient, queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { useMediaUrl } from '@/lib/media';
import { fonts, spacing, useTheme } from '@/theme';
import type { ChatListItem, Profile } from '@/lib/types';

const TYPE_PREVIEW: Record<string, string> = {
  image: '📷 Foto',
  video: '🎬 Video',
  audio: '🎙 Nota de voz',
  file: '📎 Archivo',
};

const MUTE_OPTIONS = [
  { label: '8 horas', ms: 8 * 60 * 60 * 1000 },
  { label: '1 semana', ms: 7 * 24 * 60 * 60 * 1000 },
  { label: 'Siempre', ms: 100 * 365 * 24 * 60 * 60 * 1000 },
] as const;

function chatTitle(item: ChatListItem): string {
  return item.conversation.type === 'dm'
    ? (item.other_member?.display_name ?? 'Usuario')
    : (item.conversation.title ?? 'Grupo');
}

function preview(item: ChatListItem, userId: string): string {
  const m = item.last_message;
  if (!m) return 'Sin mensajes todavía';
  if (m.deleted_at) return 'Mensaje eliminado';
  if (m.type === 'system') return m.body ?? 'Mensaje del sistema';
  const isOwn = m.sender_id === userId;
  const isDm = item.conversation.type === 'dm';
  const prefix = !isOwn && !isDm && m.sender_name ? `${m.sender_name}: ` : '';
  return prefix + (m.body ?? TYPE_PREVIEW[m.type] ?? 'Mensaje');
}

// ── Tick de estado del mensaje ─────────────────────────────────────

function MessageStatusIcon({
  item,
  userId,
}: {
  item: ChatListItem;
  userId: string;
}) {
  const t = useTheme();
  const m = item.last_message;
  if (!m || m.deleted_at || m.sender_id !== userId || m.type === 'system') return null;

  const outbox = getOutbox();
  const outboxItem = outbox.find((o) => o.client_id === m.id);
  if (outboxItem) {
    if (outboxItem.status === 'failed') {
      return <Ionicons name="alert-circle-outline" size={17} color={t.colors.danger ?? '#f55'} />;
    }
    return <Ionicons name="time-outline" size={17} color={t.colors.textMuted} />;
  }

  if (item.conversation.type === 'dm' && item.other_member_last_read_at) {
    const isRead = new Date(item.other_member_last_read_at) >= new Date(m.created_at);
    if (isRead) {
      return <Ionicons name="checkmark-done" size={17} color="#53bdeb" />;
    }
  }
  return <Ionicons name="checkmark" size={17} color={t.colors.textMuted} />;
}

// ── Drawer de nuevo chat ───────────────────────────────────────────

type Candidate = Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_key'> & { bio?: string | null };

const SHEET_PAGE_SIZE = 30;

function NewChatSheet({
  visible,
  onClose,
  isAdmin,
}: {
  visible: boolean;
  onClose: () => void;
  isAdmin: boolean;
}) {
  const t = useTheme();
  const router = useRouter();
  const userId = useSession((s) => s.session?.user.id);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Candidate[]>([]);
  const [searching, setSearching] = useState(false);

  // Lista paginada de todos los usuarios
  const [allUsers, setAllUsers] = useState<Candidate[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loadingAll, setLoadingAll] = useState(false);
  const fetchingPageRef = useRef<number | null>(null);

  // Reset al cerrar
  useEffect(() => {
    if (!visible) {
      setQuery('');
      setResults([]);
      setAllUsers([]);
      setPage(0);
      setHasMore(true);
    }
  }, [visible]);

  // Carga paginada de usuarios al abrir o cambiar de página
  useEffect(() => {
    if (!visible || !userId) return;
    if (fetchingPageRef.current === page) return;
    fetchingPageRef.current = page;
    setLoadingAll(true);
    supabase
      .from('profiles')
      .select('id,username,display_name,avatar_key,bio')
      .neq('id', userId)
      .order('display_name')
      .range(page * SHEET_PAGE_SIZE, (page + 1) * SHEET_PAGE_SIZE - 1)
      .then(({ data, error }) => {
        fetchingPageRef.current = null;
        setLoadingAll(false);
        if (error || !data) return;
        const items = data as Candidate[];
        setAllUsers((prev) => (page === 0 ? items : [...prev, ...items]));
        setHasMore(items.length === SHEET_PAGE_SIZE);
      });
  }, [visible, userId, page]);

  // Búsqueda con debounce
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const handle = setTimeout(async () => {
      setSearching(true);
      const { data } = await supabase
        .from('profiles')
        .select('id,username,display_name,avatar_key,bio')
        .or(`username.ilike.%${q}%,display_name.ilike.%${q}%`)
        .neq('id', userId ?? '')
        .limit(30);
      setSearching(false);
      setResults((data as Candidate[]) ?? []);
    }, 300);
    return () => clearTimeout(handle);
  }, [query, userId]);

  const handlePickUser = async (candidate: Candidate) => {
    const { data, error } = await supabase.rpc('create_dm', {
      p_other_user: candidate.id,
    });
    if (error || !data) {
      Alert.alert('Error', error?.message ?? 'No pudimos iniciar la conversación.');
      return;
    }
    void queryClient.invalidateQueries({ queryKey: queryKeys.chats });
    onClose();
    router.push(`/chat/${data as string}`);
  };

  const showResults = query.trim().length >= 2;
  const displayList = showResults ? results : allUsers;

  return (
    <Modal
      transparent
      animationType="slide"
      visible={visible}
      onRequestClose={onClose}
    >
      <View style={{ flex: 1 }}>
        <Pressable
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }}
          onPress={onClose}
        />
        <View
          style={{
            backgroundColor: t.colors.surface,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            minHeight: '80%',
            maxHeight: '92%',
          }}
        >
          {/* Handle */}
          <View style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 4 }}>
            <View
              style={{
                width: 36,
                height: 4,
                borderRadius: 2,
                backgroundColor: t.colors.border,
              }}
            />
          </View>

          {/* Header */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: spacing(4),
              paddingBottom: spacing(3),
            }}
          >
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Body style={{ fontFamily: fonts.display, fontSize: 17, color: t.colors.text }}>
                Nuevo chat
              </Body>
            </View>
            <Pressable
              onPress={onClose}
              style={{
                position: 'absolute',
                right: spacing(4),
                width: 30,
                height: 30,
                borderRadius: 15,
                backgroundColor: t.colors.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="close" size={18} color={t.colors.textMuted} />
            </Pressable>
          </View>

          {/* Search */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: t.colors.background,
              borderRadius: 10,
              marginHorizontal: spacing(4),
              marginBottom: spacing(3),
              paddingHorizontal: spacing(3),
              paddingVertical: spacing(1.5),
            }}
          >
            <Ionicons name="search" size={16} color={t.colors.textMuted} />
            <TextInput
              placeholder="Buscá por nombre o @usuario…"
              placeholderTextColor={t.colors.textMuted}
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              style={{
                flex: 1,
                marginLeft: spacing(2),
                fontSize: 15,
                color: t.colors.text,
                fontFamily: fonts.body,
                paddingVertical: 4,
              }}
            />
            {query.length > 0 ? (
              <Pressable onPress={() => setQuery('')}>
                <Ionicons name="close-circle" size={16} color={t.colors.textMuted} />
              </Pressable>
            ) : null}
          </View>

          {/* Action buttons (not in search mode) */}
          {!showResults ? (
            <Pressable
              onPress={() => {
                onClose();
                router.push('/new-group');
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing(3),
                paddingHorizontal: spacing(4),
                paddingVertical: spacing(2.5),
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <View
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 23,
                  backgroundColor: t.colors.primary + '22',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="people" size={22} color={t.colors.primary} />
              </View>
              <Body style={{ fontFamily: fonts.bodyMedium, fontSize: 15 }}>Crear Grupo</Body>
            </Pressable>
          ) : null}

          {/* User list */}
          <FlatList
            data={displayList}
            keyExtractor={(p) => p.id}
            keyboardShouldPersistTaps="handled"
            style={{ flex: 1 }}
            onEndReachedThreshold={0.3}
            onEndReached={() => {
              if (!showResults && hasMore && !loadingAll) setPage((p) => p + 1);
            }}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => void handlePickUser(item)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing(3),
                  paddingHorizontal: spacing(4),
                  paddingVertical: spacing(2.5),
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <KeyAvatar
                  name={item.display_name}
                  avatarKey={item.avatar_key}
                  size={46}
                />
                <View style={{ flex: 1 }}>
                  <Body style={{ fontFamily: fonts.bodyMedium }}>{item.display_name}</Body>
                  <Body muted style={{ fontSize: 13 }} numberOfLines={1}>
                    {(item as { bio?: string | null }).bio ?? ''}
                  </Body>
                </View>
              </Pressable>
            )}
            ListFooterComponent={
              loadingAll && !showResults ? (
                <ActivityIndicator style={{ paddingVertical: spacing(3) }} />
              ) : null
            }
            ListEmptyComponent={
              loadingAll ? null : (
                <View style={{ padding: spacing(6), alignItems: 'center' }}>
                  <Body muted style={{ textAlign: 'center' }}>
                    {showResults
                      ? searching ? 'Buscando…' : 'No encontramos a nadie con ese nombre.'
                      : 'No hay usuarios disponibles.'}
                  </Body>
                </View>
              )
            }
            contentContainerStyle={{ paddingBottom: 40 }}
          />
        </View>
      </View>
    </Modal>
  );
}

// ── Acciones sobre un chat (long-press) ───────────────────────────

function ActionItem({
  icon,
  label,
  onPress,
  disabled,
  destructive,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const t = useTheme();
  const color = destructive ? t.colors.danger : t.colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing(3),
        paddingHorizontal: spacing(4),
        paddingVertical: spacing(3.5),
        opacity: disabled ? 0.5 : pressed ? 0.65 : 1,
      })}
    >
      <Ionicons name={icon} size={22} color={color} />
      <Body style={{ color, fontSize: 16 }}>{label}</Body>
    </Pressable>
  );
}

function ChatActionSheet({
  item,
  userId,
  isAdmin,
  onClose,
}: {
  item: ChatListItem;
  userId: string;
  isAdmin: boolean;
  onClose: () => void;
}) {
  const t = useTheme();
  const [mutePicker, setMutePicker] = useState(false);
  const [pinPicker, setPinPicker] = useState(false);
  const [busy, setBusy] = useState(false);

  const isMuted =
    !!item.membership.muted_until && new Date(item.membership.muted_until) > new Date();
  const hasUnread = item.membership.unread_count > 0;
  const isGroup = ['group', 'channel', 'topic_space'].includes(item.conversation.type);
  const isPinned =
    !!item.conversation.pinned_until &&
    new Date(item.conversation.pinned_until).getTime() > Date.now();
  const title = chatTitle(item);
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: queryKeys.chats });

  async function handlePin(ms: number) {
    setBusy(true);
    const until = new Date(Date.now() + ms).toISOString();
    await supabase
      .from('conversations')
      .update({ pinned_until: until })
      .eq('id', item.conversation.id);
    invalidate();
    setBusy(false);
    onClose();
  }

  async function handleUnpin() {
    setBusy(true);
    await supabase
      .from('conversations')
      .update({ pinned_until: null })
      .eq('id', item.conversation.id);
    invalidate();
    setBusy(false);
    onClose();
  }

  async function handleMute(ms: number) {
    setBusy(true);
    const until = new Date(Date.now() + ms).toISOString();
    await supabase
      .from('conversation_members')
      .update({ muted_until: until })
      .match({ conversation_id: item.conversation.id, user_id: userId });
    invalidate();
    setBusy(false);
    onClose();
  }

  async function handleUnmute() {
    setBusy(true);
    await supabase
      .from('conversation_members')
      .update({ muted_until: null })
      .match({ conversation_id: item.conversation.id, user_id: userId });
    invalidate();
    setBusy(false);
    onClose();
  }

  async function handleMarkRead() {
    setBusy(true);
    await supabase.rpc('mark_read', { p_conversation_id: item.conversation.id });
    invalidate();
    setBusy(false);
    onClose();
  }

  async function handleMarkUnread() {
    setBusy(true);
    await supabase
      .from('conversation_members')
      .update({ unread_count: 1 })
      .match({ conversation_id: item.conversation.id, user_id: userId });
    invalidate();
    setBusy(false);
    onClose();
  }

  function handleLeaveGroup() {
    onClose();
    Alert.alert(
      'Salir del grupo',
      `¿Querés salir de "${title}"?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Salir',
          style: 'destructive',
          onPress: async () => {
            await supabase
              .from('conversation_members')
              .delete()
              .match({ conversation_id: item.conversation.id, user_id: userId });
            invalidate();
          },
        },
      ]
    );
  }

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={{ flex: 1 }}>
        <Pressable
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }}
          onPress={onClose}
        />
        <View
          style={{
            backgroundColor: t.colors.surface,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            paddingBottom: 40,
          }}
        >
          <View style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 6 }}>
            <View
              style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: t.colors.border }}
            />
          </View>
          <Body
            style={{
              fontFamily: fonts.bodyMedium,
              fontSize: 15,
              color: t.colors.textMuted,
              paddingHorizontal: spacing(4),
              paddingBottom: spacing(2),
            }}
          >
            {title}
          </Body>
          <View style={{ height: 1, backgroundColor: t.colors.border, marginBottom: spacing(1) }} />

          {mutePicker ? (
            <>
              {MUTE_OPTIONS.map((opt) => (
                <ActionItem
                  key={opt.label}
                  icon="time-outline"
                  label={opt.label}
                  onPress={() => void handleMute(opt.ms)}
                  disabled={busy}
                />
              ))}
            </>
          ) : pinPicker ? (
            <>
              {[
                { label: '24 horas', ms: 24 * 60 * 60 * 1000 },
                { label: '7 días', ms: 7 * 24 * 60 * 60 * 1000 },
                { label: '1 mes', ms: 30 * 24 * 60 * 60 * 1000 },
              ].map((opt) => (
                <ActionItem
                  key={opt.label}
                  icon="time-outline"
                  label={opt.label}
                  onPress={() => void handlePin(opt.ms)}
                  disabled={busy}
                />
              ))}
            </>
          ) : (
            <>
              {isMuted ? (
                <ActionItem
                  icon="notifications-outline"
                  label="Desactivar silencio"
                  onPress={() => void handleUnmute()}
                  disabled={busy}
                />
              ) : (
                <ActionItem
                  icon="notifications-off-outline"
                  label="Silenciar"
                  onPress={() => setMutePicker(true)}
                />
              )}

              {hasUnread ? (
                <ActionItem
                  icon="checkmark-done-outline"
                  label="Marcar como leído"
                  onPress={() => void handleMarkRead()}
                  disabled={busy}
                />
              ) : !isGroup ? (
                <ActionItem
                  icon="ellipse-outline"
                  label="Marcar como no leído"
                  onPress={() => void handleMarkUnread()}
                  disabled={busy}
                />
              ) : null}

              {isAdmin && (
                <ActionItem
                  icon={isPinned ? 'pin' : 'pin-outline'}
                  label={isPinned ? 'Quitar fijado' : 'Fijar para todos'}
                  onPress={() => (isPinned ? void handleUnpin() : setPinPicker(true))}
                  disabled={busy}
                />
              )}

              {isGroup && !item.conversation.is_mandatory ? (
                <>
                  <View
                    style={{
                      height: 1,
                      backgroundColor: t.colors.border,
                      marginVertical: spacing(1),
                    }}
                  />
                  <ActionItem
                    icon="exit-outline"
                    label="Salir del grupo"
                    onPress={handleLeaveGroup}
                    disabled={busy}
                    destructive
                  />
                </>
              ) : null}
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

// ── Fila de chat ───────────────────────────────────────────────────

function ChatRow({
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
  const isGroup = ['group', 'channel', 'topic_space'].includes(item.conversation.type);
  const title = chatTitle(item);
  const avatarKey = isDm ? item.other_member?.avatar_key : item.conversation.avatar_key;
  const { url: groupImageUrl } = useMediaUrl(isGroup ? avatarKey : null);
  const isMuted =
    !!item.membership.muted_until && new Date(item.membership.muted_until) > new Date();
  const isPinned =
    !!item.conversation.pinned_until &&
    new Date(item.conversation.pinned_until).getTime() > Date.now();
  const selectable = selectMode && isDm;
  void tick;

  // Outbox: check pending/failed messages for this conversation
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
    if (isMuted) {
      await supabase
        .from('conversation_members')
        .update({ muted_until: null })
        .match({ conversation_id: item.conversation.id, user_id: userId });
    } else {
      const until = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
      await supabase
        .from('conversation_members')
        .update({ muted_until: until })
        .match({ conversation_id: item.conversation.id, user_id: userId });
    }
    onRefresh();
  };

  const handleSwipeLeaveOrDelete = () => {
    swipeableRef.current?.close();
    if (isGroup) {
      Alert.alert('Salir del grupo', `¿Querés salir de "${title}"?`, [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Salir',
          style: 'destructive',
          onPress: async () => {
            await supabase
              .from('conversation_members')
              .delete()
              .match({ conversation_id: item.conversation.id, user_id: userId });
            onRefresh();
          },
        },
      ]);
    } else {
      Alert.alert('Eliminar chat', '¿Eliminar esta conversación?', [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            await supabase
              .from('conversation_members')
              .delete()
              .match({ conversation_id: item.conversation.id, user_id: userId });
            onRefresh();
          },
        },
      ]);
    }
  };

  const renderRightActions = () => (
    <View style={{ flexDirection: 'row' }}>
      <Pressable
        onPress={() => void toggleMute()}
        style={{
          width: 72,
          backgroundColor: '#3B4A5A',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
        }}
      >
        <Ionicons
          name={isMuted ? 'notifications-outline' : 'notifications-off-outline'}
          size={22}
          color="#fff"
        />
        <Text style={{ fontFamily: fonts.body, fontSize: 11, color: '#fff' }}>
          {isMuted ? 'Activar' : 'Silenciar'}
        </Text>
      </Pressable>
      <Pressable
        onPress={handleSwipeLeaveOrDelete}
        style={{
          width: 72,
          backgroundColor: t.colors.danger,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
        }}
      >
        <Ionicons
          name={isGroup ? 'exit-outline' : 'trash-outline'}
          size={22}
          color="#fff"
        />
        <Text style={{ fontFamily: fonts.body, fontSize: 11, color: '#fff' }}>
          {isGroup ? 'Salir' : 'Eliminar'}
        </Text>
      </Pressable>
    </View>
  );

  return (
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
        {({ pressed }) => isGroup ? (
          /* ── Card de grupo — imagen full-width ── */
          <View style={{ opacity: pressed ? 0.85 : 1 }}>
            <View style={{
              marginHorizontal: spacing(4),
              marginVertical: spacing(1),
              borderRadius: 14,
              overflow: 'hidden',
              height: 110,
              backgroundColor: t.colors.surface,
            }}>
              {groupImageUrl ? (
                <Image source={{ uri: groupImageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="center" />
              ) : (
                <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: t.colors.surfaceHigh }]}>
                  <Text style={{ fontFamily: fonts.display, fontSize: 32, color: t.colors.textMuted }}>
                    {title.slice(0, 2).toUpperCase()}
                  </Text>
                </View>
              )}
              <LinearGradient
                colors={['transparent', 'rgba(0,0,0,0.72)']}
                style={StyleSheet.absoluteFill}
              />
              {/* Info en la parte de abajo */}
              <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: spacing(3), flexDirection: 'row', alignItems: 'flex-end' }}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(1), marginBottom: 2 }}>
                    {isPinned ? <Ionicons name="pin" size={11} color="rgba(255,255,255,0.7)" /> : null}
                    <Text numberOfLines={1} style={{ fontFamily: fonts.bodyMedium, fontSize: 15, color: '#fff', flex: 1 }}>{title}</Text>
                    {isMuted ? <Ionicons name="notifications-off-outline" size={13} color="rgba(255,255,255,0.6)" /> : null}
                    <Text style={{ fontFamily: fonts.body, fontSize: 11, color: 'rgba(255,255,255,0.6)' }}>{when}</Text>
                  </View>
                  <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 13, color: 'rgba(255,255,255,0.65)' }}>
                    {typingNames.length > 0
                      ? `${typingNames[0]} está escribiendo…`
                      : (outboxPreview ?? preview(item, userId)) || 'Mensaje'}
                  </Text>
                </View>
                {/* Badges */}
                <View style={{ flexDirection: 'row', gap: spacing(1), marginLeft: spacing(2) }}>
                  {item.membership.mentioned && !isMuted ? (
                    <View style={{ backgroundColor: '#2196F3', borderRadius: 999, minWidth: 20, height: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}>
                      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 11, color: '#fff' }}>@</Text>
                    </View>
                  ) : null}
                  {item.membership.unread_count > 0 ? (
                    <View style={{ backgroundColor: isMuted ? 'rgba(255,255,255,0.3)' : t.colors.action, borderRadius: 999, minWidth: 20, height: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}>
                      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 11, color: '#fff' }}>
                        {item.membership.unread_count > 99 ? '99+' : item.membership.unread_count}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </View>
          </View>
        ) : (
          /* ── Fila de DM — layout compacto ── */
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing(3),
            paddingHorizontal: spacing(4),
            paddingVertical: spacing(3),
            backgroundColor: pressed ? t.colors.surface : t.colors.background,
          }}>
            {selectable ? (
              <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={selected ? t.colors.primary : t.colors.textMuted} />
            ) : null}
            <View>
              <KeyAvatar name={title} avatarKey={avatarKey} size={52} />
              {online && item.other_member?.show_presence ? (
                <View accessibilityLabel="En línea" style={{ position: 'absolute', right: 0, bottom: 0, width: 13, height: 13, borderRadius: 7, backgroundColor: t.colors.success, borderWidth: 2, borderColor: t.colors.background }} />
              ) : null}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(1) }}>
                {isPinned ? <Ionicons name="pin" size={13} color={t.colors.textMuted} style={{ marginRight: 2 }} /> : null}
                <Body numberOfLines={1} style={{ fontFamily: fonts.bodyMedium, fontSize: 16, flex: 1 }}>{title}</Body>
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
                  <Body numberOfLines={1} style={{ flex: 1, fontSize: 14, fontStyle: 'italic', color: t.colors.primary }}>
                    {typingNames.length === 1 ? `${typingNames[0]} está escribiendo…` : typingNames.length === 2 ? `${typingNames[0]} y ${typingNames[1]} están escribiendo…` : 'Varios están escribiendo…'}
                  </Body>
                ) : (
                  <Body muted numberOfLines={1} style={{ flex: 1, fontSize: 14, fontStyle: (item.last_message?.deleted_at || item.last_message?.type === 'system') ? 'italic' : 'normal', ...(outboxStatus === 'failed' ? { color: t.colors.danger } : {}) }}>
                    {(outboxPreview ?? preview(item, userId)) || 'Mensaje'}
                  </Body>
                )}
                {item.membership.mentioned && !isMuted ? (
                  <View style={{ backgroundColor: '#2196F3', borderRadius: 999, minWidth: 22, height: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, marginRight: item.membership.unread_count > 0 ? 4 : 0 }}>
                    <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12, color: '#fff' }}>@</Text>
                  </View>
                ) : null}
                {item.membership.unread_count > 0 ? (
                  <View style={{ backgroundColor: isMuted ? t.colors.textMuted : '#4CAF50', borderRadius: 999, minWidth: 22, height: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                    <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12, color: '#fff' }}>
                      {item.membership.unread_count > 99 ? '99+' : item.membership.unread_count}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>
        )}
      </Pressable>
    </ReanimatedSwipeable>
  );
}

// ── Pantalla principal ─────────────────────────────────────────────

export default function Chats() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const userId = useSession((s) => s.session?.user.id);
  const isAdmin = useSession((s) => s.profile?.is_global_admin ?? false);
  const { data, isLoading, error, refetch } = useChats();
  // Splash se cierra cuando llega la primera respuesta (con o sin items)
  const [splashVisible, setSplashVisible] = useState(true);
  useEffect(() => {
    if (!isLoading) setSplashVisible(false);
  }, [isLoading]);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [actionItem, setActionItem] = useState<ChatListItem | null>(null);
  const [isOffline, setIsOffline] = useState(false);

  // Select mode
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Menus / drawers
  const [menuVisible, setMenuVisible] = useState(false);
  const [newChatVisible, setNewChatVisible] = useState(false);

  // Filtro y búsqueda inline
  const [chatSearch, setChatSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread' | 'groups'>('all');

  const listRef = useRef<FlatList>(null);
  const didScrollRef = useRef(false);

  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      setIsOffline(!(state.isConnected ?? true));
    });
    return unsub;
  }, []);

  const tick = useChatClock();
  const online = usePresence('global');

  useEffect(() => {
    initSendQueue();
    void flushOutbox();
    void registerForPushNotifications();
    return setupNotificationHandlers(router);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Conteos para las badges
  const unreadTotal = useMemo(
    () => (data ?? []).reduce((s, i) => s + (i.membership.unread_count ?? 0), 0),
    [data]
  );
  const groupTotal = useMemo(
    () =>
      (data ?? []).filter((i) =>
        ['group', 'channel', 'topic_space'].includes(i.conversation.type)
      ).length,
    [data]
  );

  // Lista filtrada
  const filteredData = useMemo(() => {
    let items = data ?? [];
    const q = chatSearch.trim().toLowerCase();
    if (q) items = items.filter((i) => chatTitle(i).toLowerCase().includes(q));
    if (filter === 'unread') items = items.filter((i) => i.membership.unread_count > 0);
    if (filter === 'groups')
      items = items.filter((i) =>
        ['group', 'channel', 'topic_space'].includes(i.conversation.type)
      );
    return items;
  }, [data, chatSearch, filter]);

  // Contactos frecuentes para el drawer de nuevo chat
  const frequentContacts = useMemo<Candidate[]>(
    () =>
      (data ?? [])
        .filter((i) => i.conversation.type === 'dm' && i.other_member)
        .slice(0, 6)
        .map((i) => i.other_member as Candidate),
    [data]
  );

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds(new Set());
  }

  async function handleMarkAllRead() {
    await Promise.all(
      (data ?? [])
        .filter((i) => i.membership.unread_count > 0)
        .map((i) => supabase.rpc('mark_read', { p_conversation_id: i.conversation.id }))
    );
    void queryClient.invalidateQueries({ queryKey: queryKeys.chats });
  }

  function handleDelete() {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    Alert.alert(
      'Eliminar conversaciones',
      `¿Querés eliminar ${count} conversación${count > 1 ? 'es' : ''}? Esta acción no se puede deshacer.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            if (!userId) return;
            await Promise.all(
              Array.from(selectedIds).map((id) =>
                supabase
                  .from('conversation_members')
                  .delete()
                  .match({ conversation_id: id, user_id: userId })
              )
            );
            void queryClient.invalidateQueries({ queryKey: queryKeys.chats });
            exitSelectMode();
          },
        },
      ]
    );
  }

  // Header colapsable del FlatList: búsqueda + filtros (oculto en reposo, aparece al bajar)
  const listHeader = !selectMode ? (
    <View
      onLayout={(e) => {
        if (!didScrollRef.current) {
          didScrollRef.current = true;
          listRef.current?.scrollToOffset({ offset: e.nativeEvent.layout.height, animated: false });
        }
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: t.colors.surface,
          borderRadius: 10,
          marginHorizontal: spacing(4),
          marginTop: spacing(2),
          marginBottom: spacing(2),
          paddingHorizontal: spacing(3),
          paddingVertical: spacing(1.5),
        }}
      >
        <Ionicons name="search" size={17} color={t.colors.textMuted} />
        <TextInput
          placeholder="Buscar"
          placeholderTextColor={t.colors.textMuted}
          value={chatSearch}
          onChangeText={setChatSearch}
          style={{ flex: 1, marginLeft: spacing(2), fontSize: 14, color: t.colors.text, fontFamily: fonts.body, paddingVertical: 2 }}
        />
        {chatSearch.length > 0 ? (
          <Pressable onPress={() => setChatSearch('')}>
            <Ionicons name="close-circle" size={17} color={t.colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {chatSearch.length === 0 ? (
        <View style={{
          flexDirection: 'row',
          marginHorizontal: spacing(4),
          marginBottom: spacing(2),
          backgroundColor: '#12101a',
          borderRadius: 14,
          padding: 4,
        }}>
          {(
            [
              { key: 'all', label: 'Todos' },
              { key: 'unread', label: unreadTotal > 0 ? `No leídos  ${unreadTotal}` : 'No leídos' },
              { key: 'groups', label: groupTotal > 0 ? `Grupos  ${groupTotal}` : 'Grupos' },
            ] as { key: typeof filter; label: string }[]
          ).map((badge) => {
            const active = filter === badge.key;
            return (
              <Pressable
                key={badge.key}
                onPress={() => setFilter(badge.key)}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingVertical: spacing(2),
                  borderRadius: 11,
                  backgroundColor: active ? t.colors.surface : 'transparent',
                  borderWidth: active ? 1 : 0,
                  borderColor: t.colors.border,
                }}
              >
                <Text style={{
                  fontFamily: fonts.display,
                  fontSize: 13,
                  letterSpacing: -0.2,
                  color: active ? t.colors.text : 'rgba(255,255,255,0.45)',
                }}>
                  {badge.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  ) : null;

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ flex: 1, backgroundColor: t.colors.background }}>

        <PageHeader
          title="Chats"
          rightActions={
            selectMode ? (
              <Pressable onPress={exitSelectMode} hitSlop={8}>
                <Body style={{ fontFamily: fonts.bodyMedium, fontSize: 16, color: '#fff' }}>Ok</Body>
              </Pressable>
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Nuevo chat"
                  onPress={() => setNewChatVisible(true)}
                  hitSlop={8}
                >
                  <View style={{
                    width: 32, height: 32, borderRadius: 16,
                    alignItems: 'center', justifyContent: 'center',
                    backgroundColor: '#25D366',
                  }}>
                    <Ionicons name="add" size={22} color="#fff" />
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Más opciones"
                  onPress={() => setMenuVisible(true)}
                  hitSlop={8}
                >
                  <Ionicons name="ellipsis-vertical" size={22} color="#fff" />
                </Pressable>
              </>
            )
          }
        />

        {/* Error / Offline */}
        {isOffline ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing(2),
              backgroundColor: '#1a1a1a',
              paddingHorizontal: spacing(4),
              paddingVertical: spacing(2),
            }}
          >
            <Ionicons name="cloud-offline-outline" size={14} color="#888" />
            <Text style={{ fontFamily: fonts.body, fontSize: 13, color: '#888' }}>
              Sin conexión · mostrando historial guardado
            </Text>
          </View>
        ) : error && !data?.length ? (
          <ErrorBanner message="No pudimos cargar tus chats." onRetry={() => void refetch()} />
        ) : null}

        {/* Lista de chats */}
        <FlatList
          ref={listRef}
          data={filteredData}
          keyExtractor={(item) => item.conversation.id}
          renderItem={({ item }) => (
            <ChatRow
              item={item}
              online={!!item.other_member && online.has(item.other_member.id)}
              tick={tick}
              userId={userId ?? ''}
              onLongPress={() => !selectMode && setActionItem(item)}
              selectMode={selectMode}
              selected={selectedIds.has(item.conversation.id)}
              onToggleSelect={() => toggleSelect(item.conversation.id)}
              onRefresh={() => void queryClient.invalidateQueries({ queryKey: queryKeys.chats })}
            />
          )}
          ListHeaderComponent={listHeader}
          refreshing={false}
          ListEmptyComponent={
            isLoading ? null : (
              <Centered>
                <Text style={{ fontSize: 40 }}>🧉</Text>
                <Body muted style={{ textAlign: 'center' }}>
                  {chatSearch || filter !== 'all'
                    ? 'Sin resultados.'
                    : 'Todavía no tenés conversaciones.\nBuscá gente en la comunidad o unite a un espacio.'}
                </Body>
              </Centered>
            )
          }
          contentContainerStyle={{ flexGrow: 1, paddingBottom: selectMode ? (72 + insets.bottom) : (insets.bottom + 8) }}
          // Optimización: renderizar solo los ítems visibles inicialmente.
          // Los avatares/imágenes de grupos se cargan solo cuando el ChatRow
          // entra al viewport (useMediaUrl se llama dentro de ChatRow).
          // Los datos de todos los chats se mantienen en memoria (filteredData).
          initialNumToRender={12}
          maxToRenderPerBatch={8}
          windowSize={5}
          updateCellsBatchingPeriod={50}
        />

        {/* Footer flotante de selección */}
        {selectMode ? (
          <View
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              backgroundColor: t.colors.surface,
              borderTopWidth: 1,
              borderTopColor: t.colors.border,
              paddingHorizontal: spacing(5),
              paddingTop: spacing(3),
              paddingBottom: insets.bottom + spacing(3),
              flexDirection: 'row',
              justifyContent: 'flex-end',
            }}
          >
            <Pressable
              onPress={handleDelete}
              disabled={selectedIds.size === 0}
              style={{ opacity: selectedIds.size === 0 ? 0.35 : 1 }}
            >
              <Body
                style={{
                  fontFamily: fonts.bodyMedium,
                  fontSize: 16,
                  color: t.colors.danger,
                }}
              >
                Eliminar
              </Body>
            </Pressable>
          </View>
        ) : null}

        {/* Splash de carga — se superpone sobre todo hasta que lleguen los chats */}
        <ChatsSplash visible={splashVisible} />
      </View>

      {/* Dropdown de tres puntos */}
      {menuVisible ? (
        <Modal
          transparent
          animationType="none"
          visible
          onRequestClose={() => setMenuVisible(false)}
        >
          <Pressable style={{ flex: 1 }} onPress={() => setMenuVisible(false)}>
            <View
              style={{
                position: 'absolute',
                top: insets.top + spacing(9),
                right: spacing(2),
                backgroundColor: t.colors.surface,
                borderRadius: 10,
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.18,
                shadowRadius: 10,
                elevation: 10,
                minWidth: 210,
                overflow: 'hidden',
              }}
            >
              <Pressable
                onPress={() => {
                  setMenuVisible(false);
                  setSelectMode(true);
                }}
                style={({ pressed }) => ({
                  paddingHorizontal: spacing(4),
                  paddingVertical: spacing(3.5),
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Body style={{ fontSize: 15 }}>Seleccionar chats</Body>
              </Pressable>
              <View style={{ height: 1, backgroundColor: t.colors.border }} />
              <Pressable
                onPress={() => {
                  setMenuVisible(false);
                  void handleMarkAllRead();
                }}
                style={({ pressed }) => ({
                  paddingHorizontal: spacing(4),
                  paddingVertical: spacing(3.5),
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Body style={{ fontSize: 15 }}>Leer todo</Body>
              </Pressable>
            </View>
          </Pressable>
        </Modal>
      ) : null}

      {/* Action sheet (long press) */}
      {actionItem && userId ? (
        <ChatActionSheet
          item={actionItem}
          userId={userId}
          isAdmin={isAdmin}
          onClose={() => setActionItem(null)}
        />
      ) : null}

      {/* Drawer de nuevo chat */}
      <NewChatSheet
        visible={newChatVisible}
        onClose={() => setNewChatVisible(false)}
        isAdmin={isAdmin}
      />
    </>
  );
}
