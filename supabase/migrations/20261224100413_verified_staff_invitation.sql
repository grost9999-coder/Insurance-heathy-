-- Operators reserve an address through trusted SQL only. No invitation email in source.
create table private.staff_invitations (
 email text primary key check (email=lower(btrim(email)) and position('@' in email)>1),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null check (expires_at>created_at),
 claimed_by uuid references auth.users(id) on delete set null,
 claimed_at timestamptz,
 check (claimed_by is null or claimed_at is not null)
);
alter table private.staff_invitations enable row level security;
revoke all on private.staff_invitations from public,anon,authenticated;

create function private.accept_verified_staff_invitation() returns trigger
language plpgsql security definer set search_path='' as $$
declare claimed_email text;
begin
 if new.email is null or new.email_confirmed_at is null or coalesce(new.is_anonymous,false) then return new;end if;
 update private.staff_invitations set claimed_at=now(),claimed_by=new.id
 where email=lower(btrim(new.email)) and claimed_at is null and expires_at>now()
 returning email into claimed_email;
 if claimed_email is not null then
  insert into public.platform_staff(user_id) values(new.id) on conflict(user_id) do nothing;
 end if;
 return new;
end$$;
revoke execute on function private.accept_verified_staff_invitation() from public,anon,authenticated;
create trigger accept_verified_staff_invitation
 after insert or update of email,email_confirmed_at on auth.users
 for each row execute function private.accept_verified_staff_invitation();
