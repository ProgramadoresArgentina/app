-- Sticker tray personal: el usuario guarda imágenes reutilizables (desde su
-- galería) y las envía a los chats con un tap, como sticker (sin fondo de
-- burbuja, estilo WhatsApp). No se pueden "importar" los stickers reales de
-- WhatsApp (viven en el sandbox privado de esa app, inaccesible desde otra
-- app), así que esto es un tray propio.
ALTER TYPE message_type ADD VALUE IF NOT EXISTS 'sticker';

CREATE TABLE IF NOT EXISTS public.stickers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  storage_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stickers_user_created_idx ON public.stickers (user_id, created_at DESC);

ALTER TABLE public.stickers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS stickers_all_own ON public.stickers;
CREATE POLICY stickers_all_own ON public.stickers
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

SELECT pg_notify('pgrst', 'reload schema');
