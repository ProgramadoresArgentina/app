-- ════════════════════════════════════════════════════════════════
-- Mensajes fijados + @todos (mention_all)
-- ════════════════════════════════════════════════════════════════

-- ── 1. Columna pinned_message_id en conversaciones ───────────────
alter table public.conversations
  add column if not exists pinned_message_id uuid
    references public.messages(id) on delete set null;

-- ── 2. mention_all en mensajes ───────────────────────────────────
alter table public.messages
  add column if not exists mention_all boolean not null default false;

-- ── 3. RPC seguro para fijar / desfijar ─────────────────────────
create or replace function public.pin_message(
  p_conversation_id uuid,
  p_message_id      uuid default null   -- null = desfijar
) returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation_id
      and user_id = auth.uid()
      and role in ('owner', 'admin')
  ) then
    raise exception 'Solo admins pueden fijar mensajes';
  end if;

  update public.conversations
  set pinned_message_id = p_message_id
  where id = p_conversation_id;
end;
$$;
