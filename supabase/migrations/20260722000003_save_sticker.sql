-- Guardar un sticker recibido en el propio tray: inserta un puntero al
-- mismo storage_key (nunca se re-sube el archivo, aunque lo guarden miles
-- de personas). El unique evita filas duplicadas si lo guardan dos veces.
ALTER TABLE public.stickers DROP CONSTRAINT IF EXISTS stickers_user_storage_key_key;
ALTER TABLE public.stickers
  ADD CONSTRAINT stickers_user_storage_key_key UNIQUE (user_id, storage_key);

SELECT pg_notify('pgrst', 'reload schema');
