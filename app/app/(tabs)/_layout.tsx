import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { fonts, softUI, tabAccentColors } from '@/theme';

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

export default function TabsLayout() {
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
          tabBarActiveTintColor: tabAccentColors.chats,
          tabBarIcon: ({ focused, color, size }) =>
            <AnimatedIcon name="chatbubbles-outline" nameActive="chatbubbles" focused={focused} color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="events"
        options={{
          title: 'Eventos',
          tabBarActiveTintColor: tabAccentColors.events,
          tabBarIcon: ({ focused, color, size }) =>
            <AnimatedIcon name="calendar-outline" nameActive="calendar" focused={focused} color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="posts"
        options={{
          title: 'Posts',
          tabBarActiveTintColor: tabAccentColors.posts,
          tabBarIcon: ({ focused, color, size }) =>
            <AnimatedIcon name="newspaper-outline" nameActive="newspaper" focused={focused} color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="conocer"
        options={{
          title: 'Conocer',
          tabBarActiveTintColor: tabAccentColors.conocer,
          tabBarIcon: ({ focused, color, size }) =>
            <AnimatedIcon name="people-outline" nameActive="people" focused={focused} color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="jobs"
        options={{
          title: 'Empleos',
          tabBarActiveTintColor: tabAccentColors.jobs,
          tabBarIcon: ({ focused, color, size }) =>
            <AnimatedIcon name="briefcase-outline" nameActive="briefcase" focused={focused} color={color} size={size} />,
        }}
      />
      {/* Sin ícono en la bottom nav: se accede desde el avatar del header (GlobalHeaderActions). */}
      <Tabs.Screen name="settings" options={{ href: null }} />
    </Tabs>
  );
}

