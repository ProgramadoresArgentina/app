-- Extends the events table for the MVP UI.
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS province TEXT,
  ADD COLUMN IF NOT EXISTS cover_key TEXT,
  ADD COLUMN IF NOT EXISTS link TEXT;

-- Allow all authenticated users to create events (not just admins).
DROP POLICY IF EXISTS events_insert_admin ON public.events;
CREATE POLICY events_insert ON public.events
  FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());

-- Allow creators to update/delete their own events.
CREATE POLICY events_update_own ON public.events
  FOR UPDATE TO authenticated USING (created_by = auth.uid());
CREATE POLICY events_delete_own ON public.events
  FOR DELETE TO authenticated USING (created_by = auth.uid());

-- Add notify preference to RSVPs.
ALTER TABLE public.event_rsvps
  ADD COLUMN IF NOT EXISTS notify BOOLEAN NOT NULL DEFAULT false;
