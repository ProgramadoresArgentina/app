-- Repara drift: 20260615000001_events_v2 figura aplicada en la historia
-- de migraciones pero sus cambios no existen en la DB Cloud (la base se
-- reseteó en algún momento). Re-aplica todo de forma idempotente.

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS province TEXT,
  ADD COLUMN IF NOT EXISTS cover_key TEXT,
  ADD COLUMN IF NOT EXISTS link TEXT;

-- Todos los autenticados pueden crear eventos (no solo admins).
DROP POLICY IF EXISTS events_insert_admin ON public.events;
DROP POLICY IF EXISTS events_insert ON public.events;
CREATE POLICY events_insert ON public.events
  FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS events_update_own ON public.events;
CREATE POLICY events_update_own ON public.events
  FOR UPDATE TO authenticated USING (created_by = auth.uid());

DROP POLICY IF EXISTS events_delete_own ON public.events;
CREATE POLICY events_delete_own ON public.events
  FOR DELETE TO authenticated USING (created_by = auth.uid());

ALTER TABLE public.event_rsvps
  ADD COLUMN IF NOT EXISTS notify BOOLEAN NOT NULL DEFAULT false;

SELECT pg_notify('pgrst', 'reload schema');
