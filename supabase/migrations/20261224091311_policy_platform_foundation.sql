-- Internal authorization helpers are outside the exposed API schema.
create schema if not exists private;
revoke all on schema private from public,anon;
grant usage on schema private to authenticated;
-- Apply in a user-owned Supabase project. Never expose service_role keys to the app.
create table public.platform_staff(user_id uuid primary key references auth.users(id) on delete cascade);
create table public.advisor_entitlements(
 user_id uuid primary key references auth.users(id) on delete cascade,
 verified boolean not null default false,
 subscription_status text not null default 'inactive' check(subscription_status in ('inactive','active','revoked')),
 expires_at timestamptz,
 updated_at timestamptz not null default now()
);
create table public.advisor_profiles(
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null check(char_length(display_name) between 2 and 60),
 region text not null check(region in ('臺北市','新北市','桃園市','臺中市','臺南市','高雄市','基隆市','新竹市','嘉義市','新竹縣','苗栗縣','彰化縣','南投縣','雲林縣','嘉義縣','屏東縣','宜蘭縣','花蓮縣','臺東縣','澎湖縣','金門縣','連江縣')),
 bio text not null default '' check(char_length(bio)<=1000),
 listed boolean not null default false
);
create table public.policy_vaults(
 owner_id uuid primary key references auth.users(id) on delete cascade,
 ciphertext text not null check(octet_length(ciphertext) between 100 and 45000000),
 record_count integer not null default 0 check(record_count between 0 and 5),
 revision bigint not null default 1 check(revision>0),
 updated_at timestamptz not null default now()
);
create table public.insurance_questions(
 id uuid primary key default gen_random_uuid(), author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 title text not null check(char_length(title) between 5 and 120),
 body text not null check(char_length(body) between 10 and 4000),
 public_consent boolean not null check(public_consent),
 status text not null default 'pending' check(status in ('pending','published','hidden')),
 created_at timestamptz not null default now()
);
create table public.insurance_answers(
 id uuid primary key default gen_random_uuid(), question_id uuid not null references public.insurance_questions(id) on delete cascade,
 author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 10 and 4000),
 status text not null default 'pending' check(status in ('pending','published','hidden')),
 created_at timestamptz not null default now()
);
create table public.insurance_threads(
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 advisor_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(), unique(user_id,advisor_id),check(user_id<>advisor_id)
);
create table public.insurance_messages(
 id uuid primary key default gen_random_uuid(), thread_id uuid not null references public.insurance_threads(id) on delete cascade,
 sender_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 2000),created_at timestamptz not null default now()
);
create table public.platform_blocks(
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 subject_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),primary key(owner_id,subject_id),check(owner_id<>subject_id)
);
create table public.platform_reports(
 id uuid primary key default gen_random_uuid(), reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 target_kind text not null check(target_kind in ('question','answer','message','advisor')),
 target_id uuid not null, reason text not null check(char_length(reason) between 5 and 1000),
 status text not null default 'pending' check(status in ('pending','reviewed')),created_at timestamptz not null default now()
);
create index on public.insurance_questions(status,created_at desc);
create index on public.insurance_answers(question_id,created_at);
create index on public.insurance_messages(thread_id,created_at);
create index on public.platform_blocks(subject_id,owner_id);

create function public.is_platform_staff() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.platform_staff where user_id=auth.uid())$$;
create function public.is_paid_advisor(target uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.advisor_entitlements where user_id=target and verified and subscription_status='active' and expires_at>now())$$;
create function private.is_available_advisor(target uuid) returns boolean language sql stable security definer set search_path='' as $$select public.is_paid_advisor(target) and exists(select 1 from public.advisor_profiles where user_id=target and listed)$$;
create function private.is_platform_blocked(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.platform_blocks where (owner_id=a and subject_id=b)or(owner_id=b and subject_id=a))$$;
create function private.is_thread_member(target uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.insurance_threads where id=target and (user_id=auth.uid() or(advisor_id=auth.uid() and public.is_paid_advisor(advisor_id))))$$;
create function private.can_send_thread(target uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.insurance_threads where id=target and auth.uid() in(user_id,advisor_id) and public.is_paid_advisor(advisor_id) and not private.is_platform_blocked(user_id,advisor_id))$$;

-- Public content must not contain common contact/identity patterns. This is a
-- conservative filter, not a guarantee: all public posts still require moderation.
create function public.check_public_insurance_text() returns trigger language plpgsql set search_path='' as $$
declare content text;
begin
 content:=new.body;
 if tg_table_name='insurance_questions' then content:=content||' '||new.title;end if;
 if content ~* '([A-Z][12][0-9]{8})|([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})|(09[0-9 -]{8,12})' then raise exception '請移除個人聯絡方式或身分證字號';end if;
 return new;
