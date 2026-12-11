-- Me gusta y comentarios en posts del Muro (2026-12-11).

create table if not exists public.wall_likes (
  post_id uuid not null references public.wall_posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists wall_likes_user_idx on public.wall_likes (user_id);

alter table public.wall_likes enable row level security;

drop policy if exists wall_likes_select on public.wall_likes;
create policy wall_likes_select on public.wall_likes for select to authenticated using (true);

drop policy if exists wall_likes_insert on public.wall_likes;
create policy wall_likes_insert on public.wall_likes for insert to authenticated with check (user_id = auth.uid());

drop policy if exists wall_likes_delete on public.wall_likes;
create policy wall_likes_delete on public.wall_likes for delete to authenticated using (user_id = auth.uid());

create table if not exists public.wall_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.wall_posts (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists wall_comments_post_idx on public.wall_comments (post_id, created_at);

alter table public.wall_comments enable row level security;

-- Comentarios de gente bloqueada (en cualquier dirección) no se ven.
drop policy if exists wall_comments_select on public.wall_comments;
create policy wall_comments_select on public.wall_comments for select to authenticated using (
  not exists (
    select 1 from public.blocked_users b
    where (b.blocker_id = auth.uid() and b.blocked_id = wall_comments.author_id)
       or (b.blocker_id = wall_comments.author_id and b.blocked_id = auth.uid())
  )
);

drop policy if exists wall_comments_insert on public.wall_comments;
create policy wall_comments_insert on public.wall_comments for insert to authenticated with check (author_id = auth.uid());

-- Borra el autor del comentario, el autor del post o un admin.
drop policy if exists wall_comments_delete on public.wall_comments;
create policy wall_comments_delete on public.wall_comments for delete to authenticated using (
  author_id = auth.uid()
  or public.is_global_admin(auth.uid())
  or exists (select 1 from public.wall_posts p where p.id = wall_comments.post_id and p.author_id = auth.uid())
);

select pg_notify('pgrst', 'reload schema');
