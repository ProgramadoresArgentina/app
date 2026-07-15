-- Centro de notificaciones in-app: persiste lo que hoy solo se manda como
-- push (recordatorios de eventos, avisos de empleo) para que quede visible
-- aunque el push no haya llegado (Expo Go, permisos denegados, etc).
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('event_reminder', 'job_match', 'job_broadcast')),
  title text NOT NULL,
  body text,
  -- Ruta interna de expo-router a la que navegar al tocar (ej. '/events/{id}').
  url text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_created_idx ON public.notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_user_unread_idx ON public.notifications (user_id) WHERE read_at IS NULL;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated USING (user_id = auth.uid());

ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;

-- send_event_reminders: además del push, deja constancia in-app por si el
-- push no llega (mismo criterio "marcar antes de enviar" para no duplicar).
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

  UPDATE public.event_rsvps r SET notified_at = now()
  FROM _due d WHERE r.event_id = d.event_id AND r.user_id = d.user_id;

  INSERT INTO public.notifications (user_id, type, title, body, url)
  SELECT d.user_id, 'event_reminder', '⏰ ' || d.title, 'El evento empieza en menos de 1 hora', '/events/' || d.event_id
  FROM _due d;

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

SELECT pg_notify('pgrst', 'reload schema');
