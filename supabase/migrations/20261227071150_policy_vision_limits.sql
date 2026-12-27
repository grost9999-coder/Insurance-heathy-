-- No documents, names, OCR text or API keys are stored in these counters.
create table private.vision_test_grants (
 token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz not null,
 remaining integer not null check (remaining between 0 and 3)
);
alter table private.vision_test_grants enable row level security;
revoke all on private.vision_test_grants from public, anon, authenticated;
create table private.vision_daily_usage (
 user_id uuid not null references auth.users(id) on delete cascade,
 day date not null,
 attempts integer not null check (attempts between 1 and 3),
 primary key (user_id, day)
);
alter table private.vision_daily_usage enable row level security;
revoke all on private.vision_daily_usage from public, anon, authenticated;
grant select, insert, update, delete on private.vision_test_grants, private.vision_daily_usage to service_role;
create function public.reserve_policy_vision(p_user uuid default null, p_test_hash text default null)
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
 return coalesce(accepted, false);
end $$;
revoke all on function public.reserve_policy_vision(uuid,text) from public, anon, authenticated;
grant execute on function public.reserve_policy_vision(uuid,text) to service_role;
