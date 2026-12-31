-- Bound retained failed-page inputs, not only unfinished jobs.
create or replace function public.submit_vision_job(p_owner uuid,p_key uuid,p_fingerprint text,p_payload jsonb)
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
 if (select count(*) from private.vision_jobs where owner_id=p_owner and payload is not null and expires_at>now())>=3 then raise exception 'member_queue_full'; end if;
 if (select count(*) from private.vision_jobs where payload is not null and expires_at>now())>=30 then raise exception 'platform_queue_full'; end if;
 if (select count(*) from private.vision_jobs where owner_id=p_owner and expires_at>now())>=20 then raise exception 'member_queue_full'; end if;
 if (select count(*) from private.vision_jobs where expires_at>now())>=300 then raise exception 'platform_queue_full'; end if;
 if not coalesce(p_payload->>'consent'='true' and p_payload->>'redacted'='true' and p_payload->>'retentionConsent'='true',false)
    or not coalesce((p_payload->>'image') ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$',false) then raise exception 'invalid_payload'; end if;
 insert into private.vision_jobs(owner_id,request_key,fingerprint,payload) values(p_owner,p_key,p_fingerprint,p_payload) returning id into job_id;
 return job_id;
end $$;
