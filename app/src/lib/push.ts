/**
 * Notificaciones push: registro del Expo Push Token y deep-link al chat
 * al tocar una notificación. En Expo Go las push remotas no funcionan:
 * degradamos con un warn y la app sigue andando.
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { showToast } from '@/components/Toast';
import * as Notifications from 'expo-notifications';
import type { Router } from 'expo-router';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';

export async function registerForPushNotifications(): Promise<void> {
  try {
    console.log('[push] Iniciando registro...');

    if (!Device.isDevice) {
      console.warn('[push] FALLA: no es un dispositivo físico (simulador/emulador). Push no disponible.');
      return;
    }

    const userId = useSession.getState().session?.user.id;
    if (!userId) {
      console.warn('[push] FALLA: no hay sesión activa.');
      return;
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('messages', {
        name: 'Mensajes',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#75AADB',
      });
      await Notifications.setNotificationChannelAsync('posts', {
        name: 'Posts',
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: '#75AADB',
      });
    }

    const { status: existing } = await Notifications.getPermissionsAsync();
    let status = existing;
    if (existing !== 'granted') {
      console.log('[push] Solicitando permiso de notificaciones...');
      const req = await Notifications.requestPermissionsAsync();
      status = req.status;
    }
    if (status !== 'granted') {
      console.warn('[push] FALLA: permiso de notificaciones denegado (status:', status, ')');
      return;
    }
    console.log('[push] Permiso OK. Obteniendo token...');

    const projectId: string | undefined =
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas
        ?.projectId ?? Constants.easConfig?.projectId ?? undefined;

    console.log('[push] projectId:', projectId ?? '(ninguno — modo Expo Go)');

    // Con EAS projectId: producción y dev builds.
    // Sin projectId: Expo Go resuelve el token por su contexto interno.
    // En SDK 54 sin projectId puede fallar si no hay experiencia registrada;
    // el error exacto aparece en Metro para diagnosticar.
    const r = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const tokenData = r.data;

    console.log('[push] Token obtenido:', tokenData.slice(0, 30) + '...');

    const { error } = await supabase.from('push_tokens').upsert({
      user_id: userId,
      token: tokenData,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      updated_at: new Date().toISOString(),
    });
    if (error) {
      console.warn('[push] FALLA al guardar token en DB:', error.message);
    } else {
      console.log('[push] ✓ Token guardado en DB correctamente.');
    }
  } catch (err) {
    console.warn('[push] ERROR en registro:', err);
  }
}

// Conversación actualmente abierta (useFocusEffect del ChatRoom la setea).
let _activeConversationId: string | null = null;

/** Llamar desde ChatRoom.useFocusEffect para suprimir notifs de la convo abierta. */
export function setActiveConversationId(id: string | null): void {
  _activeConversationId = id;
}

let handlersInstalled = false;

/**
 * Instala el handler de notificaciones y el deep-link al tocar una.
 * data.url con formato paapp://chat/{id} → /chat/{id}.
 */
export function setupNotificationHandlers(router: Router): () => void {
  try {
    const navigate = (data: Record<string, unknown>) => {
      const url = typeof data.url === 'string' ? data.url : null;
      if (!url) return;
      const match = url.match(/^paapp:\/\/chat\/([0-9a-f-]{36})$/i);
      if (match && match[1]) {
        // Reset a la lista de chats primero: en cold start (app recién
        // abierta por la notificación) no hay stack todavía, y si solo
        // hacemos replace/push del chat, "volver" no tiene a dónde ir
        // (o tira error). Así el stack queda chats → chat/{id}, siempre.
        router.replace('/(tabs)/chats');
        router.push({ pathname: '/chat/[id]', params: { id: match[1] } });
        return;
      }
      const wallMatch = url.match(/^paapp:\/\/wall\/([0-9a-f-]{36})$/i);
      if (wallMatch && wallMatch[1]) {
        router.replace('/(tabs)/chats');
        router.push({ pathname: '/wall/[id]', params: { id: wallMatch[1] } });
        return;
      }
      const userMatch = url.match(/^paapp:\/\/user\/([0-9a-f-]{36})$/i);
      if (userMatch && userMatch[1]) {
        router.replace('/(tabs)/chats');
        router.push({ pathname: '/user/[id]', params: { id: userMatch[1] } });
        return;
      }
      const postMatch = url.match(/^paapp:\/\/post\/([0-9a-f-]{36})$/i);
      if (postMatch && postMatch[1]) {
        router.replace('/(tabs)/posts');
        router.push({ pathname: '/post/[id]', params: { id: postMatch[1] } });
        return;
      }
      // Recordatorios de eventos y avisos de empleos
      if (/^paapp:\/\/events$/i.test(url)) router.replace('/events');
      else if (/^paapp:\/\/jobs$/i.test(url)) router.replace('/(tabs)/jobs');
    };

    if (!handlersInstalled) {
      handlersInstalled = true;
      Notifications.setNotificationHandler({
        handleNotification: async (notification) => {
          const content = notification.request.content;
          const data = (content.data ?? {}) as Record<string, unknown>;
          const convId = data.conversation_id as string | undefined;
          // Suprimir si el usuario ya está en esa conversación.
          const suppress = !!convId && convId === _activeConversationId;
          // Con la app abierta mostramos el toast propio en vez del banner del sistema.
          if (!suppress && (content.title || content.body)) {
            const url = typeof data.url === 'string' ? data.url : '';
            showToast({
              title: content.title ?? 'Notificación',
              subtitle: content.body ?? undefined,
              icon: /events/.test(url) ? 'calendar' : /jobs/.test(url) ? 'briefcase' : /post/.test(url) ? 'newspaper' : 'chatbubble',
              actionLabel: url ? 'Ver' : undefined,
              onAction: url ? () => navigate(data) : undefined,
            });
          }
          return {
            shouldShowBanner: false,
            shouldShowList: true,
            shouldPlaySound: !suppress,
            shouldSetBadge: !suppress,
          };
        },
      });
    }

    // Tanto el listener como getLastNotificationResponseAsync() pueden
    // disparar para el MISMO tap en cold start (gotcha documentado de
    // expo-notifications) — sin este guard, se navega dos veces y el
    // gesto de "volver" te deja en otra instancia del mismo chat en vez
    // de en la lista.
    let lastHandledId: string | null = null;
    const navigateOnce = (response: Notifications.NotificationResponse) => {
      const id = response.notification.request.identifier;
      if (id && id === lastHandledId) return;
      lastHandledId = id;
      navigate(response.notification.request.content.data as Record<string, unknown>);
    };

    const sub = Notifications.addNotificationResponseReceivedListener(navigateOnce);

    // Notificación que abrió la app desde cero (cold start).
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) {
          navigateOnce(response);
        }
      })
      .catch(() => undefined);

    return () => sub.remove();
  } catch (err) {
    console.warn('[push] Handlers de notificaciones no disponibles:', err);
    return () => undefined;
  }
}
