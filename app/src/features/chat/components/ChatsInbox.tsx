/**
 * Pestaña Chats (y /all-chats desde el Muro). Cabecera oscura con un
 * resplandor radial celeste sutil arriba (RadialGlow) y texto claro: buscador, menú y fila de burbujas ("Nuevo",
 * "Grupos" para explorar los públicos y los chats 1 a 1 recientes). Debajo, la lista sobre fondo oscuro: avatar con punto de
 * conectado, nombre, último mensaje (o "escribiendo…") y hora a la derecha.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type ViewInstance } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
} from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { format, isToday, isYesterday } from 'date-fns';
import { es } from 'date-fns/locale';

import { Skeleton } from '@/components/Effects';
import { TAB_BAR_SPACE } from '@/components/FloatingTabBar';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { NewChatSheet } from '@/features/chat/components/NewChatSheet';
import { chatPreview, chatTitle, isPinnedChat } from '@/features/chat/chatList';
import { usePresence, useTypingListener } from '@/features/chat/presence';
import { useChats } from '@/features/chat/useChats';
import { useSession } from '@/stores/session';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { ListSkeleton } from '@/components/Skeletons';
import { PublicGroupRow } from '@/features/chat/components/PublicGroupRow';
import { usePublicGroups } from '@/features/social/discover';
import { fonts, palette, softUI, spacing } from '@/theme';
import { RadialGlow } from '@/components/RadialGlow';
import type { ChatListItem } from '@/lib/types';
import { openFrom } from '@/lib/expandTransition';

const STORY = 64;
const HERO_PAD_BOTTOM = spacing(4);

/** "15:24" hoy · "Ayer" · "lun" esta semana · "12 sep". */
function when(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Date.now() - d.getTime() < 60_000) return 'Ahora';
  if (isToday(d)) return format(d, 'HH:mm');
  if (isYesterday(d)) return 'Ayer';
  if (Date.now() - d.getTime() < 6 * 86_400_000) return format(d, 'EEE', { locale: es }).replace('.', '');
  return format(d, 'd MMM', { locale: es }).replace('.', '');
}

const lastAt = (c: ChatListItem) => c.last_message?.created_at ?? c.conversation.last_message_at ?? '';
const avatarKeyOf = (c: ChatListItem) =>
  c.conversation.type === 'dm' ? c.other_member?.avatar_key : c.conversation.avatar_key;

function isOnline(c: ChatListItem, online: Set<string>) {
  return c.conversation.type === 'dm' && !!c.other_member?.show_presence && online.has(c.other_member.id);
}

