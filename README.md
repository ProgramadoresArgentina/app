# Programadores Argentina 🧉

App de mensajería para la comunidad de programadores de Argentina (~100k miembros). Paridad funcional con WhatsApp en mensajería + features propias de comunidad: espacios temáticos, bolsa de trabajo y moderación.

## Stack

| Capa | Tecnología |
|---|---|
| App móvil | Expo (React Native) SDK 53, TypeScript estricto, Expo Router |
| Backend | Supabase: Auth (OTP), Postgres + RLS, Realtime, Edge Functions (Deno) |
| Media | MinIO (S3-compatible) — el cliente solo usa presigned URLs |
| Server state | TanStack Query · Estado UI: Zustand |
| Offline | expo-sqlite (cache de mensajes + cola de envío con reintentos) |
| Push | expo-notifications (FCM/APNs) con deep link a la conversación |

## Estructura del monorepo

```
/app        → proyecto Expo (componentes por feature en src/features)
/supabase   → migraciones SQL (esquema + RLS), edge functions, seed.sql
/infra      → docker-compose con MinIO para desarrollo
```

## Identidad visual

Paleta **"Río de la Plata de noche"** (definida en `app/src/theme/index.ts`):

| Color | Hex | Uso |
|---|---|---|
| Celeste argentino | `#75AADB` | Primario (botones, links, checks de leído) |
| Celeste profundo | `#1F3A56` | Burbujas de mensajes propios (dark) |
| Dorado sol | `#F6B40E` | Acento (badges, highlights) |
| Carbón azulado | `#0E1116` | Fondo dark |
| Superficie | `#1A222E` | Cards y burbujas ajenas (dark) |
| Verde éxito | `#3FB68B` | Confirmaciones |

Tipografías: **Space Grotesk** (display: títulos, headers — técnica y con carácter) + **Inter** (body: legibilidad en chat). Dark mode por defecto siguiendo el sistema; light mode incluido.

---

## Setup desde cero

### Requisitos

- Node 20+, Docker, [Supabase CLI](https://supabase.com/docs/guides/cli) (`npm i -g supabase`)
- Para correr en dispositivo: Xcode (iOS) y/o Android Studio

### 1. Variables de entorno

```bash
cp .env.example .env          # raíz: edge functions + docker
cp .env.example app/.env      # app: solo se usan las EXPO_PUBLIC_*
```

Completá los valores tras los pasos 2 y 3 (la CLI de Supabase imprime las keys).

### 2. MinIO

```bash
cd infra
docker compose up -d          # levanta MinIO en :9000 (consola en :9001) y crea el bucket `media`
```

### 3. Supabase local

```bash
cd ..                          # raíz del repo
supabase start                 # primera vez tarda: baja los contenedores
```

Al final imprime `API URL`, `anon key` y `service_role key` → copialas a `.env` y `app/.env`. Las migraciones y el seed se aplican solos en `supabase start`; si ya estaba corriendo:

```bash
supabase db reset              # aplica migraciones + seed.sql
```

**Usuarios seed:** `ana@dev.com.ar` (admin global), `bruno@dev.com.ar`, `carla@dev.com.ar`, `diego@dev.com.ar`. El OTP por email local se lee en **Inbucket: http://127.0.0.1:54324**.

### 4. Edge Functions

```bash
supabase secrets set --env-file .env    # solo en cloud; en local lee .env con --env-file
supabase functions serve --env-file .env
```

> En local las funciones necesitan llegar a MinIO: si corrés todo en la misma máquina, usá `S3_ENDPOINT=http://host.docker.internal:9000` en el `.env` que le pasás a `functions serve`.

### 5. Webhook de push

El fan-out de notificaciones se dispara con un Database Webhook en `INSERT` de `public.messages` → función `send-push`. Instrucciones y SQL template en [`supabase/webhooks.sql`](supabase/webhooks.sql).

### 6. La app

```bash
cd app
npm install
npx expo start                 # Expo Go: sirve para todo menos push y audio
```

> **Android emulador:** usá `EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:54321` (el emulador no ve `127.0.0.1`).

#### Dev build (necesario para push notifications y notas de voz)

`expo-notifications` y `expo-audio` **no funcionan en Expo Go**. Generá un development build:

```bash
# Opción local (requiere Xcode / Android Studio):
npx expo prebuild
npx expo run:ios       # o run:android

# Opción EAS (cloud):
npm i -g eas-cli
eas login
eas build --profile development --platform android   # o ios
```

Para FCM en Android: bajá `google-services.json` de Firebase Console y ponelo en `app/` (referenciado en `app.json`). Para iOS, EAS gestiona el certificado de APNs.

---

## Flujo crítico (smoke test)

1. Login con `ana@dev.com.ar` → código OTP en Inbucket.
2. Tab Chats → DM con Bruno (seed) → enviar texto: aparece al instante con ⏱ → ✓.
3. Adjuntar imagen → se comprime → barra de progreso → llega al otro lado.
4. Segundo dispositivo/simulador con `bruno@dev.com.ar` → recibe en realtime, doble check celeste al leer, "escribiendo…" al tipear.
5. Push: con dev build, matar la app de Bruno y escribirle desde Ana → notificación → tap → abre la conversación (deep link `paapp://chat/{id}`).

## Seguridad

- **RLS en todas las tablas** — solo miembros leen sus conversaciones; solo el autor edita/borra sus mensajes; bloqueado no inicia DM; en canales solo publican admins/mods. Ver `supabase/migrations/20260610000003_rls.sql`.
- **El cliente jamás toca MinIO**: `get-upload-url` valida membresía + MIME + tamaño antes de firmar el PUT (estructura `media/{conversation_id}/{message_id}/{uuid}.{ext}`); `get-media-url` firma GETs con expiración de 5 min.
- Rate limiting básico por usuario en las edge functions.
- **Sin E2E en el MVP** (TLS en tránsito + RLS + cifrado at rest del storage). El camino a E2E está en `PENDING.md`. La UI no anuncia cifrado que no existe.

## Documentos

- [`DECISIONS.md`](DECISIONS.md) — decisiones tomadas sin preguntar, con justificación.
- [`PENDING.md`](PENDING.md) — lo que quedó afuera y el camino concreto para completarlo.
