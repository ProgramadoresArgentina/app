/**
 * Nota de voz estilo WhatsApp: play/pausa, waveform con punto de posición
 * (tocá o arrastrá para adelantar/retroceder), tiempo debajo (duración total
 * en reposo, posición al reproducir) y a la derecha el avatar de quien la
 * mandó con un micrófono — mientras se reproduce, el avatar pasa a ser el
 * botón de velocidad (1× / 1,5× / 2×).
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';

import { useMediaUrl } from '@/lib/media';
import { KeyAvatar } from './KeyAvatar';
import { fonts, palette, softUI, spacing } from '@/theme';
import type { Attachment } from '@/lib/types';

const LOCAL_PREFIX = 'local:';
const RATES = [1, 1.5, 2] as const;
const BAR_COUNT = 34;
const WAVE_H = 28;
const THUMB = 13;
const AVATAR = 44;
/** Cada cuánto el player informa la posición; entre medio se interpola. */
const TICK_MS = 100;

function formatSeconds(total: number): string {
  const s = Math.max(0, Math.floor(total));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function normalizeWaveform(waveform: number[] | null): number[] {
  if (!waveform || waveform.length === 0) {
    return Array.from({ length: BAR_COUNT }, (_, i) => 25 + ((i * 37) % 45));
  }
  const out: number[] = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    const idx = Math.floor((i / BAR_COUNT) * waveform.length);
    out.push(waveform[idx] ?? 0);
  }
  return out;
}

function rateLabel(r: number): string {
  return `${String(r).replace('.', ',')}×`;
}