function ChatLine({
  item,
  userId,
  online,
  onPress,
}: {
  item: ChatListItem;
  userId: string;
  online: boolean;
  onPress: () => void;
}) {
  const title = chatTitle(item);
  const unread = item.membership.unread_count;
  const typing = useTypingListener(item.conversation.id);
  const preview = typing.length
    ? typing.length === 1 && item.conversation.type === 'dm'
      ? 'escribiendo…'
      : `${typing[0]} está escribiendo…`
    : chatPreview(item, userId);
  const ref = useRef<ViewInstance>(null);
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${preview}${unread ? `. ${unread} sin leer` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: softUI.bgCard }]}
    >
      <View>
        <KeyAvatar name={title} avatarKey={avatarKeyOf(item)} size={52} />
        {online ? <View style={styles.onlineDot} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.rowTop}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {title}
          </Text>
          {isPinnedChat(item) ? <Ionicons name="pin" size={13} color={softUI.textSecondary} /> : null}
          <Text style={[styles.rowTime, unread > 0 && { color: softUI.textPrimary }]}>{when(lastAt(item))}</Text>
        </View>
        <View style={styles.rowBottom}>
          <Text
            style={[
              styles.rowPreview,
              unread > 0 && { color: softUI.textPrimary },
              typing.length > 0 && { color: palette.verde, fontFamily: fonts.bodyMedium },
            ]}
            numberOfLines={1}
          >
            {preview}
          </Text>
          {unread > 0 ? (
            <View style={styles.unread}>
              <Text style={styles.unreadText}>{unread > 99 ? '+99' : unread}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

/** Personas cuyo nombre o @usuario coincide con la búsqueda. */
function usePeopleSearch(term: string, me: string) {
  return useQuery({
    queryKey: ['people_search', term],
    enabled: term.length >= 2,
    queryFn: async () => {
      const like = `%${term.replace(/[%_]/g, '')}%`;
      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_key, tech_stack')
        .or(`display_name.ilike.${like},username.ilike.${like}`)
        .neq('id', me)
        .limit(8);
      if (error) throw new Error(error.message);
      return (data ?? []) as { id: string; username: string; display_name: string; avatar_key: string | null; tech_stack: string[] | null }[];
    },
    staleTime: 30_000,
  });
}

/**
 * Debajo de los chats: con búsqueda, personas y grupos públicos que
 * coinciden; sin búsqueda, grupos públicos para sumarte + "Ver todos".
 */
function InboxExtras({ term, userId }: { term: string; userId: string }) {
  const router = useRouter();
  const people = usePeopleSearch(term, userId);
  const groups = usePublicGroups(term);
  const groupList = (groups.data?.pages ?? [])
    .flat()
    .filter((g) => (term ? true : !g.is_member))
    .slice(0, term ? 8 : 4);
  // Sin búsqueda, la sección solo aparece si hay grupos a los que no te uniste.
  const showGroups = term ? true : !groups.isLoading && groupList.length > 0;

  return (
    <View style={{ marginTop: spacing(4) }}>
      {term.length >= 2 ? (
        <>
          <Text style={styles.sectionTitle}>Personas</Text>
          {people.isLoading ? (
            <ListSkeleton rows={2} avatar={52} />
          ) : (people.data ?? []).length ? (
            (people.data ?? []).map((p) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityLabel={`Ver perfil de ${p.display_name}`}
                onPress={(ev) => openFrom(ev.currentTarget as unknown as ViewInstance, softUI.bgCard, () => router.push(`/user/${p.id}`), 0)}
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: softUI.bgCard }]}
              >
                <KeyAvatar name={p.display_name} avatarKey={p.avatar_key} size={52} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>{p.display_name}</Text>
                  <Text style={styles.rowPreview} numberOfLines={1}>
                    @{p.username}{p.tech_stack?.[0] ? ` · ${p.tech_stack[0]}` : ''}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={softUI.textSecondary} />
              </Pressable>
            ))
          ) : (
            <Text style={styles.sectionEmpty}>Nadie con ese nombre.</Text>
          )}
        </>
      ) : null}

      {showGroups ? (
        <>
          <View style={styles.sectionHead}>
            <Text style={[styles.sectionTitle, { marginBottom: 0, paddingHorizontal: 0 }]}>
              {term ? 'Grupos públicos' : 'Grupos para sumarte'}
            </Text>
          </View>
          {groups.isLoading ? (
            <ListSkeleton rows={2} avatar={52} />
          ) : groupList.length ? (
            groupList.map((g) => <PublicGroupRow key={g.id} group={g} />)
          ) : (
            <Text style={styles.sectionEmpty}>No hay grupos públicos con ese nombre.</Text>
          )}
        </>
      ) : null}
    </View>
  );
}

