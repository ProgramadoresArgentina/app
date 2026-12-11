import { FileAttachment } from '@/features/chat/components/AttachmentView';
import { ProfileActionButton } from '@/features/community/components/ProfileView';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';

import { Body, Button, ErrorBanner, Input, Screen } from '@/components/ui';
import { PageHeader } from '@/components/PageHeader';
import { SoftSwitch } from '@/components/SoftUI';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { isMembershipMuted, useMyMembership } from '@/features/chat/useChats';
import { extractUrls } from '@/features/chat/components/LinkPreview';
import { uploadAvatar } from '@/lib/avatar';
import { queryKeys } from '@/lib/queryClient';
import { useMediaUrl } from '@/lib/media';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { fonts, softUI, spacing, useTheme } from '@/theme';
import type { Attachment, Conversation, ConversationMember, MemberRole, NotifLevel, Profile } from '@/lib/types';
import { withPickerLoading } from '@/components/PickerLoading';

interface MemberWithProfile extends ConversationMember {
  profile: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_key'>;
}

interface AttachmentWithMeta extends Attachment {
  sender_name: string | null;
  message_id: string;
  message_created_at: string;
}

interface LinkWithMeta {
  url: string;
  sender_name: string | null;
  message_id: string;
  created_at: string;
}

const ROLE_LABELS: Record<MemberRole, string> = { owner: 'Creador', admin: 'Admin', moderator: 'Mod', member: '' };
const ROLE_ORDER: Record<MemberRole, number> = { owner: 0, admin: 1, moderator: 2, member: 3 };
const PAGE_SIZE = 20;
const MEMBER_STEP = 20;
const ATTACH_PAGE = 30;

type Tab = 'info' | 'media' | 'docs' | 'links';

function shortDate(iso: string) {
  return format(new Date(iso), "d MMM yyyy", { locale: es });
}

// ── Shared action row ──────────────────────────────────────────────
function ActionRow({ icon, label, onPress, danger, right }: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress?: () => void;
  danger?: boolean;
  right?: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing(3),
        paddingVertical: spacing(3),
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name={icon} size={20} color={danger ? t.colors.danger : t.colors.text} />
      <Body style={{ flex: 1, color: danger ? t.colors.danger : t.colors.text }}>{label}</Body>
      {right ?? (onPress && !danger ? <Ionicons name="chevron-forward" size={14} color={t.colors.textMuted} /> : null)}
    </Pressable>
  );
}

// ── Section card ───────────────────────────────────────────────────
function Card({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ backgroundColor: t.colors.surface, borderRadius: 14, borderWidth: 1, borderColor: t.colors.border, paddingHorizontal: spacing(4), marginBottom: spacing(3) }}>
      {children}
    </View>
  );
}

