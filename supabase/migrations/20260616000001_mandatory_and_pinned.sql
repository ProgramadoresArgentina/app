-- is_mandatory: grupos que no se pueden abandonar y a los que todos se unen automáticamente.
alter table public.conversations
  add column if not exists is_mandatory boolean not null default false;

-- pinned_until: los admins pueden fijar una conversación sticky arriba de la lista para todos.
alter table public.conversations
  add column if not exists pinned_until timestamptz null;

create index if not exists conversations_pinned_idx on public.conversations (pinned_until)
  where pinned_until is not null;
