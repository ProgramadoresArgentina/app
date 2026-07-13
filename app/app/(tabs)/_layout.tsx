import { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { fonts, softUI, useTheme } from '@/theme';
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
      width: size + 2, height: size + 2, borderRadius: (size + 2) / 2,
      overflow: 'hidden',
      borderWidth: focused ? 2 : 0,
      borderColor: color,
      backgroundColor: color,
      alignItems: 'center', justifyContent: 'center',
    }]}>
      {avatarUrl
        ? <Image source={{ uri: avatarUrl }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
        : <Animated.Text style={{ fontFamily: fonts.display, fontSize: 11, color: '#0E1116' }}>{initials}</Animated.Text>}
    </Animated.View>
  );
}

// Botón del tab "Tú" con separador vertical a la izquierda
function ProfileTabButton(props: any) {
  return (
    <View style={[props.style, styles.profileButtonWrapper]}>
      <View style={styles.separator} />
      <Pressable
        onPress={props.onPress}
        onLongPress={props.onLongPress}
        accessibilityRole={props.accessibilityRole}
        accessibilityState={props.accessibilityState}
        accessibilityLabel={props.accessibilityLabel}
        style={styles.profilePressable}
      >
        {props.children}
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  const t = useTheme();
  const profile = useSession((s) => s.profile);
  const { url: avatarUrl } = useMediaUrl(profile?.avatar_key);

  return (
    <Tabs
      initialRouteName="chats"
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarActiveTintColor: t.colors.primary,
        tabBarInactiveTintColor: t.dark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.35)',
        // iOS: sin backgroundColor → glass nativo (translucent por defecto)
        // Android: fondo sólido
        tabBarStyle: Platform.select({
          ios: { position: 'absolute' },
          default: { backgroundColor: t.colors.surface },
        }),
      }}
    >
      <Tabs.Screen
        name="chats"
        options={{
          tabBarIcon: ({ focused, color, size }) =>
            <AnimatedIcon name="chatbubbles-outline" nameActive="chatbubbles" focused={focused} color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="spaces"
        options={{
          tabBarIcon: ({ focused, color, size }) =>
            <AnimatedIcon name="calendar-outline" nameActive="calendar" focused={focused} color={color} size={size} />,
        }}
      />
      {/* Jobs — oculto del tab bar, accesible por navegación directa */}
      <Tabs.Screen name="jobs" options={{ href: null }} />
      <Tabs.Screen
        name="settings"
        options={{
          tabBarButton: (props) => <ProfileTabButton {...props} />,
          tabBarIcon: ({ focused, color, size }) =>
            <ProfileTabIcon focused={focused} color={color} size={size} profile={profile} avatarUrl={avatarUrl} />,
          // Ajustes usa una paleta fija oscura (dark soft UI) sin importar el
          // tema del sistema, así que la tab bar tiene que matchear esa
          // paleta acá en vez de heredar t.colors (blanco en light mode).
          tabBarActiveTintColor: softUI.accent,
          tabBarInactiveTintColor: softUI.iconMuted,
          tabBarStyle: Platform.select({
            ios: { position: 'absolute' },
            default: { backgroundColor: softUI.bgCard },
          }),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  profileButtonWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  separator: {
    width: StyleSheet.hairlineWidth,
    height: 26,
    backgroundColor: 'rgba(140,140,140,0.4)',
    marginRight: 2,
  },
  profilePressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
});
