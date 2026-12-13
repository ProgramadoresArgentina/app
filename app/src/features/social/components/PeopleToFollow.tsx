/**
 * "Seguí también a:": cards horizontales con avatar, nombre, por qué te la
 * sugerimos (te sigue, misma provincia, mismo rol) y botón Seguir.
 */
import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, type ViewInstance } from 'react-native';
import { useRouter } from 'expo-router';

import { Skeleton } from '@/components/Effects';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { useSuggestedPeople } from '@/features/social/discover';
import { useFollowingIds, useToggleFollow } from '@/features/social/hooks';
import { fonts, softUI, spacing } from '@/theme';
import { openFrom } from '@/lib/expandTransition';

const CARD_W = 148;

export function PeopleToFollow({ title = 'Seguí también a:' }: { title?: string }) {
  const router = useRouter();
  const people = useSuggestedPeople(12);
  const following = useFollowingIds();
  const toggle = useToggleFollow();
  const followed = new Set(following.data ?? []);

  if (!people.isLoading && !(people.data ?? []).length) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      {people.isLoading ? (
        <View style={styles.list}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} style={[styles.card, { height: 196 }]} />
          ))}
        </View>
      ) : (
        <FlatList
          horizontal
          data={people.data}
          keyExtractor={(p) => p.id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const isFollowing = followed.has(item.id);
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.display_name}. ${item.reason}`}
                onPress={(ev) => openFrom(ev.currentTarget as unknown as ViewInstance, softUI.bgCard, () => router.push(`/user/${item.id}`), 24)}
                style={styles.card}
              >
                <KeyAvatar name={item.display_name} avatarKey={item.avatar_key} size={64} />
                <Text style={styles.name} numberOfLines={1}>
                  {item.display_name}
                </Text>
                <Text style={styles.reason} numberOfLines={2}>
                  {item.reason}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={isFollowing ? `Dejar de seguir a ${item.display_name}` : `Seguir a ${item.display_name}`}
                  onPress={() => toggle.mutate({ userId: item.id, follow: !isFollowing })}
                  style={[styles.btn, isFollowing && styles.btnOn]}
                >
                  <Text style={[styles.btnText, isFollowing && { color: softUI.textPrimary }]}>
                    {isFollowing ? 'Siguiendo' : 'Seguir'}
                  </Text>
                </Pressable>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginVertical: spacing(4),
  },
  title: {
    fontFamily: fonts.bodyBold,
    fontSize: 17,
    color: softUI.textPrimary,
    paddingHorizontal: spacing(4),
    marginBottom: spacing(3),
  },
  list: {
    flexDirection: 'row',
    gap: spacing(2.5),
    paddingHorizontal: spacing(4),
  },
  card: {
    width: CARD_W,
    alignItems: 'center',
    padding: spacing(4),
    borderRadius: 24,
    backgroundColor: softUI.bgCard,
  },
  name: {
    fontFamily: fonts.bodyBold,
    fontSize: 14.5,
    color: softUI.textPrimary,
    marginTop: spacing(3),
    maxWidth: CARD_W - spacing(6),
  },
  reason: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    lineHeight: 16,
    color: softUI.textSecondary,
    textAlign: 'center',
    marginTop: 2,
    minHeight: 32,
  },
  btn: {
    alignSelf: 'stretch',
    height: 34,
    borderRadius: 17,
    marginTop: spacing(3),
    backgroundColor: softUI.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnOn: {
    backgroundColor: softUI.bgCardHover,
  },
  btnText: {
    fontFamily: fonts.bodyBold,
    fontSize: 13.5,
    color: softUI.bgMain,
  },
});
