/**
 * Vista de perfil tipo portfolio (compartida): avatar, nombre,
 * rol - provincia (o "Sin rol"), tags tech (open to work / admin), bio y
 * metadatos, sobre un degradé lima sutil de fondo. Se usa en el perfil
 * público (/user/[id]) y en el tab "Tú" (perfil propio, que agrega sus
 * acciones como children).
 */
import React from 'react';
import { Dimensions, Linking, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { formatDistanceToNow, format } from 'date-fns';
import { es } from 'date-fns/locale';

import { Avatar, Body } from '@/components/ui';
import { PixelTag } from '@/components/Badge';
import { SoftCard } from '@/components/SoftUI';
import { ActivityHeatmap } from '@/components/ActivityHeatmap';
import { fonts, softUI } from '@/theme';
import type { Profile } from '@/lib/types';

type ProfileLike = Pick<
  Profile,
  'id' | 'display_name' | 'bio' | 'tech_stack' | 'province' | 'looking_for_work'
> &
  Partial<Pick<Profile, 'show_presence' | 'last_seen_at' | 'created_at' | 'is_global_admin' | 'website'>>;

/** Link de portfolio: se muestra limpio (sin protocolo) y abre el browser. */
function WebsiteLink({ website }: { website: string }) {
  const display = website.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  const url = /^https?:\/\//i.test(website) ? website : `https://${website}`;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Abrir ${display} en el navegador`}
      onPress={() => void Linking.openURL(url)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name="link-outline" size={13} color={softUI.accent} />
      <Text
        style={{ fontFamily: fonts.bodyMedium, fontSize: 13.5, color: softUI.accent }}
        numberOfLines={1}
      >
        {display}
      </Text>
    </Pressable>
  );
}

const SCREEN_H = Dimensions.get('window').height;

export function ProfileView({
  profile,
  avatarUrl,
  children,
}: {
  profile: ProfileLike;
  avatarUrl: string | null;
  /** Acciones/secciones extra debajo del portfolio (p.ej. las del perfil propio). */
  children?: React.ReactNode;
}) {
  return (
    <View style={{ position: 'relative' }}>
      <LinearGradient
        pointerEvents="none"
        colors={[`${softUI.accent}1F`, 'transparent']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: SCREEN_H * 0.5 }}
      />
      <View style={{ gap: 20 }}>
      {/* Cabecera portfolio */}
      <View style={{ alignItems: 'center', gap: 10 }}>
        <Avatar name={profile.display_name} uri={avatarUrl} size={104} />

        <View style={{ alignItems: 'center', gap: 4 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 24, color: softUI.textPrimary }}>
            {profile.display_name}
          </Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 13.5, color: softUI.textSecondary }}>
            {[profile.tech_stack?.[0] ?? 'Sin rol', profile.province].filter(Boolean).join(' - ')}
          </Text>
          {profile.website ? <WebsiteLink website={profile.website} /> : null}
        </View>

        {/* Tags tech */}
        {profile.looking_for_work || profile.is_global_admin ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
            {profile.looking_for_work ? <PixelTag label="Open to work" /> : null}
            {profile.is_global_admin ? <PixelTag label="Admin" /> : null}
          </View>
        ) : null}
      </View>

      {/* Racha de actividad en chats (oculto si el usuario ocultó su presencia) */}
      {profile.show_presence !== false ? <ActivityHeatmap userId={profile.id} /> : null}

      {/* Bio */}
      {profile.bio ? (
        <SoftCard>
          <View style={{ padding: 14 }}>
            <Body style={{ color: softUI.textPrimary, lineHeight: 21, fontSize: 14.5 }}>
              {profile.bio}
            </Body>
          </View>
        </SoftCard>
      ) : null}

      {/* Metadatos */}
      <View style={{ alignItems: 'center', gap: 2 }}>
        {profile.show_presence && profile.last_seen_at ? (
          <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: softUI.textSecondary }}>
            Última vez {formatDistanceToNow(new Date(profile.last_seen_at), { addSuffix: true, locale: es })}
          </Text>
        ) : null}
        {profile.created_at ? (
          <Text style={{ fontFamily: fonts.body, fontSize: 12.5, color: softUI.textSecondary }}>
            En la comunidad desde {format(new Date(profile.created_at), 'MMMM yyyy', { locale: es })}
          </Text>
        ) : null}
      </View>

      {children}
      </View>
    </View>
  );
}
