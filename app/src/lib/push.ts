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
import { queryClient, queryKeys } from '@/lib/queryClient';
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

/**
 * Abriste la notificación desde el push: la del centro de notificaciones
 * con el mismo destino (paapp://wall/X ↔ /wall/X) queda leída.
 */
function markReadByUrl(url: string): void {
  const path = url.replace(/^paapp:\/\//i, '/');
  const me = useSession.getState().session?.user.id;
  if (!me || path === '/') return;
  void supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', me)
    .eq('url', path)
    .is('read_at', null)
    .then(() => queryClient.invalidateQueries({ queryKey: queryKeys.notifications }));
}

let handlersInstalled = false;
/** Listener de "tocaste la notificación": uno solo por proceso. */
let responseSub: { remove: () => void } | null = null;
/** Notificaciones ya abiertas (a nivel módulo: sobrevive a remounts). */
const handledResponseIds = new Set<string>();
/** getLastNotificationResponseAsync() se consulta una sola vez por proceso. */
let coldStartChecked = false;

/**
 * Instala el handler de notificaciones y el deep-link al tocar una.
 * data.url con formato paapp://chat/{id} → /chat/{id}.
 */
export function setupNotificationHandlers(router: Router): () => void {
  try {
    const navigate = (data: Record<string, unknown>) => {
      const url = typeof data.url === 'string' ? data.url : null;
      if (!url) return;
      markReadByUrl(url);
      const match = url.match(/^paapp:\/\/chat\/([0-9a-f-]{36})$/i);
      if (match && match[1]) {
        // Reset a la lista de chats primero: en cold start (app recién
        // abierta por la notificación) no hay stack todavía, y si solo
        // hacemos replace/push del chat, "volver" no tiene a dónde ir
        // (o tira error). Así el stack queda chats → chat/{id}, siempre.
        router.replace('/(tabs)/inbox');
        router.push({ pathname: '/chat/[id]', params: { id: match[1] } });
        return;
      }
      const wallMatch = url.match(/^paapp:\/\/wall\/([0-9a-f-]{36})(?:\?comment=([0-9a-f-]{36}))?$/i);
      if (wallMatch && wallMatch[1]) {
        router.replace('/(tabs)/chats');
        router.push({ pathname: '/wall/[id]', params: { id: wallMatch[1], ...(wallMatch[2] ? { comment: wallMatch[2] } : {}) } });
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
      if (/^paapp:\/\/wall$/i.test(url)) router.replace('/(tabs)/chats');
      else if (/^paapp:\/\/events$/i.test(url)) router.replace('/events');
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

    // Cada notificación se abre UNA sola vez por proceso. El listener y
    // getLastNotificationResponseAsync() disparan para el mismo tap en cold
    // start, y getLast… sigue devolviendo esa misma respuesta para siempre:
    // si se vuelve a consultar (p. ej. al remontar una pantalla), navegaba
    // de nuevo → replace remontaba la pantalla → loop infinito al post.
    const navigateOnce = (response: Notifications.NotificationResponse) => {
      const id = response.notification.request.identifier;
      if (id) {
        if (handledResponseIds.has(id)) return;
        handledResponseIds.add(id);
      }
      navigate(response.notification.request.content.data as Record<string, unknown>);
    };

    responseSub?.remove();
    responseSub = Notifications.addNotificationResponseReceivedListener(navigateOnce);

    // Notificación que abrió la app desde cero (cold start): solo la primera vez.
    if (!coldStartChecked) {
      coldStartChecked = true;
      Notifications.getLastNotificationResponseAsync()
        .then((response) => {
          if (response) navigateOnce(response);
        })
        .catch(() => undefined);
    }

    // El listener vive mientras viva la app (se instala en el layout raíz).
    return () => undefined;
  } catch (err) {
    console.warn('[push] Handlers de notificaciones no disponibles:', err);
    return () => undefined;
  }
}
