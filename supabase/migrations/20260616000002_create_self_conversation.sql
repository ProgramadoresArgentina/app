-- RPC: crear o encontrar una conversación consigo mismo (Mensajes guardados / Notas)
CREATE OR REPLACE FUNCTION public.create_self_conversation()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_conv_id uuid;
BEGIN
  -- Buscar una conversación existente donde el único miembro sea el usuario actual
  SELECT c.id INTO v_conv_id
  FROM conversations c
  WHERE c.type = 'dm'
    AND c.is_public = false
    AND EXISTS (
      SELECT 1 FROM conversation_members cm
      WHERE cm.conversation_id = c.id AND cm.user_id = auth.uid()
    )
    AND NOT EXISTS (
      SELECT 1 FROM conversation_members cm2
      WHERE cm2.conversation_id = c.id AND cm2.user_id != auth.uid()
    )
  LIMIT 1;

  IF v_conv_id IS NOT NULL THEN
    RETURN v_conv_id;
  END IF;

  -- Crear nueva conversación personal
  INSERT INTO conversations (type, title, is_public, last_message_at, created_by)
  VALUES ('dm', null, false, now(), auth.uid())
  RETURNING id INTO v_conv_id;

  INSERT INTO conversation_members (conversation_id, user_id, role, last_read_at, joined_at, last_delivered_at)
  VALUES (v_conv_id, auth.uid(), 'owner', now(), now(), now());

  RETURN v_conv_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_self_conversation() TO authenticated;
