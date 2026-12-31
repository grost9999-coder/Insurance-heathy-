-- Staged, bounded durable queue. Only the verified-auth Edge API may access it.
create table private.vision_queue_control (
 id boolean primary key default true check(id), enabled boolean not null default false,
 worker_secret_hash text check(worker_secret_hash is null or length(worker_secret_hash)=64),
 max_running integer not null default 2 check(max_running between 1 and 4)
);
insert into private.vision_queue_control(id) values(true);
create table private.vision_jobs (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 request_key uuid not null, fingerprint text not null check(length(fingerprint)=64),
 status text not null default 'queued' check(status in ('queued','running','succeeded','failed','needs_review','cancelled','expired')),
 payload jsonb, result jsonb, error_code text,
 attempts integer not null default 0 check(attempts between 0 and 2),
 lease_token uuid, lease_until timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '24 hours',
 unique(owner_id,request_key),
 check(payload is null or octet_length(payload::text)<=5600000),
 check(result is null or octet_length(result::text)<=200000)
);
create index vision_jobs_owner_created on private.vision_jobs(owner_id,created_at desc);
create index vision_jobs_pending on private.vision_jobs(created_at) where status='queued';
create index vision_jobs_expiry on private.vision_jobs(expires_at);
alter table private.vision_queue_control enable row level security;
alter table private.vision_jobs enable row level security;
revoke all on private.vision_queue_control,private.vision_jobs from public,anon,authenticated;
grant select,insert,update,delete on private.vision_jobs to service_role;
grant select,update on private.vision_queue_control to service_role;

create function public.submit_vision_job(p_owner uuid,p_key uuid,p_fingerprint text,p_payload jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare existing private.vision_jobs; job_id uuid;
begin
 -- One short transaction serializes admission, including duplicate submissions.
 perform 1 from private.vision_queue_control where id=true for update;
 select * into existing from private.vision_jobs where owner_id=p_owner and request_key=p_key;
 if found then
  if existing.fingerprint<>p_fingerprint then raise exception 'idempotency_conflict'; end if;
  return existing.id;
 end if;
 if not (select enabled from private.vision_queue_control where id=true) then raise exception 'vision_queue_disabled'; end if;
 if not exists(select 1 from auth.users where id=p_owner and email_confirmed_at is not null) then raise exception 'verified_login_required'; end if;
 if (select count(*) from private.vision_jobs where owner_id=p_owner and status in ('queued','running') and expires_at>now())>=3 then raise exception 'member_queue_full'; end if;
 if (select count(*) from private.vision_jobs where status in ('queued','running') and expires_at>now())>=30 then raise exception 'platform_queue_full'; end if;
 if not coalesce(p_payload->>'consent'='true' and p_payload->>'redacted'='true' and p_payload->>'retentionConsent'='true',false)
    or not coalesce((p_payload->>'image') ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$',false) then raise exception 'invalid_payload'; end if;
 insert into private.vision_jobs(owner_id,request_key,fingerprint,payload) values(p_owner,p_key,p_fingerprint,p_payload) returning id into job_id;
 return job_id;
end $$;

create function public.claim_vision_job()
returns setof private.vision_jobs language plpgsql security invoker set search_path='' as $$
declare cap integer;
begin
 select max_running into cap from private.vision_queue_control where id=true and enabled for update;
 if not found then return; end if;
 -- A lost worker may already have incurred provider cost: never retry it silently.
 update private.vision_jobs set status='needs_review',error_code='worker_interrupted',lease_token=null,lease_until=null,updated_at=now()
 where status='running' and lease_until<now();
 update private.vision_jobs set status='expired',payload=null,result=null,lease_token=null,lease_until=null,updated_at=now()
 where expires_at<=now() and status<>'expired';
 if (select count(*) from private.vision_jobs where status='running')>=cap then return; end if;
 return query update private.vision_jobs set status='running',attempts=attempts+1,
 lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes',updated_at=now(),error_code=null
 where id=(select id from private.vision_jobs where status='queued' and expires_at>now() and attempts<2 order by created_at,id for update skip locked limit 1)
 returning *;
end $$;

create function public.finish_vision_job(p_id uuid,p_lease uuid,p_status text,p_result jsonb,p_error text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare changed boolean;
begin
 if p_status not in ('succeeded','failed','needs_review') then raise exception 'invalid_status'; end if;
 update private.vision_jobs set status=p_status,result=p_result,error_code=p_error,
 payload=case when p_status='succeeded' then null else payload end,
 lease_token=null,lease_until=null,updated_at=now()
 where id=p_id and status='running' and lease_token=p_lease and lease_until>now() and expires_at>now()
 returning true into changed;
 return coalesce(changed,false);
end $$;

create function public.read_vision_jobs(p_owner uuid,p_id uuid default null)
returns table(id uuid,request_key uuid,status text,attempts integer,result jsonb,error_code text,created_at timestamptz,expires_at timestamptz)
language sql security invoker set search_path='' as $$
 select j.id,j.request_key,case when j.expires_at<=now() then 'expired' else j.status end,j.attempts,
 case when j.expires_at>now() then j.result else null end,
 case when j.expires_at<=now() then 'expired' else j.error_code end,j.created_at,j.expires_at
 from private.vision_jobs j where j.owner_id=p_owner and (p_id is null or j.id=p_id)
 order by j.created_at desc limit 50
$$;

create function public.change_vision_job(p_owner uuid,p_id uuid,p_action text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare changed boolean;
begin
 if p_action='forget' then
  delete from private.vision_jobs where owner_id=p_owner and id=p_id returning true into changed;
 elsif p_action='cancel' then
  update private.vision_jobs set status='cancelled',payload=null,result=null,lease_token=null,lease_until=null,updated_at=now()
  where owner_id=p_owner and id=p_id and status='queued' returning true into changed;
 elsif p_action='retry' then
  perform 1 from private.vision_queue_control where id=true and enabled for update;
  if not found then return false; end if;
  if (select count(*) from private.vision_jobs where owner_id=p_owner and status in ('queued','running') and expires_at>now())>=3
   or (select count(*) from private.vision_jobs where status in ('queued','running') and expires_at>now())>=30 then return false; end if;
  update private.vision_jobs set status='queued',error_code=null,updated_at=now()
  where owner_id=p_owner and id=p_id and status in ('failed','needs_review') and payload is not null and attempts<2 and expires_at>now()
   and error_code in ('rate_limited','provider_unavailable','vision_timeout','worker_interrupted') returning true into changed;
 else raise exception 'invalid_action'; end if;
 return coalesce(changed,false);
end $$;

-- Private schemas are not exposed by PostgREST. Every queue RPC is service-only.
revoke all on function public.submit_vision_job(uuid,uuid,text,jsonb),public.claim_vision_job(),public.finish_vision_job(uuid,uuid,text,jsonb,text),public.read_vision_jobs(uuid,uuid),public.change_vision_job(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.submit_vision_job(uuid,uuid,text,jsonb),public.claim_vision_job(),public.finish_vision_job(uuid,uuid,text,jsonb,text),public.read_vision_jobs(uuid,uuid),public.change_vision_job(uuid,uuid,text) to service_role;

create function public.check_vision_worker(p_hash text) returns boolean language sql security invoker set search_path='' as $$
 select coalesce((select worker_secret_hash=p_hash from private.vision_queue_control where id=true),false)
$$;
revoke all on function public.check_vision_worker(text) from public,anon,authenticated;
grant execute on function public.check_vision_worker(text) to service_role;
