-- Apply once to a dedicated Supabase project. Never commit production identities.
begin;
create schema atlas_private;
revoke all on schema atlas_private from public, anon, authenticated;
create table public.atlas_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check(role in ('admin','member'))
);
create table public.atlas_cards (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('team','admin')),
  category text not null check(length(trim(category)) between 1 and 60),
  title text not null check(length(trim(title)) between 1 and 160),
  body text not null check(length(trim(body)) between 1 and 12000),
  created_at timestamptz not null default now()
);
alter table public.atlas_members enable row level security;
alter table public.atlas_cards enable row level security;
revoke all on public.atlas_members, public.atlas_cards from public, anon, authenticated;
grant select,delete on public.atlas_members,public.atlas_cards to authenticated;
grant insert(audience,category,title,body),update(audience,category,title,body) on public.atlas_cards to authenticated;

-- Membership is checked in the database on every request, not cached in a JWT.
create function atlas_private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.atlas_members m where m.user_id = auth.uid()
$$;
revoke all on function atlas_private.my_role() from public,anon;
grant usage on schema atlas_private to authenticated;
grant execute on function atlas_private.my_role() to authenticated;

create policy membership_read on public.atlas_members for select to authenticated
  using (user_id = (select auth.uid()) or (select atlas_private.my_role())='admin');
create policy membership_revoke on public.atlas_members for delete to authenticated
  using (role='member' and (select atlas_private.my_role())='admin');
create policy cards_read on public.atlas_cards for select to authenticated
  using ((select atlas_private.my_role())='admin' or
    (audience='team' and (select atlas_private.my_role())='member'));
create policy cards_create on public.atlas_cards for insert to authenticated
  with check ((select atlas_private.my_role())='admin');
create policy cards_edit on public.atlas_cards for update to authenticated
  using ((select atlas_private.my_role())='admin')
  with check ((select atlas_private.my_role())='admin');
create policy cards_remove on public.atlas_cards for delete to authenticated
  using ((select atlas_private.my_role())='admin');

-- The admin explicitly approves a verified account by its dashboard UUID.
create function atlas_private.approve(member_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if atlas_private.my_role() is distinct from 'admin' then raise insufficient_privilege; end if;
  if not exists(select 1 from auth.users where id=member_id and email_confirmed_at is not null)
    then raise exception 'Verified account required'; end if;
  insert into public.atlas_members(user_id,role) values(member_id,'member') on conflict do nothing;
end $$;
revoke all on function atlas_private.approve(uuid) from public,anon;
grant execute on function atlas_private.approve(uuid) to authenticated;
create function public.atlas_approve(member_id uuid) returns void
language sql security invoker set search_path='' as $$
  select atlas_private.approve(member_id)
$$;
revoke all on function public.atlas_approve(uuid) from public,anon;
grant execute on function public.atlas_approve(uuid) to authenticated;
commit;
