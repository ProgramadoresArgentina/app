/**
 * Todos los chats (se abre desde "Todos" en las burbujas del Muro). El
 * último chat con actividad va destacado: card grande con su último mensaje
 * en burbuja, hace cuánto y el tipo (Privado / Público / Directo). El resto,
 * cards con avatar, título, hace cuánto y el tipo a la derecha. Lupa para
 * filtrar por nombre.
 */
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

import { HeaderActionButton, PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Effects';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { chatPreview, chatTitle, isPinnedChat } from '@/features/chat/chatList';
import { useChats } from '@/features/chat/useChats';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { fonts, palette, softUI, spacing } from '@/theme';
import type { ChatListItem } from '@/lib/types';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** "ahora" · "25m" · "3h" · "2d" · "12 dic". */
function ago(iso: string | undefined | null): string {
  if (!iso) return '—';
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return 'ahora';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  return format(new Date(iso), 'd MMM', { locale: es }).replace('.', '');
}

function kindOf(item: ChatListItem): { icon: IconName; label: string } {
  if (item.conversation.type === 'dm') return { icon: 'person-outline', label: 'Directo' };
  return item.conversation.is_public
    ? { icon: 'people-outline', label: 'Público' }
    : { icon: 'lock-closed-outline', label: 'Privado' };
}

function avatarKeyOf(item: ChatListItem): string | null | undefined {
  return item.conversation.type === 'dm' ? item.other_member?.avatar_key : item.conversation.avatar_key;
}

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <View style={styles.unread}>
      <Text style={styles.unreadText}>{count > 99 ? '+99' : count}</Text>
    </View>
  );
}

const PILL_PAD_H = 14;
const PILL_MAX_LINES = 4;

/**
 * Texto en renglones-pastilla (cada línea con su propio fondo redondeado),
 * con una colita en la primera apuntando al avatar. Mide las líneas con un
 * Text invisible del mismo ancho y después dibuja una pastilla por línea.
 */
