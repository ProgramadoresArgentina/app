/**
 * Notas de voz estilo WhatsApp:
 *  - Mantené presionado el micrófono para grabar; al soltar se envía.
 *  - Deslizá a la izquierda para cancelar.
 *  - Deslizá hacia arriba hasta el candado para grabar sin mantener: ahí
 *    aparecen descartar, pausar/seguir y enviar.
 *  - Un toque corto muestra el aviso "Mantené presionado para grabar".
 *
 * `useVoiceRecorder` tiene la lógica (expo-audio); `MicButton` es el botón
 * con el gesto; `RecordingStrip` es lo que reemplaza al input mientras graba.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';

import { showToast } from '@/components/Toast';
import { sendMediaMessage } from '@/lib/sendQueue';
import { fonts, palette, softUI, spacing } from '@/theme';

const MAX_WAVEFORM_SAMPLES = 40;
const MIN_DURATION_MS = 700;
const CANCEL_X = 110;
const LOCK_Y = 90;
const BTN = 42;

export type RecMode = 'idle' | 'holding' | 'locked';

function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** dB de metering (≈ -60..0) → nivel 0-100 para la waveform. */
function meteringToLevel(db: number | undefined): number {
  if (db === undefined || db < -60) return 4;
  return Math.round(Math.min(100, Math.max(4, ((db + 60) / 60) * 100)));
}

const haptic = (style = Haptics.ImpactFeedbackStyle.Light) => void Haptics.impactAsync(style).catch(() => {});

