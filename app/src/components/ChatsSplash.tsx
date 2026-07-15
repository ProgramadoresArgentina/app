import { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, StyleSheet, View } from 'react-native';
import { CoinLoader } from '@/components/CoinLoader';

const { width: SCREEN_W } = Dimensions.get('window');
const COIN_SIZE = SCREEN_W * 0.38;
const MIN_SHOW_MS = 2000;

interface Props {
  visible: boolean;
}

export function ChatsSplash({ visible }: Props) {
  const shownAt = useRef(Date.now());
  const fadeOut = useRef(new Animated.Value(1)).current;
  const [mounted, setMounted] = useState(true);

  useEffect(() => {
    if (!visible) {
      const elapsed = Date.now() - shownAt.current;
      const delay = Math.max(0, MIN_SHOW_MS - elapsed);
      setTimeout(() => {
        Animated.timing(fadeOut, {
          toValue: 0,
          duration: 480,
          useNativeDriver: true,
        }).start(() => setMounted(false));
      }, delay);
    }
  }, [visible, fadeOut]);

  if (!mounted) return null;

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.container, { opacity: fadeOut }]} pointerEvents={visible ? 'auto' : 'none'}>
      {/* Máscara oscura: oscurece lo que haya detrás mientras carga, sin imagen de fondo. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(7,7,9,0.93)' }]} />

      <CoinLoader size={COIN_SIZE} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
  },
});
