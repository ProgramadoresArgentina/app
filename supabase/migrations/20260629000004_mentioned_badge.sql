-- ── mentioned: badge @ en lista de chats ───────────────────────
-- Columna booleana en conversation_members que se activa cuando
-- alguien te menciona (@user o @todos) y se limpia al leer.

alter table public.conversation_members
  add column if not exists mentioned boolean not null default false;

-- ── Actualizar handle_new_message para setear mentioned ─────────
create or replace function public.handle_new_message()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  -- 1) Actualizar last_message_at de la conversación
  update conversations
     set last_message_at = new.created_at
   where id = new.conversation_id;

  -- 2) Incrementar unread_count + marcar mentioned si corresponde
  update conversation_members
     set unread_count = unread_count + 1,
         mentioned = mentioned or
           -- mencionado directamente por UUID
           (new.mentions @> array[user_id]) or
           -- @todos (solo afecta a miembros que no son el emisor)
           (new.mention_all = true)
   where conversation_id = new.conversation_id
     and user_id <> new.sender_id;

  -- 3) Marcar al emisor como leído hasta su propio mensaje
  update conversation_members
     set last_read_at = new.created_at,
         last_delivered_at = greatest(last_delivered_at, new.created_at),
         unread_count = 0
   where conversation_id = new.conversation_id
     and user_id = new.sender_id;

  return new;
end;
$$;

-- ── mark_read: también limpiar mentioned ────────────────────────
create or replace function public.mark_read(p_conversation_id uuid)
returns void
language sql security definer set search_path = public
as $$
  update conversation_members
     set last_read_at = now(),
         last_delivered_at = now(),
         unread_count = 0,
         mentioned = false
   where conversation_id = p_conversation_id and user_id = auth.uid();
$$;
