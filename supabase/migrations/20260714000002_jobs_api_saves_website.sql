-- 1) Link/portfolio en el perfil (se muestra como link tapeable).
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS website TEXT;

-- 2) Empleos ingresados por API como mensaje único (descripción + link juntos).
CREATE TABLE IF NOT EXISTS public.job_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message text NOT NULL CHECK (char_length(message) <= 8000),
  -- Teléfonos objetivo. NULL = broadcast a toda la comunidad.
  phones text[],
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.job_posts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS job_posts_select ON public.job_posts;
CREATE POLICY job_posts_select ON public.job_posts
  FOR SELECT TO authenticated USING (true);
CREATE INDEX IF NOT EXISTS job_posts_created_idx ON public.job_posts (created_at DESC);

-- Empleos que "encajaron" con un usuario (match por teléfono).
CREATE TABLE IF NOT EXISTS public.job_post_matches (
  job_post_id uuid NOT NULL REFERENCES public.job_posts (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (job_post_id, user_id)
);
ALTER TABLE public.job_post_matches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS job_post_matches_select_own ON public.job_post_matches;
CREATE POLICY job_post_matches_select_own ON public.job_post_matches
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Match de teléfonos contra auth.users (solo la API con service role).
CREATE OR REPLACE FUNCTION public.users_by_phone(p_phones text[])
RETURNS TABLE (user_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT u.id
  FROM auth.users u
  WHERE u.phone IS NOT NULL
    AND regexp_replace(u.phone, '[^0-9]', '', 'g') IN (
      SELECT regexp_replace(ph, '[^0-9]', '', 'g') FROM unnest(p_phones) ph
    );
$$;
REVOKE EXECUTE ON FUNCTION public.users_by_phone(text[]) FROM public;
REVOKE EXECUTE ON FUNCTION public.users_by_phone(text[]) FROM anon;
REVOKE EXECUTE ON FUNCTION public.users_by_phone(text[]) FROM authenticated;

-- 3) Eventos guardados: aviso automático 1 hora antes a quienes guardaron.
ALTER TABLE public.event_rsvps ADD COLUMN IF NOT EXISTS notified_at timestamptz;

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE OR REPLACE FUNCTION public.send_event_reminders()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  batch jsonb;
  off int := 0;
BEGIN
  DROP TABLE IF EXISTS _due;
  CREATE TEMP TABLE _due ON COMMIT DROP AS
    SELECT r.event_id, r.user_id, e.title
    FROM public.event_rsvps r
    JOIN public.events e ON e.id = r.event_id
    WHERE r.notify AND r.notified_at IS NULL
      AND e.starts_at BETWEEN now() AND now() + interval '1 hour';

  IF NOT EXISTS (SELECT 1 FROM _due) THEN RETURN; END IF;

  -- Marcar primero: si el push falla se pierde el aviso, pero nunca se duplica.
  UPDATE public.event_rsvps r SET notified_at = now()
  FROM _due d WHERE r.event_id = d.event_id AND r.user_id = d.user_id;

  -- Expo acepta hasta 100 notificaciones por request.
  LOOP
    SELECT jsonb_agg(n) INTO batch FROM (
      SELECT jsonb_build_object(
        'to', pt.token,
        'sound', 'default',
        'title', '⏰ ' || d.title,
        'body', 'El evento empieza en menos de 1 hora',
        'data', jsonb_build_object('url', 'paapp://events'),
        'channelId', 'events'
      ) AS n
      FROM _due d
      JOIN public.push_tokens pt ON pt.user_id = d.user_id
      ORDER BY pt.token
      LIMIT 100 OFFSET off
    ) sub;
    EXIT WHEN batch IS NULL;
    PERFORM net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := batch
    );
    off := off + 100;
  END LOOP;
END $$;

-- Reprogramar el cron de forma idempotente (corre cada 5 minutos).
DO $$
BEGIN
  PERFORM cron.unschedule('event-reminders');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;
SELECT cron.schedule('event-reminders', '*/5 * * * *', 'SELECT public.send_event_reminders()');

SELECT pg_notify('pgrst', 'reload schema');
