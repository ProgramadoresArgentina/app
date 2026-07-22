-- Posts/artículos editoriales (tipo Medium): solo admins globales crean,
-- editan, eliminan y publican. Los usuarios ven solo los publicados en la
-- tab Posts (infinite scroll). El push de "nuevo post" es un paso aparte
-- (botón "Enviar como notificación"), no automático al publicar.

CREATE TABLE IF NOT EXISTS public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  cover_key text,
  body_html text NOT NULL DEFAULT '',
  excerpt text,
  published_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS posts_published_idx
  ON public.posts (published_at DESC) WHERE published_at IS NOT NULL;

ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS posts_select ON public.posts;
CREATE POLICY posts_select ON public.posts
  FOR SELECT TO authenticated
  USING (published_at IS NOT NULL OR author_id = auth.uid() OR public.is_global_admin(auth.uid()));

DROP POLICY IF EXISTS posts_insert_admin ON public.posts;
CREATE POLICY posts_insert_admin ON public.posts
  FOR INSERT TO authenticated
  WITH CHECK (author_id = auth.uid() AND public.is_global_admin(auth.uid()));

DROP POLICY IF EXISTS posts_update_admin ON public.posts;
CREATE POLICY posts_update_admin ON public.posts
  FOR UPDATE TO authenticated
  USING (public.is_global_admin(auth.uid()));

DROP POLICY IF EXISTS posts_delete_admin ON public.posts;
CREATE POLICY posts_delete_admin ON public.posts
  FOR DELETE TO authenticated
  USING (public.is_global_admin(auth.uid()));

-- Sumar 'post' a los tipos válidos del centro de notificaciones.
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('event_reminder', 'job_match', 'job_broadcast', 'post'));

SELECT pg_notify('pgrst', 'reload schema');
