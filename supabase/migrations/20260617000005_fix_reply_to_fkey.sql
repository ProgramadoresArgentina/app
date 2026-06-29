alter table public.messages
  drop constraint if exists messages_reply_to_id_fkey;

alter table public.messages
  add constraint messages_reply_to_id_fkey
  foreign key (reply_to_id) references public.messages(id) on delete set null;

select pg_notify('pgrst', 'reload schema');
