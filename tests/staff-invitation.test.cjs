const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
test('staff invitation needs verified email, excludes expired and anonymous accounts, stays single-use and is private', async()=>{
 const db=new PGlite();
 try {
  await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean default false);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth,public to authenticated,anon;`);
  for(const f of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()) await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
  await db.exec(`insert into private.staff_invitations(email,expires_at) values('owner@example.test',now()+interval '14 days');insert into auth.users(id,email) values('00000000-0000-4000-8000-000000000010','OWNER@example.test');`);
  assert.equal((await db.query('select count(*)::int as n from public.platform_staff')).rows[0].n,0);
  await db.exec(`update auth.users set email_confirmed_at=now() where email='OWNER@example.test'`);
  assert.equal((await db.query('select count(*)::int as n from public.platform_staff')).rows[0].n,1);
  await db.exec(`delete from auth.users;insert into auth.users(id,email,email_confirmed_at) values('00000000-0000-4000-8000-000000000011','owner@example.test',now());`);
  assert.equal((await db.query('select count(*)::int as n from public.platform_staff')).rows[0].n,0);
  await db.exec(`insert into private.staff_invitations(email,created_at,expires_at) values('expired@example.test',now()-interval '2 days',now()-interval '1 day'),('anonymous@example.test',now(),now()+interval '1 day');insert into auth.users(id,email,email_confirmed_at,is_anonymous) values('00000000-0000-4000-8000-000000000012','expired@example.test',now(),false),('00000000-0000-4000-8000-000000000013','anonymous@example.test',now(),true);`);
  assert.equal((await db.query('select count(*)::int as n from public.platform_staff')).rows[0].n,0);
  await db.exec('set role authenticated');
  await assert.rejects(()=>db.query('select * from private.staff_invitations'));
  await assert.rejects(()=>db.query("insert into private.staff_invitations(email,expires_at) values('attacker@example.test',now()+interval '1 day')"));
  await db.exec('reset role');
 }finally{await db.close();}
});
