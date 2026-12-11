-- Seguir usuarios, posts del Muro y portada de perfil (2026-12-11).
--
-- * profiles.cover_key: foto de portada del perfil (se sube con scope
--   'avatar' → avatars/{uid}/..., visible para cualquier autenticado).
-- * follows: relación seguidor → seguido. Cada uno maneja solo sus "sigo".
-- * wall_posts: posts cortos de la comunidad (texto y/o imagen) que se ven
--   en el Muro. Distintos de `posts` (artículos editoriales de admins).
--   La imagen también usa avatars/{uid}/... y guarda ancho/alto para que la
--   grilla tipo Pinterest reserve el alto correcto antes de cargarla.

alter table public.profiles add column if not exists cover_key text;

-- ── follows ────────────────────────────────────────────────────────
create table if not exists public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  constraint follows_not_self check (follower_id <> followee_id)
);

create index if not exists follows_followee_idx on public.follows (followee_id);

alter table public.follows enable row level security;

drop policy if exists follows_select on public.follows;
create policy follows_select on public.follows
  for select to authenticated using (true);

drop policy if exists follows_insert on public.follows;
create policy follows_insert on public.follows
  for insert to authenticated with check (follower_id = auth.uid());

drop policy if exists follows_delete on public.follows;
create policy follows_delete on public.follows
  for delete to authenticated using (follower_id = auth.uid());

-- ── wall_posts ─────────────────────────────────────────────────────
create table if not exists public.wall_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text check (body is null or char_length(body) <= 2000),
  image_key text,
  image_width integer check (image_width is null or image_width > 0),
  image_height integer check (image_height is null or image_height > 0),
  created_at timestamptz not null default now(),
  constraint wall_posts_not_empty check (
    coalesce(char_length(btrim(body)), 0) > 0 or image_key is not null
  )
);

create index if not exists wall_posts_created_idx on public.wall_posts (created_at desc);
create index if not exists wall_posts_author_idx on public.wall_posts (author_id, created_at desc);

alter table public.wall_posts enable row level security;

-- Se ocultan los posts de gente bloqueada (en cualquier dirección).
drop policy if exists wall_posts_select on public.wall_posts;
create policy wall_posts_select on public.wall_posts
  for select to authenticated using (
    not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = auth.uid() and b.blocked_id = wall_posts.author_id)
         or (b.blocker_id = wall_posts.author_id and b.blocked_id = auth.uid())
    )
  );

drop policy if exists wall_posts_insert on public.wall_posts;
create policy wall_posts_insert on public.wall_posts
  for insert to authenticated with check (author_id = auth.uid());

drop policy if exists wall_posts_delete on public.wall_posts;
create policy wall_posts_delete on public.wall_posts
  for delete to authenticated using (
    author_id = auth.uid() or public.is_global_admin(auth.uid())
  );

-- ── Contadores del perfil (posts / seguidores / seguidos) ──────────
create or replace function public.profile_counts(p_user uuid)
returns table (posts bigint, followers bigint, following bigint)
language sql stable security definer set search_path = public as $$
  select
    (select count(*) from public.wall_posts where author_id = p_user),
    (select count(*) from public.follows where followee_id = p_user),
    (select count(*) from public.follows where follower_id = p_user);
$$;

grant execute on function public.profile_counts(uuid) to authenticated;

select pg_notify('pgrst', 'reload schema');
