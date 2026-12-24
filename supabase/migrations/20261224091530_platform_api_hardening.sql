-- Keep privileged implementations out of exposed API schemas. Public RPCs run as caller.
alter function public.is_platform_staff() set schema private;
alter function public.is_paid_advisor(uuid) set schema private;
alter function public.public_advisors(text) set schema private;
alter function public.public_advisor(uuid) set schema private;
create or replace function private.is_platform_staff() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.platform_staff where user_id=auth.uid())$$;
create or replace function private.is_paid_advisor(target uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.advisor_entitlements where user_id=target and verified and subscription_status='active' and expires_at>now())$$;
create or replace function private.is_available_advisor(target uuid) returns boolean language sql stable security definer set search_path='' as $$select private.is_paid_advisor(target) and exists(select 1 from public.advisor_profiles where user_id=target and listed)$$;
create or replace function private.is_platform_blocked(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.platform_blocks where (owner_id=a and subject_id=b)or(owner_id=b and subject_id=a))$$;
create or replace function private.is_thread_member(target uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.insurance_threads where id=target and (user_id=auth.uid() or(advisor_id=auth.uid() and private.is_paid_advisor(advisor_id))))$$;
create or replace function private.can_send_thread(target uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.insurance_threads where id=target and auth.uid() in(user_id,advisor_id) and private.is_paid_advisor(advisor_id) and not private.is_platform_blocked(user_id,advisor_id))$$;
create or replace function private.public_advisors(region_filter text default null) returns table(user_id uuid,display_name text,region text,bio text) language sql stable security definer set search_path='' as $$select a.user_id,a.display_name,a.region,a.bio from public.advisor_profiles a where auth.uid() is not null and a.listed and private.is_paid_advisor(a.user_id) and not private.is_platform_blocked(auth.uid(),a.user_id) and(region_filter is null or a.region=region_filter) order by a.display_name,a.user_id limit 200$$;
create or replace function private.public_advisor(target uuid) returns table(user_id uuid,display_name text,region text,bio text) language sql stable security definer set search_path='' as $$select a.user_id,a.display_name,a.region,a.bio from public.advisor_profiles a where auth.uid() is not null and a.user_id=target and a.listed and private.is_paid_advisor(a.user_id) and not private.is_platform_blocked(auth.uid(),a.user_id)$$;

create function public.is_platform_staff() returns boolean language sql stable security invoker set search_path='' as $$select private.is_platform_staff()$$;
create function public.is_paid_advisor(target uuid) returns boolean language sql stable security invoker set search_path='' as $$select target=auth.uid() and private.is_paid_advisor(target)$$;
create function public.public_advisors(region_filter text default null) returns table(user_id uuid,display_name text,region text,bio text) language sql stable security invoker set search_path='' as $$select * from private.public_advisors(region_filter)$$;
create function public.public_advisor(target uuid) returns table(user_id uuid,display_name text,region text,bio text) language sql stable security invoker set search_path='' as $$select * from private.public_advisor(target)$$;
revoke execute on function public.is_platform_staff(),public.is_paid_advisor(uuid),public.public_advisors(text),public.public_advisor(uuid) from public,anon;
grant execute on function public.is_platform_staff(),public.is_paid_advisor(uuid),public.public_advisors(text),public.public_advisor(uuid) to authenticated;

-- Cache request identity once per query rather than once per returned row.
do $$declare p record; u text; c text;
begin
 for p in select pol.polname,cls.relname,pol.polrelid,pol.polqual,pol.polwithcheck from pg_policy pol join pg_class cls on cls.oid=pol.polrelid join pg_namespace ns on ns.oid=cls.relnamespace where ns.nspname='public' loop
  u:=replace(pg_get_expr(p.polqual,p.polrelid),'auth.uid()','(select auth.uid())');
  c:=replace(pg_get_expr(p.polwithcheck,p.polrelid),'auth.uid()','(select auth.uid())');
  execute format('alter policy %I on public.%I%s%s',p.polname,p.relname,case when u is not null then ' using ('||u||')' else '' end,case when c is not null then ' with check ('||c||')' else '' end);
 end loop;
end$$;
