# PENDING.md

Lo que quedó afuera o a medias, con el camino concreto para completarlo.

## Fase 2 (fuera de alcance por enunciado)

### Llamadas de voz/video
- **Camino:** LiveKit Cloud o self-hosted. (1) Edge function `get-livekit-token` que firma JWT de sala con la identidad del usuario validando membresía de la conversación; (2) tabla `calls` (conversation_id, started_by, started_at, ended_at) para historial y el mensaje `system` de "llamada perdida"; (3) `@livekit/react-native` + expo config plugin (requiere dev build); (4) señalización de ring vía Supabase Broadcast + push de alta prioridad con categoría de llamada (CallKit/ConnectionService).

### Cifrado E2E tipo Signal
- **Camino:** libsignal (X3DH + Double Ratchet). (1) Tablas `device_keys`, `prekeys`, `prekey_bundles` con RLS de solo-dueño-escribe / cualquiera-lee-una-vez; (2) claves privadas en SecureStore/Keychain, nunca al servidor; (3) `messages.body` pasa a ciphertext y **se pierde la búsqueda FTS del lado servidor** → migrar a índice local en SQLite; (4) para grupos, Sender Keys; (5) `send-push` deja de poder armar preview → push "data-only" + notificación local al descifrar. La arquitectura actual no lo bloquea: el cliente ya es dueño del render del body y la cola offline.
- **Importante:** la UI actual NO anuncia ningún cifrado E2E (a propósito).

### Stories/estados
- **Camino:** tabla `stories` (author_id, storage_key, expires_at) + `story_views`, RLS por contactos/comunidad, job de expiración con `pg_cron`, y un tab o carrusel arriba de Chats.

## Mensajería

- **Share-sheet nativo del SO (compartir DESDE otras apps hacia un chat):** la pantalla receptora `app/share.tsx` existe (deep link `paapp://share?text=…`), pero registrar la app en el share-sheet de iOS/Android requiere [`expo-share-intent`](https://github.com/achorein/expo-share-intent) + dev build: agregar el plugin a `app.json`, mapear el intent a `/share` con el texto/archivos recibidos. ~2-4 h.
- **Reenviar media real:** hoy reenviar un mensaje con archivo manda solo el texto. Camino: edge function `copy-media` que valide membresía en ambas conversaciones y haga `CopyObject` en MinIO hacia la key del mensaje nuevo.
- **Recibos entregado/leído en tiempo real finos:** `get_receipts` se refresca al recibir cambios de `conversation_members` por realtime (o polling de respaldo); si se quisiera granularidad por mensaje individual en grupos enormes habría que evaluar una tabla de receipts particionada.
- **Sincronización de gap al reconectar:** la app refetchea la primera página y vacía la cola al volver online; falta un sync por cursor desde el último mensaje cacheado para gaps largos (query `created_at > last_cached` paginada antes de habilitar el scroll).
- **Edición con historial** y ventana de tiempo límite para editar/eliminar (hoy sin límite).

## Comunidad

- **Canales tipo broadcast con UI propia:** el backend ya soporta `type='channel'` (solo publishers insertan, por RLS); falta UI de creación/gestión. ~1 día.
- **Bolsa de trabajo: postulación interna** (tabla `job_applications` + CV adjunto vía MinIO) — hoy el botón postula vía URL externa o mailto.
- **Cola de moderación: acciones masivas y auditoría** (tabla `moderation_log`).

## Infra / producción

- **Rate limiting compartido:** mover el contador en memoria de las edge functions a una tabla `rate_limits` con `upsert … on conflict` + TTL, o a Upstash Redis. ~2 h.
- **Limpieza de media huérfana:** job programado (pg_cron + edge function) que liste objetos del bucket sin fila en `attachments` y los borre (subidas canceladas a mitad).
- **Búsqueda de mensajes a escala:** el GIN sobre `messages.search` funciona hasta decenas de millones de filas; después, particionar `messages` por rango de fecha o externalizar a Meilisearch/Typesense.
- **Anonimizado en vez de cascade al borrar cuenta:** si el producto prefiere conservar los mensajes como "Usuario eliminado", cambiar el FK `messages.sender_id` a `on delete set null` + perfil fantasma.
- **CI:** workflow de GitHub Actions con `tsc --noEmit`, `expo lint` y `supabase db lint` (no incluido en este one-shot).

## No ejecutable en este entorno (sin mocks silenciosos)

Este repo se generó en un entorno sin emuladores ni Docker corriendo, por lo que **no se ejecutaron**: `supabase start` (migraciones aplicadas), `docker compose up` (MinIO), el bundler de Expo en dispositivo, ni builds de EAS. Sí se ejecutó `npm install` + `tsc --noEmit` sobre la app. El flujo crítico (auth → chat → media → realtime → push) está implementado end-to-end pero el primer arranque en un entorno real puede requerir ajustes menores (ver smoke test del README).

- **Push y notas de voz** requieren dev build (no Expo Go) — documentado en README.
- **SMS OTP** queda deshabilitado hasta configurar un provider (Twilio/MessageBird) en `supabase/config.toml [auth.sms]`; la UI ya contempla el caso con un mensaje claro.
- **`google-services.json`** (FCM) no está en el repo: bajarlo de Firebase Console.