end$$;
create trigger question_privacy before insert or update on public.insurance_questions for each row execute function public.check_public_insurance_text();
create trigger answer_privacy before insert or update on public.insurance_answers for each row execute function public.check_public_insurance_text();
create function private.platform_rate_limit() returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); n integer; lim integer;
begin
 if actor is null then raise exception '請先登入';end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
 if tg_table_name='insurance_questions' then select count(*) into n from public.insurance_questions where author_id=actor and created_at>now()-interval '1 minute';lim:=3;
 elsif tg_table_name='insurance_answers' then select count(*) into n from public.insurance_answers where author_id=actor and created_at>now()-interval '1 minute';lim:=6;
 elsif tg_table_name='platform_reports' then select count(*) into n from public.platform_reports where reporter_id=actor and created_at>now()-interval '1 minute';lim:=5;
 else select count(*) into n from public.insurance_messages where sender_id=actor and created_at>now()-interval '1 minute';lim:=20;end if;
 if n>=lim then raise exception '操作過於頻繁，請稍後再試';end if;
 return new;
end$$;
create trigger question_rate before insert on public.insurance_questions for each row execute function private.platform_rate_limit();
create trigger answer_rate before insert on public.insurance_answers for each row execute function private.platform_rate_limit();
create trigger message_rate before insert on public.insurance_messages for each row execute function private.platform_rate_limit();
create trigger report_rate before insert on public.platform_reports for each row execute function private.platform_rate_limit();
create function public.validate_vault_write() returns trigger language plpgsql set search_path='' as $$
declare e jsonb;
begin
 e:=new.ciphertext::jsonb;
 if not coalesce((e->>'kind'='policy-private-vault' and e->>'v'='1' and e->>'iterations'='600000' and length(e->>'salt')=24 and length(e->>'iv')=16 and length(e->>'data')>=24 and(e ?& array['kind','v','iterations','salt','iv','data'])),false) then raise exception '只接受加密保單備份';end if;
 if tg_op='UPDATE' and new.revision<>old.revision+1 then raise exception '資料版本衝突';end if;
 if tg_op='INSERT' and new.revision<>1 then raise exception '初始版本錯誤';end if;
 new.updated_at:=now();return new;
end$$;
create trigger vault_revision before insert or update on public.policy_vaults for each row execute function public.validate_vault_write();

alter table public.platform_staff enable row level security;
alter table public.advisor_entitlements enable row level security;
alter table public.advisor_profiles enable row level security;
alter table public.policy_vaults enable row level security;
alter table public.insurance_questions enable row level security;
alter table public.insurance_answers enable row level security;
alter table public.insurance_threads enable row level security;
alter table public.insurance_messages enable row level security;
alter table public.platform_blocks enable row level security;
alter table public.platform_reports enable row level security;
-- An administrator has no policy granting access to another person's vault or DM.
create policy own_entitlement on public.advisor_entitlements for select to authenticated using(user_id=auth.uid());
create policy own_advisor_read on public.advisor_profiles for select to authenticated using(user_id=auth.uid());
create policy own_advisor_insert on public.advisor_profiles for insert to authenticated with check(user_id=auth.uid());
create policy own_advisor_update on public.advisor_profiles for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy own_vault on public.policy_vaults for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
create policy question_read on public.insurance_questions for select to authenticated using(author_id=auth.uid() or public.is_platform_staff() or(status='published' and not private.is_platform_blocked(author_id,auth.uid())));
create policy question_insert on public.insurance_questions for insert to authenticated with check(author_id=auth.uid() and status='pending');
create policy question_moderate on public.insurance_questions for update to authenticated using(public.is_platform_staff()) with check(public.is_platform_staff());
create policy question_delete on public.insurance_questions for delete to authenticated using(author_id=auth.uid() or public.is_platform_staff());
create policy answer_read on public.insurance_answers for select to authenticated using((author_id=auth.uid() or public.is_platform_staff() or status='published') and not private.is_platform_blocked(author_id,auth.uid()) and exists(select 1 from public.insurance_questions q where q.id=question_id));
create policy answer_insert on public.insurance_answers for insert to authenticated with check(author_id=auth.uid() and status='pending' and(public.is_platform_staff() or public.is_paid_advisor(auth.uid())) and exists(select 1 from public.insurance_questions q where q.id=question_id and q.status='published'));
create policy answer_moderate on public.insurance_answers for update to authenticated using(public.is_platform_staff()) with check(public.is_platform_staff());
create policy answer_delete on public.insurance_answers for delete to authenticated using(author_id=auth.uid() or public.is_platform_staff());
create policy thread_read on public.insurance_threads for select to authenticated using(user_id=auth.uid() or(advisor_id=auth.uid() and public.is_paid_advisor(advisor_id)));
create policy thread_start on public.insurance_threads for insert to authenticated with check(user_id=auth.uid() and private.is_available_advisor(advisor_id) and not private.is_platform_blocked(user_id,advisor_id));
create policy message_read on public.insurance_messages for select to authenticated using(private.is_thread_member(thread_id));
create policy message_send on public.insurance_messages for insert to authenticated with check(sender_id=auth.uid() and private.can_send_thread(thread_id));
create policy block_own on public.platform_blocks for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
create policy report_read on public.platform_reports for select to authenticated using(reporter_id=auth.uid() or public.is_platform_staff());
create policy report_send on public.platform_reports for insert to authenticated with check(reporter_id=auth.uid() and status='pending');
create policy report_moderate on public.platform_reports for update to authenticated using(public.is_platform_staff()) with check(public.is_platform_staff());

