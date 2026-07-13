import React from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { useQuery } from '@tanstack/react-query';
import { Body } from '@/components/ui';
import { invokeFunction } from '@/lib/supabase';
import { fonts, spacing, useTheme } from '@/theme';

interface PreviewData {
  title: string | null;
  description: string | null;
  image: string | null;
  domain: string;
  url: string;
}

// Case insensitive, captura la primera URL del texto
const URL_RE = /https?:\/\/[^\s<>"']+/gi;

export function extractUrls(text: string): string[] {
  const matches = text.match(URL_RE);
  return matches ? [...new Set(matches)].slice(0, 1) : [];
}

export function LinkPreview({ url, style }: { url: string; style?: object }) {
  const t = useTheme();

  const { data } = useQuery({
    queryKey: ['link_preview', url],
    queryFn: () => invokeFunction<PreviewData>('link-preview', { url }),
    staleTime: 1000 * 60 * 60, // 1 hora — no re-fetches innecesarios
    retry: false,
    gcTime: 1000 * 60 * 60 * 24, // mantiene en cache 24h
  });

  if (!data?.title) return null;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={data.title}
      onPress={() => void Linking.openURL(url)}
      style={[{
        borderLeftWidth: 3,
        borderLeftColor: t.colors.primary,
        backgroundColor: t.colors.surfaceHigh,
        borderRadius: 8,
        overflow: 'hidden',
        marginTop: spacing(1),
      }, style]}
    >
      {data.image ? (
        <Image source={{ uri: data.image }} style={{ width: '100%', height: 130 }} contentFit="cover" />
      ) : null}
      <View style={{ padding: spacing(2), gap: 2 }}>
        <Body muted style={{ fontSize: 11, fontFamily: fonts.bodyMedium, textTransform: 'uppercase', letterSpacing: 0.5 }}>
          {data.domain}
        </Body>
        {data.title ? (
          <Body numberOfLines={2} style={{ fontFamily: fonts.bodyMedium, fontSize: 13 }}>
            {data.title}
          </Body>
        ) : null}
        {data.description ? (
          <Body muted numberOfLines={2} style={{ fontSize: 12 }}>
            {data.description}
          </Body>
        ) : null}
      </View>
    </Pressable>
  );
}
