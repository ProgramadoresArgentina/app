/**
 * Visor de imágenes a pantalla completa. Con varias imágenes es un carrusel
 * horizontal paginado con indicador "2 / 5" y puntos. Tocar fuera / la X o
 * deslizar hacia abajo cierra.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { fonts, softUI, spacing } from '@/theme';
import { Skeleton } from '@/components/Effects';

function Slide({ uri, width, height }: { uri: string; width: number; height: number }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      {!loaded ? <Skeleton style={{ width: width * 0.8, height: width * 0.8, borderRadius: 18 }} /> : null}
      <Image
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        cachePolicy="memory-disk"
        onLoad={() => setLoaded(true)}
      />
    </View>
  );
}

export function ImageViewer({
  uris,
  visible,
  initialIndex = 0,
  onClose,
}: {
  uris: string[];
  visible: boolean;
  initialIndex?: number;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(initialIndex);
  const listRef = useRef<FlatList<string>>(null);
  const dragY = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setIndex(initialIndex);
      dragY.value = 0;
    }
  }, [visible, initialIndex, dragY]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index) setIndex(i);
  };

  // Deslizar hacia abajo para cerrar.
  const pan = Gesture.Pan()
    .activeOffsetY([-12, 12])
    .failOffsetX([-20, 20])
    .onUpdate((e) => {
      dragY.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (e.translationY > 120 || e.velocityY > 900) runOnJS(onClose)();
      else dragY.value = withTiming(0, { duration: 180 });
    });

  const contentStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.value }] }));
  const bgStyle = useAnimatedStyle(() => ({ opacity: 1 - Math.min(0.7, dragY.value / 400) }));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: softUI.bgMain }, bgStyle]} />
        <GestureDetector gesture={pan}>
          <Animated.View style={[{ flex: 1 }, contentStyle]}>
            <FlatList
              ref={listRef}
              data={uris}
              keyExtractor={(u, i) => `${i}-${u}`}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              initialScrollIndex={Math.min(initialIndex, Math.max(0, uris.length - 1))}
              getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
              onScroll={onScroll}
              scrollEventThrottle={16}
              renderItem={({ item }) => <Slide uri={item} width={width} height={height} />}
            />
          </Animated.View>
        </GestureDetector>

        <View style={[styles.top, { paddingTop: insets.top + spacing(2) }]} pointerEvents="box-none">
          {uris.length > 1 ? (
            <View style={styles.counter}>
              <Text style={styles.counterText}>
                {index + 1} / {uris.length}
              </Text>
            </View>
          ) : (
            <View />
          )}
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} style={styles.close}>
            <Ionicons name="close" size={22} color={softUI.textPrimary} />
          </Pressable>
        </View>

        {uris.length > 1 ? (
          <View style={[styles.dots, { bottom: insets.bottom + spacing(6) }]} pointerEvents="none">
            {uris.map((u, i) => (
              <View key={`${i}-${u}`} style={[styles.dot, i === index && styles.dotOn]} />
            ))}
          </View>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  top: {
    position: 'absolute',
    left: spacing(4),
    right: spacing(4),
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  counter: {
    height: 32,
    paddingHorizontal: spacing(3),
    borderRadius: 16,
    backgroundColor: softUI.bgCard,
    justifyContent: 'center',
  },
  counterText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: softUI.textPrimary,
  },
  close: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: softUI.bgCardHover,
  },
  dotOn: {
    width: 18,
    backgroundColor: softUI.textPrimary,
  },
});
