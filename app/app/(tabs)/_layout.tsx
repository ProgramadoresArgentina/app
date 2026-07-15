import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { fonts, softUI } from '@/theme';
import { useSession } from '@/stores/session';
import { useMediaUrl } from '@/lib/media';
import type { Profile } from '@/lib/types';

type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];

function AnimatedIcon({ name, nameActive, focused, color, size }: {
  name: IoniconsName; nameActive: IoniconsName; focused: boolean; color: string; size: number;
}) {
  const scale = useSharedValue(focused ? 1.15 : 1);
  useEffect(() => {
    scale.value = withSpring(focused ? 1.15 : 1, { damping: 12, stiffness: 250 });
  }, [focused, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={style}>
      <Ionicons name={focused ? nameActive : name} size={size} color={color} />
    </Animated.View>
  );
}

function ProfileTabIcon({ focused, color, size, profile, avatarUrl }: {
  focused: boolean; color: string; size: number; profile: Profile | null; avatarUrl: string | null;
}) {
  const scale = useSharedValue(focused ? 1.15 : 1);
  useEffect(() => {
    scale.value = withSpring(focused ? 1.15 : 1, { damping: 12, stiffness: 250 });
  }, [focused, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const initials = (profile?.display_name ?? '?').split(' ').map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  return (
    <Animated.View style={[style, {
      width: size, height: size, borderRadius: size / 2,
      overflow: 'hidden',
      borderWidth: focused ? 1.5 : 0,
      borderColor: color,
      backgroundColor: softUI.bgCardHover,
      alignItems: 'center', justifyContent: 'center',
    }]}>
      {avatarUrl
        ? <Image source={{ uri: avatarUrl }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
        : <Animated.Text style={{ fontFamily: fonts.display, fontSize: 10, color: softUI.textPrimary }}>{initials}</Animated.Text>}
    </Animated.View>
  );
}

export default function TabsLayout() {
  const profile = useSession((s) => s.profile);
  const { url: avatarUrl } = useMediaUrl(profile?.avatar_key);

  return (
    <Tabs
      initialRouteName="chats"
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: true,
        // Look "tech": etiquetas pixeladas en mayúsculas bajo cada ícono.
        tabBarLabelStyle: {
          fontFamily: fonts.pixel,
          fontSize: 9,
          textTransform: 'uppercase',
          letterSpacing: 0.5,
        },
        // Tab bar siempre oscura (paleta softUI), sin importar el tema del sistema.
        tabBarActiveTintColor: softUI.accent,
        tabBarInactiveTintColor: softUI.iconMuted,
        tabBarStyle: {
          backgroundColor: softUI.bgCard,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: softUI.borderSoft,
        },
      }}
    >
      <Tabs.Screen
        name="chats"
        options={{
          title: 'Chats',
          tabBarIcon: ({ focused, color, size }) =>
            <AnimatedIcon name="chatbubbles-outline" nameActive="chatbubbles" focused={focused} color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="events"
        options={{
          title: 'Eventos',
          tabBarIcon: ({ focused, color, size }) =>
            <AnimatedIcon name="calendar-outline" nameActive="calendar" focused={focused} color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="conocer"
        options={{
          title: 'Conocer',
          tabBarIcon: ({ focused, color, size }) =>
            <AnimatedIcon name="people-outline" nameActive="people" focused={focused} color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="jobs"
        options={{
          title: 'Empleos',
          tabBarIcon: ({ focused, color, size }) =>
            <AnimatedIcon name="briefcase-outline" nameActive="briefcase" focused={focused} color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Tú',
          tabBarIcon: ({ focused, color, size }) =>
            <ProfileTabIcon focused={focused} color={color} size={size} profile={profile} avatarUrl={avatarUrl} />,
        }}
      />
    </Tabs>
  );
}

