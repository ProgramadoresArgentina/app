/**
 * Botón de me gusta de los posts. Al DAR like (no al quitarlo) lanza la
 * ráfaga de corazones flotando (ParticleBurst) y hace un pequeño "pop".
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { ParticleBurst } from '@/components/Effects';
import { useToggleLike } from '@/features/social/hooks';
import { fonts, palette, softUI, spacing } from '@/theme';

export function LikeButton({
  postId,
  liked,
  count,
  size = 'md',
}: {
  postId: string;
  liked: boolean;
  count: number;
  size?: 'sm' | 'md';
}) {
  const toggle = useToggleLike();
  const [burst, setBurst] = useState(0);
  const scale = useSharedValue(1);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const onPress = () => {
    const like = !liked;
    toggle.mutate({ postId, like });
    if (like) {
      setBurst((b) => b + 1);
      scale.value = withSequence(withTiming(1.35, { duration: 110 }), withSpring(1, { damping: 12, stiffness: 260 }));
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  };

  const sm = size === 'sm';
  return (
    <View style={{ overflow: 'visible' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={liked ? 'Quitar me gusta' : 'Me gusta'}
        accessibilityState={{ selected: liked }}
        onPress={onPress}
        hitSlop={4}
        style={({ pressed }) => [styles.pill, sm && styles.pillSm, liked && styles.pillOn, { opacity: pressed ? 0.8 : 1 }]}
      >
        <Animated.View style={iconStyle}>
          <Ionicons name={liked ? 'heart' : 'heart-outline'} size={sm ? 15 : 17} color={liked ? palette.rojo : softUI.textPrimary} />
        </Animated.View>
        <Text style={[styles.text, sm && { fontSize: 13 }]}>{count > 0 ? count : 'Me gusta'}</Text>
      </Pressable>
      <ParticleBurst burstKey={burst} />
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: spacing(3.5),
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.bgCard,
  },
  pillSm: {
    height: 32,
    paddingHorizontal: spacing(3),
    backgroundColor: softUI.bgCardHover,
  },
  pillOn: {
    backgroundColor: `${palette.rojo}26`,
  },
  text: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13.5,
    color: softUI.textPrimary,
  },
});
