-- ════════════════════════════════════════════════════════════════
-- Webhook de push — NO es una migración: ejecutalo a mano
-- ════════════════════════════════════════════════════════════════
-- Dispara la Edge Function send-push en cada INSERT de public.messages
-- usando pg_net (HTTP asíncrono nativo de Supabase Cloud).
--
-- Estado actual (2026-06-29): ya aplicado en Cloud (snjqywvzdthwmkfvlydk).
-- Re-aplicar si se resetea la DB o al configurar un entorno nuevo.
--
-- COMANDO DE APLICACIÓN:
--   npx supabase db query --file supabase/webhooks.sql --linked
--
-- ─── Paso 1: extensión pg_net ────────────────────────────────────────────────
create extension if not exists pg_net schema extensions;

-- ─── Paso 2: función trigger ─────────────────────────────────────────────────
-- Reemplazar <PROJECT_REF> y <SERVICE_ROLE_KEY> con los valores del entorno.
-- Producción Cloud: ref = snjqywvzdthwmkfvlydk
--                   key  = Supabase Dashboard → Project Settings → API → service_role
--
create or replace function public.trigger_send_push()
returns trigger
language plpgsql
security definer
set search_path = public, net, extensions
as $$
begin
  perform net.http_post(
    url     := 'https://<PROJECT_REF>.supabase.co/functions/v1/send-push',
    -- Secret: mismo valor que PUSH_WEBHOOK_SECRET en Supabase Secrets (Dashboard → Edge Functions → Secrets)
    headers := '{"Content-Type":"application/json","Authorization":"Bearer <PUSH_WEBHOOK_SECRET>"}'::jsonb,
    body    := jsonb_build_object('type', 'INSERT', 'record', row_to_json(NEW)),
    timeout_milliseconds := 5000
  );
  return NEW;
exception when others then
  raise warning '[push trigger] error: % %', SQLERRM, SQLSTATE;
  return NEW;
end;
$$;

-- ─── Paso 3: trigger ─────────────────────────────────────────────────────────
drop trigger if exists on_new_message_push_notify on public.messages;
create trigger on_new_message_push_notify
  after insert on public.messages
  for each row
  execute function public.trigger_send_push();

-- ─── Verificación post-aplicación ────────────────────────────────────────────
-- Comprobar que el trigger existe:
--   select tgname, tgenabled from pg_trigger where tgname = 'on_new_message_push_notify';
--
-- Ver últimos requests salientes (después de enviar algún mensaje):
--   select id, url, status_code, error_msg, created
--   from net._http_response
--   order by created desc
--   limit 10;
--
-- ─── Entorno local (supabase start) ──────────────────────────────────────────
-- Cambiar la URL por: http://host.docker.internal:54321/functions/v1/send-push
-- y el key por el service_role del config local (supabase status).
