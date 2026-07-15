# Programadores Argentina

App de mensajería para la comunidad de programadores de Argentina. Mensajería + espacios temáticos, bolsa de trabajo y moderación.

## Stack

| Capa | Tecnología |
|---|---|
| App móvil | Expo (React Native) SDK 53, TypeScript, Expo Router |
| Backend | Supabase Cloud: Auth (WhatsApp OTP), Postgres + RLS, Realtime, Edge Functions |
| Media | Supabase Storage (bucket `media`) |
| Push | Expo Push Notifications (FCM/APNs) |

## Repos

- **Backend** (este repo): migraciones SQL, edge functions, seed
- **App**: `ProgramadoresArgentina/app-comunidad-expo`

## Setup

### Requisitos

- [Supabase CLI](https://supabase.com/docs/guides/cli)
- Cuenta en [app.supabase.com](https://app.supabase.com) con proyecto creado

### 1. Linkear proyecto

```bash
supabase link --project-ref snjqywvzdthwmkfvlydk
```

### 2. Aplicar migraciones

```bash
supabase db push --linked
```

### 3. Deployar edge functions

```bash
supabase functions deploy
```

Secrets necesarios (WhatsApp OTP):

```bash
supabase secrets set \
  WPPCONNECT_URL=https://tu-wppconnect.com \
  WPPCONNECT_TOKEN=tu-token
```

### 4. Webhook de push

Configurar en el dashboard de Supabase → Database → Webhooks.
Ver [`supabase/webhooks.sql`](supabase/webhooks.sql) para el SQL.

### 5. App

En `app/.env`:

```
EXPO_PUBLIC_SUPABASE_URL=https://snjqywvzdthwmkfvlydk.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key del proyecto>
EXPO_PUBLIC_APP_SCHEME=paapp
```

```bash
cd app && npx expo start
```

## Documentos

- [`DECISIONS.md`](DECISIONS.md) — decisiones de arquitectura con justificación
- [`PENDING.md`](PENDING.md) — features pendientes y camino para implementarlas

## Contribuir

Este proyecto es open source y recibe contribuciones de la comunidad. Antes de abrir un PR, leé:

- [`CONTRIBUTING.md`](CONTRIBUTING.md) — flujo de fork, ramas, y requisitos para mergear a `main`
- [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) — normas de convivencia
- [`SECURITY.md`](SECURITY.md) — cómo reportar vulnerabilidades (no uses issues públicos)

`main` está protegida: todo cambio entra por Pull Request con al menos 1 aprobación y CI en verde.

## Licencia

[Apache 2.0](LICENSE)