export function useVoiceRecorder(conversationId: string, replyToId: string | undefined, onSent: () => void) {
  const recorder = useAudioRecorder({
    ...(RecordingPresets.HIGH_QUALITY as RecordingOptions),
    isMeteringEnabled: true,
  });
  const state = useAudioRecorderState(recorder, 100);
  const [mode, setModeState] = useState<RecMode>('idle');
  const modeRef = useRef<RecMode>('idle');
  const [paused, setPaused] = useState(false);
  const samplesRef = useRef<number[]>([]);
  const durationRef = useRef(0);
  const startingRef = useRef<Promise<boolean> | null>(null);
  const [levels, setLevels] = useState<number[]>([]);

  const setMode = (m: RecMode) => {
    modeRef.current = m;
    setModeState(m);
  };

  useEffect(() => {
    if (state.isRecording) {
      samplesRef.current.push(meteringToLevel(state.metering));
      durationRef.current = state.durationMillis;
      setLevels(samplesRef.current.slice(-40));
    }
  }, [state.isRecording, state.metering, state.durationMillis]);

  const reset = async () => {
    setMode('idle');
    setPaused(false);
    samplesRef.current = [];
    durationRef.current = 0;
    setLevels([]);
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
  };

  /**
   * Arranca a grabar. El modo pasa a 'holding' en el acto (así un toque
   * rápido puede frenarlo); si hay que pedir permiso, no graba (hay que
   * volver a mantener) y si ya se soltó mientras tanto, tampoco.
   */
  const start = useCallback((): Promise<boolean> => {
    samplesRef.current = [];
    durationRef.current = 0;
    setLevels([]);
    setPaused(false);
    setMode('holding');
    const p = (async () => {
      const current = await AudioModule.getRecordingPermissionsAsync();
      if (!current.granted) {
        const perm = await AudioModule.requestRecordingPermissionsAsync();
        if (!perm.granted) Alert.alert('Micrófono', 'Necesitamos permiso de micrófono para grabar notas de voz.');
        setMode('idle');
        return false;
      }
      if (modeRef.current === 'idle') return false;
      try {
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
        haptic(Haptics.ImpactFeedbackStyle.Medium);
        return true;
      } catch {
        await reset();
        Alert.alert('Error', 'No pudimos iniciar la grabación.');
        return false;
      }
    })();
    startingRef.current = p;
    return p;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder]);

  const stopRecorder = async () => {
    const ok = await (startingRef.current ?? Promise.resolve(false));
    startingRef.current = null;
    if (!ok) return false;
    try {
      await recorder.stop();
    } catch {
      /* ya estaba frenado */
    }
    return true;
  };

  const cancel = useCallback(async () => {
    if (modeRef.current === 'idle') return;
    setMode('idle');
    await stopRecorder();
    await reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = useCallback(async () => {
    if (modeRef.current === 'idle') return;
    setMode('idle');
    const durationMs = durationRef.current;
    const raw = samplesRef.current;
    const stopped = await stopRecorder();
    try {
      if (!stopped || durationMs < MIN_DURATION_MS) {
        showToast({ title: 'Mantené presionado para grabar', subtitle: 'Soltá para enviar la nota de voz', icon: 'mic' });
        return;
      }
      const uri = recorder.uri;
      if (!uri) throw new Error('Sin archivo de audio');
      const info = await FileSystem.getInfoAsync(uri, { size: true });
      const fileSize = (info as { size?: number }).size;
      if (!info.exists || !fileSize) throw new Error('Grabación vacía');

      const step = Math.max(1, raw.length / MAX_WAVEFORM_SAMPLES);
      const waveform: number[] = [];
      for (let i = 0; i < raw.length && waveform.length < MAX_WAVEFORM_SAMPLES; i += step) {
        waveform.push(raw[Math.floor(i)] ?? 4);
      }
      await sendMediaMessage(conversationId, { uri, mime: 'audio/m4a', ext: 'm4a', bytes: fileSize, durationMs, waveform }, { replyToId });
      onSent();
    } catch {
      Alert.alert('Error', 'No pudimos enviar la nota de voz. Probá de nuevo.');
    } finally {
      await reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, replyToId, onSent, recorder]);

  const lock = useCallback(() => {
    if (modeRef.current !== 'holding') return;
    setMode('locked');
    haptic(Haptics.ImpactFeedbackStyle.Medium);
  }, []);

  const togglePause = useCallback(() => {
    if (modeRef.current !== 'locked') return;
    if (paused) {
      recorder.record();
      setPaused(false);
    } else {
      recorder.pause();
      setPaused(true);
    }
  }, [paused, recorder]);

  return {
    mode,
    modeRef,
    paused,
    durationMs: state.durationMillis || durationRef.current,
    levels,
    start,
    send,
    cancel,
    lock,
    togglePause,
  };
}

export type VoiceRecorderApi = ReturnType<typeof useVoiceRecorder>;

/**
 * Botón de micrófono con el gesto de WhatsApp. Mientras se mantiene, crece y
 * sigue al dedo; arriba aparece el candado. Bloqueado, pasa a ser "enviar".
 */
export function MicButton({ rec, dragX, dragY }: { rec: VoiceRecorderApi; dragX: SharedValue<number>; dragY: SharedValue<number> }) {
  const holdingRef = useRef(false);
  const modeAtBegin = useRef<RecMode>('idle');

  const gesture = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .shouldCancelWhenOutside(false)
    .onBegin(() => {
      modeAtBegin.current = rec.modeRef.current;
      if (modeAtBegin.current !== 'idle') return;
      holdingRef.current = true;
      void rec.start().then((ok) => {
        if (!ok) holdingRef.current = false;
      });
    })
    .onUpdate((e) => {
      if (!holdingRef.current || rec.modeRef.current !== 'holding') return;
      const horizontal = Math.abs(e.translationX) > Math.abs(e.translationY);
      dragX.value = horizontal ? Math.min(0, e.translationX) : 0;
      dragY.value = horizontal ? 0 : Math.min(0, e.translationY);
      if (e.translationX < -CANCEL_X) {
        holdingRef.current = false;
        haptic(Haptics.ImpactFeedbackStyle.Heavy);
        void rec.cancel();
      } else if (e.translationY < -LOCK_Y) {
        holdingRef.current = false;
        rec.lock();
      }
    })
    .onFinalize(() => {
      dragX.value = withSpring(0, { damping: 18 });
      dragY.value = withSpring(0, { damping: 18 });
      if (modeAtBegin.current === 'locked') {
        // Ya bloqueado: el botón es "enviar".
        void rec.send();
        return;
      }
      if (holdingRef.current) {
        holdingRef.current = false;
        void rec.send();
      }
    });

  const active = rec.mode === 'holding';
  const btnStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: dragX.value },
      { translateY: dragY.value },
      { scale: withTiming(active ? 1.75 : 1, { duration: 160 }) },
    ],
  }));
  const lockStyle = useAnimatedStyle(() => ({
    opacity: interpolate(dragX.value, [-CANCEL_X * 0.6, 0], [0, 1], 'clamp'),
    transform: [{ translateY: Math.max(dragY.value * 0.6, -LOCK_Y * 0.6) }],
  }));

  return (
    <View style={{ width: BTN, height: BTN }}>
      {active ? (
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(100)} style={[styles.lockPill, lockStyle]} pointerEvents="none">
          <Ionicons name="lock-open-outline" size={17} color={softUI.textPrimary} />
          <Ionicons name="chevron-up" size={15} color={softUI.textSecondary} />
        </Animated.View>
      ) : null}
      <GestureDetector gesture={gesture}>
        <Animated.View
          accessible
          accessibilityRole="button"
          accessibilityLabel={rec.mode === 'locked' ? 'Enviar nota de voz' : 'Mantené presionado para grabar una nota de voz'}
          style={[styles.micBtn, rec.mode !== 'idle' ? styles.micBtnActive : null, btnStyle]}
        >
          <Ionicons
            name={rec.mode === 'locked' ? 'paper-plane' : 'mic'}
            size={rec.mode === 'locked' ? 18 : 22}
            color={rec.mode !== 'idle' ? softUI.bgMain : softUI.iconMuted}
          />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

