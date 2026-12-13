/**
 * Reacciones de una publicación: ❤️ 🔥 👏 😂. Un solo sistema (no hay "me
 * gusta" aparte): el ❤️ usa wall_likes por dentro, así siguen funcionando
 * las notificaciones agrupadas de me gusta y el "A Lucía le gustó"; las otras
 * van a wall_reactions.
 *
 * Se ven como chips las que ya tienen reacciones (resaltadas si son tuyas,
 * tocá para quitar/poner) y un botón para abrir las cuatro opciones.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { ParticleBurst } from '@/components/Effects';
import { REACTIONS, useToggleReaction, type PostReactions, type Reaction } from '@/features/social/discover';
import { useToggleLike } from '@/features/social/hooks';
import { fonts, palette, softUI, spacing } from '@/theme';

const HEART = '❤️';
type Emoji = typeof HEART | Reaction;
const ALL: Emoji[] = [HEART, ...REACTIONS];

export function ReactionBar({
  postId,
  reactions,
  liked,
  likesCount,
  trailing,
}: {
  postId: string;
  reactions?: PostReactions;
  liked: boolean;
  likesCount: number;
  /** Algo a la derecha de la fila (ej. comentarios). */
  trailing?: React.ReactNode;
}) {
  const toggleReaction = useToggleReaction();
  const toggleLike = useToggleLike();
  const [picking, setPicking] = useState(false);
  const [burst, setBurst] = useState(0);
  // El conteo del ❤️ viene del servidor y "liked" cambia al toque (optimista):
  // hasta que llegue el conteo nuevo, lo corregimos en ±1.
  const [snap, setSnap] = useState({ count: likesCount, liked });
  if (snap.count !== likesCount) setSnap({ count: likesCount, liked });
  const delta = liked === snap.liked ? 0 : liked ? 1 : -1;

  const countOf = (e: Emoji) => (e === HEART ? Math.max(0, likesCount + delta) : reactions?.counts[e] ?? 0);
  const isMine = (e: Emoji) => (e === HEART ? liked : !!reactions?.mine.has(e));

  const react = (e: Emoji) => {
    const on = !isMine(e);
    if (e === HEART) {
      toggleLike.mutate({ postId, like: on });
    } else {
      toggleReaction.mutate({ postId, emoji: e, on });
    }
    if (on) {
      setBurst((b) => b + 1);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setPicking(false);
  };

  const used = ALL.filter((e) => countOf(e) > 0);

  return (
    <View style={styles.row}>
      {used.map((e) => (
        <Animated.View key={e} entering={FadeIn.duration(150)}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${e} ${countOf(e)}${isMine(e) ? ', reaccionaste' : ''}`}
            accessibilityState={{ selected: isMine(e) }}
            onPress={() => react(e)}
            hitSlop={3}
            style={[styles.chip, isMine(e) && styles.chipMine]}
          >
            <Text style={styles.emoji}>{e}</Text>
            <Text style={[styles.count, isMine(e) && { color: softUI.bgMain }]}>{countOf(e)}</Text>
          </Pressable>
        </Animated.View>
      ))}

      <View style={{ overflow: 'visible' }}>
        {picking ? (
          <Animated.View entering={FadeIn.duration(120)} exiting={FadeOut.duration(100)} style={styles.picker}>
            {ALL.map((e) => (
              <Pressable
                key={e}
                accessibilityRole="button"
                accessibilityLabel={`Reaccionar ${e}`}
                onPress={() => react(e)}
                hitSlop={4}
                style={[styles.pick, isMine(e) && styles.pickMine]}
              >
                <Text style={styles.pickEmoji}>{e}</Text>
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={() => setPicking(false)} hitSlop={6} style={styles.pick}>
              <Ionicons name="close" size={16} color={softUI.textSecondary} />
            </Pressable>
          </Animated.View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reaccionar"
            onPress={() => setPicking(true)}
            hitSlop={4}
            style={styles.add}
          >
            <Ionicons name="happy-outline" size={18} color={softUI.textPrimary} />
            {used.length === 0 ? <Text style={styles.addText}>Reaccionar</Text> : <Ionicons name="add" size={14} color={softUI.textPrimary} />}
          </Pressable>
        )}
        <ParticleBurst burstKey={burst} />
      </View>

      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing(2),
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: spacing(3),
    borderRadius: 17,
    backgroundColor: softUI.bgCardHover,
  },
  chipMine: {
    backgroundColor: softUI.accent,
  },
  emoji: {
    fontSize: 16,
  },
  count: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: softUI.textPrimary,
  },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 34,
    paddingHorizontal: spacing(3),
    borderRadius: 17,
    backgroundColor: softUI.bgCardHover,
  },
  addText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: softUI.textPrimary,
  },
  picker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 40,
    paddingHorizontal: spacing(1),
    borderRadius: 20,
    backgroundColor: softUI.bgCardHover,
  },
  pick: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickMine: {
    backgroundColor: `${palette.rojo}26`,
  },
  pickEmoji: {
    fontSize: 22,
  },
  trailing: {
    marginLeft: 'auto',
  },
});
