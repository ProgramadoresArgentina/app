/**
 * Pantalla de Chats: lista de conversaciones con búsqueda, filtros,
 * modo selección y acciones. La UI vive en componentes compartidos
 * (src/components) y del feature (src/features/chat/components).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NetInfo from '@react-native-community/netinfo';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { ChatsSplash } from '@/components/ChatsSplash';
import { HeaderActionButton, PageHeader } from '@/components/PageHeader';
import { Body, Centered, ErrorBanner, InfoBanner } from '@/components/ui';
import { SearchBar } from '@/components/SearchBar';
import { SegmentedControl } from '@/components/SegmentedControl';
import { DropdownMenu } from '@/components/DropdownMenu';
import { ChatRow } from '@/features/chat/components/ChatRow';
import { NewChatSheet } from '@/features/chat/components/NewChatSheet';
import { ChatActionSheet } from '@/features/chat/components/ChatActionSheet';
import { chatTitle, isGroupChat } from '@/features/chat/chatList';
import { usePresence } from '@/features/chat/presence';
import { useChats } from '@/features/chat/useChats';
import { useChatClock } from '@/lib/useChatClock';
import { initSendQueue, flushOutbox } from '@/lib/sendQueue';
import { registerForPushNotifications, setupNotificationHandlers } from '@/lib/push';
import { useNotifications } from '@/features/notifications/hooks';
import { queryClient, queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { fonts, spacing, useTheme } from '@/theme';
import type { ChatListItem } from '@/lib/types';

type ChatFilter = 'all' | 'unread' | 'groups';

export default function Chats() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const userId = useSession((s) => s.session?.user.id);
  const isAdmin = useSession((s) => s.profile?.is_global_admin ?? false);
  const { data, isLoading, error, refetch } = useChats();
  const notifications = useNotifications();
  const unreadNotifications = (notifications.data ?? []).filter((n) => !n.read_at).length;

  // Splash se cierra cuando llega la primera respuesta (con o sin items)
  const [splashVisible, setSplashVisible] = useState(true);
  useEffect(() => {
    if (!isLoading) setSplashVisible(false);
  }, [isLoading]);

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
  const [filter, setFilter] = useState<ChatFilter>('all');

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

  // Conteos para los filtros
  const unreadTotal = useMemo(
    () => (data ?? []).reduce((s, i) => s + (i.membership.unread_count ?? 0), 0),
    [data]
  );
  const groupTotal = useMemo(
    () => (data ?? []).filter(isGroupChat).length,
    [data]
  );

  // Lista filtrada
  const filteredData = useMemo(() => {
    let items = data ?? [];
    const q = chatSearch.trim().toLowerCase();
    if (q) items = items.filter((i) => chatTitle(i).toLowerCase().includes(q));
    if (filter === 'unread') items = items.filter((i) => i.membership.unread_count > 0);
    if (filter === 'groups') items = items.filter(isGroupChat);
    return items;
  }, [data, chatSearch, filter]);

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
      <SearchBar
        value={chatSearch}
        onChangeText={setChatSearch}
        style={{ marginHorizontal: spacing(4), marginTop: spacing(4), marginBottom: spacing(2) }}
      />
      {chatSearch.length === 0 ? (
        <SegmentedControl<ChatFilter>
          value={filter}
          onChange={setFilter}
          style={{ marginHorizontal: spacing(4), marginBottom: spacing(2) }}
          options={[
            { key: 'all', label: 'Todos' },
            { key: 'unread', label: unreadTotal > 0 ? `No leídos  ${unreadTotal}` : 'No leídos' },
            { key: 'groups', label: groupTotal > 0 ? `Grupos  ${groupTotal}` : 'Grupos' },
          ]}
        />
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
                <HeaderActionButton
                  icon={unreadNotifications > 0 ? 'notifications' : 'notifications-outline'}
                  accessibilityLabel="Notificaciones"
                  badge={unreadNotifications}
                  onPress={() => router.push('/notifications')}
                />
                <HeaderActionButton
                  icon="add"
                  iconSize={18}
                  variant="accent"
                  label="Crear"
                  accessibilityLabel="Nuevo chat"
                  onPress={() => setNewChatVisible(true)}
                />
                <HeaderActionButton
                  icon="ellipsis-vertical"
                  accessibilityLabel="Más opciones"
                  onPress={() => setMenuVisible(true)}
                />
              </>
            )
          }
        />

        {/* Error / Offline */}
        {isOffline ? (
          <InfoBanner
            icon={<Ionicons name="cloud-offline-outline" size={14} color={t.colors.textMuted} />}
            message="Sin conexión · mostrando historial guardado"
          />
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
              <Body style={{ fontFamily: fonts.bodyMedium, fontSize: 16, color: t.colors.danger }}>
                Eliminar
              </Body>
            </Pressable>
          </View>
        ) : null}

        {/* Splash de carga — se superpone sobre todo hasta que lleguen los chats */}
        <ChatsSplash visible={splashVisible} />
      </View>

      {/* Dropdown de tres puntos */}
      <DropdownMenu
        visible={menuVisible}
        onClose={() => setMenuVisible(false)}
        top={insets.top + spacing(15)}
        items={[
          { label: 'Nuevo grupo', onPress: () => router.push('/new-group') },
          { label: 'Seleccionar chats', onPress: () => setSelectMode(true) },
          { label: 'Leer todo', onPress: () => void handleMarkAllRead() },
        ]}
      />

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
      <NewChatSheet visible={newChatVisible} onClose={() => setNewChatVisible(false)} />
    </>
  );
}
