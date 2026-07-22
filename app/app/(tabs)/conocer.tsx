/**
 * Conocer: directorio de la comunidad agrupado por rol (foto + nombre),
 * con scroll infinito. Por defecto busca en tu provincia; se puede
 * cambiar a otra o a "Todo el país". Cada fila abre el perfil (/user/[id]).
 */
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, SectionList, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { Body, Centered } from '@/components/ui';
import { CoinLoader } from '@/components/CoinLoader';
import { PixelTag } from '@/components/Badge';
import { PageHeader } from '@/components/PageHeader';
import { GlobalHeaderActions } from '@/components/GlobalHeaderActions';
import { UserRow } from '@/features/community/components/UserRow';
import { useCommunityUsers, type CommunityUser } from '@/features/community/useCommunityUsers';
import { ARGENTINA_PROVINCES, IT_ROLES } from '@/lib/itRoles';
import { useSession } from '@/stores/session';
import { fonts, softUI, spacing, tabAccentColors, useTheme } from '@/theme';

const NO_ROLE = 'Sin rol';
const ROLE_ORDER = [...IT_ROLES, NO_ROLE];
const ALL_PROVINCES = 'Todo el país';

function groupByRole(users: CommunityUser[]): { title: string; data: CommunityUser[] }[] {
  const buckets = new Map<string, CommunityUser[]>();
  for (const u of users) {
    const role = u.tech_stack?.[0] || NO_ROLE;
    const list = buckets.get(role) ?? [];
    list.push(u);
    buckets.set(role, list);
  }
  return ROLE_ORDER
    .filter((role) => buckets.has(role))
    .map((role) => ({ title: role, data: buckets.get(role)! }));
}

/** Explica el filtro activo y deja cambiar de provincia o ver todo el país. */
function ProvinceScopeBanner({
  province,
  onPress,
}: {
  province: string | null;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: spacing(2), marginBottom: spacing(1) }}>
      <Body muted style={{ fontSize: 12.5, lineHeight: 18 }}>
        Por defecto te mostramos gente de tu provincia. Tocá para buscar en otra o en todo el país.
      </Body>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cambiar la provincia de búsqueda"
        onPress={onPress}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing(2.5),
          backgroundColor: t.colors.surface,
          borderWidth: 1,
          borderColor: `${softUI.accent}55`,
          borderRadius: 12,
          paddingHorizontal: spacing(3),
          paddingVertical: spacing(2.5),
        }}
      >
        <Ionicons name="location" size={16} color={softUI.accent} />
        <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 14, color: t.colors.text, flex: 1 }} numberOfLines={1}>
          {province ?? ALL_PROVINCES}
        </Text>
        <PixelTag label={province ? 'Tu zona' : 'Nacional'} />
        <Ionicons name="chevron-down" size={16} color={t.colors.textMuted} />
      </Pressable>
    </View>
  );
}

function ProvincePickerModal({
  visible,
  selected,
  onSelect,
  onClose,
}: {
  visible: boolean;
  selected: string | null;
  onSelect: (province: string | null) => void;
  onClose: () => void;
}) {
  const t = useTheme();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000088' }}>
        <View style={{ backgroundColor: t.colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '70%' }}>
          <View style={{ padding: spacing(4), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.colors.border }}>
            <Body style={{ fontFamily: fonts.bodyMedium, textAlign: 'center' }}>Buscar en…</Body>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">
            {[null, ...ARGENTINA_PROVINCES].map((p) => (
              <Pressable
                key={p ?? '__all'}
                accessibilityRole="button"
                onPress={() => { onSelect(p); onClose(); }}
                style={{
                  paddingHorizontal: spacing(4),
                  paddingVertical: spacing(3),
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: t.colors.border,
                }}
              >
                <Body>{p ?? ALL_PROVINCES}</Body>
                {selected === p ? <Ionicons name="checkmark" size={18} color={softUI.accent} /> : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export default function ConocerScreen() {
  const t = useTheme();
  const router = useRouter();
  const myProvince = useSession((s) => s.profile?.province ?? null);
  const [province, setProvince] = useState<string | null>(myProvince);
  const [pickerOpen, setPickerOpen] = useState(false);

  const { users, loading, loadMore } = useCommunityUsers(true, province);

  const sections = useMemo(() => groupByRole(users), [users]);

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <PageHeader title="Conocer" accentColor={tabAccentColors.conocer} rightActions={<GlobalHeaderActions />} />

      <SectionList
        sections={sections}
        keyExtractor={(p) => p.id}
        onEndReachedThreshold={0.3}
        onEndReached={loadMore}
        stickySectionHeadersEnabled
        ListHeaderComponent={
          <View style={{ paddingHorizontal: spacing(4), paddingTop: spacing(4) }}>
            <ProvinceScopeBanner province={province} onPress={() => setPickerOpen(true)} />
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={{
            backgroundColor: t.colors.background,
            paddingHorizontal: spacing(4),
            paddingTop: spacing(3),
            paddingBottom: spacing(1),
          }}>
            <Text style={{
              fontFamily: fonts.pixel,
              fontSize: 9,
              color: softUI.accent,
              textTransform: 'uppercase',
              letterSpacing: 1,
            }}>
              {`${section.title} · ${section.data.length}`}
            </Text>
          </View>
        )}
        renderItem={({ item }) => (
          <UserRow
            user={item}
            accessibilityLabel={`Ver perfil de ${item.display_name}`}
            onPress={() => router.push(`/user/${item.id}`)}
            right={
              item.looking_for_work ? (
                <PixelTag label="Open to work" />
              ) : (
                <Ionicons name="chevron-forward" size={16} color={t.colors.textMuted} />
              )
            }
          />
        )}
        ListFooterComponent={
          loading && sections.length > 0 ? (
            <ActivityIndicator style={{ paddingVertical: spacing(3) }} color={softUI.accent} />
          ) : null
        }
        ListEmptyComponent={
          loading ? (
            <Centered>
              <CoinLoader size={90} />
              <Body muted>Cargando comunidad…</Body>
            </Centered>
          ) : (
            <Centered>
              <Body muted style={{ textAlign: 'center' }}>
                {province
                  ? `No encontramos a nadie en ${province} todavía. Probá con "Todo el país".`
                  : 'Todavía no hay más miembros para mostrar.'}
              </Body>
            </Centered>
          )
        }
        contentContainerStyle={{ flexGrow: 1, paddingBottom: spacing(10) }}
      />

      <ProvincePickerModal
        visible={pickerOpen}
        selected={province}
        onSelect={setProvince}
        onClose={() => setPickerOpen(false)}
      />
    </View>
  );
}