-- Minimal privileges: editable fields cannot promote roles, subscriptions or posts.
revoke all on public.platform_staff,public.advisor_entitlements,public.advisor_profiles,public.policy_vaults,public.insurance_questions,public.insurance_answers,public.insurance_threads,public.insurance_messages,public.platform_blocks,public.platform_reports from anon,authenticated;
grant select on public.advisor_entitlements,public.advisor_profiles,public.policy_vaults,public.insurance_questions,public.insurance_answers,public.insurance_threads,public.insurance_messages,public.platform_blocks,public.platform_reports to authenticated;
grant insert(user_id,display_name,region,bio,listed),update(user_id,display_name,region,bio,listed) on public.advisor_profiles to authenticated;
grant insert(owner_id,ciphertext,revision,record_count),update(ciphertext,revision,record_count),delete on public.policy_vaults to authenticated;
grant insert(author_id,title,body,public_consent),delete on public.insurance_questions to authenticated;
grant update(status) on public.insurance_questions to authenticated;
grant insert(question_id,author_id,body),delete on public.insurance_answers to authenticated;
grant update(status) on public.insurance_answers to authenticated;
grant insert(user_id,advisor_id) on public.insurance_threads to authenticated;
grant insert(thread_id,sender_id,body) on public.insurance_messages to authenticated;
grant insert(owner_id,subject_id),delete on public.platform_blocks to authenticated;
grant insert(reporter_id,target_kind,target_id,reason),update(status) on public.platform_reports to authenticated;

create function public.public_advisors(region_filter text default null) returns table(user_id uuid,display_name text,region text,bio text) language sql stable security definer set search_path='' as $$select a.user_id,a.display_name,a.region,a.bio from public.advisor_profiles a where auth.uid() is not null and a.listed and public.is_paid_advisor(a.user_id) and not private.is_platform_blocked(auth.uid(),a.user_id) and(region_filter is null or a.region=region_filter) order by a.display_name,a.user_id limit 200$$;
-- Definer helpers are not executable by anonymous roles (nor arbitrary PUBLIC).
revoke execute on function public.is_platform_staff(),public.is_paid_advisor(uuid),private.is_available_advisor(uuid),private.is_platform_blocked(uuid,uuid),private.is_thread_member(uuid),private.can_send_thread(uuid),public.public_advisors(text),private.platform_rate_limit(),public.check_public_insurance_text(),public.validate_vault_write() from public,anon;
grant execute on function public.is_platform_staff(),public.is_paid_advisor(uuid),private.is_available_advisor(uuid),private.is_platform_blocked(uuid,uuid),private.is_thread_member(uuid),private.can_send_thread(uuid),public.public_advisors(text) to authenticated;

-- Region is private by default; public service area is a separate advisor choice.
create table public.member_preferences(user_id uuid primary key references auth.users(id) on delete cascade,region text not null check(region in ('臺北市','新北市','桃園市','臺中市','臺南市','高雄市','基隆市','新竹市','嘉義市','新竹縣','苗栗縣','彰化縣','南投縣','雲林縣','嘉義縣','屏東縣','宜蘭縣','花蓮縣','臺東縣','澎湖縣','金門縣','連江縣')));
alter table public.member_preferences enable row level security;
revoke all on public.member_preferences from anon,authenticated;
grant select,insert,update,delete on public.member_preferences to authenticated;
create policy own_member_preferences on public.member_preferences for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

-- A published answer links to one available advisor without exposing private profiles.
create function public.public_advisor(target uuid) returns table(user_id uuid,display_name text,region text,bio text) language sql stable security definer set search_path='' as $$select a.user_id,a.display_name,a.region,a.bio from public.advisor_profiles a where auth.uid() is not null and a.user_id=target and a.listed and public.is_paid_advisor(a.user_id) and not private.is_platform_blocked(auth.uid(),a.user_id)$$;
revoke execute on function public.public_advisor(uuid) from public,anon;
grant execute on function public.public_advisor(uuid) to authenticated;

-- Index owner and rate-limit lookups, including referencing foreign keys.
create index on public.insurance_questions(author_id,created_at);
create index on public.insurance_answers(author_id,created_at);
create index on public.insurance_threads(advisor_id);
create index on public.insurance_messages(sender_id,created_at);
create index on public.platform_reports(reporter_id,created_at);
