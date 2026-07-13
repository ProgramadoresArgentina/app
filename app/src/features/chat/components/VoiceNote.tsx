import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';

import { Body } from '@/components/ui';
import { useMediaUrl } from '@/lib/media';
import { fonts, spacing, useTheme } from '@/theme';
import type { Attachment } from '@/lib/types';

const LOCAL_PREFIX = 'local:';
const RATES = [1, 1.5, 2] as const;
const BAR_COUNT = 40;

function formatSeconds(total: number): string {
  const s = Math.max(0, Math.floor(total));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function normalizeWaveform(waveform: number[] | null): number[] {
  if (!waveform || waveform.length === 0) {
    return Array.from({ length: BAR_COUNT }, () => 35);
  }
  if (waveform.length === BAR_COUNT) return waveform;
  // Re-muestrear a BAR_COUNT barras.
  const out: number[] = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    const idx = Math.floor((i / BAR_COUNT) * waveform.length);
    out.push(waveform[idx] ?? 0);
  }
  return out;
}

/** Nota de voz: play/pausa, velocidad x1/x1.5/x2 y waveform de barras. */
export function VoiceNote({ attachment }: { attachment: Attachment }) {
  const t = useTheme();
  const isLocal = attachment.storage_key.startsWith(LOCAL_PREFIX);
  const localUri = isLocal ? attachment.storage_key.slice(LOCAL_PREFIX.length) : null;
  const { url } = useMediaUrl(isLocal ? null : attachment.storage_key);
  const source = localUri ?? url;

  const player = useAudioPlayer(source ?? null);
  const status = useAudioPlayerStatus(player);
  const [rateIdx, setRateIdx] = useState(0);

  const durationSec = status.duration > 0 ? status.duration : (attachment.duration_ms ?? 0) / 1000;
  const fraction = durationSec > 0 ? Math.min(status.currentTime / durationSec, 1) : 0;
  const bars = normalizeWaveform(attachment.waveform);

  const togglePlay = () => {
    if (!source) return;
    if (status.playing) {
      player.pause();
    } else {
      if (status.didJustFinish || (durationSec > 0 && status.currentTime >= durationSec - 0.1)) {
        player.seekTo(0);
      }
      player.play();
    }
  };

  const cycleRate = () => {
    const next = (rateIdx + 1) % RATES.length;
    setRateIdx(next);
    player.setPlaybackRate(RATES[next] ?? 1);
  };

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing(2),
        minWidth: 220,
        paddingVertical: spacing(1),
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pausar nota de voz' : 'Reproducir nota de voz'}
        onPress={togglePlay}
        disabled={!source}
        style={{
          width: 38,
          height: 38,
          borderRadius: 19,
          backgroundColor: t.colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: source ? 1 : 0.5,
        }}
      >
        <Ionicons name={status.playing ? 'pause' : 'play'} size={18} color="#0E1116" />
      </Pressable>

      <View style={{ flex: 1, gap: spacing(1) }}>
        <View
          accessibilityLabel="Forma de onda"
          style={{ flexDirection: 'row', alignItems: 'center', height: 28, gap: 1.5 }}
        >
          {bars.map((level, i) => {
            const played = i / bars.length <= fraction;
            return (
              <View
                key={i}
                style={{
                  flex: 1,
                  height: Math.max(3, (level / 100) * 26),
                  borderRadius: 2,
                  backgroundColor: played ? t.colors.primary : t.colors.textMuted,
                }}
              />
            );
          })}
        </View>
        <Body muted style={{ fontSize: 11 }}>
          {formatSeconds(status.currentTime)} / {formatSeconds(durationSec)}
        </Body>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Velocidad de reproducción x${RATES[rateIdx]}`}
        onPress={cycleRate}
        style={{
          backgroundColor: t.colors.surfaceHigh,
          borderRadius: 999,
          paddingHorizontal: spacing(2),
          paddingVertical: spacing(1),
        }}
      >
        <Body style={{ fontFamily: fonts.bodyMedium, fontSize: 12 }}>
          x{RATES[rateIdx]}
        </Body>
      </Pressable>
    </View>
  );
}
