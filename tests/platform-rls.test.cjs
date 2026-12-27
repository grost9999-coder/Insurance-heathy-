const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const { PGlite } = require("@electric-sql/pglite");
const ids = {
  alice: "00000000-0000-4000-8000-000000000001",
  bob: "00000000-0000-4000-8000-000000000002",
  agent: "00000000-0000-4000-8000-000000000003",
  staff: "00000000-0000-4000-8000-000000000004",
};
test("Postgres RLS enforces private vaults, paid replies, user-initiated chat, moderation and blocking", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      `create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean default false);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth,public to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;`,
    );
    for (const id of Object.values(ids))
      await db.query("insert into auth.users(id) values($1)", [id]);
    for (const file of fs.readdirSync("supabase/migrations").filter(x => x.endsWith(".sql")).sort())
      await db.exec(fs.readFileSync("supabase/migrations/" + file, "utf8"));
    assert.equal((await db.query("select count(*)::int as n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef")).rows[0].n, 0);
    const as = async (user, sql, args = []) => {
      await db.exec("set role authenticated");
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
        ids[user],
      ]);
      try {
        return await db.query(sql, args);
      } finally {
        await db.exec("reset role");
      }
    };
    const fails = async (user, sql, args = []) =>
      assert.rejects(() => as(user, sql, args));
    const cipher = JSON.stringify({
      kind: "policy-private-vault",
      v: 1,
      iterations: 600000,
      salt: "a".repeat(24),
      iv: "a".repeat(16),
      data: "a".repeat(40),
    });
    await as(
      "alice",
      "insert into public.policy_vaults(owner_id,ciphertext,record_count) values($1,$2,1)",
      [ids.alice, cipher],
    );
    assert.equal(
      (await as("bob", "select * from public.policy_vaults")).rows.length,
      0,
    );
    await fails(
      "bob",
      "insert into public.policy_vaults(owner_id,ciphertext) values($1,$2)",
      [ids.alice, cipher],
    );
    await db.query("insert into public.platform_staff values($1)", [ids.staff]);
    assert.equal(
      (await as("staff", "select * from public.policy_vaults")).rows.length,
      0,
    );
    await fails(
      "alice",
      "insert into public.advisor_entitlements(user_id,verified,subscription_status) values($1,true,'active')",
      [ids.alice],
    );
    await fails(
      "alice",
      "update public.policy_vaults set revision=7 where owner_id=$1",
      [ids.alice],
    );
    await fails(
      "alice",
      "update public.policy_vaults set record_count=6,revision=2 where owner_id=$1",
      [ids.alice],
    );
    await fails(
      "alice",
      "update public.policy_vaults set ciphertext=$1,revision=2",
      [
        JSON.stringify({
          kind: null,
          v: null,
          iterations: null,
          salt: null,
          iv: null,
          data: null,
        }),
      ],
    );
    await as(
      "alice",
      "update public.policy_vaults set revision=2,ciphertext=$1 where revision=1",
      [cipher],
    );
    assert.equal(
      (
        await as(
          "alice",
          "update public.policy_vaults set revision=2 where revision=1 returning revision",
        )
      ).rows.length,
      0,
    );
    await as(
      "agent",
      "insert into public.advisor_profiles(user_id,display_name,region,listed) values($1,'測試業務','嘉義市',true)",
      [ids.agent],
    );
    assert.equal(
      (await as("alice", "select * from public.public_advisors(null)")).rows
        .length,
      0,
    );
    await db.query(
      "insert into public.advisor_entitlements(user_id,verified,subscription_status,expires_at) values($1,true,'active',now()+interval '1 day')",
      [ids.agent],
    );
    assert.equal(
      (
        await as("alice", "select * from public.public_advisors($1)", [
          "嘉義市",
        ])
      ).rows.length,
      1,
    );
    assert.equal(
      (
        await as("alice", "select * from public.public_advisor($1)", [
          ids.agent,
        ])
      ).rows[0].display_name,
      "測試業務",
    );
    await as(
      "alice",
      "insert into public.member_preferences(user_id,region) values($1,'臺北市')",
      [ids.alice],
    );
    assert.equal(
      (await as("bob", "select * from public.member_preferences")).rows.length,
      0,
    );
    await as(
      "agent",
      "insert into public.advisor_profiles(user_id,display_name,region,bio,listed) values($1,'更新測試業務','嘉義市','',true) on conflict(user_id) do update set user_id=excluded.user_id,display_name=excluded.display_name,region=excluded.region,bio=excluded.bio,listed=excluded.listed",
      [ids.agent],
    );
    assert.equal(
      (
        await as("alice", "select * from public.public_advisors($1)", [
          "臺北市",
        ])
      ).rows.length,
      0,
    );
    const question = (
      await as(
        "alice",
        "insert into public.insurance_questions(title,body,public_consent) values('醫療保險問題測試','這是沒有個人資料的合成測試問題',true) returning id",
      )
    ).rows[0].id;
    assert.equal(
      (await as("bob", "select * from public.insurance_questions")).rows.length,
      0,
    );
    await fails(
      "bob",
      "insert into public.insurance_answers(question_id,body) values($1,'免費帳號不得直接發布業務回覆')",
      [question],
    );
    await fails(
      "alice",
      "insert into public.insurance_questions(title,body,public_consent,status) values('直接發布的測試問題','這是試圖繞過審核的合成測試問題',true,'published')",
    );
    await fails(
      "bob",
      "insert into public.insurance_questions(title,body,public_consent) values('帶有電話的測試問題','請洽測試電話0912345678詢問保單',true)",
    );
    await as(
      "staff",
      "update public.insurance_questions set status='published' where id=$1",
      [question],
    );
    assert.equal(
      (await as("bob", "select * from public.insurance_questions")).rows.length,
      1,
    );
    const answer = (
      await as(
        "agent",
        "insert into public.insurance_answers(question_id,body) values($1,'這是合成測試回覆，需要先核對條款') returning id",
        [question],
      )
    ).rows[0].id;
    assert.equal(
      (await as("bob", "select * from public.insurance_answers")).rows.length,
      0,
    );
    await as(
      "staff",
      "update public.insurance_answers set status='published' where id=$1",
      [answer],
    );
    assert.equal(
      (await as("bob", "select * from public.insurance_answers")).rows.length,
      1,
    );
    await fails(
      "agent",
      "insert into public.insurance_threads(user_id,advisor_id) values($1,$2)",
      [ids.bob, ids.agent],
    );
    const thread = (
      await as(
        "alice",
        "insert into public.insurance_threads(advisor_id) values($1) returning id",
        [ids.agent],
      )
    ).rows[0].id;
    await as(
      "alice",
      "insert into public.insurance_messages(thread_id,body) values($1,'這是一則合成測試訊息')",
      [thread],
    );
    assert.equal(
      (await as("agent", "select * from public.insurance_messages")).rows
        .length,
      1,
    );
    assert.equal(
      (await as("bob", "select * from public.insurance_messages")).rows.length,
      0,
    );
    assert.equal(
      (await as("staff", "select * from public.insurance_messages")).rows
        .length,
      0,
    );
    await fails(
      "bob",
      "insert into public.insurance_messages(thread_id,body) values($1,'越權訊息')",
      [thread],
    );
    await db.query(
      "update public.advisor_entitlements set expires_at=now()-interval '1 second' where user_id=$1",
      [ids.agent],
    );
    assert.equal(
      (await as("agent", "select * from public.insurance_messages")).rows
        .length,
      0,
    );
    assert.equal(
      (await as("alice", "select * from public.insurance_messages")).rows
        .length,
      1,
    );
    await fails(
      "alice",
      "insert into public.insurance_messages(thread_id,body) values($1,'到期後不可再送新詢問')",
      [thread],
    );
    await db.query(
      "update public.advisor_entitlements set expires_at=now()+interval '1 day' where user_id=$1",
      [ids.agent],
    );
    await as(
      "alice",
      "insert into public.platform_blocks(subject_id) values($1)",
      [ids.agent],
    );
    await fails(
      "agent",
      "insert into public.insurance_messages(thread_id,body) values($1,'封鎖後不可傳送')",
      [thread],
    );
    assert.equal(
      (await as("alice", "select * from public.public_advisors(null)")).rows
        .length,
      0,
    );
    assert.equal(
      (await as("alice", "select * from public.insurance_answers")).rows.length,
      0,
    );
    await as(
      "bob",
      "insert into public.platform_reports(target_kind,target_id,reason) values('question',$1,'合成測試檢舉原因')",
      [question],
    );
    assert.equal(
      (await as("alice", "select * from public.platform_reports")).rows.length,
      0,
    );
    assert.equal(
      (await as("staff", "select * from public.platform_reports")).rows.length,
      1,
    );
    for (let i = 0; i < 2; i++)
      await as(
        "alice",
        "insert into public.insurance_questions(title,body,public_consent) values('頻率限制合成問題','這是沒有個資的頻率限制合成測試問題',true)",
      );
    await fails(
      "alice",
      "insert into public.insurance_questions(title,body,public_consent) values('頻率限制合成問題','這是沒有個資的頻率限制合成測試問題',true)",
    );
    await db.exec("set role anon");
    await assert.rejects(() => db.query("select * from public.policy_vaults"));
    await assert.rejects(() =>
      db.query("select * from public.public_advisors(null)"),
    );
    await db.exec("reset role");
  } finally {
    await db.close();
  }
});