function PillLines({ text }: { text: string }) {
  const [lines, setLines] = useState<string[] | null>(null);
  return (
    <View style={{ flex: 1 }}>
      <Text
        style={[styles.bubbleText, styles.measure]}
        onTextLayout={(e) => {
          const all = e.nativeEvent.lines.map((l) => l.text.replace(/\s+$/, ''));
          const cut = all.slice(0, PILL_MAX_LINES);
          if (all.length > PILL_MAX_LINES && cut.length) cut[cut.length - 1] = `${cut[cut.length - 1]!.replace(/.{0,2}$/, '')}…`;
          setLines(cut);
        }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {text}
      </Text>
      {(lines ?? []).map((l, i) => (
        <View key={i} style={[styles.pillLine, i > 0 && { marginTop: -1 }]}>
          {i === 0 ? <View style={styles.pillTail} /> : null}
          <Text style={styles.bubbleText}>{l}</Text>
        </View>
      ))}
    </View>
  );
}

/** Primeros miembros del chat (para los avatares apilados). */
function useMemberPreview(conversationId: string) {
  return useQuery({
    queryKey: ['conv_member_preview', conversationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('conversation_members')
        .select('profile:profiles!conversation_members_user_id_fkey(id,display_name,avatar_key)')
        .eq('conversation_id', conversationId)
        .limit(3);
      if (error) throw new Error(error.message);
      return ((data ?? []) as unknown as { profile: { id: string; display_name: string; avatar_key: string | null } | null }[])
        .map((r) => r.profile)
        .filter((x): x is { id: string; display_name: string; avatar_key: string | null } => !!x);
    },
    staleTime: 5 * 60_000,
  });
}

function FeaturedCard({ item, userId, onPress }: { item: ChatListItem; userId: string; onPress: () => void }) {
  const title = chatTitle(item);
  const kind = kindOf(item);
  const m = item.last_message;
  const mine = m?.sender_id === userId;
  const isDm = item.conversation.type === 'dm';
  // Quién mandó el último mensaje: yo (mi foto), el otro del DM, o en un
  // grupo el remitente (se busca su perfil para tener la foto).
  const me = useSession((s) => s.profile);
  const groupSenderId = !mine && !isDm ? m?.sender_id : undefined;
  const groupSender = useQuery({
    queryKey: ['profile_avatar', groupSenderId],
    enabled: !!groupSenderId,
    queryFn: async () => {
      const { data } = await supabase.from('profiles').select('display_name,avatar_key').eq('id', groupSenderId as string).maybeSingle();
      return data as { display_name: string; avatar_key: string | null } | null;
    },
    staleTime: 10 * 60_000,
  });
  const senderName = mine
    ? (me?.display_name ?? 'Vos')
    : isDm
      ? title
      : (groupSender.data?.display_name ?? m?.sender_name ?? title);
  const senderAvatar = mine ? me?.avatar_key : isDm ? item.other_member?.avatar_key : groupSender.data?.avatar_key;
  const preview = chatPreview(item, userId).replace(/^[^:]+: /, '');
  const members = useMemberPreview(item.conversation.id);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir ${title}. Último mensaje de ${senderName}: ${preview}`}
      onPress={onPress}
      style={({ pressed }) => [styles.featured, { opacity: pressed ? 0.92 : 1 }]}
    >
      <View style={styles.featuredHead}>
        <LinearGradient colors={[palette.eventoBloque, palette.naranja]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.featuredIcon}>
          <KeyAvatar name={title} avatarKey={avatarKeyOf(item)} size={52} />
        </LinearGradient>
        <Text style={styles.featuredTitle} numberOfLines={2}>{title}</Text>
        <View style={styles.featuredStar}>
          <Ionicons name={isPinnedChat(item) ? 'star' : 'chevron-forward'} size={20} color={softUI.textPrimary} />
        </View>
      </View>

      <View style={styles.featuredMsg}>
        <KeyAvatar name={senderName} avatarKey={senderAvatar} size={46} />
        <PillLines text={preview} />
      </View>

      <View style={styles.featuredFoot}>
        <View style={styles.footPill}>
          <View style={{ flexDirection: 'row' }}>
            {(members.data ?? []).map((u, i) => (
              <View key={u.id} style={[styles.footAvatar, i > 0 && { marginLeft: -12 }]}>
                <KeyAvatar name={u.display_name} avatarKey={u.avatar_key} size={34} />
              </View>
            ))}
          </View>
          <Text style={styles.footPillText}>{ago(m?.created_at ?? item.conversation.last_message_at)}</Text>
          <UnreadBadge count={item.membership.unread_count} />
        </View>
        <View style={styles.footPill}>
          <View style={styles.footPillIcon}>
            <Ionicons name={kind.icon} size={17} color={softUI.textPrimary} />
          </View>
          <Text style={styles.footPillText}>{kind.label}</Text>
        </View>
      </View>
    </Pressable>
  );
}

function ChatCard({ item, onPress }: { item: ChatListItem; onPress: () => void }) {
  const title = chatTitle(item);
  const kind = kindOf(item);
  const unread = item.membership.unread_count;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir ${title}${unread ? `, ${unread} sin leer` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, { opacity: pressed ? 0.85 : 1 }]}
    >
      <KeyAvatar name={title} avatarKey={avatarKeyOf(item)} size={60} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[styles.cardTitle, unread > 0 && { fontFamily: fonts.bodyBold }]} numberOfLines={1}>{title}</Text>
        <View style={styles.cardMeta}>
          <Ionicons name="time-outline" size={15} color={softUI.textSecondary} />
          <Text style={styles.cardMetaText}>{ago(item.last_message?.created_at ?? item.conversation.last_message_at)}</Text>
          <UnreadBadge count={unread} />
        </View>
      </View>
      <View style={styles.kindIcon}>
        <Ionicons name={kind.icon} size={17} color={softUI.textPrimary} />
      </View>
      <View style={styles.kindLabel}>
        <Text style={styles.kindLabelText}>{kind.label}</Text>
      </View>
    </Pressable>
  );
}

export default function AllChatsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const userId = useSession((s) => s.session?.user.id) ?? '';
  const chats = useChats();
  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState('');

  const sorted = useMemo(() => {
    const list = [...(chats.data ?? [])].sort((x, y) =>
      (y.last_message?.created_at ?? y.conversation.last_message_at ?? '').localeCompare(
        x.last_message?.created_at ?? x.conversation.last_message_at ?? ''
      )
    );
    const term = q.trim().toLowerCase();
    return term ? list.filter((c) => chatTitle(c).toLowerCase().includes(term)) : list;
  }, [chats.data, q]);

  // Destacado: el más reciente con un mensaje (sin búsqueda activa).
  const featured = !q.trim() ? sorted.find((c) => !!c.last_message && !c.last_message.deleted_at) : undefined;
  const rest = featured ? sorted.filter((c) => c !== featured) : sorted;
  const open = (c: ChatListItem) => router.push(`/chat/${c.conversation.id}`);

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <Stack.Screen options={{ headerShown: false }} />
      <PageHeader
        title="Chats"
        onBack={() => router.back()}
        rightActions={
          <HeaderActionButton
            icon={searchOpen ? 'close' : 'search'}
            accessibilityLabel={searchOpen ? 'Cerrar búsqueda' : 'Buscar chats'}
            onPress={() => {
              setSearchOpen((v) => !v);
              setQ('');
            }}
          />
        }
      />
      {searchOpen ? (
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={softUI.textSecondary} />
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            placeholder="Buscar por nombre…"
            placeholderTextColor={softUI.textSecondary}
            selectionColor={softUI.textPrimary}
            style={styles.searchInput}
            accessibilityLabel="Buscar chats por nombre"
          />
        </View>
      ) : null}

      <FlatList
        data={rest}
        keyExtractor={(c) => c.conversation.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: spacing(3), paddingBottom: insets.bottom + spacing(8), gap: spacing(2.5) }}
        ListHeaderComponent={featured ? <FeaturedCard item={featured} userId={userId} onPress={() => open(featured)} /> : undefined}
        renderItem={({ item }) => <ChatCard item={item} onPress={() => open(item)} />}
        ListEmptyComponent={
          chats.isLoading ? (
            <View style={{ gap: spacing(2.5) }}>
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} style={{ height: 108, borderRadius: 40 }} />
              ))}
            </View>
          ) : featured ? undefined : (
            <Text style={styles.empty}>{q.trim() ? 'No encontramos chats con ese nombre.' : 'Todavía no tenés chats.'}</Text>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    marginHorizontal: spacing(4),
    marginBottom: spacing(3),
    height: 48,
    paddingHorizontal: spacing(4),
    borderRadius: 24,
    backgroundColor: softUI.bgCard,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 16,
    color: softUI.textPrimary,
    padding: 0,
  },
  featured: {
    backgroundColor: softUI.bgCard,
    borderRadius: 44,
    padding: spacing(6),
    gap: spacing(6),
    marginBottom: spacing(2.5),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
  },
  featuredHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(4),
  },
  featuredIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featuredTitle: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 22,
    lineHeight: 28,
    color: softUI.textPrimary,
  },
  featuredStar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    borderColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featuredMsg: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing(4),
  },
  measure: {
    position: 'absolute',
    left: PILL_PAD_H,
    right: PILL_PAD_H,
    opacity: 0,
  },
  pillLine: {
    alignSelf: 'flex-start',
    backgroundColor: palette.lila,
    borderRadius: 18,
    paddingHorizontal: PILL_PAD_H,
    paddingVertical: 5,
  },
  pillTail: {
    position: 'absolute',
    left: -5,
    top: 11,
    width: 14,
    height: 14,
    borderRadius: 2,
    backgroundColor: palette.lila,
    transform: [{ rotate: '45deg' }],
  },
  bubbleText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 17,
    lineHeight: 24,
    color: softUI.bgMain,
  },
  footAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: softUI.bgCard,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  featuredFoot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing(2),
  },
  footPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    height: 54,
    paddingLeft: spacing(1.5),
    paddingRight: spacing(4.5),
    borderRadius: 27,
    borderWidth: 1,
    borderColor: softUI.bgCardHover,
    backgroundColor: softUI.bgMain,
  },
  footPillIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footPillText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 15.5,
    color: softUI.textPrimary,
    marginLeft: 4,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    backgroundColor: softUI.bgCard,
    borderRadius: 40,
    paddingVertical: spacing(5),
    paddingLeft: spacing(5),
    paddingRight: spacing(4),
  },
  cardTitle: {
    fontFamily: fonts.bodyMedium,
    fontSize: 18,
    color: softUI.textPrimary,
  },
  cardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cardMetaText: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: softUI.textSecondary,
  },
  kindIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kindLabel: {
    height: 40,
    paddingHorizontal: spacing(3),
    borderRadius: 20,
    backgroundColor: softUI.bgCardHover,
    justifyContent: 'center',
    marginLeft: -spacing(2),
  },
  kindLabelText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13.5,
    color: softUI.textPrimary,
  },
  unread: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: softUI.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  unreadText: {
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    color: softUI.bgMain,
  },
  empty: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: softUI.textSecondary,
    textAlign: 'center',
    marginTop: spacing(10),
  },
});