export function ChatsInbox({ onBack }: { onBack?: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const userId = useSession((s) => s.session?.user.id) ?? '';
  const { height: winH } = useWindowDimensions();
  const chats = useChats();
  const online = usePresence('global');
  const [q, setQ] = useState('');
  const [newChatOpen, setNewChatOpen] = useState(false);

  const sorted = useMemo(
    () =>
      [...(chats.data ?? [])].sort((a, b) => {
        const pin = Number(isPinnedChat(b)) - Number(isPinnedChat(a));
        return pin || lastAt(b).localeCompare(lastAt(a));
      }),
    [chats.data]
  );
  const term = q.trim().toLowerCase();
  const list = term ? sorted.filter((c) => chatTitle(c).toLowerCase().includes(term)) : sorted;
  // Burbujas: solo chats 1 a 1 (no grupos), los más recientes primero.
  const stories = useMemo(
    () =>
      sorted
        .filter((c) => c.conversation.type === 'dm')
        .sort((a, b) => lastAt(b).localeCompare(lastAt(a)))
        .slice(0, 12),
    [sorted]
  );
  const open = (c: ChatListItem) => router.push(`/chat/${c.conversation.id}`);

  // ── Cabecera que se pliega (estilo Telegram / Instagram) ──
  // La cabecera flota sobre la lista y la lista arranca debajo (paddingTop =
  // alto desplegado). Al bajar, las burbujas se achican y desvanecen al mismo
  // ritmo que el scroll, así el borde de la cabecera acompaña al contenido.
  // Si soltás a mitad de camino, se acomoda sola (abierta o cerrada).
  const [barH, setBarH] = useState(0);
  const [storiesH, setStoriesH] = useState(0);
  const storiesHSv = useSharedValue(0);
  useEffect(() => {
    storiesHSv.value = storiesH;
  }, [storiesH, storiesHSv]);
  const scrollY = useSharedValue(0);
  const listRef = useRef<FlatList<ChatListItem>>(null);
  const heroFull = insets.top + spacing(3) + barH + storiesH + HERO_PAD_BOTTOM;

  const snap = (y: number) => {
    if (!storiesH || y <= 0 || y >= storiesH) return;
    listRef.current?.scrollToOffset({ offset: y < storiesH / 2 ? 0 : storiesH, animated: true });
  };
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
    onEndDrag: (e) => {
      if (Math.abs(e.velocity?.y ?? 0) < 0.3) runOnJS(snap)(e.contentOffset.y);
    },
    onMomentumEnd: (e) => {
      runOnJS(snap)(e.contentOffset.y);
    },
  });
  const progress = useDerivedValue(() =>
    storiesHSv.value > 0 ? Math.min(1, Math.max(0, scrollY.value / storiesHSv.value)) : 0
  );
  const storiesWrapStyle = useAnimatedStyle(() =>
    storiesHSv.value > 0 ? { height: storiesHSv.value * (1 - progress.value), overflow: 'hidden' as const } : {}
  );
  const storiesInnerStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      opacity: interpolate(p, [0, 0.6], [1, 0], Extrapolation.CLAMP),
      transform: [
        { translateY: -p * storiesHSv.value * 0.35 },
        { scale: interpolate(p, [0, 1], [1, 0.82], Extrapolation.CLAMP) },
      ],
    };
  });

  const header = (
    <View style={[styles.hero, { paddingTop: insets.top + spacing(3), backgroundColor: softUI.bgMain }]}>
      {/* radial-gradient(ellipse 60% 50% at 50% 0%, rgba(56,189,248,.09), transparent 70%) */}
      <RadialGlow color={palette.chatsGlow} opacity={0.09} rx="60%" ry="100%" />
      <View
        style={styles.heroBar}
        onLayout={(e) => {
          const h = Math.round(e.nativeEvent.layout.height);
          if (h > 0 && h !== barH) setBarH(h);
        }}
      >
        {onBack ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={onBack} hitSlop={8} style={styles.heroIcon}>
            <Ionicons name="chevron-back" size={22} color={softUI.textPrimary} />
          </Pressable>
        ) : null}
        <View style={styles.search}>
          <Ionicons name="search" size={17} color={softUI.textPrimary} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Chats, personas, grupos…"
            placeholderTextColor={`${softUI.textPrimary}99`}
            selectionColor={softUI.textPrimary}
            style={styles.searchInput}
            accessibilityLabel="Buscar chats por nombre"
            returnKeyType="search"
          />
          {q ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Borrar búsqueda" onPress={() => setQ('')} hitSlop={8}>
              <Ionicons name="close-circle" size={17} color={softUI.textPrimary} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Burbujas: se pliegan al bajar la lista y se despliegan al volver arriba. */}
      <Animated.View style={storiesWrapStyle}>
        <Animated.View
          style={[{ flexShrink: 0 }, storiesInnerStyle]}
          onLayout={(e) => {
            // Medir solo con la lista arriba de todo (burbujas desplegadas):
            // si se mide plegada, el alto queda en 0 y nunca vuelven a aparecer.
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0 && scrollY.value <= 1 && Math.abs(h - storiesH) > 1) setStoriesH(h);
          }}
        >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stories}
        style={{ marginHorizontal: -spacing(5) }}
      >
        <Pressable accessibilityRole="button" accessibilityLabel="Nuevo chat" onPress={() => setNewChatOpen(true)} style={styles.story}>
          <View style={styles.storyAdd}>
            <View style={styles.storyAddInner}>
              <Ionicons name="add" size={26} color={softUI.textPrimary} />
            </View>
          </View>
          <Text style={styles.storyName} numberOfLines={1}>
            Nuevo
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Explorar grupos públicos"
          onPress={() => router.push('/explore-groups')}
          style={styles.story}
        >
          <View style={styles.storyAdd}>
            <View style={styles.storyAddInner}>
              <Ionicons name="people" size={24} color={softUI.textPrimary} />
            </View>
          </View>
          <Text style={styles.storyName} numberOfLines={1}>
            Grupos
          </Text>
        </Pressable>
        {stories.map((c) => {
          const title = chatTitle(c);
          return (
            <Pressable
              key={c.conversation.id}
              accessibilityRole="button"
              accessibilityLabel={`Abrir chat con ${title}`}
              onPress={() => open(c)}
              style={styles.story}
            >
              <View style={styles.storyRing}>
                <KeyAvatar name={title} avatarKey={avatarKeyOf(c)} size={STORY - 6} />
              </View>
              <Text style={styles.storyName} numberOfLines={1}>
                {title.split(' ')[0]}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
        </Animated.View>
      </Animated.View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <Animated.FlatList
        ref={listRef}
        data={list}
        keyExtractor={(c) => c.conversation.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onScroll={onScroll}
        scrollEventThrottle={16}
        scrollIndicatorInsets={{ top: heroFull }}
        contentContainerStyle={{
          paddingTop: heroFull + spacing(3),
          paddingBottom: (onBack ? insets.bottom : TAB_BAR_SPACE) + spacing(8),
          // Que siempre se pueda plegar, aunque haya pocos chats.
          minHeight: winH + storiesH,
        }}
        renderItem={({ item }) => (
          <ChatLine item={item} userId={userId} online={isOnline(item, online)} onPress={() => open(item)} />
        )}
        ListFooterComponent={chats.isLoading ? undefined : <InboxExtras term={term} userId={userId} />}
        ListEmptyComponent={
          chats.isLoading ? (
            <View style={{ gap: spacing(4), padding: spacing(5) }}>
              {[0, 1, 2, 3, 4].map((i) => (
                <View key={i} style={{ flexDirection: 'row', gap: spacing(3), alignItems: 'center' }}>
                  <Skeleton style={{ width: 52, height: 52, borderRadius: 26 }} />
                  <View style={{ flex: 1, gap: 8 }}>
                    <Skeleton style={{ height: 14, width: '50%', borderRadius: 7 }} />
                    <Skeleton style={{ height: 12, width: '80%', borderRadius: 6 }} />
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.empty}>{term ? 'Ningún chat tuyo con ese nombre.' : 'Todavía no tenés chats.'}</Text>
          )
        }
      />

      {/* Cabecera flotante */}
      <View style={styles.heroFloat} pointerEvents="box-none">
        {header}
      </View>

      <NewChatSheet visible={newChatOpen} onClose={() => setNewChatOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  heroFloat: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
  },
  hero: {
    paddingHorizontal: spacing(5),
    paddingBottom: HERO_PAD_BOTTOM,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  heroBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
  },
  heroIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    flex: 1,
    height: 44,
    paddingHorizontal: spacing(4),
    borderRadius: 22,
    backgroundColor: `${softUI.textPrimary}1A`,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15,
    color: softUI.textPrimary,
    padding: 0,
  },
  stories: {
    gap: spacing(3),
    paddingHorizontal: spacing(5),
    paddingTop: spacing(5),
  },
  story: {
    width: STORY + 4,
    alignItems: 'center',
    gap: spacing(2),
  },
  storyAdd: {
    width: STORY,
    height: STORY,
    borderRadius: STORY / 2,
    borderWidth: 2,
    borderColor: `${softUI.textPrimary}59`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyAddInner: {
    width: STORY - 10,
    height: STORY - 10,
    borderRadius: (STORY - 10) / 2,
    backgroundColor: `${softUI.textPrimary}1A`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyRing: {
    width: STORY,
    height: STORY,
    borderRadius: STORY / 2,
    borderWidth: 3,
    borderColor: `${softUI.textPrimary}D9`,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  storyName: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12.5,
    color: softUI.textPrimary,
    maxWidth: STORY + 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3.5),
    paddingHorizontal: spacing(5),
    paddingVertical: spacing(3),
  },
  onlineDot: {
    position: 'absolute',
    right: 0,
    bottom: 2,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: palette.verde,
    borderWidth: 2,
    borderColor: softUI.bgMain,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1.5),
  },
  rowTitle: {
    flexShrink: 1,
    fontFamily: fonts.bodyBold,
    fontSize: 16.5,
    color: softUI.textPrimary,
  },
  rowTime: {
    marginLeft: 'auto',
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  rowBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    marginTop: 3,
  },
  rowPreview: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    color: softUI.textSecondary,
  },
  unread: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    backgroundColor: softUI.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: {
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    color: softUI.bgMain,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing(5),
    marginTop: spacing(5),
    marginBottom: spacing(2),
  },
  sectionTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 17,
    color: softUI.textPrimary,
    paddingHorizontal: spacing(5),
    marginBottom: spacing(2),
  },
  sectionEmpty: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: softUI.textSecondary,
    paddingHorizontal: spacing(5),
    paddingVertical: spacing(2),
  },
  empty: {
    textAlign: 'center',
    fontFamily: fonts.body,
    fontSize: 15,
    color: softUI.textSecondary,
    marginTop: spacing(10),
  },
});
