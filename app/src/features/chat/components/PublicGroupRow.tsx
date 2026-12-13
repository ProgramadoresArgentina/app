/**
 * Fila de grupo público: avatar y nombre; abajo, hasta 5 miembros apilados
 * con "N miembros · creado en mes año". A la derecha el estado: "Unirme"
 * (blanco, letra negra), "Pendiente" o "✓ Miembro" (abre el chat).
 */
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

import { showToast } from '@/components/Toast';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { useJoinPublicGroup, type PublicGroup } from '@/features/social/discover';
import { fonts, palette, softUI, spacing } from '@/theme';

const MINI = 22;

function MemberStack({ members }: { members: NonNullable<PublicGroup['member_preview']> }) {
  if (!members.length) return null;
  return (
    <View style={{ flexDirection: 'row', marginRight: spacing(2) }}>
      {members.slice(0, 5).map((m, i) => (
        <View key={m.id} style={[styles.mini, i > 0 && { marginLeft: -MINI * 0.38 }, { zIndex: 10 - i }]}>
          <KeyAvatar name={m.display_name} avatarKey={m.avatar_key} size={MINI} />
        </View>
      ))}
    </View>
  );
}

export function PublicGroupRow({ group }: { group: PublicGroup }) {
  const router = useRouter();
  const join = useJoinPublicGroup();
  const open = () => router.push(`/chat/${group.id}`);

  const doJoin = () =>
    join.mutate(group, {
      onSuccess: (r) => {
        if (r === 'joined') {
          showToast({ title: `Te uniste a ${group.title}`, icon: 'checkmark-circle-outline' });
          open();
        } else {
          showToast({ title: 'Solicitud enviada', subtitle: 'Te avisamos cuando un admin la acepte.', icon: 'time-outline' });
        }
      },
      onError: (e) => showToast({ title: 'No pudimos unirte', subtitle: e.message, icon: 'alert-circle-outline' }),
    });

  const created = group.created_at ? format(new Date(group.created_at), "MMM yyyy", { locale: es }).replace('.', '') : null;
  const count = `${group.member_count} ${group.member_count === 1 ? 'miembro' : 'miembros'}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${group.title}, ${count}${group.is_member ? ', ya sos parte' : ''}`}
      onPress={group.is_member ? open : undefined}
      style={styles.row}
    >
      <KeyAvatar name={group.title} avatarKey={group.avatar_key} size={52} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.title} numberOfLines={1}>
          {group.title}
        </Text>
        <View style={styles.metaRow}>
          <MemberStack members={group.member_preview ?? []} />
          <Text style={styles.meta} numberOfLines={1}>
            {count}
            {created ? ` · desde ${created}` : ''}
          </Text>
        </View>
      </View>

      {group.is_member ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Sos miembro, abrir chat" onPress={open} style={[styles.btn, styles.btnMember]}>
          <Ionicons name="checkmark" size={15} color={softUI.textPrimary} />
          <Text style={styles.btnText}>Miembro</Text>
        </Pressable>
      ) : group.request_pending ? (
        <View style={[styles.btn, styles.btnGhost]}>
          <Ionicons name="time-outline" size={15} color={softUI.textSecondary} />
          <Text style={[styles.btnText, { color: softUI.textSecondary }]}>Pendiente</Text>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={group.requires_approval ? 'Unirme (lo aprueba un admin)' : 'Unirme'}
          disabled={join.isPending}
          onPress={doJoin}
          style={[styles.btn, styles.btnPrimary]}
        >
          {join.isPending ? (
            <ActivityIndicator size="small" color={palette.pozo} />
          ) : (
            <Text style={[styles.btnText, { color: palette.pozo }]}>Unirme</Text>
          )}
        </Pressable>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3.5),
    paddingHorizontal: spacing(5),
    paddingVertical: spacing(3),
  },
  title: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: softUI.textPrimary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing(1.5),
  },
  mini: {
    borderRadius: MINI / 2 + 2,
    borderWidth: 2,
    borderColor: softUI.bgMain,
  },
  meta: {
    flexShrink: 1,
    fontFamily: fonts.body,
    fontSize: 13,
    color: softUI.textSecondary,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 34,
    minWidth: 92,
    paddingHorizontal: spacing(3.5),
    borderRadius: 17,
  },
  // Unirme: blanco con letra negra.
  btnPrimary: {
    backgroundColor: palette.blanco,
  },
  btnMember: {
    backgroundColor: softUI.bgCardHover,
  },
  btnGhost: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
  },
  btnText: {
    fontFamily: fonts.bodyBold,
    fontSize: 13.5,
    color: softUI.textPrimary,
  },
});
