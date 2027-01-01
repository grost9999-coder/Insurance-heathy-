import {createClient} from 'npm:@supabase/supabase-js@2.121.0';
import {validateRequest,readLimitedJSON} from './contract.mjs';
import {trialAccess} from './trial-access.mjs';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'};
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return reply(405,{error:'method_not_allowed'});
 const bearer=req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
 if(!bearer)return reply(401,{error:'verified_login_required'});
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const auth=await db.auth.getUser(bearer);
 if(auth.error||auth.data.user?.is_anonymous||!auth.data.user?.email_confirmed_at)return reply(401,{error:'verified_login_required'});
 const uid=auth.data.user.id;
 // Trial release: never trust the client flag or a caller-supplied role.
 const member=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:'Bearer '+bearer}},auth:{persistSession:false,autoRefreshToken:false}});
 if(!await trialAccess(member))return reply(403,{error:'vision_trial_staff_only'});
 let body;
 try{
  body=validateRequest(await readLimitedJSON(req));
 }catch(e){const error=e instanceof Error?e.message:'invalid_request';return reply(error==='image_too_large'?413:400,{error});}
 if(body.action==='submit'){
  const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body.payload))))).map(b=>b.toString(16).padStart(2,'0')).join('');
  const out=await db.rpc('submit_vision_job',{p_owner:uid,p_key:body.requestKey,p_fingerprint:fingerprint,p_payload:body.payload});
  if(out.error){
   const code=['vision_queue_disabled','idempotency_conflict','member_queue_full','platform_queue_full'].find(c=>out.error.message.includes(c));
   return reply(code==='idempotency_conflict'?409:503,{error:code||'queue_unavailable'});
  }
  return reply(202,{id:out.data,status:'accepted'});
 }
 if(body.action==='get'||body.action==='list'){
  const out=await db.rpc('read_vision_jobs',{p_owner:uid,p_id:body.action==='get'?body.id:null});
  if(out.error)return reply(503,{error:'queue_unavailable'});
  return reply(200,{jobs:out.data});
 }
 const out=await db.rpc('change_vision_job',{p_owner:uid,p_id:body.id,p_action:body.action});
 if(out.error)return reply(503,{error:'queue_unavailable'});
 return reply(200,{changed:out.data});
});
