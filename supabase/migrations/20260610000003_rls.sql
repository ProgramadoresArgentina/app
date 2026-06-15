-- ════════════════════════════════════════════════════════════════
-- Row Level Security — TODAS las tablas con RLS activado
-- ════════════════════════════════════════════════════════════════

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_reactions enable row level security;
alter table public.attachments enable row level security;
alter table public.jobs enable row level security;
alter table public.events enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.reports enable row level security;
alter table public.blocked_users enable row level security;
alter table public.push_tokens enable row level security;

-- ── profiles ───────────────────────────────────────────────────
-- App de comunidad: los perfiles son visibles para usuarios autenticados.
create policy profiles_select on public.profiles
  for select to authenticated using (true);

create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = auth.uid());

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and is_global_admin = (select p.is_global_admin from public.profiles p where p.id = auth.uid()));

-- ── conversations ──────────────────────────────────────────────
-- Miembros ven sus conversaciones; espacios/canales públicos son visibles
-- en el directorio para cualquiera autenticado.
create policy conversations_select on public.conversations
  for select to authenticated
  using (
    public.is_member(id, auth.uid())
    or (is_public and type in ('topic_space', 'channel'))
  );

-- La creación de DMs/grupos/espacios pasa por RPCs security definer
-- (create_dm, create_group, create_space) que validan reglas de negocio.
-- No hay INSERT directo para evitar conversaciones huérfanas o spoofing.

create policy conversations_update_admin on public.conversations
  for update to authenticated
  using (public.member_role_in(id, auth.uid()) in ('owner', 'admin') or public.is_global_admin(auth.uid()))
  with check (public.member_role_in(id, auth.uid()) in ('owner', 'admin') or public.is_global_admin(auth.uid()));

-- ── conversation_members ───────────────────────────────────────
create policy members_select on public.conversation_members
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_member(conversation_id, auth.uid())
    -- Vista previa de miembros en espacios públicos del directorio.
    or exists (
      select 1 from public.conversations c
      where c.id = conversation_id and c.is_public and c.type in ('topic_space', 'channel')
    )
  );

-- Altas: vía RPCs (create_dm/create_group/join_space/join_via_invite/add_members).
-- Cada miembro actualiza SU fila (leído, silenciado, nivel de notificación);
-- los cambios de rol y mutes de moderación van por RPC.
create policy members_update_self on public.conversation_members
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and role = (select m.role from public.conversation_members m
                where m.conversation_id = conversation_members.conversation_id and m.user_id = auth.uid())
  );

-- Salir de una conversación (no aplica a DMs).
create policy members_delete_self on public.conversation_members
  for delete to authenticated
  using (
    user_id = auth.uid()
    and exists (select 1 from public.conversations c where c.id = conversation_id and c.type <> 'dm')
  );

-- ── messages ───────────────────────────────────────────────────
create policy messages_select_member on public.messages
  for select to authenticated
  using (public.is_member(conversation_id, auth.uid()));

create policy messages_insert_can_post on public.messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.can_post(conversation_id, auth.uid())
    and type <> 'system'
  );

-- Solo el autor edita/borra los propios. El borrado por moderación
-- usa la RPC mod_delete_message (security definer).
create policy messages_update_own on public.messages
  for update to authenticated
  using (sender_id = auth.uid() and deleted_at is null)
  with check (sender_id = auth.uid());

-- ── message_reactions ──────────────────────────────────────────
create policy reactions_select on public.message_reactions
  for select to authenticated
  using (exists (
    select 1 from public.messages m
    where m.id = message_id and public.is_member(m.conversation_id, auth.uid())
  ));

create policy reactions_insert on public.message_reactions
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.messages m
      where m.id = message_id
        and m.deleted_at is null
        and public.is_member(m.conversation_id, auth.uid())
    )
  );

create policy reactions_delete_own on public.message_reactions
  for delete to authenticated using (user_id = auth.uid());

-- ── attachments ────────────────────────────────────────────────
create policy attachments_select on public.attachments
  for select to authenticated
  using (exists (
    select 1 from public.messages m
    where m.id = message_id and public.is_member(m.conversation_id, auth.uid())
  ));

create policy attachments_insert_sender on public.attachments
  for insert to authenticated
  with check (exists (
    select 1 from public.messages m
    where m.id = message_id and m.sender_id = auth.uid() and m.deleted_at is null
  ));

-- ── jobs ───────────────────────────────────────────────────────
create policy jobs_select on public.jobs
  for select to authenticated using (is_active or posted_by = auth.uid() or public.is_global_admin(auth.uid()));

-- Solo admins globales publican ofertas (requisito del MVP).
create policy jobs_insert_admin on public.jobs
  for insert to authenticated
  with check (posted_by = auth.uid() and public.is_global_admin(auth.uid()));

create policy jobs_update_owner_or_admin on public.jobs
  for update to authenticated
  using (posted_by = auth.uid() or public.is_global_admin(auth.uid()));

create policy jobs_delete_owner_or_admin on public.jobs
  for delete to authenticated
  using (posted_by = auth.uid() or public.is_global_admin(auth.uid()));

-- ── events / event_rsvps (sin UI en MVP, listo para fase 2) ────
create policy events_select on public.events for select to authenticated using (true);
create policy events_insert_admin on public.events
  for insert to authenticated with check (created_by = auth.uid() and public.is_global_admin(auth.uid()));
create policy event_rsvps_select on public.event_rsvps for select to authenticated using (true);
create policy event_rsvps_upsert_own on public.event_rsvps
  for insert to authenticated with check (user_id = auth.uid());
create policy event_rsvps_update_own on public.event_rsvps
  for update to authenticated using (user_id = auth.uid());
create policy event_rsvps_delete_own on public.event_rsvps
  for delete to authenticated using (user_id = auth.uid());

-- ── reports ────────────────────────────────────────────────────
create policy reports_insert_own on public.reports
  for insert to authenticated with check (reporter_id = auth.uid());

-- El reportante ve los suyos; admins globales y moderadores de la
-- conversación reportada ven la cola.
create policy reports_select on public.reports
  for select to authenticated
  using (
    reporter_id = auth.uid()
    or public.is_global_admin(auth.uid())
    or (conversation_id is not null and public.can_moderate(conversation_id, auth.uid()))
  );

create policy reports_update_mods on public.reports
  for update to authenticated
  using (
    public.is_global_admin(auth.uid())
    or (conversation_id is not null and public.can_moderate(conversation_id, auth.uid()))
  );

-- ── blocked_users ──────────────────────────────────────────────
create policy blocked_select_own on public.blocked_users
  for select to authenticated using (blocker_id = auth.uid());
create policy blocked_insert_own on public.blocked_users
  for insert to authenticated with check (blocker_id = auth.uid());
create policy blocked_delete_own on public.blocked_users
  for delete to authenticated using (blocker_id = auth.uid());

-- ── push_tokens ────────────────────────────────────────────────
create policy push_tokens_all_own on public.push_tokens
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
