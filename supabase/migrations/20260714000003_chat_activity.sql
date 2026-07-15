-- Actividad de chat por día (para el heatmap de racha en el perfil).
-- Security definer: expone SOLO conteos agregados por día de un usuario
-- puntual, nunca contenido ni conversation_id — no filtra de qué chats
-- viene la actividad, respetando la RLS de public.messages.
CREATE OR REPLACE FUNCTION public.chat_activity(p_user_id uuid, p_days int DEFAULT 98)
RETURNS TABLE (day date, count int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT date_trunc('day', created_at)::date AS day, count(*)::int
  FROM public.messages
  WHERE sender_id = p_user_id
    AND deleted_at IS NULL
    AND created_at >= (now() - (p_days || ' days')::interval)
  GROUP BY 1
  ORDER BY 1;
$$;
GRANT EXECUTE ON FUNCTION public.chat_activity(uuid, int) TO authenticated;

SELECT pg_notify('pgrst', 'reload schema');
