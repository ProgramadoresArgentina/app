-- ═══════════════════════════════════════════════════════════════════
-- Grupos con aprobación de miembros
-- • conversations.requires_approval: true = solicitud necesaria para unirse
-- • membership_requests: solicitudes pendientes/aprobadas/rechazadas
-- ═══════════════════════════════════════════════════════════════════

-- 1. Columna en conversations
alter table public.conversations
  add column if not exists requires_approval boolean not null default false;

-- 2. Tabla de solicitudes
create table if not exists public.membership_requests (
  id             uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id        uuid not null references auth.users(id) on delete cascade,
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  message        text,
  decided_by     uuid references auth.users(id) on delete set null,
  decided_at     timestamptz,
  created_at     timestamptz not null default now(),
  unique (conversation_id, user_id)
);

alter table public.membership_requests enable row level security;

-- Políticas RLS para membership_requests
-- El solicitante puede ver y crear su propia solicitud
create policy "user_see_own_requests" on public.membership_requests
  for select using (user_id = auth.uid());

-- Los admins del grupo pueden ver todas las solicitudes
create policy "admin_see_group_requests" on public.membership_requests
  for select using (
    exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = membership_requests.conversation_id
        and cm.user_id = auth.uid()
        and cm.role = 'admin'
    )
  );

-- El solicitante puede crear su solicitud si no es miembro
create policy "user_create_request" on public.membership_requests
  for insert with check (
    user_id = auth.uid()
    and not exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = membership_requests.conversation_id
        and cm.user_id = auth.uid()
    )
  );

-- Admins pueden aprobar/rechazar (update status, decided_by, decided_at)
create policy "admin_decide_request" on public.membership_requests
  for update using (
    exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = membership_requests.conversation_id
        and cm.user_id = auth.uid()
        and cm.role = 'admin'
    )
  );

-- 3. RPC: solicitar acceso a un grupo
create or replace function public.request_group_access(p_conversation_id uuid, p_message text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_req_id uuid;
begin
  -- Verificar que el grupo requiere aprobación
  if not exists (
    select 1 from public.conversations
    where id = p_conversation_id and requires_approval = true
  ) then
    raise exception 'Este grupo no requiere aprobación.';
  end if;

  -- Insertar o actualizar (si fue rechazado puede volver a solicitar)
  insert into public.membership_requests (conversation_id, user_id, status, message, decided_by, decided_at)
  values (p_conversation_id, auth.uid(), 'pending', p_message, null, null)
  on conflict (conversation_id, user_id)
  do update set
    status = 'pending',
    message = excluded.message,
    decided_by = null,
    decided_at = null,
    created_at = now()
  returning id into v_req_id;

  return v_req_id;
end;
$$;

-- 4. RPC: decidir una solicitud (admin)
create or replace function public.decide_membership_request(p_request_id uuid, p_approved boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_req public.membership_requests;
begin
  select * into v_req from public.membership_requests where id = p_request_id;
  if not found then raise exception 'Solicitud no encontrada.'; end if;

  -- Verificar que quien decide es admin
  if not exists (
    select 1 from public.conversation_members
    where conversation_id = v_req.conversation_id
      and user_id = auth.uid()
      and role = 'admin'
  ) then
    raise exception 'No tenés permisos para decidir esta solicitud.';
  end if;

  update public.membership_requests
  set status = case when p_approved then 'approved' else 'rejected' end,
      decided_by = auth.uid(),
      decided_at = now()
  where id = p_request_id;

  -- Si aprobado, agregar como miembro
  if p_approved then
    insert into public.conversation_members (conversation_id, user_id, role)
    values (v_req.conversation_id, v_req.user_id, 'member')
    on conflict (conversation_id, user_id) do nothing;
  end if;
end;
$$;

-- 5. Índices
create index if not exists idx_membership_requests_conv_status
  on public.membership_requests(conversation_id, status);
create index if not exists idx_membership_requests_user
  on public.membership_requests(user_id);
