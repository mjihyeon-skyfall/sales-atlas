-- Disposable PostgreSQL only. Mock Supabase identity, exercise real RLS.
create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key,email_confirmed_at timestamptz);
create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz,not_after timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$
 select jsonb_build_object('session_id',current_setting('request.jwt.claim.sub',true))
$$;
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to authenticated;
\ir access.sql
insert into auth.users select ('00000000-0000-4000-8000-00000000000'||n)::uuid,now() from generate_series(1,3) as n;
insert into auth.sessions select id,id,now(),null from auth.users;
insert into public.atlas_members values('00000000-0000-4000-8000-000000000001','admin');
do $$ begin
 assert not has_table_privilege('anon','public.atlas_cards','SELECT');
 assert not has_table_privilege('anon','public.atlas_members','SELECT');
 assert not has_function_privilege('anon','public.atlas_approve(uuid)','EXECUTE');
end $$;
insert into public.atlas_companies(name,url) values('Test','https://example.org');
do $$ begin assert not has_table_privilege('anon','public.atlas_companies','SELECT'); assert not has_table_privilege('anon','public.atlas_updates','SELECT'); end $$;
set role authenticated;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
select public.atlas_approve('00000000-0000-4000-8000-000000000002');
insert into public.atlas_cards(audience,category,title,body) values('team','a','a','a'),('admin','b','b','b');
do $$ begin assert (select count(*)=2 from public.atlas_cards); end $$;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000003';
do $$ begin assert (select count(*)=0 from public.atlas_cards); end $$;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
do $$ begin
 assert (select count(*)=1 from public.atlas_companies);
 update public.atlas_companies set tracking=false; assert not found;
 assert (select count(*)=1 and min(audience)='team' from public.atlas_cards);
 assert (select count(*)=1 from public.atlas_members);
 begin perform public.atlas_approve('00000000-0000-4000-8000-000000000003'); raise exception 'approval allowed'; exception when insufficient_privilege then null; end;
 begin insert into public.atlas_cards(audience,category,title,body) values('team','x','x','x'); raise exception 'write allowed'; exception when insufficient_privilege then null; end;
 begin update public.atlas_members set role='admin'; raise exception 'promotion allowed'; exception when insufficient_privilege then null; end;
 update public.atlas_cards set body='changed'; assert not found;
 delete from public.atlas_cards; assert not found;
end $$;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
delete from public.atlas_members where role='member';
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
do $$ begin assert (select count(*)=0 from public.atlas_cards); end $$;

reset role;
update auth.sessions set created_at=now()-interval '25 hours';
set role authenticated;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
do $$ begin
 assert (select count(*)=0 from public.atlas_members);
 assert (select count(*)=0 from public.atlas_cards);
 assert (select count(*)=0 from public.atlas_companies);
end $$;
