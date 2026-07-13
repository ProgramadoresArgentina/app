import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  withDelay,
} from 'react-native-reanimated';

import { Body } from '@/components/ui';
import { spacing, useTheme } from '@/theme';

function Dot({ delay, color }: { delay: number; color: string }) {
  const y = useSharedValue(0);
  const scale = useSharedValue(1);

  useEffect(() => {
    y.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(-6, { duration: 280 }),
          withTiming(0, { duration: 280 }),
        ),
        -1,
        false,
      ),
    );
    scale.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(1.3, { duration: 280 }),
          withTiming(1, { duration: 280 }),
        ),
        -1,
        false,
      ),
    );
  }, []);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: y.value }, { scale: scale.value }],
  }));

  return (
    <Animated.View
      style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }, style]}
    />
  );
}

export function TypingIndicator({ names }: { names: string[] }) {
  const t = useTheme();
  if (names.length === 0) return null;

  const label =
    names.length === 1
      ? `${names[0]} está escribiendo`
      : names.length === 2
        ? `${names[0]} y ${names[1]} están escribiendo`
        : 'Varios están escribiendo';

  return (
    <View
      accessibilityLabel={`${label}…`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing(2),
        paddingHorizontal: spacing(4),
        paddingVertical: spacing(2),
        transform: [],
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: 4,
          backgroundColor: t.colors.surface,
          borderRadius: 16,
          paddingHorizontal: 12,
          paddingVertical: 10,
        }}
      >
        <Dot delay={0} color={t.colors.primary} />
        <Dot delay={160} color={t.colors.primary} />
        <Dot delay={320} color={t.colors.primary} />
      </View>
      <Body muted style={{ fontSize: 13 }}>
        {label}
      </Body>
    </View>
  );
}
