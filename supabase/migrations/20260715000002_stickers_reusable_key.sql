-- Los stickers reutilizan el mismo storage_key en varios mensajes (no se
-- re-sube el archivo en cada envío), así que la unicidad de storage_key en
-- attachments ya no es válida en general. La reemplazamos por un índice
-- normal (sigue siendo rápido de buscar, solo deja de exigir unicidad).
ALTER TABLE public.attachments DROP CONSTRAINT IF EXISTS attachments_storage_key_key;
CREATE INDEX IF NOT EXISTS attachments_storage_key_idx ON public.attachments (storage_key);

-- Metadata del sticker guardada en el tray para poder reenviarlo sin
-- re-subir el archivo (bytes/mime/ancho/alto ya conocidos de la primera subida).
ALTER TABLE public.stickers ADD COLUMN IF NOT EXISTS mime text NOT NULL DEFAULT 'image/png';
ALTER TABLE public.stickers ADD COLUMN IF NOT EXISTS bytes bigint NOT NULL DEFAULT 1;
ALTER TABLE public.stickers ADD COLUMN IF NOT EXISTS width integer;
ALTER TABLE public.stickers ADD COLUMN IF NOT EXISTS height integer;

SELECT pg_notify('pgrst', 'reload schema');
