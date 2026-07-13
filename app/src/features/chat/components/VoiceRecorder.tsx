import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';

import { Ionicons } from '@expo/vector-icons';
import { Body } from '@/components/ui';
import { sendMediaMessage } from '@/lib/sendQueue';
import { fonts, spacing, useTheme } from '@/theme';

const MAX_WAVEFORM_SAMPLES = 40;

function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** dB de metering (≈ -60..0) → nivel 0-100 para la waveform. */
function meteringToLevel(db: number | undefined): number {
  if (db === undefined || db < -60) return 4;
  return Math.round(Math.min(100, Math.max(4, ((db + 60) / 60) * 100)));
}

export function VoiceRecorder({
  conversationId,
  replyToId,
  onFinish,
}: {
  conversationId: string;
  replyToId?: string;
  onFinish: () => void;
}) {
  const t = useTheme();
  const recorder = useAudioRecorder({
    ...(RecordingPresets.HIGH_QUALITY as RecordingOptions),
    isMeteringEnabled: true,
  });
  const state = useAudioRecorderState(recorder, 150);
  const samplesRef = useRef<number[]>([]);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Micrófono', 'Necesitamos permiso de micrófono para grabar notas de voz.');
        onFinish();
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      if (cancelled) return;
      await recorder.prepareToRecordAsync();
      recorder.record();
      setStarted(true);
    })().catch(() => {
      Alert.alert('Error', 'No pudimos iniciar la grabación.');
      onFinish();
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Muestreo de niveles para la waveform.
  useEffect(() => {
    if (state.isRecording) {
      samplesRef.current.push(meteringToLevel(state.metering));
    }
  }, [state.isRecording, state.metering, state.durationMillis]);

  const stopAndSend = async () => {
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const uri = recorder.uri;
      if (!uri) throw new Error('Sin archivo de audio');
      const info = await FileSystem.getInfoAsync(uri, { size: true });
      const fileSize = (info as any).size as number | undefined;
      if (!info.exists || !fileSize) throw new Error('Grabación vacía');

      // Reducir a MAX_WAVEFORM_SAMPLES muestras representativas.
      const raw = samplesRef.current;
      const step = Math.max(1, raw.length / MAX_WAVEFORM_SAMPLES);
      const waveform: number[] = [];
      for (let i = 0; i < raw.length && waveform.length < MAX_WAVEFORM_SAMPLES; i += step) {
        waveform.push(raw[Math.floor(i)] ?? 4);
      }

      await sendMediaMessage(
        conversationId,
        {
          uri,
          mime: 'audio/m4a',
          ext: 'm4a',
          bytes: fileSize,
          durationMs: state.durationMillis,
          waveform,
        },
        { replyToId }
      );
    } catch {
      Alert.alert('Error', 'No pudimos enviar la nota de voz. Probá de nuevo.');
    } finally {
      onFinish();
    }
  };

  const cancel = async () => {
    try {
      if (state.isRecording) await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    } finally {
      onFinish();
    }
  };

  const recent = samplesRef.current.slice(-24);

  return (
    <View
      accessibilityLabel="Grabando nota de voz"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing(3),
        backgroundColor: t.colors.surface,
        borderRadius: 24,
        paddingHorizontal: spacing(4),
        paddingVertical: spacing(2),
        flex: 1,
      }}
    >
      <Ionicons name="radio-button-on" size={16} color="#FF3B30" />
      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 15, color: t.colors.text, minWidth: 42 }}>
        {formatDuration(state.durationMillis)}
      </Text>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 2, height: 28 }}>
        {recent.map((lvl, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: Math.max(3, (lvl / 100) * 26),
              borderRadius: 2,
              backgroundColor: t.colors.primary,
            }}
          />
        ))}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Cancelar grabación" onPress={() => void cancel()}>
        <Body style={{ color: t.colors.danger }}>Cancelar</Body>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Enviar nota de voz"
        disabled={!started}
        onPress={() => void stopAndSend()}
        style={{
          backgroundColor: t.colors.primary,
          borderRadius: 999,
          width: 40,
          height: 40,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name="send" size={18} color="#0E1116" />
      </Pressable>
    </View>
  );
}
