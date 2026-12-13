/**
 * Pantalla para enviar el primer mensaje a un usuario sin crear el DM hasta el envío.
 * Si ya existe un DM con ese usuario, redirige directamente a él.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { Avatar, Body, ErrorBanner, Title } from '@/components/ui';
import { PageHeader } from '@/components/PageHeader';
import { useMediaUrl } from '@/lib/media';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { fonts, softUI, spacing } from '@/theme';
import { ensureChatAtTop, sendTextMessage } from '@/lib/sendQueue';
import { usePublicProfile } from '@/features/community/hooks';

export default function PendingDmScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const myId = useSession((s) => s.session?.user.id);
  const profile = usePublicProfile(userId);
  const avatar = useMediaUrl(profile.data?.avatar_key);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const inputRef = useRef<TextInputInstance>(null);
  // Espacio abajo = alto del teclado (o el inset de abajo si está cerrado).
  const { height: kbHeight } = useReanimatedKeyboardAnimation();
  const spacerStyle = useAnimatedStyle(() => ({ height: Math.max(-kbHeight.value, insets.bottom) }));

  // Redirigir si ya existe un DM
  useEffect(() => {
    if (!myId || !userId) return;
    supabase
      .from('conversation_members')
      .select('conversation_id,conversation:conversations!inner(id,type)')
      .eq('user_id', myId)
      .then(async ({ data }) => {
        if (!data) return;
        const myConvIds = data.map((r: any) => r.conversation_id);
        if (myConvIds.length === 0) return;
        const { data: existing } = await supabase
          .from('conversation_members')
          .select('conversation_id,conversation:conversations!inner(id,type)')
          .eq('user_id', userId)
          .in('conversation_id', myConvIds)
          .eq('conversation.type', 'dm')
          .maybeSingle();
        if (existing) {
          router.replace(`/chat/${(existing as any).conversation_id}`);
        }
      });
  }, [myId, userId]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending || !userId || !myId) return;
    setSending(true);
    try {
      const { data, error } = await supabase.rpc('create_dm', { p_other_user: userId });
      if (error) throw error;
      const convId = data as string;

      // El chat todavía no está en el cache de la lista (recién se creó), así
      // que lo insertamos al tope ya mismo con lo que tenemos a mano — si
      // esperáramos el refetch por realtime, hay una carrera donde puede
      // tardar en aparecer arriba o no aparecer hasta volver a la lista.
      if (profile.data) {
        const now = new Date().toISOString();
        ensureChatAtTop({
          conversation: {
            id: convId,
            type: 'dm',
            title: null,
            description: null,
            avatar_key: null,
            created_by: myId,
            is_public: false,
            is_mandatory: false,
            requires_approval: false,
            pinned_until: null,
            topic: null,
            invite_code: null,
            pinned_message_id: null,
            pinned_message_expires_at: null,
            last_message_at: now,
            created_at: now,
          },
          membership: {
            role: 'member',
            unread_count: 0,
            muted_until: null,
            last_read_at: now,
            notif_level: 'all',
            mentioned: false,
          },
          last_message: null,
          other_member: {
            id: profile.data.id,
            username: profile.data.username,
            display_name: profile.data.display_name,
            avatar_key: profile.data.avatar_key,
            last_seen_at: profile.data.last_seen_at,
            show_presence: profile.data.show_presence,
          },
          other_member_last_read_at: null,
        });
      }

      sendTextMessage(convId, body);
      router.replace(`/chat/${convId}`);
    } catch {
      Alert.alert('Error', 'No pudimos enviar el mensaje. Intentá de nuevo.');
      setSending(false);
    }
  };

  const canSend = text.trim().length > 0;
  const displayName = profile.data?.display_name ?? '…';

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <Stack.Screen options={{ headerShown: false }} />
      <PageHeader title={displayName} onBack={() => router.back()} />

      {profile.error ? <ErrorBanner message="No pudimos cargar el perfil." /> : null}

      {/* Header del usuario (se achica con el teclado abierto: el espacio flexible absorbe) */}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing(2), paddingHorizontal: spacing(6) }}>
        <Avatar name={displayName} uri={avatar.url} loading={avatar.isLoading} size={72} />
        <Title style={{ fontSize: 22 }}>{displayName}</Title>
        {profile.data?.province ? (
          <Body muted style={{ fontSize: 13 }}>
            📍 {profile.data.province}
          </Body>
        ) : null}
        <Body muted style={{ textAlign: 'center', fontSize: 13, maxWidth: 260 }}>
          Tu primer mensaje iniciará una conversación privada.
        </Body>
      </View>

      {/* Composer: sube con el teclado (mismo patrón que el detalle de un post) */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: spacing(2),
          paddingHorizontal: spacing(3),
          paddingVertical: spacing(2),
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: softUI.borderSoft,
          backgroundColor: softUI.bgMain,
        }}
      >
        <TextInput
          ref={inputRef}
          placeholder="Escribí tu mensaje…"
          placeholderTextColor={softUI.textSecondary}
          selectionColor={softUI.textPrimary}
          value={text}
          onChangeText={setText}
          multiline
          style={{
            flex: 1,
            maxHeight: 120,
            backgroundColor: softUI.bgCard,
            borderRadius: 22,
            paddingHorizontal: spacing(4),
            paddingTop: spacing(2.5),
            paddingBottom: spacing(2.5),
            color: softUI.textPrimary,
            fontFamily: fonts.body,
            fontSize: 15,
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Enviar mensaje"
          onPress={() => void send()}
          disabled={!canSend || sending}
          style={({ pressed }) => ({
            width: 42,
            height: 42,
            borderRadius: 21,
            backgroundColor: canSend ? softUI.accent : softUI.bgCard,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.75 : 1,
          })}
        >
          <Ionicons name="paper-plane" size={18} color={canSend ? softUI.bgMain : softUI.textSecondary} />
        </Pressable>
      </View>
      <Animated.View style={spacerStyle} />
    </View>
  );
}