// ── Tab bar ────────────────────────────────────────────────────────
function TabBar({ tabs, active, onChange }: { tabs: { id: Tab; label: string }[]; active: Tab; onChange: (t: Tab) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.colors.border }}>
      {tabs.map((tab) => (
        <Pressable key={tab.id} accessibilityRole="tab" accessibilityState={{ selected: active === tab.id }} onPress={() => onChange(tab.id)} style={{ flex: 1, height: 52, justifyContent: 'center', alignItems: 'center', borderBottomWidth: active === tab.id ? 2 : 0, borderBottomColor: active === tab.id ? t.colors.text : 'transparent' }}>
          <Body style={{ fontSize: 15.5, fontFamily: active === tab.id ? fonts.bodyBold : fonts.bodyMedium, color: active === tab.id ? t.colors.text : t.colors.textMuted }}>
            {tab.label}
          </Body>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * Acceso al grupo: dos opciones fijas (Privado / Público) en vez de un
 * switch cuyo texto cambiaba, y "Pedir aprobación" con texto fijo. Cambia
 * al toque (optimista) y vuelve atrás si falla.
 */
function GroupAccessCard({
  conversation,
  conversationId,
  onChanged,
}: {
  conversation: Conversation;
  conversationId: string;
  onChanged: () => void;
}) {
  const [isPublic, setIsPublic] = useState(!!conversation.is_public);
  const [approval, setApproval] = useState(!!conversation.requires_approval);
  React.useEffect(() => setIsPublic(!!conversation.is_public), [conversation.is_public]);
  React.useEffect(() => setApproval(!!conversation.requires_approval), [conversation.requires_approval]);

  const save = async (patch: Partial<Pick<Conversation, 'is_public' | 'requires_approval'>>, revert: () => void) => {
    const { error } = await supabase.from('conversations').update(patch).eq('id', conversationId);
    if (error) {
      revert();
      Alert.alert('Error', error.message);
    } else onChanged();
  };

  const options = [
    { pub: false, icon: 'lock-closed-outline' as const, title: 'Privado', desc: 'Solo entra quien invite un admin' },
    { pub: true, icon: 'earth-outline' as const, title: 'Público', desc: 'Aparece en búsquedas y cualquiera puede unirse' },
  ];

  return (
    <View style={accessStyles.wrap}>
      <Text style={accessStyles.title}>Quién puede unirse</Text>
      <View style={{ flexDirection: 'row', gap: spacing(2) }}>
        {options.map((o) => {
          const sel = isPublic === o.pub;
          return (
            <Pressable
              key={o.title}
              accessibilityRole="radio"
              accessibilityState={{ selected: sel }}
              accessibilityLabel={`${o.title}: ${o.desc}`}
              onPress={() => {
                if (sel) return;
                setIsPublic(o.pub);
                void save({ is_public: o.pub }, () => setIsPublic(!o.pub));
              }}
              style={[accessStyles.option, sel && accessStyles.optionSel]}
            >
              <View style={accessStyles.optionHead}>
                <Ionicons name={o.icon} size={18} color={sel ? softUI.bgMain : softUI.textPrimary} />
                <Ionicons name={sel ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={sel ? softUI.bgMain : softUI.textSecondary} />
              </View>
              <Text style={[accessStyles.optionTitle, sel && { color: softUI.bgMain }]}>{o.title}</Text>
              <Text style={[accessStyles.optionDesc, sel && { color: `${softUI.bgMain}B3` }]}>{o.desc}</Text>
            </Pressable>
          );
        })}
      </View>
      {isPublic ? (
        <View style={accessStyles.approvalRow}>
          <Ionicons name="shield-checkmark-outline" size={20} color={softUI.textPrimary} />
          <View style={{ flex: 1 }}>
            <Text style={accessStyles.approvalTitle}>Pedir aprobación para entrar</Text>
            <Text style={accessStyles.approvalDesc}>
              {approval ? 'Activado: un admin acepta o rechaza cada solicitud.' : 'Desactivado: cualquiera entra al instante.'}
            </Text>
          </View>
          <SoftSwitch
            value={approval}
            onValueChange={(v) => {
              setApproval(v);
              void save({ requires_approval: v }, () => setApproval(!v));
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const accessStyles = StyleSheet.create({
  wrap: {
    backgroundColor: softUI.bgCard,
    borderRadius: softUI.radiusCard,
    padding: spacing(4),
    gap: spacing(3),
    marginBottom: spacing(3),
  },
  title: {
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    color: softUI.textPrimary,
  },
  option: {
    flex: 1,
    padding: spacing(3),
    borderRadius: 18,
    backgroundColor: softUI.bgCardHover,
    gap: 4,
  },
  optionSel: {
    backgroundColor: softUI.accent,
  },
  optionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  optionTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    color: softUI.textPrimary,
  },
  optionDesc: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    lineHeight: 17,
    color: softUI.textSecondary,
  },
  approvalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingTop: spacing(3),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: softUI.dividerSoft,
  },
  approvalTitle: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14.5,
    color: softUI.textPrimary,
  },
  approvalDesc: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    lineHeight: 17,
    color: softUI.textSecondary,
    marginTop: 2,
  },
});

const THUMB = 72;

// ── Card base compartida para fotos, docs y links ──────────────────
function InfoCard({
  children,
  right,
  onPress,
}: {
  children: React.ReactNode;
  right: React.ReactNode;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        backgroundColor: t.colors.surface,
        borderRadius: 14,
        marginBottom: spacing(2),
        overflow: 'hidden',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: t.colors.border,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {/* Miniatura izquierda */}
      <View style={{ width: THUMB, height: THUMB, backgroundColor: t.colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' }}>
        {children}
      </View>
      {/* Contenido derecho */}
      <View style={{ flex: 1, paddingHorizontal: spacing(3), justifyContent: 'center', gap: 3 }}>
        {right}
      </View>
    </Pressable>
  );
}

// ── Media ──────────────────────────────────────────────────────────
function MediaThumb({ item, onPress }: { item: AttachmentWithMeta; onPress: () => void }) {
  const t = useTheme();
  const { url } = useMediaUrl(item.storage_key);
  const isVideo = item.mime.startsWith('video/');
  return (
    <InfoCard onPress={onPress} right={
      <>
        <Body style={{ fontFamily: fonts.bodyMedium, fontSize: 13 }} numberOfLines={1}>
          {isVideo ? 'Video' : 'Imagen'}
        </Body>
        <Body muted style={{ fontSize: 12 }} numberOfLines={1}>{item.sender_name ?? '—'}</Body>
        <Body muted style={{ fontSize: 11 }}>{shortDate(item.message_created_at)}</Body>
      </>
    }>
      {url
        ? <Image source={{ uri: url }} style={{ width: THUMB, height: THUMB }} contentFit="cover" />
        : <Ionicons name="image-outline" size={26} color={t.colors.textMuted} />}
      {isVideo && (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Ionicons name="play-circle" size={24} color="rgba(255,255,255,0.9)" />
        </View>
      )}
    </InfoCard>
  );
}

// ── Doc ────────────────────────────────────────────────────────────
function DocItem({ item, onPress }: { item: AttachmentWithMeta; onPress: () => void }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  return (
    <View style={{ marginBottom: spacing(4), gap: spacing(2) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2) }}>
        <Body muted numberOfLines={1} style={{ flex: 1, fontSize: 12.5 }}>
          {item.sender_name ?? '—'} · {shortDate(item.message_created_at)}
        </Body>
        <Pressable accessibilityRole="button" accessibilityLabel="Ver en el chat" onPress={onPress} hitSlop={8}>
          <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12.5, color: t.colors.text }}>Ver en el chat</Text>
        </Pressable>
      </View>
      <FileAttachment attachment={item} isLocal={false} width={width - spacing(4) * 2} />
    </View>
  );
}

// ── Link ───────────────────────────────────────────────────────────
function LinkItem({ item, onPress }: { item: LinkWithMeta; onPress: () => void }) {
  const t = useTheme();
  let domain = item.url;
  try { domain = new URL(item.url).hostname.replace(/^www\./, ''); } catch {}
  return (
    <InfoCard
      onPress={onPress}
      right={
        <>
          <Body numberOfLines={1} style={{ fontFamily: fonts.bodyMedium, fontSize: 13 }}>{domain}</Body>
          <Body muted numberOfLines={1} style={{ fontSize: 11 }}>{item.url}</Body>
          <Body muted style={{ fontSize: 11 }}>{item.sender_name ?? '—'} · {shortDate(item.created_at)}</Body>
        </>
      }
    >
      <Ionicons name="link-outline" size={26} color={t.colors.primary} />
    </InfoCard>
  );
}

// ── Member row ─────────────────────────────────────────────────────
function MemberRow({ member, isMe, canAdmin, conversationId, onInvalidate, isMandatory }: {
  member: MemberWithProfile; isMe: boolean; canAdmin: boolean; conversationId: string; onInvalidate: () => void;
  /** Grupo obligatorio (General): nadie sale ni es expulsado (lo bloquea también la DB). */
  isMandatory: boolean;
}) {
  const t = useTheme();
  const router = useRouter();
  const roleLabel = ROLE_LABELS[member.role];

  const showMenu = () => {
    if (isMe) return;
    const items: { text: string; style?: 'destructive' | 'cancel'; onPress: () => void }[] = [
      { text: 'Ver perfil', onPress: () => router.push(`/user/${member.user_id}`) },
    ];
    if (canAdmin && member.role !== 'owner') {
      items.push({
        text: member.role === 'admin' ? 'Quitar admin' : 'Hacer admin',
        onPress: () => void supabase.rpc('set_member_role', { p_conversation_id: conversationId, p_user_id: member.user_id, p_role: member.role === 'admin' ? 'member' : 'admin' })
          .then(({ error }) => { if (error) Alert.alert('Error', error.message); else onInvalidate(); }),
      });
      if (member.role === 'member' && !isMandatory) {
        items.push({ text: 'Expulsar', style: 'destructive', onPress: () => void supabase.rpc('mod_kick_member', { p_conversation_id: conversationId, p_user_id: member.user_id }).then(({ error }) => { if (error) Alert.alert('Error', error.message); else onInvalidate(); }) });
      }
    }
    items.push({ text: 'Cancelar', style: 'cancel', onPress: () => {} });
    Alert.alert(member.profile.display_name, undefined, items);
  };

  return (
    <Pressable onPress={showMenu} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing(3), paddingVertical: spacing(2.5), opacity: pressed ? 0.6 : 1 })}>
      <KeyAvatar name={member.profile.display_name} avatarKey={member.profile.avatar_key} size={42} />
      <View style={{ flex: 1 }}>
        <Body style={{ fontFamily: fonts.bodyMedium }}>{isMe ? 'Vos' : member.profile.display_name}</Body>
        {null}
      </View>
      {roleLabel ? <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12, color: t.colors.textMuted }}>{roleLabel}</Text> : null}
    </Pressable>
  );
}