function RecDot({ paused }: { paused: boolean }) {
  const o = useSharedValue(1);
  useEffect(() => {
    o.value = paused ? 1 : withRepeat(withSequence(withTiming(0.2, { duration: 500 }), withTiming(1, { duration: 500 })), -1);
  }, [paused, o]);
  const st = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View style={st}>
      <Ionicons name="mic" size={20} color={palette.rojo} />
    </Animated.View>
  );
}

/** Reemplaza al input mientras se graba. */
export function RecordingStrip({ rec, dragX }: { rec: VoiceRecorderApi; dragX: SharedValue<number> }) {
  const hintStyle = useAnimatedStyle(() => ({
    opacity: interpolate(dragX.value, [-CANCEL_X, -CANCEL_X * 0.3, 0], [0, 0.6, 1], 'clamp'),
    transform: [{ translateX: dragX.value * 0.55 }],
  }));
  const nudge = useSharedValue(0);
  useEffect(() => {
    nudge.value = withRepeat(withSequence(withTiming(-5, { duration: 600, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 600 })), -1);
  }, [nudge]);
  const chevronStyle = useAnimatedStyle(() => ({ transform: [{ translateX: nudge.value }] }));

  if (rec.mode === 'locked') {
    const bars = rec.levels.slice(-32);
    return (
      <Animated.View entering={FadeIn.duration(150)} style={styles.strip}>
        <Pressable accessibilityRole="button" accessibilityLabel="Descartar nota de voz" onPress={() => void rec.cancel()} hitSlop={8} style={styles.stripIcon}>
          <Ionicons name="trash-outline" size={21} color={palette.rojo} />
        </Pressable>
        <RecDot paused={rec.paused} />
        <Text style={styles.timer}>{formatDuration(rec.durationMs)}</Text>
        <View style={styles.liveWave}>
          {bars.map((lvl, i) => (
            <View key={i} style={[styles.liveBar, { height: Math.max(3, (lvl / 100) * 24) }]} />
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={rec.paused ? 'Seguir grabando' : 'Pausar grabación'}
          onPress={rec.togglePause}
          hitSlop={8}
          style={styles.stripIcon}
        >
          <Ionicons name={rec.paused ? 'mic' : 'pause'} size={21} color={rec.paused ? palette.rojo : softUI.textPrimary} />
        </Pressable>
      </Animated.View>
    );
  }

  return (
    <Animated.View entering={FadeIn.duration(120)} style={styles.strip}>
      <RecDot paused={false} />
      <Text style={styles.timer}>{formatDuration(rec.durationMs)}</Text>
      <Animated.View style={[styles.hint, hintStyle]}>
        <Animated.View style={chevronStyle}>
          <Ionicons name="chevron-back" size={16} color={softUI.textSecondary} />
        </Animated.View>
        <Text style={styles.hintText}>Deslizá para cancelar</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  micBtn: {
    width: BTN,
    height: BTN,
    borderRadius: BTN / 2,
    backgroundColor: `${softUI.textPrimary}1A`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micBtnActive: {
    backgroundColor: softUI.accent,
  },
  lockPill: {
    position: 'absolute',
    left: 0,
    bottom: BTN + 44,
    width: BTN,
    paddingVertical: spacing(2.5),
    borderRadius: BTN / 2,
    backgroundColor: softUI.bgCardHover,
    alignItems: 'center',
    gap: 4,
  },
  strip: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2.5),
    paddingHorizontal: spacing(3),
    borderRadius: 22,
    backgroundColor: `${softUI.textPrimary}17`,
    overflow: 'hidden',
  },
  stripIcon: {
    width: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timer: {
    fontFamily: fonts.bodyMedium,
    fontSize: 15,
    color: softUI.textPrimary,
    minWidth: 40,
  },
  hint: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  hintText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: softUI.textSecondary,
  },
  liveWave: {
    flex: 1,
    height: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2,
    overflow: 'hidden',
  },
  liveBar: {
    width: 3,
    borderRadius: 2,
    backgroundColor: softUI.textPrimary,
  },
});
