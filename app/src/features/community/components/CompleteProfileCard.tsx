/**
 * "Completá tu perfil" (en tu perfil): barra de progreso con el degradé de
 * los avatares y un chip por cada cosa que falta (tocá para completarla).
 * Desaparece al llegar al 100 % o al cerrarla (hasta que reabras la app).
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { profileCompletion } from '@/features/community/profileCompletion';
import { useSession } from '@/stores/session';
import { avatarGradient, fonts, softUI, spacing } from '@/theme';

export function CompleteProfileCard() {
  const router = useRouter();
  const profile = useSession((s) => s.profile);
  const { pct, missing } = profileCompletion(profile);
  if (!missing.length || !profile) return null;

  const next = missing[0]!;
  const hint = missing.find((m) => m.hint)?.hint;

  return (
    <View style={styles.card}>
      <View style={styles.headRow}>
        <Text style={styles.title}>Completá tu perfil</Text>
        <Text style={styles.pct}>{pct}%</Text>
      </View>
      <View style={styles.track}>
        <LinearGradient
          colors={avatarGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.fill, { width: `${Math.max(pct, 6)}%` }]}
        />
      </View>
      <View style={styles.chips}>
        {/* Solo lo que falta; tocá para completarlo */}
        {missing.map((it) => (
          <Pressable
            key={it.key}
            accessibilityRole="button"
            accessibilityLabel={`Completar ${it.label}`}
            onPress={() => router.push(it.href)}
            style={styles.chip}
          >
            <Ionicons name="add-circle-outline" size={15} color={softUI.bgMain} />
            <Text style={styles.chipText}>{it.label}</Text>
          </Pressable>
        ))}
      </View>

      {hint ? <Text style={styles.hint}>{hint}</Text> : null}

      <Pressable accessibilityRole="button" onPress={() => router.push(next.href)} style={styles.cta}>
        <Text style={styles.ctaText}>Completar ahora</Text>
        <Ionicons name="arrow-forward" size={16} color={softUI.bgMain} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing(4),
    borderRadius: 24,
    backgroundColor: softUI.bgCard,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  title: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: softUI.textPrimary,
  },
  pct: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: softUI.textSecondary,
    marginLeft: spacing(2),
  },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: softUI.bgCardHover,
    marginTop: spacing(3),
    overflow: 'hidden',
  },
  fill: {
    height: 8,
    borderRadius: 4,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing(2),
    marginTop: spacing(3),
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: spacing(3),
    borderRadius: 16,
    backgroundColor: softUI.accent,
  },
  chipText: {
    fontFamily: fonts.bodyBold,
    fontSize: 13.5,
    color: softUI.bgMain,
  },
  hint: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.textSecondary,
    marginTop: spacing(2.5),
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(1.5),
    height: 44,
    borderRadius: 22,
    marginTop: spacing(4),
    backgroundColor: softUI.accent,
  },
  ctaText: {
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    color: softUI.bgMain,
  },
});
