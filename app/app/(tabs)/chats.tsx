/**
 * Pantalla de Chats: lista de conversaciones con búsqueda, filtros,
 * modo selección y acciones. La UI vive en componentes compartidos
 * (src/components) y del feature (src/features/chat/components).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View, type ViewInstance } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { format, isToday } from 'date-fns';
import { es } from 'date-fns/locale';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NetInfo from '@react-native-community/netinfo';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { ChatsSplash } from '@/components/ChatsSplash';
import { HeaderActionButton } from '@/components/PageHeader';
import { Avatar, Body, Centered, ErrorBanner, InfoBanner } from '@/components/ui';
import { DropdownMenu } from '@/components/DropdownMenu';
import { ChatRow } from '@/features/chat/components/ChatRow';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { NewChatSheet } from '@/features/chat/components/NewChatSheet';
import { ChatActionSheet } from '@/features/chat/components/ChatActionSheet';
import { chatTitle, isGroupChat } from '@/features/chat/chatList';
import { usePresence, useTypingUsers, type Typer } from '@/features/chat/presence';
import { useChats } from '@/features/chat/useChats';
import { useUpcomingEvents } from '@/features/events/hooks';
import { useFollowingIds, useWallPosts } from '@/features/social/hooks';
import { WallFeed, WallFeedHeader } from '@/features/social/components/WallFeed';
import { checkSeenVisibility, setSeenTracking } from '@/features/social/seen';
import { StartCard } from '@/features/social/components/StartCard';
import type { WallScope } from '@/features/social/hooks';
import { useChatClock } from '@/lib/useChatClock';
import { useMediaUrl } from '@/lib/media';
import { queryClient, queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { fonts, palette, softUI, spacing, useTheme, avatarGradient } from '@/theme';
import Animated, { Easing, Extrapolation, FadeIn, interpolate, runOnJS, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import type { ChatListItem } from '@/lib/types';
import { TAB_BAR_SPACE } from '@/components/FloatingTabBar';

type ChatFilter = 'all' | 'unread' | 'groups';


export default function Chats() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const userId = useSession((s) => s.session?.user.id);
  const isAdmin = useSession((s) => s.profile?.is_global_admin ?? false);
  const myProfile = useSession((s) => s.profile);
  const myAvatar = useMediaUrl(myProfile?.avatar_key);
  const { data, isLoading, error, refetch } = useChats();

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
  const [searchOpen, setSearchOpen] = useState(false);
  const closeSearch = () => {
    setSearchOpen(false);
    setChatSearch('');
  };
  const [filter] = useState<ChatFilter>('all');

  const listRef = useRef<FlatList>(null);

  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      setIsOffline(!(state.isConnected ?? true));
    });
    return unsub;
  }, []);

  const tick = useChatClock();
  const online = usePresence('global');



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

  // Muro: el header y los posts solo en modo normal (no en búsqueda/selección).
  const showWall = !selectMode && !searchOpen;
  // En el muro los chats viven en la fila de burbujas; la lista (ChatRow)
  // solo aparece al buscar o al seleccionar.
  const visibleChats = showWall ? [] : filteredData;
  // Todos los chats, el que recibió el último mensaje primero.
  const chatsByRecent = useMemo(
    () =>
      [...(data ?? [])].sort((x, y) =>
        (y.last_message?.created_at ?? '').localeCompare(x.last_message?.created_at ?? '')
      ),
    [data]
  );
  const [wallScope, setWallScope] = useState<WallScope>('all');
  // Posts "vistos" = los que aparecen en pantalla con el Muro enfocado.
  useFocusEffect(
    useCallback(() => {
      setSeenTracking(true, TAB_BAR_SPACE);
      return () => setSeenTracking(false);
    }, [])
  );
  const wall = useWallPosts(wallScope);
  const followingIds = useFollowingIds();
  const wallPosts = useMemo(() => wall.data?.pages.flatMap((pg) => pg.items) ?? [], [wall.data]);

  // "Publicaciones" + filtros quedan fijos arriba al pasarlos (con "Volver" arriba de todo).
  const postsHeaderRef = useRef<ViewInstance>(null);
  const [postsSticky, setPostsSticky] = useState(false);

  // Efecto de las burbujas al scrollear (como Chats): se achican, bajan un
  // poco más lento que la lista y se desvanecen a medida que se van arriba.
  const scrollY = useSharedValue(0);
  const storiesYSv = useSharedValue(0);
  const storiesHSv = useSharedValue(0);
  const lastScrollJs = useRef(0);
  const onScrollJs = () => {
    const now = Date.now();
    if (now - lastScrollJs.current < 100) return;
    lastScrollJs.current = now;
    checkSeenVisibility();
    postsHeaderRef.current?.measureInWindow((_x, top, _w, h) => {
      if (h) setPostsSticky(top <= insets.top);
    });
  };
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
      runOnJS(onScrollJs)();
    },
    onEndDrag: () => {
      runOnJS(checkSeenVisibility)(true);
    },
    onMomentumEnd: () => {
      runOnJS(checkSeenVisibility)(true);
    },
  });
  // Calculado en JS: dentro del worklet no se puede llamar spacing() (crashea en el hilo de UI).
  const fxTopOffset = insets.top + spacing(4);
  const storiesFxStyle = useAnimatedStyle(() => {
    const h = storiesHSv.value;
    if (!h) return {};
    // Empieza cuando las burbujas llegan cerca del borde de arriba.
    const start = storiesYSv.value - fxTopOffset;
    const pr = Math.min(1, Math.max(0, (scrollY.value - start) / h));
    return {
      opacity: interpolate(pr, [0, 0.7], [1, 0], Extrapolation.CLAMP),
      transform: [
        { translateY: pr * h * 0.35 },
        { scale: interpolate(pr, [0, 1], [1, 0.82], Extrapolation.CLAMP) },
      ],
    };
  });

  // Header de la lista (scrollea con ella), estilo dashboard: título, accesos
  // rápidos, card para escribirle a la comunidad y cards bento. En búsqueda o
  // selección solo queda la lista.
  const listHeader = !selectMode && !searchOpen ? (
    <View>
      {/* Resplandor sutil arriba, como la referencia */}
      <LinearGradient
        pointerEvents="none"
        colors={[softUI.bgCardHover, softUI.bgMain]}
        style={[StyleSheet.absoluteFill, { bottom: undefined, height: 420 }]}
      />

      {/* Barra superior (scrollea): tu avatar (→ Perfil), buscar y más opciones. */}
      <View style={[styles.topBar, { paddingTop: insets.top + spacing(2) }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tu perfil"
          onPress={() => router.push('/(tabs)/settings')}
          hitSlop={6}
          style={styles.meRing}
        >
          <Avatar name={myProfile?.display_name ?? '?'} uri={myAvatar.url} loading={myAvatar.isLoading} size={40} />
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2) }}>
          <RoundButton icon="search" label="Buscar chats" onPress={() => setSearchOpen(true)} />
          <RoundButton icon="ellipsis-horizontal" label="Más opciones" onPress={() => setMenuVisible(true)} />
        </View>
      </View>

      <Text style={styles.title}>
        Tu <Text style={styles.titleBold}>muro</Text>
        {'\n'}en la comunidad
      </Text>

      {/* Burbujas + "Ver todos los chats": al subir hacia arriba se achican y
          se desvanecen (mismo efecto que Chats), sin cambiar el diseño. */}
      <Animated.View
        style={storiesFxStyle}
        onLayout={(e) => {
          storiesYSv.value = e.nativeEvent.layout.y;
          storiesHSv.value = e.nativeEvent.layout.height;
        }}
      >
        <ChatStories
          items={chatsByRecent}
          online={online}
          onNew={() => setNewChatVisible(true)}
          onAll={() => router.navigate('/(tabs)/inbox')}
          onOpen={(id) => router.push(`/chat/${id}`)}
          onLongPress={(item) => setActionItem(item)}
        />
      </Animated.View>

      <View style={{ paddingHorizontal: spacing(4), gap: spacing(3), marginTop: spacing(5) }}>
        <StartCard />

        <TodayEventsCard />
      </View>

    </View>
  ) : null;

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
        {/* Barra fija solo en selección o búsqueda; la normal scrollea con el muro. */}
        {selectMode || searchOpen ? (
          <View style={[styles.topBar, { paddingTop: insets.top + spacing(2) }]}>
            {selectMode ? (
              <>
                <Text style={styles.selectTitle}>
                  {selectedIds.size > 0 ? `${selectedIds.size} seleccionado${selectedIds.size > 1 ? 's' : ''}` : 'Seleccionar chats'}
                </Text>
                <HeaderActionButton icon="checkmark" variant="accent" label="Listo" accessibilityLabel="Salir de selección" onPress={exitSelectMode} />
              </>
            ) : (
              <>
                <RoundButton icon="chevron-back" label="Cerrar búsqueda" onPress={closeSearch} />
                <TextInput
                  value={chatSearch}
                  onChangeText={setChatSearch}
                  autoFocus
                  placeholder="Buscar chats"
                  placeholderTextColor={softUI.textSecondary}
                  selectionColor={softUI.textPrimary}
                  returnKeyType="search"
                  style={styles.searchInput}
                />
                {chatSearch ? (
                  <Pressable accessibilityLabel="Borrar búsqueda" hitSlop={8} onPress={() => setChatSearch('')} style={styles.clearBtn}>
                    <Ionicons name="close" size={16} color={softUI.bgMain} />
                  </Pressable>
                ) : null}
              </>
            )}
          </View>
        ) : null}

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
        <Animated.FlatList
          ref={listRef}
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          data={visibleChats}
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
          ItemSeparatorComponent={() => <View style={{ height: spacing(2) }} />}
          refreshing={false}
          onEndReached={() => {
            if (showWall && wall.hasNextPage && !wall.isFetchingNextPage) void wall.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            showWall ? (
              <View>
                <WallFeed
                  posts={wallPosts}
                  scope={wallScope}
                  onScopeChange={setWallScope}
                  loading={wall.isLoading}
                  loadingMore={wall.isFetchingNextPage}
                  followingCount={followingIds.data?.length ?? 0}
                  followingIds={followingIds.data}
                  headerRef={postsHeaderRef}
                />
              </View>
            ) : null
          }
          ListEmptyComponent={
            showWall || isLoading ? null : (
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
          contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + TAB_BAR_SPACE + (selectMode ? 72 : 0) }}
          // Optimización: renderizar solo los ítems visibles inicialmente.
          // Los avatares/imágenes de grupos se cargan solo cuando el ChatRow
          // entra al viewport (useMediaUrl se llama dentro de ChatRow).
          initialNumToRender={12}
          maxToRenderPerBatch={8}
          windowSize={5}
          updateCellsBatchingPeriod={50}
        />

        {/* "Posts" + filtros fijos arriba al pasarlos */}
        {showWall && postsSticky ? (
          <Animated.View entering={FadeIn.duration(120)} style={[styles.stickyWrap, { paddingTop: insets.top }]}>
            <WallFeedHeader
              sticky
              scope={wallScope}
              onScopeChange={(sc) => {
                setWallScope(sc);
                listRef.current?.scrollToOffset({ offset: 0, animated: true });
              }}
              followingIds={followingIds.data}
              onToTop={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })}
            />
          </Animated.View>
        ) : null}

        {/* Footer flotante de selección */}
        {selectMode ? (
          <View
            style={{
              // Por encima de la barra flotante de tabs.
              position: 'absolute',
              bottom: insets.bottom + TAB_BAR_SPACE - spacing(2),
              left: spacing(4),
              right: spacing(4),
              backgroundColor: softUI.bgCard,
              borderRadius: 20,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: softUI.borderSoft,
              paddingHorizontal: spacing(5),
              paddingVertical: spacing(3),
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

// ── Accesos rápidos: "Nuevo" + chats recientes (fila horizontal) ──────

const STORY_AVATAR = 72;

/** Burbujas iniciales y cuántas se suman cada vez que llegás al final del scroll lateral. */
const STORIES_FIRST = 6;
const STORIES_STEP = 5;

function ChatStories({
  items,
  online,
  onNew,
  onAll,
  onOpen,
  onLongPress,
}: {
  items: ChatListItem[];
  online: Set<string>;
  onNew: () => void;
  onAll: () => void;
  onOpen: (conversationId: string) => void;
  onLongPress: (item: ChatListItem) => void;
}) {
  const [count, setCount] = useState(STORIES_FIRST);
  const visible = items.slice(0, count);
  const hasMore = count < items.length;

  return (
    <View>
    <FlatList
      horizontal
      data={visible}
      keyExtractor={(i) => i.conversation.id}
      showsHorizontalScrollIndicator={false}
      style={{ marginTop: spacing(5) }}
      contentContainerStyle={{ paddingHorizontal: spacing(4), gap: spacing(3) }}
      onEndReachedThreshold={0.6}
      onEndReached={() => {
        if (hasMore) setCount((c) => c + STORIES_STEP);
      }}
      ListHeaderComponent={
        <View style={{ flexDirection: 'row' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Nuevo chat" onPress={onNew} style={styles.story}>
            {/* Mismo "+" que Eventos: aro con el degradé de los avatares. */}
            <LinearGradient
              colors={avatarGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.storyNew, { width: STORY_AVATAR, height: STORY_AVATAR }]}
            >
              <View style={[styles.storyNewInner, { width: STORY_AVATAR - 6, height: STORY_AVATAR - 6 }]}>
                <Ionicons name="add" size={32} color={softUI.textPrimary} />
              </View>
            </LinearGradient>
            <Text style={styles.storyLabel} numberOfLines={1}>Nuevo</Text>
          </Pressable>
        </View>
      }
      ListFooterComponent={
        hasMore ? (
          <View style={[styles.story, { justifyContent: 'center', height: STORY_AVATAR }]}>
            <ActivityIndicator size="small" color={softUI.textSecondary} />
          </View>
        ) : undefined
      }
      renderItem={({ item }) => (
        <StoryBubble item={item} online={online} onOpen={onOpen} onLongPress={onLongPress} />
      )}
    />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ver todos los chats"
        onPress={onAll}
        style={({ pressed }) => [styles.allChatsBtn, { opacity: pressed ? 0.8 : 1 }]}
      >
        <Ionicons name="chatbubbles-outline" size={18} color={softUI.textPrimary} />
        <Text style={styles.allChatsText}>Ver todos los chats</Text>
        <Ionicons name="chevron-forward" size={16} color={softUI.textSecondary} style={{ marginLeft: 'auto' }} />
      </Pressable>
    </View>
  );
}

/** Burbuja de chat del Muro. Si alguien escribe, el badge muestra sus avatares + puntitos. */
function StoryBubble({
  item,
  online,
  onOpen,
  onLongPress,
}: {
  item: ChatListItem;
  online: Set<string>;
  onOpen: (conversationId: string) => void;
  onLongPress: (item: ChatListItem) => void;
}) {
  const t = useTheme();
  const typers = useTypingUsers(item.conversation.id);
  const isDm = item.conversation.type === 'dm';
  const title = chatTitle(item);
  const unreadCount = item.membership.unread_count;
  const unread = unreadCount > 0;
  const isOnline =
    isDm && !!item.other_member?.show_presence && online.has(item.other_member.id);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir chat con ${title}${typers[0] ? `, ${typers[0].name} está escribiendo` : unread ? `, ${unreadCount} sin leer` : ''}`}
      accessibilityHint="Mantené presionado para más opciones"
      onPress={() => onOpen(item.conversation.id)}
      onLongPress={() => onLongPress(item)}
      delayLongPress={350}
      style={styles.story}
    >
      <View style={[styles.storyRing, { borderColor: unread ? softUI.accent : 'transparent' }]}>
        <KeyAvatar
          name={title}
          avatarKey={isDm ? item.other_member?.avatar_key : item.conversation.avatar_key}
          size={STORY_AVATAR - 6}
        />
      </View>
      {typers.length > 0 ? (
        <TypingBadge typers={typers} />
      ) : unread ? (
        <View style={styles.storyBadge}>
          <Text style={styles.storyBadgeText}>{unreadCount > 99 ? '+99' : unreadCount}</Text>
        </View>
      ) : isOnline ? (
        <View style={[styles.storyOnline, { backgroundColor: t.colors.success }]} />
      ) : null}
      <Text style={[styles.storyLabel, unread && { color: softUI.textPrimary }]} numberOfLines={1}>
        {title.split(' ')[0]}
      </Text>
    </Pressable>
  );
}

/** Puntito que se prende en su turno: 1, 1-2, 1-2-3 y vuelve a empezar. */
function TypingDot({ phase, index }: { phase: SharedValue<number>; index: number }) {
  const style = useAnimatedStyle(() => ({ opacity: phase.value >= index ? 1 : 0.3 }));
  return <Animated.View style={[styles.typingDot, style]} />;
}

function TypingBadge({ typers }: { typers: Typer[] }) {
  const phase = useSharedValue(0);
  useEffect(() => {
    phase.value = withRepeat(withTiming(4, { duration: 1200, easing: Easing.linear }), -1, false);
  }, [phase]);
  const shown = typers.slice(0, 2);
  return (
    <View style={styles.typingBadge} pointerEvents="none">
      <View style={{ flexDirection: 'row' }}>
        {shown.map((u, i) => (
          <View key={u.id} style={[styles.typingAvatar, i > 0 && { marginLeft: -7 }]}>
            <KeyAvatar name={u.name} avatarKey={u.avatarKey} size={16} />
          </View>
        ))}
      </View>
      <View style={styles.typingDots}>
        {[1, 2, 3].map((i) => (
          <TypingDot key={i} phase={phase} index={i} />
        ))}
      </View>
    </View>
  );
}

// ── Piezas del dashboard ─────────────────────────────────────────────

function RoundButton({
  icon,
  label,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.round, { opacity: pressed ? 0.7 : 1 }]}
    >
      <Ionicons name={icon} size={20} color={softUI.textPrimary} />
    </Pressable>
  );
}

/**
 * Widget de eventos estilo calendario: a la izquierda el día (VIE / 11) y los
 * eventos que quedan hoy (o "No hay más eventos hoy"); a la derecha, una card
 * interna para crear un evento.
 */
function TodayEventsCard() {
  const router = useRouter();
  const province = useSession((s) => s.profile?.province);
  const upcoming = useUpcomingEvents(province);
  const now = new Date();
  const today = (upcoming.data ?? []).filter((e) => isToday(new Date(e.starts_at))).slice(0, 2);

  return (
    <View style={styles.todayCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={today.length ? `Eventos de hoy: ${today.map((e) => e.title).join(', ')}` : 'No hay más eventos hoy. Ver eventos'}
        onPress={() =>
          today.length === 1
            ? router.push({ pathname: '/events/[id]', params: { id: today[0]!.id } })
            : router.push('/(tabs)/events')
        }
        style={({ pressed }) => [styles.todayLeft, { opacity: pressed ? 0.85 : 1 }]}
      >
        <Text style={styles.todayWeekday}>{format(now, 'EEE', { locale: es }).replace('.', '').slice(0, 3).toUpperCase()}</Text>
        <Text style={styles.todayDay}>{format(now, 'd')}</Text>
        <View style={{ flex: 1 }} />
        {today.length ? (
          <View style={{ gap: spacing(2) }}>
            {today.map((e) => (
              <View key={e.id} style={styles.todayEvent}>
                <View style={styles.todayEventBar} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.todayEventTitle} numberOfLines={1}>{e.title}</Text>
                  <Text style={styles.todayEventTime}>{format(new Date(e.starts_at), 'HH:mm')}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.todayEmpty}>No hay más{'\n'}eventos hoy</Text>
        )}
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Crear evento"
        onPress={() => router.push('/events/new')}
        style={({ pressed }) => [styles.todayAdd, { opacity: pressed ? 0.85 : 1 }]}
      >
        <Ionicons name="calendar" size={24} color={palette.feedAzul} />
        <Text style={styles.todayAddText}>Crear evento</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stickyWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: softUI.bgMain,
    zIndex: 10,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(2),
  },
  selectTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 18,
    color: softUI.textPrimary,
  },
  title: {
    paddingHorizontal: spacing(4),
    marginTop: spacing(3),
    fontFamily: fonts.body,
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.8,
    color: softUI.textPrimary,
  },
  titleBold: {
    fontFamily: fonts.bodyBold,
  },
  round: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: softUI.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meRing: {
    borderRadius: 999,
    padding: 2,
    borderWidth: 1.5,
    borderColor: softUI.textPrimary,
  },
  searchInput: {
    flex: 1,
    marginHorizontal: spacing(3),
    fontFamily: fonts.body,
    fontSize: 20,
    color: softUI.textPrimary,
    paddingVertical: spacing(2),
  },
  clearBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: softUI.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayCard: {
    flexDirection: 'row',
    gap: spacing(3),
    minHeight: 112,
    padding: spacing(2),
    borderRadius: softUI.radiusCard,
    backgroundColor: softUI.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
  },
  todayLeft: {
    flex: 1,
    paddingLeft: spacing(2.5),
    paddingTop: spacing(2),
    paddingBottom: spacing(2),
  },
  todayWeekday: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    letterSpacing: 1.2,
    color: softUI.textSecondary,
  },
  todayDay: {
    fontFamily: fonts.body,
    fontSize: 30,
    lineHeight: 34,
    color: softUI.textPrimary,
  },
  todayEmpty: {
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    lineHeight: 20,
    color: softUI.textSecondary,
  },
  todayEvent: {
    flexDirection: 'row',
    gap: spacing(2),
  },
  todayEventBar: {
    width: 3,
    borderRadius: 2,
    backgroundColor: palette.feedAzul,
  },
  todayEventTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: softUI.textPrimary,
  },
  todayEventTime: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  todayAdd: {
    flex: 1,
    borderRadius: 20,
    backgroundColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(2.5),
  },
  todayAddText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14.5,
    color: softUI.textSecondary,
  },
  sectionTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 20,
    color: softUI.textPrimary,
  },
  story: {
    alignItems: 'center',
    width: STORY_AVATAR + 8,
    gap: spacing(2),
  },
  allChatsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2.5),
    marginHorizontal: spacing(4),
    marginTop: spacing(3),
    height: 48,
    paddingHorizontal: spacing(4),
    borderRadius: 24,
    backgroundColor: softUI.bgCard,
  },
  allChatsText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14.5,
    color: softUI.textPrimary,
  },
  storyNew: {
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyNewInner: {
    borderRadius: 999,
    backgroundColor: softUI.bgMain,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyRing: {
    width: STORY_AVATAR,
    height: STORY_AVATAR,
    borderRadius: STORY_AVATAR / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyOnline: {
    position: 'absolute',
    top: STORY_AVATAR - 16,
    right: 6,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: softUI.bgMain,
  },
  storyBadge: {
    position: 'absolute',
    top: -2,
    right: 0,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 5,
    backgroundColor: palette.rojo,
    borderWidth: 2,
    borderColor: softUI.bgMain,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typingBadge: {
    position: 'absolute',
    top: -4,
    right: -6,
    height: 24,
    borderRadius: 12,
    paddingLeft: 2,
    paddingRight: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: palette.rojo,
    borderWidth: 2,
    borderColor: softUI.bgMain,
  },
  typingAvatar: {
    borderRadius: 9,
    borderWidth: 1,
    borderColor: palette.rojo,
  },
  typingDots: {
    flexDirection: 'row',
    gap: 3,
  },
  typingDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: softUI.textPrimary,
  },
  storyBadgeText: {
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    color: softUI.textPrimary,
  },
  storyLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: softUI.textSecondary,
    maxWidth: STORY_AVATAR + 8,
  },
});
