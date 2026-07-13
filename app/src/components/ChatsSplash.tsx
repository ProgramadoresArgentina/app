import { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';

const { width: SCREEN_W } = Dimensions.get('window');
const COIN_SIZE = SCREEN_W * 0.38;
const MIN_SHOW_MS = 2000;

const coinVideo = require('../../assets/coin.webm');

interface Props {
  visible: boolean;
}

export function ChatsSplash({ visible }: Props) {
  const shownAt = useRef(Date.now());
  const fadeOut = useRef(new Animated.Value(1)).current;
  const [mounted, setMounted] = useState(true);

  const player = useVideoPlayer(coinVideo, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });

  // En web, VideoView monta el <video> real después de crearse el player,
  // así que el play() del setup callback puede perderse: reintentamos al montar.
  useEffect(() => {
    player.play();
  }, [player]);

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
      <Image
        source={require('../../assets/banner-bg-dark.png')}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        contentPosition="center"
        cachePolicy="memory-disk"
      />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(14,17,22,0.88)' }]} />

      <VideoView
        style={styles.coin}
        player={player}
        contentFit="contain"
        nativeControls={false}
        pointerEvents="none"
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
  },
  coin: {
    width: COIN_SIZE,
    height: COIN_SIZE,
  },
});