// ── Solicitudes de membresía ──────────────────────────────────────
interface MembershipRequest {
  id: string;
  user_id: string;
  status: 'pending' | 'approved' | 'rejected';
  message: string | null;
  created_at: string;
  profile: { display_name: string; username: string; avatar_key: string | null } | null;
}

function MembershipRequestsCard({ conversationId }: { conversationId: string }) {
  const t = useTheme();
  const qc = useQueryClient();
  const { data: requests, isLoading } = useQuery({
    queryKey: ['membership_requests', conversationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('membership_requests')
        .select('id,user_id,status,message,created_at,profile:profiles(display_name,username,avatar_key)')
        .eq('conversation_id', conversationId)
        .eq('status', 'pending')
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as MembershipRequest[];
    },
  });

  const decide = async (requestId: string, approved: boolean) => {
    const { error } = await supabase.rpc('decide_membership_request', {
      p_request_id: requestId,
      p_approved: approved,
    });
    if (error) { Alert.alert('Error', error.message); return; }
    void qc.invalidateQueries({ queryKey: ['membership_requests', conversationId] });
    void qc.invalidateQueries({ queryKey: queryKeys.chats });
  };

  if (isLoading || !requests || requests.length === 0) return null;

  return (
    <Card>
      <Body style={{ fontFamily: fonts.bodyMedium, paddingVertical: spacing(2) }}>
        Solicitudes de ingreso ({requests.length})
      </Body>
      {requests.map((req, i) => (
        <View
          key={req.id}
          style={{
            paddingVertical: spacing(2),
            borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth,
            borderTopColor: t.colors.border,
            gap: spacing(1.5),
          }}
        >
          <Body style={{ fontFamily: fonts.bodyMedium }}>
            {req.profile?.display_name ?? 'Usuario'}
          </Body>
          {req.message ? <Body muted style={{ fontSize: 13 }}>{req.message}</Body> : null}
          <View style={{ flexDirection: 'row', gap: spacing(2) }}>
            <Pressable
              onPress={() => void decide(req.id, true)}
              style={({ pressed }) => ({
                flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center',
                backgroundColor: t.colors.primary, opacity: pressed ? 0.7 : 1,
              })}
            >
              <Body style={{ fontFamily: fonts.bodyMedium, color: '#0D0F1C', fontSize: 13 }}>Aceptar</Body>
            </Pressable>
            <Pressable
              onPress={() => void decide(req.id, false)}
              style={({ pressed }) => ({
                flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center',
                backgroundColor: t.colors.surface, borderWidth: 1, borderColor: t.colors.border,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Body muted style={{ fontSize: 13 }}>Rechazar</Body>
            </Pressable>
          </View>
        </View>
      ))}
    </Card>
  );
}

// ── Main ───────────────────────────────────────────────────────────
export default function ConversationInfo() {
  const t = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const conversationId = id ?? '';
  const userId = useSession((s) => s.session?.user.id);
  const myProfile = useSession((s) => s.profile);

  const [tab, setTab] = useState<Tab>('info');
  const [editingMeta, setEditingMeta] = useState(false);
  const [metaTitle, setMetaTitle] = useState('');
  const [metaDesc, setMetaDesc] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const infoScrollRef = useRef<ScrollViewInstance>(null);
  const membersY = useRef(0);
  const searchY = useRef(0);
  const [visibleCount, setVisibleCount] = useState(MEMBER_STEP);

  useFocusEffect(useCallback(() => {
    return () => {
      setVisibleCount(MEMBER_STEP);
      setMemberSearch('');
    };
  }, []));

  const { data: conversation, error: convError, refetch } = useQuery({
    queryKey: queryKeys.conversation(conversationId),
    queryFn: async (): Promise<Conversation> => {
      const { data, error } = await supabase.from('conversations').select('*').eq('id', conversationId).single();
      if (error) throw new Error(error.message);
      return data as Conversation;
    },
  });

  // Membership actual del usuario (para estado de silencio)
  const { data: myMembership } = useMyMembership(conversationId);
  const isMuted = isMembershipMuted(myMembership);

  const { data: admins } = useQuery({
    queryKey: ['conv_admins', conversationId],
    queryFn: async (): Promise<MemberWithProfile[]> => {
      const { data, error } = await supabase
        .from('conversation_members')
        .select('*, profile:profiles!conversation_members_user_id_fkey(id,username,display_name,avatar_key)')
        .eq('conversation_id', conversationId)
        .in('role', ['owner', 'admin', 'moderator']);
      if (error) throw new Error(error.message);
      return (data as unknown as MemberWithProfile[]).sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
    },
  });

  const membersQuery = useInfiniteQuery({
    queryKey: ['conv_members', conversationId, memberSearch],
    queryFn: async ({ pageParam = 0 }) => {
      const term = memberSearch.trim().replace(/[%,()]/g, '');
      let q = supabase
        .from('conversation_members')
        .select(
          term
            ? '*, profile:profiles!conversation_members_user_id_fkey!inner(id,username,display_name,avatar_key)'
            : '*, profile:profiles!conversation_members_user_id_fkey(id,username,display_name,avatar_key)'
        )
        .eq('conversation_id', conversationId)
        .eq('role', 'member')
        .range(pageParam, pageParam + PAGE_SIZE - 1);
      if (term) {
        q = q.or(`username.ilike.%${term}%,display_name.ilike.%${term}%`, { referencedTable: 'profile' });
      }
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return { items: data as unknown as MemberWithProfile[], nextOffset: data.length === PAGE_SIZE ? pageParam + PAGE_SIZE : null };
    },
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    initialPageParam: 0,
    enabled: tab === 'info',
    // Mientras escribís, la lista no se vacía entre búsqueda y búsqueda.
    placeholderData: keepPreviousData,
  });

  // Media — paginada con info del remitente
  const mediaQuery = useInfiniteQuery({
    queryKey: ['conv_media', conversationId],
    queryFn: async ({ pageParam = 0 }) => {
      const { data, error } = await supabase
        .from('messages')
        .select('id,created_at,sender:profiles!messages_sender_id_fkey(display_name),attachments!inner(id,storage_key,mime,bytes,width,height,duration_ms,original_name,waveform,created_at,message_id)')
        .eq('conversation_id', conversationId)
        .in('attachments.mime', ['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/quicktime','video/webm'])
        .order('created_at', { ascending: false })
        .range(pageParam, pageParam + ATTACH_PAGE - 1);
      if (error) throw new Error(error.message);
      const items: AttachmentWithMeta[] = (data ?? []).flatMap((m: any) =>
        (m.attachments ?? []).map((a: any) => ({
          ...a,
          message_id: m.id,
          message_created_at: m.created_at,
          sender_name: m.sender?.display_name ?? null,
        }))
      );
      return { items, nextOffset: data.length === ATTACH_PAGE ? pageParam + ATTACH_PAGE : null };
    },
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    initialPageParam: 0,
    enabled: tab === 'media',
  });

  // Docs — paginados con info del remitente
  const docsQuery = useInfiniteQuery({
    queryKey: ['conv_docs', conversationId],
    queryFn: async ({ pageParam = 0 }) => {
      const { data, error } = await supabase
        .from('messages')
        .select('id,created_at,sender:profiles!messages_sender_id_fkey(display_name),attachments!inner(id,storage_key,mime,bytes,original_name,created_at,message_id,width,height,duration_ms,waveform)')
        .eq('conversation_id', conversationId)
        .not('attachments.mime', 'like', 'image/%')
        .not('attachments.mime', 'like', 'video/%')
        .not('attachments.mime', 'like', 'audio/%')
        .order('created_at', { ascending: false })
        .range(pageParam, pageParam + ATTACH_PAGE - 1);
      if (error) throw new Error(error.message);
      const items: AttachmentWithMeta[] = (data ?? []).flatMap((m: any) =>
        (m.attachments ?? []).map((a: any) => ({
          ...a,
          message_id: m.id,
          message_created_at: m.created_at,
          sender_name: m.sender?.display_name ?? null,
        }))
      );
      return { items, nextOffset: data.length === ATTACH_PAGE ? pageParam + ATTACH_PAGE : null };
    },
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    initialPageParam: 0,
    enabled: tab === 'docs',
  });

  // Links con info del remitente
  const { data: linkItems } = useQuery({
    queryKey: ['conv_links', conversationId],
    queryFn: async () => {
      const { data } = await supabase
        .from('messages')
        .select('id,created_at,body,sender:profiles!messages_sender_id_fkey(display_name)')
        .eq('conversation_id', conversationId)
        .not('body', 'is', null)
        .ilike('body', '%http%')
        .order('created_at', { ascending: false })
        .limit(100);
      const seen = new Set<string>();
      const result: LinkWithMeta[] = [];
      for (const msg of data ?? []) {
        if (!msg.body) continue;
        for (const url of extractUrls(msg.body)) {
          if (!seen.has(url)) {
            seen.add(url);
            result.push({
              url,
              message_id: msg.id,
              created_at: msg.created_at,
              sender_name: (msg as any).sender?.display_name ?? null,
            });
          }
        }
      }
      return result;
    },
    enabled: tab === 'links',
  });

  const invalidate = useCallback(() => {
    void qc.invalidateQueries({ queryKey: queryKeys.conversation(conversationId) });
    void qc.invalidateQueries({ queryKey: ['conv_admins', conversationId] });
    void qc.invalidateQueries({ queryKey: ['conv_members', conversationId] });
    void qc.invalidateQueries({ queryKey: queryKeys.chats });
    void qc.invalidateQueries({ queryKey: ['my_membership', conversationId] });
  }, [qc, conversationId]);

  const isGroup = conversation?.type !== 'dm';
  const myAdminEntry = admins?.find((m) => m.user_id === userId);
  const myMemberEntry = membersQuery.data?.pages.flatMap((p) => p.items).find((m) => m.user_id === userId);
  const me = myAdminEntry ?? myMemberEntry;
  const isAdmin = myProfile?.is_global_admin || me?.role === 'owner' || me?.role === 'admin' || false;
  const displayTitle = isGroup ? (conversation?.title ?? 'Grupo') : '';

  const updateMeta = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('conversations')
        .update({ title: metaTitle.trim(), description: metaDesc.trim() || null })
        .eq('id', conversationId);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { setEditingMeta(false); invalidate(); },
    onError: (err) => Alert.alert('Error', err instanceof Error ? err.message : 'No pudimos guardar.'),
  });

  const changeAvatar = async () => {
    const { granted } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!granted) return;
    // Ratio 16:5 ≈ 3.2:1 — coincide con el card de grupo en la lista (ancho completo × 110px)
    const result = await withPickerLoading(() => ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [16, 5] }));
    const asset = result.assets?.[0];
    if (result.canceled || !asset) return;
    try {
      const key = await uploadAvatar(asset.uri);
      const { error } = await supabase.from('conversations').update({ avatar_key: key }).eq('id', conversationId);
      if (error) throw new Error(error.message);
      invalidate();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'No pudimos cambiar la foto.');
    }
  };

  const leaveGroup = () => {
    Alert.alert('Salir del grupo', '¿Seguro?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Salir', style: 'destructive', onPress: async () => {
        const { error } = await supabase.from('conversation_members').delete().eq('conversation_id', conversationId).eq('user_id', userId ?? '');
        if (error) { Alert.alert('Error', 'No pudimos sacarte del grupo.'); return; }
        qc.invalidateQueries({ queryKey: queryKeys.chats });
        router.dismissAll();
      }},
    ]);
  };

  const muteAction = () => {
    if (isMuted) {
      void supabase.from('conversation_members')
        .update({ muted_until: null })
        .eq('conversation_id', conversationId)
        .eq('user_id', userId ?? '')
        .then(() => invalidate());
      return;
    }
    Alert.alert('Silenciar notificaciones', undefined, [
      { text: '8 horas', onPress: () => void supabase.from('conversation_members').update({ muted_until: new Date(Date.now() + 8 * 3_600_000).toISOString() }).eq('conversation_id', conversationId).eq('user_id', userId ?? '').then(() => invalidate()) },
      { text: '1 semana', onPress: () => void supabase.from('conversation_members').update({ muted_until: new Date(Date.now() + 7 * 86_400_000).toISOString() }).eq('conversation_id', conversationId).eq('user_id', userId ?? '').then(() => invalidate()) },
      { text: 'Siempre', onPress: () => void supabase.from('conversation_members').update({ muted_until: new Date(Date.now() + 100 * 365 * 86_400_000).toISOString() }).eq('conversation_id', conversationId).eq('user_id', userId ?? '').then(() => invalidate()) },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  const goToMessage = (messageId: string) => {
    router.push(`/chat/${conversationId}?scrollTo=${messageId}`);
  };

  const allMembers = membersQuery.data?.pages.flatMap((p) => p.items) ?? [];
  // En DMs, la info muestra a la otra persona (nombre, foto y acceso a su perfil).
  const otherMember = !isGroup ? allMembers.find((m) => m.user_id !== userId) : undefined;
  const headerName = isGroup ? displayTitle : (otherMember?.profile.display_name ?? 'Chat');
  const headerAvatarKey = isGroup ? conversation?.avatar_key : otherMember?.profile.avatar_key;

  const sortedMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return allMembers;
    return [...allMembers].sort((a, b) => {
      const aStart = a.profile.display_name.toLowerCase().startsWith(q) || a.profile.username.toLowerCase().startsWith(q) ? 0 : 1;
      const bStart = b.profile.display_name.toLowerCase().startsWith(q) || b.profile.username.toLowerCase().startsWith(q) ? 0 : 1;
      return aStart - bStart;
    });
  }, [allMembers, memberSearch]);

  const visibleMembers = sortedMembers.slice(0, visibleCount);
  const hasMoreMembers = visibleCount < sortedMembers.length || membersQuery.hasNextPage;
  const allMedia = mediaQuery.data?.pages.flatMap((p) => p.items) ?? [];
  const allDocs = docsQuery.data?.pages.flatMap((p) => p.items) ?? [];

  const tabs: { id: Tab; label: string }[] = [
    { id: 'info', label: 'Info' },
    { id: 'media', label: 'Fotos' },
    { id: 'docs', label: 'Docs' },
    { id: 'links', label: 'Links' },
  ];

  return (
    <Screen style={{ paddingTop: 0 }}>
      <Stack.Screen options={{ headerShown: false }} />
      <PageHeader onBack={() => router.back()} />

      {convError ? <ErrorBanner message="No pudimos cargar." onRetry={() => void refetch()} /> : null}

      {/* Header */}
      <View style={{ alignItems: 'center', gap: spacing(2), paddingVertical: spacing(4), paddingHorizontal: spacing(4), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.colors.border }}>
        <Pressable onPress={isGroup && isAdmin ? () => void changeAvatar() : undefined}>
          <KeyAvatar name={headerName} avatarKey={headerAvatarKey} size={76} />
          {isGroup && isAdmin && (
            <View style={{ position: 'absolute', right: 0, bottom: 0, width: 24, height: 24, borderRadius: 12, backgroundColor: t.colors.surfaceHigh, borderWidth: 1, borderColor: t.colors.border, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="camera-outline" size={13} color={t.colors.text} />
            </View>
          )}
        </Pressable>

        {editingMeta ? (
          <View style={{ width: '100%', gap: spacing(2) }}>
            <Input value={metaTitle} onChangeText={setMetaTitle} placeholder="Nombre del grupo" />
            <Input value={metaDesc} onChangeText={setMetaDesc} placeholder="Descripción (opcional)" multiline />
            <View style={{ flexDirection: 'row', gap: spacing(2) }}>
              <Button label="Cancelar" variant="ghost" onPress={() => setEditingMeta(false)} style={{ flex: 1 }} />
              <Button label="Guardar" onPress={() => updateMeta.mutate()} loading={updateMeta.isPending} style={{ flex: 1 }} />
            </View>
          </View>
        ) : (
          <View style={{ alignItems: 'center', gap: spacing(3) }}>
            <View style={{ alignItems: 'center', gap: 2 }}>
              <Text style={{ fontFamily: fonts.displayMedium, fontSize: 20, color: t.colors.text, textAlign: 'center' }}>{headerName}</Text>
              {isGroup && conversation?.description ? <Body muted style={{ fontSize: 13, textAlign: 'center' }}>{conversation.description}</Body> : null}
            </View>
            {isGroup && isAdmin ? (
              <ProfileActionButton
                icon="pencil-outline"
                label="Editar grupo"
                onPress={() => {
                  setMetaTitle(conversation?.title ?? '');
                  setMetaDesc(conversation?.description ?? '');
                  setEditingMeta(true);
                }}
              />
            ) : null}
          </View>
        )}

        {/* DM: acceso al perfil de la persona, debajo de la foto y el nombre */}
        {!isGroup && otherMember ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Ver perfil de ${headerName}`}
            onPress={() => router.push(`/user/${otherMember.user_id}`)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing(1.5),
              backgroundColor: t.colors.surfaceHigh,
              borderRadius: 999,
              paddingHorizontal: spacing(4),
              paddingVertical: spacing(1.5),
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Ionicons name="person-outline" size={14} color={t.colors.primary} />
            <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: t.colors.primary }}>
              Ver perfil
            </Text>
          </Pressable>
        ) : null}
      </View>

      <TabBar tabs={tabs} active={tab} onChange={setTab} />

      {/* INFO TAB */}
      {tab === 'info' && (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView ref={infoScrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: spacing(4), paddingBottom: spacing(30) }} onScroll={({ nativeEvent }) => {
          const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
          if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 200) {
            if (membersQuery.hasNextPage && !membersQuery.isFetchingNextPage) membersQuery.fetchNextPage();
          }
        }} scrollEventThrottle={400}>

          {/* Quién puede unirse (privado / público + aprobación) — solo admins */}
          {isGroup && isAdmin && conversation ? (
            <GroupAccessCard conversation={conversation} conversationId={conversationId} onChanged={invalidate} />
          ) : null}

          {/* Solicitudes de membresía — solo admins */}
          {isGroup && isAdmin && <MembershipRequestsCard conversationId={conversationId} />}

          {/* Notificaciones — context-aware */}
          <Card>
            <ActionRow
              icon={isMuted ? 'notifications-outline' : 'notifications-off-outline'}
              label={isMuted ? 'Desactivar silencio' : 'Silenciar notificaciones'}
              onPress={muteAction}
            />
          </Card>

          {/* Invitación (solo grupos, solo admin) */}
          {isGroup && conversation?.invite_code && (
            <Card>
              <ActionRow icon="link-outline" label="Copiar link de invitación"
                right={<Ionicons name="copy-outline" size={16} color={t.colors.textMuted} />}
                onPress={async () => { await Clipboard.setStringAsync(`paapp://join/${conversation.invite_code}`); Alert.alert('Listo', 'Link copiado.'); }} />
              {isAdmin && (
                <>
                  <ActionRow icon="refresh-outline" label="Regenerar link" onPress={async () => {
                    const { error } = await supabase.rpc('rotate_invite_code', { p_conversation_id: conversationId });
                    if (error) Alert.alert('Error', error.message); else { invalidate(); Alert.alert('Listo', 'Nuevo link generado.'); }
                  }} />
                  <ActionRow icon="person-add-outline" label="Agregar miembros" onPress={() => router.push({ pathname: '/add-members', params: { id: conversationId } })} />
                </>
              )}
            </Card>
          )}

          {/* Miembros en Info */}
          {isGroup && (
            <View style={{ marginBottom: spacing(3) }} onLayout={(e) => { membersY.current = e.nativeEvent.layout.y; }}>
              <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: t.colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: spacing(2) }}>
                Miembros
              </Text>
              {(admins ?? []).map((m) => (
                <MemberRow key={m.user_id} member={m} isMe={m.user_id === userId} canAdmin={isAdmin} conversationId={conversationId} onInvalidate={invalidate} isMandatory={!!conversation?.is_mandatory} />
              ))}
              <TextInput
                placeholder="Buscar miembro…"
                placeholderTextColor={t.colors.textMuted}
                value={memberSearch}
                onChangeText={setMemberSearch}
                onLayout={(e) => { searchY.current = e.nativeEvent.layout.y; }}
                onFocus={() => {
                  // Subir el buscador arriba para que el teclado no tape lo que escribís.
                  setTimeout(() => infoScrollRef.current?.scrollTo({ y: Math.max(0, membersY.current + searchY.current - spacing(3)), animated: true }), 250);
                }}
                returnKeyType="search"
                autoCorrect={false}
                style={{ backgroundColor: t.colors.surface, borderRadius: 10, paddingHorizontal: spacing(3), paddingVertical: spacing(2), color: t.colors.text, fontFamily: fonts.body, fontSize: 14, borderWidth: 1, borderColor: t.colors.border, marginVertical: spacing(2) }}
              />
              {visibleMembers.map((m) => (
                <MemberRow key={m.user_id} member={m} isMe={m.user_id === userId} canAdmin={isAdmin} conversationId={conversationId} onInvalidate={invalidate} isMandatory={!!conversation?.is_mandatory} />
              ))}
              {membersQuery.isFetchingNextPage && <ActivityIndicator style={{ marginVertical: spacing(3) }} color={t.colors.textMuted} />}
              {hasMoreMembers && !membersQuery.isFetchingNextPage && (
                <Pressable
                  onPress={() => {
                    const next = visibleCount + MEMBER_STEP;
                    setVisibleCount(next);
                    if (next >= allMembers.length && membersQuery.hasNextPage) {
                      void membersQuery.fetchNextPage();
                    }
                  }}
                  style={{ paddingVertical: spacing(2.5), alignItems: 'center' }}
                >
                  <Body muted style={{ fontSize: 13 }}>Ver más</Body>
                </Pressable>
              )}
            </View>
          )}

          {/* Grupo obligatorio (solo admins globales) */}
          {isGroup && myProfile?.is_global_admin && (
            <Card>
              <ActionRow
                icon="lock-closed-outline"
                label="Grupo obligatorio"
                right={
                  <Switch
                    value={conversation?.is_mandatory ?? false}
                    thumbColor={conversation?.is_mandatory ? softUI.bgMain : softUI.textPrimary}
                    onValueChange={async (v) => {
                      const { error } = await supabase
                        .from('conversations')
                        .update({ is_mandatory: v })
                        .eq('id', conversationId);
                      if (error) Alert.alert('Error', error.message);
                      else invalidate();
                    }}
                    trackColor={{ true: t.colors.primary, false: t.colors.surfaceHigh }}
                  />
                }
              />
            </Card>
          )}

          {/* Salir */}
          {isGroup && !conversation?.is_mandatory && (
            <Card>
              <ActionRow icon="exit-outline" label="Salir del grupo" danger onPress={leaveGroup} right={null} />
            </Card>
          )}
        </ScrollView>
        </KeyboardAvoidingView>
      )}

      {/* FOTOS TAB */}
      {tab === 'media' && (
        allMedia.length === 0 && !mediaQuery.isFetching
          ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Body muted>Sin fotos ni videos</Body></View>
          : <FlatList
              data={allMedia}
              keyExtractor={(a) => a.id}
              renderItem={({ item }) => <MediaThumb item={item} onPress={() => goToMessage(item.message_id)} />}
              contentContainerStyle={{ padding: spacing(3) }}
              onEndReached={() => { if (mediaQuery.hasNextPage) mediaQuery.fetchNextPage(); }}
              onEndReachedThreshold={0.3}
              ListFooterComponent={mediaQuery.isFetchingNextPage ? <ActivityIndicator style={{ margin: spacing(4) }} color={t.colors.textMuted} /> : null}
              removeClippedSubviews
            />
      )}

      {/* DOCS TAB */}
      {tab === 'docs' && (
        <FlatList
          data={allDocs}
          keyExtractor={(a) => a.id}
          renderItem={({ item }) => <DocItem item={item} onPress={() => goToMessage(item.message_id)} />}
          contentContainerStyle={{ padding: spacing(4) }}
          onEndReached={() => { if (docsQuery.hasNextPage) docsQuery.fetchNextPage(); }}
          onEndReachedThreshold={0.3}
          ListEmptyComponent={!docsQuery.isFetching ? <Body muted style={{ textAlign: 'center', marginTop: spacing(8) }}>Sin documentos</Body> : null}
          ListFooterComponent={docsQuery.isFetchingNextPage ? <ActivityIndicator style={{ margin: spacing(4) }} color={t.colors.textMuted} /> : null}
        />
      )}

      {/* LINKS TAB */}
      {tab === 'links' && (
        <FlatList
          data={linkItems ?? []}
          keyExtractor={(item) => item.url}
          renderItem={({ item }) => <LinkItem item={item} onPress={() => goToMessage(item.message_id)} />}
          contentContainerStyle={{ padding: spacing(3) }}
          ListEmptyComponent={<Body muted style={{ textAlign: 'center', marginTop: spacing(8) }}>Sin links compartidos</Body>}
        />
      )}
    </Screen>
  );
}
