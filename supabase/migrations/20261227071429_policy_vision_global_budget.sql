grant usage on schema private to service_role;
create table private.vision_global_usage(day date primary key, attempts integer not null check(attempts between 1 and 30));
alter table private.vision_global_usage enable row level security;
revoke all on private.vision_global_usage from public,anon,authenticated;
grant select,insert,update on private.vision_global_usage to service_role;
create or replace function public.reserve_policy_vision(p_user uuid default null, p_test_hash text default null)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare accepted boolean := false;
begin
 if p_test_hash is not null and p_user is null then
   update private.vision_test_grants set remaining = remaining - 1
   where token_hash = p_test_hash and expires_at > now() and remaining > 0
   returning true into accepted;
 elsif p_user is not null and p_test_hash is null then
   insert into private.vision_daily_usage(user_id, day, attempts)
   values(p_user, (now() at time zone 'UTC')::date, 1)
   on conflict (user_id, day) do update set attempts = private.vision_daily_usage.attempts + 1
   where private.vision_daily_usage.attempts < 3
   returning true into accepted;
 end if;
 if not coalesce(accepted, false) then return false; end if;
 accepted := false;
 insert into private.vision_global_usage(day,attempts) values((now() at time zone 'UTC')::date,1)
 on conflict(day) do update set attempts=private.vision_global_usage.attempts+1
 where private.vision_global_usage.attempts < 30 returning true into accepted;
 return coalesce(accepted, false);
end $$;
revoke all on function public.reserve_policy_vision(uuid,text) from public, anon, authenticated;
grant execute on function public.reserve_policy_vision(uuid,text) to service_role;
