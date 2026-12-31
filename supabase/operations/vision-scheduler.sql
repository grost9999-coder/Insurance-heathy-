-- Apply only after the jobs and worker functions have been deployed.
-- This installs triggers and expiry cleanup; it does NOT enable paid inference.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
do $$
declare token text;
begin
 if not exists(select 1 from vault.secrets where name='policy_vision_worker_token') then
  token:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
  perform vault.create_secret(token,'policy_vision_worker_token','Dedicated OCR scheduler authentication');
 else
  select decrypted_secret into token from vault.decrypted_secrets where name='policy_vision_worker_token';
 end if;
 update private.vision_queue_control set worker_secret_hash=encode(extensions.digest(token,'sha256'),'hex') where id=true;
end $$;
select cron.schedule('policy-vision-worker','* * * * *',$job$
 select net.http_post(
  url:='https://gdazgrcbkbsfqihkleve.supabase.co/functions/v1/policy-vision-worker',
  headers:=jsonb_build_object('Content-Type','application/json','x-policy-worker-token',
   (select decrypted_secret from vault.decrypted_secrets where name='policy_vision_worker_token')),
  body:='{}'::jsonb,timeout_milliseconds:=65000)
 where (select enabled from private.vision_queue_control where id=true)
$job$);
-- At most one hour beyond the 24h expiry before physical deletion. Reads deny expired results immediately.
select cron.schedule('policy-vision-expiry','17 * * * *',$job$
 delete from private.vision_jobs where expires_at<=now()
$job$);