export function VoiceNote({
  attachment,
  senderName,
  senderAvatarKey,
}: {
  attachment: Attachment;
  senderName: string;
  senderAvatarKey: string | null | undefined;
}) {
  const isLocal = attachment.storage_key.startsWith(LOCAL_PREFIX);
  const localUri = isLocal ? attachment.storage_key.slice(LOCAL_PREFIX.length) : null;
  const { url } = useMediaUrl(isLocal ? null : attachment.storage_key);
  const source = localUri ?? url;

  const player = useAudioPlayer(source ?? null, { updateInterval: TICK_MS });
  const status = useAudioPlayerStatus(player);
  const [rateIdx, setRateIdx] = useState(0);
  const [played, setPlayed] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);

  const durationSec = status.duration > 0 ? status.duration : (attachment.duration_ms ?? 0) / 1000;
  const fraction = durationSec > 0 ? Math.min(status.currentTime / durationSec, 1) : 0;
  const bars = normalizeWaveform(attachment.waveform);
  const rate = RATES[rateIdx] ?? 1;
  const started = status.playing || status.currentTime > 0.05;

  // Progreso fluido: cada tick anima linealmente hasta la próxima posición.
  const progress = useSharedValue(0);
  const [waveW, setWaveW] = useState(0);
  const waveWv = useSharedValue(0);
  useEffect(() => {
    if (scrubbing) return;
    if (status.playing && durationSec > 0) {
      const ahead = Math.min(1, (status.currentTime + (TICK_MS / 1000) * rate * 1.2) / durationSec);
      progress.value = withTiming(ahead, { duration: TICK_MS * 1.2, easing: Easing.linear });
    } else {
      cancelAnimation(progress);
      progress.value = withTiming(status.didJustFinish ? 0 : fraction, { duration: 120 });
    }
  }, [status.currentTime, status.playing, status.didJustFinish, durationSec, fraction, rate, progress, scrubbing]);

  const playedStyle = useAnimatedStyle(() => ({ width: progress.value * waveWv.value }));
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.value * waveWv.value - THUMB / 2 }],
  }));
  const loading = !source || (status.isBuffering && !status.playing && !status.isLoaded);

  const togglePlay = () => {
    if (!source) return;
    if (status.playing) {
      player.pause();
    } else {
      if (status.didJustFinish || (durationSec > 0 && status.currentTime >= durationSec - 0.1)) {
        player.seekTo(0);
      }
      player.setPlaybackRate(rate);
      player.play();
      setPlayed(true);
    }
  };

  const cycleRate = () => {
    const next = (rateIdx + 1) % RATES.length;
    setRateIdx(next);
    player.setPlaybackRate(RATES[next] ?? 1);
  };

  const seekTo = (f: number) => {
    setScrubbing(false);
    if (!source || durationSec <= 0) return;
    player.seekTo(Math.max(0, Math.min(1, f)) * durationSec);
  };

  // Tocar o arrastrar sobre la waveform mueve la posición.
  const scrub = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-6, 6])
    .failOffsetY([-12, 12])
    .onStart((e) => {
      setScrubbing(true);
      cancelAnimation(progress);
      progress.value = Math.max(0, Math.min(1, e.x / Math.max(1, waveW)));
    })
    .onUpdate((e) => {
      progress.value = Math.max(0, Math.min(1, e.x / Math.max(1, waveW)));
    })
    .onEnd((e) => seekTo(e.x / Math.max(1, waveW)))
    .onFinalize(() => setScrubbing(false));
  const tap = Gesture.Tap()
    .runOnJS(true)
    .maxDuration(400)
    .onEnd((e, success) => {
      if (success) seekTo(e.x / Math.max(1, waveW));
    });
  const waveGesture = Gesture.Race(scrub, tap);

  const timeLabel = started ? formatSeconds(status.currentTime) : formatSeconds(durationSec);

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pausar nota de voz' : 'Reproducir nota de voz'}
        onPress={togglePlay}
        disabled={!source}
        hitSlop={8}
        style={styles.play}
      >
        {loading ? (
          <ActivityIndicator size="small" color={softUI.textPrimary} />
        ) : (
          <Ionicons name={status.playing ? 'pause' : 'play'} size={30} color={softUI.textPrimary} />
        )}
      </Pressable>

      <View style={{ flex: 1, gap: 3 }}>
        <GestureDetector gesture={waveGesture}>
          <View
            accessibilityLabel="Forma de onda; tocá para adelantar"
            onLayout={(e) => {
              setWaveW(e.nativeEvent.layout.width);
              waveWv.value = e.nativeEvent.layout.width;
            }}
            style={{ height: WAVE_H, justifyContent: 'center' }}
          >
            <View style={styles.bars}>
              {bars.map((level, i) => (
                <View key={i} style={[styles.bar, { height: Math.max(3, (level / 100) * WAVE_H), backgroundColor: `${softUI.textPrimary}59` }]} />
              ))}
            </View>
            <Animated.View style={[styles.playedClip, playedStyle]}>
              <View style={[styles.bars, { width: waveW }]}>
                {bars.map((level, i) => (
                  <View key={i} style={[styles.bar, { height: Math.max(3, (level / 100) * WAVE_H), backgroundColor: palette.feedAzul }]} />
                ))}
              </View>
            </Animated.View>
            <Animated.View pointerEvents="none" style={[styles.thumb, thumbStyle]} />
          </View>
        </GestureDetector>
        <Text style={styles.time}>{timeLabel}</Text>
      </View>

      {started ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Velocidad de reproducción ${rateLabel(rate)}`}
          onPress={cycleRate}
          hitSlop={6}
          style={styles.rate}
        >
          <Text style={styles.rateText}>{rateLabel(rate)}</Text>
        </Pressable>
      ) : (
        <View style={{ width: AVATAR, height: AVATAR }}>
          <KeyAvatar name={senderName} avatarKey={senderAvatarKey} size={AVATAR} />
          <View style={styles.micBadge}>
            <Ionicons name="mic" size={13} color={played ? palette.feedAzul : palette.verde} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2.5),
    width: 260,
    paddingVertical: spacing(1),
  },
  play: {
    width: 34,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bars: {
    flexDirection: 'row',
    alignItems: 'center',
    height: WAVE_H,
    gap: 2,
  },
  bar: {
    flex: 1,
    borderRadius: 2,
  },
  playedClip: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  thumb: {
    position: 'absolute',
    left: 0,
    top: (WAVE_H - THUMB) / 2,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: palette.feedAzul,
  },
  time: {
    fontFamily: fonts.bodyMedium,
    fontSize: 11.5,
    color: softUI.textSecondary,
  },
  rate: {
    width: AVATAR,
    height: 30,
    borderRadius: 15,
    backgroundColor: `${softUI.textPrimary}26`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rateText: {
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    color: softUI.textPrimary,
  },
  micBadge: {
    position: 'absolute',
    left: -6,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: softUI.bgCard,
  },
});
