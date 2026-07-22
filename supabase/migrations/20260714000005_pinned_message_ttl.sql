-- Mensajes fijados con vencimiento (estilo WhatsApp: 24h / 7 días / 30 días
-- / sin vencimiento) + auto-desfijado por cron cuando vence.
--
-- pinned_message_id debería existir desde 20260613000001, pero el historial
-- de migraciones remoto quedó desincronizado de esa columna en particular
-- (drift detectado con `supabase db query --linked` contra information_schema:
-- la función pin_message tampoco existía en remoto). La recreamos acá de
-- forma idempotente para no depender de ese estado.
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS pinned_message_id uuid
    REFERENCES public.messages(id) ON DELETE SET NULL;

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS pinned_message_expires_at timestamptz NULL;

-- De paso corrijo un bug: la UI ofrece "Fijar mensaje" a moderadores
-- (canModerate incluye moderator) pero la función solo dejaba a owner/admin.
CREATE OR REPLACE FUNCTION public.pin_message(
  p_conversation_id uuid,
  p_message_id      uuid DEFAULT NULL,   -- null = desfijar
  p_expires_at      timestamptz DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = p_conversation_id
      AND user_id = auth.uid()
      AND role IN ('owner', 'admin', 'moderator')
  ) THEN
    RAISE EXCEPTION 'Solo admins pueden fijar mensajes';
  END IF;

  UPDATE public.conversations
  SET pinned_message_id = p_message_id,
      pinned_message_expires_at = CASE WHEN p_message_id IS NULL THEN NULL ELSE p_expires_at END
  WHERE id = p_conversation_id;
END;
$$;

-- Limpieza automática de mensajes fijados vencidos.
CREATE OR REPLACE FUNCTION public.unpin_expired_messages()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.conversations
  SET pinned_message_id = NULL, pinned_message_expires_at = NULL
  WHERE pinned_message_id IS NOT NULL
    AND pinned_message_expires_at IS NOT NULL
    AND pinned_message_expires_at <= now();
$$;

CREATE EXTENSION IF NOT EXISTS pg_cron;

DO $$
BEGIN
  PERFORM cron.unschedule('unpin-expired-messages');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;
SELECT cron.schedule('unpin-expired-messages', '*/10 * * * *', 'SELECT public.unpin_expired_messages()');

SELECT pg_notify('pgrst', 'reload schema');
