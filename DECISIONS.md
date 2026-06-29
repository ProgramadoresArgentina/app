# DECISIONS.md

Decisiones tomadas sin preguntar, con una línea de justificación.

## Arquitectura y backend

- **Expo SDK 53 fijada** — última SDK estable conocida al momento de generar el proyecto; el upgrade a una posterior es `npx expo install expo@latest --fix`.
- **Recibos de entregado/leído por miembro, no por mensaje** (`conversation_members.last_delivered_at/last_read_at` + RPC `get_receipts`) — a 100k usuarios, una fila por mensaje×miembro explota; el watermark por miembro da la misma semántica de doble check de WhatsApp con costo O(miembros).
- **Contadores de no leídos materializados** (`conversation_members.unread_count` mantenido por trigger) — evita un COUNT por conversación en cada render de la lista de chats.
- **Creación de conversaciones solo vía RPCs security definer** (`create_dm`, `create_group`, `create_space`) en lugar de INSERT directo con RLS — el alta de conversación+miembros es transaccional y evita estados huérfanos o spoofing de `dm_key`.
- **Dedupe de DMs con `dm_key` único** (`uuid_menor:uuid_mayor`) — garantiza un solo DM por par de usuarios a nivel base de datos, sin carreras.
- **Soft delete con scrubbing**: al marcar `deleted_at`, un trigger vacía `body` y borra attachments/reacciones — "eliminar para todos" no debe dejar contenido residual legible por RLS.
- **Borrado por moderación vía RPC** (`mod_delete_message`) y no por policy de UPDATE — una policy no puede restringir *qué columnas* toca un mod; la RPC limita la operación exactamente a `deleted_at/deleted_by`.
- **Menciones como `uuid[]` resuelto por el cliente** — evita parsear texto en el servidor; `send-push` filtra `notif_level='mentions'` con ese array.
- **Idempotencia de la cola offline por `messages.client_id` UNIQUE** — un reintento tras timeout no duplica mensajes.
- **`events`/`event_rsvps` creadas sin UI** — el modelo de datos las pedía; quedan listas para fase 2 sin migración extra.
- **Eliminación de cuenta vía Edge Function** (`delete-account`) — borrar `auth.users` requiere service role; el cascade de FKs limpia el resto. Los mensajes del usuario se eliminan con su perfil (cascade): más simple y alineado con "derecho al olvido"; el anonimizado ("Usuario eliminado") queda anotado en PENDING.
- **Avatares en `avatars/{user_id}/{uuid}.ext`** dentro del mismo bucket, legibles por cualquier autenticado vía `get-media-url` — los avatares son públicos dentro de la comunidad; mantiene una sola función de firma.
- **Webhook de push via `pg_net` (no Dashboard Webhook)** — `supabase_functions` schema no existe en este proyecto (requiere habilitación explícita desde el Dashboard de Supabase). Se usa `net.http_post` directo con la extensión `pg_net` habilitada en schema `extensions`. El SQL vive en `supabase/webhooks.sql` (no como migración) porque contiene el service role key del entorno.
- **Rate limiting en memoria por instancia de Edge Function** — primera barrera sin infraestructura extra; el contador compartido (tabla/Redis) está en PENDING.
- **`send-push` valida `Authorization: Bearer <service_role>`** — la función tiene `verify_jwt=false` porque la invoca el webhook, así que autentica al webhook por header.
- **Push token en Expo Go usa `experienceId` como fallback** — SDK 54 requiere `projectId` para builds standalone; en Expo Go se construye `@owner/slug` desde `Constants.expoConfig` como fallback, sin necesitar EAS configurado. Para producción siempre se usará el `projectId` desde `extra.eas.projectId` en `app.json`.
- **Espacios temáticos = `conversations.type='topic_space'` con `is_public=true`** — reutiliza toda la maquinaria de grupos (miembros, roles, mensajes, realtime) en vez de duplicar tablas.
- **Solo admins globales crean espacios y publican ofertas** — lo pide el enunciado; la policy RLS de `jobs` lo hace cumplir en el servidor, no solo en la UI.
- **Username inmutable post-onboarding** — evita ambigüedad en menciones `@usuario` históricas; cambiarlo es una feature de fase 2.
- **FTS con `websearch_to_tsquery('spanish', …)`** y columnas `tsvector` generadas — sintaxis de búsqueda tolerante para usuarios finales y sin triggers manuales de indexado.

## App

- **FlatList invertida en lugar de FlashList** — menos riesgo de incompatibilidad en un one-shot; el swap a FlashList es local a `MessageList` si hiciera falta más rendimiento.
- **Sesión en `expo-secure-store` con chunking** — SecureStore limita a ~2KB por entrada y los JWT de Supabase pueden superarlo.
- **Presence "global" para la lista de chats y por conversación dentro del chat** — un solo canal para badges online en la lista evita N suscripciones.
- **Privacidad de presencia con `show_presence`**: si está apagado, el cliente no trackea presence ni muestra "última vez" de otros — simétrico (quien se oculta no ve), como WhatsApp.
- **Compresión de imágenes: lado mayor 1600px, JPEG q=0.75** — balance calidad/peso típico de mensajería; el original nunca se sube.
- **Límite de video configurable por env** (`MAX_VIDEO_BYTES` en server y `EXPO_PUBLIC_MAX_VIDEO_BYTES` en cliente) — validación doble: UX temprana en el cliente, autoridad en la edge function.
- **Reenviar media se degrada a texto con marca "[reenviado]"** — re-firmar y copiar objetos del bucket entre conversaciones requiere una edge function extra (en PENDING); el texto cubre el flujo principal.
- **Silenciar "siempre" = `muted_until = 'infinity'`** — evita un flag booleano extra.
- **Tabs de la app: Chats / Espacios / Empleos / Ajustes** — la búsqueda global vive en el header de Chats para no robar un tab.
