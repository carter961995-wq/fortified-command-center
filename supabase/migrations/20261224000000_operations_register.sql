create table public.operations_register (
  id smallint primary key check (id = 1),
  revision integer not null default 0,
  entries jsonb not null default '[]'::jsonb
);
insert into public.operations_register(id) values (1);
alter table public.operations_register enable row level security;
create policy operations_staff_read on public.operations_register for select to authenticated
using (exists (select 1 from public.users_profile p where p.auth_user_id = auth.uid() and p.role in ('owner','admin','dispatcher')));
create policy operations_staff_edit on public.operations_register for update to authenticated
using (exists (select 1 from public.users_profile p where p.auth_user_id = auth.uid() and p.role in ('owner','admin','dispatcher')))
with check (exists (select 1 from public.users_profile p where p.auth_user_id = auth.uid() and p.role in ('owner','admin','dispatcher')));
