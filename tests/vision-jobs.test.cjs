const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const {pathToFileURL}=require('node:url');const path=require('node:path');
const owner='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
const key=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const payload={image:'data:image/png;base64,YQ==',documentContext:'policy',consent:true,redacted:true,retentionConsent:true};
const contract=()=>import(pathToFileURL(path.resolve('supabase/functions/policy-vision-jobs/contract.mjs')));
test('job contract rejects absent consent, arbitrary URLs and malformed identities; billing is not rate limiting',async()=>{
 const {validateRequest,classifyFailure}=await contract();
 for(const body of [{action:'submit'}, {action:'get',id:'bad'}, {action:'submit',requestKey:key(1),...payload,retentionConsent:false},{action:'submit',requestKey:key(1),...payload,image:'https://example.com/customer.png'}])assert.throws(()=>validateRequest(body));
 assert.equal(validateRequest({action:'submit',requestKey:key(1),...payload,owner_id:other}).payload.owner_id,undefined);
 assert.equal(classifyFailure(429,'credit_balance_exhausted'),'billing_unavailable');assert.equal(classifyFailure(429,'rate_limit_exceeded'),'rate_limited');
});
test('durable jobs enforce ownership, admission caps, idempotency, fenced completion, explicit retry and expiry',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;create schema auth;create schema private;create table auth.users(id uuid primary key,email_confirmed_at timestamptz);grant usage on schema private,public,auth to service_role;grant select on auth.users to service_role;`);
 await db.query('insert into auth.users values($1,now()),($2,now())',[owner,other]);
 for(const file of fs.readdirSync('supabase/migrations').filter(f=>/^20270101090.*\.sql$/.test(f)).sort())await db.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
 const rpc=async(sql,args=[])=>{await db.exec('set role service_role');try{return await db.query(sql,args)}finally{await db.exec('reset role')}};
 const submit=async(user,n,hash='a'.repeat(64),body=payload)=>(await rpc('select public.submit_vision_job($1,$2,$3,$4) as id',[user,key(n),hash,body])).rows[0].id;
 await assert.rejects(()=>submit(owner,1),/disabled/);
 await db.exec('update private.vision_queue_control set enabled=true');
 // Concurrent callers use the real SQL admission transaction (PGlite serializes connections).
 const same=await Promise.all(Array.from({length:10},()=>db.query('select public.submit_vision_job($1,$2,$3,$4) as id',[owner,key(1),'a'.repeat(64),payload])));
 assert.equal(new Set(same.map(r=>r.rows[0].id)).size,1);const id=same[0].rows[0].id;
 await assert.rejects(()=>submit(owner,1,'b'.repeat(64)),/conflict/);
 await assert.rejects(()=>submit(owner,9,'a'.repeat(64),{image:payload.image}),/invalid_payload/);
 await submit(owner,2);await submit(owner,3);await assert.rejects(()=>submit(owner,4),/member_queue_full/);
 assert.equal((await rpc('select * from public.read_vision_jobs($1,$2)',[other,id])).rows.length,0);
 assert.equal((await rpc("select public.change_vision_job($1,$2,'forget') as changed",[other,id])).rows[0].changed,false);
 const first=(await rpc('select * from public.claim_vision_job()')).rows[0];
 const second=(await rpc('select * from public.claim_vision_job()')).rows[0];assert.notEqual(first.id,second.id);
 assert.equal((await rpc('select * from public.claim_vision_job()')).rows.length,0);
 assert.equal((await rpc("select public.finish_vision_job($1,$2,'succeeded',$3,null) as changed",[first.id,key(999),{extracted:{rows:[]}}])).rows[0].changed,false);
 await rpc("select public.finish_vision_job($1,$2,'failed',null,'billing_unavailable')",[first.id,first.lease_token]);
 assert.equal((await rpc("select public.change_vision_job($1,$2,'retry') as changed",[owner,first.id])).rows[0].changed,false);
 await db.query("update private.vision_jobs set lease_until=now()-interval '1 second' where id=$1",[second.id]);
 await rpc('select * from public.claim_vision_job()');
 assert.equal((await db.query('select status from private.vision_jobs where id=$1',[second.id])).rows[0].status,'needs_review');
 assert.equal((await rpc("select public.finish_vision_job($1,$2,'succeeded',$3,null) as changed",[second.id,second.lease_token,{}])).rows[0].changed,false);
 assert.equal((await rpc("select public.change_vision_job($1,$2,'retry') as changed",[owner,second.id])).rows[0].changed,true);
 const retry=(await rpc('select * from public.claim_vision_job()')).rows[0];assert.equal(retry.attempts,2);
 await rpc("select public.finish_vision_job($1,$2,'succeeded',$3,null)",[retry.id,retry.lease_token,{extracted:{rows:[]}}]);
 assert.equal((await db.query('select payload from private.vision_jobs where id=$1',[retry.id])).rows[0].payload,null);
 await db.query("update private.vision_jobs set expires_at=now()-interval '1 second' where id=$1",[retry.id]);
 assert.equal((await rpc('select * from public.read_vision_jobs($1,$2)',[owner,retry.id])).rows[0].result,null);
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(()=>db.query('select * from private.vision_jobs'));await assert.rejects(()=>db.query('select * from public.read_vision_jobs($1,null)',[owner]));await db.exec('reset role')}
 // 100 synthetic submissions over different users: exactly 30 accepted, all excess explicitly rejected.
 await db.exec('delete from private.vision_jobs');
 let accepted=0,rejected=0;
 const start=performance.now();
 for(let n=10;n<110;n++){
  const user=key(1000+n);await db.query('insert into auth.users values($1,now())',[user]);
  try{await submit(user,n);accepted++}catch(e){assert.match(e.message,/platform_queue_full/);rejected++}
 }
 assert.deepEqual({accepted,rejected},{accepted:30,rejected:70});
 console.log('Synthetic SQL admission: 100 requests, accepted 30, explicitly rejected 70, '+Math.round(performance.now()-start)+' ms; not HTTP/provider load or OCR accuracy.');
 }finally{await db.close()}
});

test('chunked uploads enforce a byte limit before buffering the full request',async()=>{
 const {readLimitedJSON}=await contract();let cancelled=false;
 const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(10));c.enqueue(new Uint8Array(10));},cancel(){cancelled=true}});
 await assert.rejects(()=>readLimitedJSON(new Request('https://example.test',{method:'POST',body:stream,duplex:'half'}),15),/image_too_large/);assert.equal(cancelled,true);
 assert.deepEqual(await readLimitedJSON(new Request('https://example.test',{method:'POST',body:'{"a":1}'}),20),{a:1});
});
