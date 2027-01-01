import {createClient} from 'npm:@supabase/supabase-js@2.121.0';
import {schema,instruction,validateExtraction} from '../policy-vision/extraction.mjs';
import {classifyFailure} from '../policy-vision-jobs/contract.mjs';
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async(req:Request)=>{
 // Only the server scheduler may invoke a worker; publishable/member keys are insufficient.
 const secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 const token=req.headers.get('x-policy-worker-token')||'';
 if(!secret||!/^[a-f0-9]{64}$/.test(token))return reply(401,{error:'worker_auth_required'});
 if(req.method!=='POST')return reply(405,{error:'method_not_allowed'});
 const key=Deno.env.get('OPENAI_API_KEY');if(!key)return reply(503,{error:'vision_not_configured'});
 const db=createClient(Deno.env.get('SUPABASE_URL')!,secret,{auth:{persistSession:false,autoRefreshToken:false}});
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))).map(b=>b.toString(16).padStart(2,'0')).join('');
 const authorized=await db.rpc('check_vision_worker',{p_hash:hash});
 if(authorized.error||authorized.data!==true)return reply(401,{error:'worker_auth_required'});
 const claim=await db.rpc('claim_vision_job');
 if(claim.error)return reply(503,{error:'queue_unavailable'});
 const job=claim.data?.[0];if(!job)return reply(200,{processed:0});
 let status='failed',result=null,error:string|null=null;
 try{
  const quota=await db.rpc('reserve_policy_vision',{p_user:job.owner_id,p_test_hash:null});
  if(quota.error)error='quota_service_unavailable';
  else if(!quota.data)error='daily_limit';
  else{
   const started=Date.now();
   const upstream=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},signal:AbortSignal.timeout(55000),body:JSON.stringify({model:'gpt-6.1-terra',store:false,reasoning:{effort:'medium'},max_output_tokens:6500,input:[{role:'user',content:[{type:'input_text',text:instruction+' 使用者確認文件類型：'+job.payload.documentContext},{type:'input_image',image_url:job.payload.image,detail:'high'}]}],text:{format:{type:'json_schema',name:'policy_table',strict:true,schema}}})});
   const out=await upstream.json();
   if(!upstream.ok)error=classifyFailure(upstream.status,out.error?.code);
   else if(out.status!=='completed')error='incomplete_extraction';
   else{
    const text=(out.output||[]).flatMap((o:any)=>o.content||[]).filter((c:any)=>c.type==='output_text').map((c:any)=>c.text).join('');
    result={extracted:validateExtraction(JSON.parse(text)),elapsedMs:Date.now()-started,model:out.model,usage:out.usage};status='succeeded';
   }
  }
 }catch(e){status='needs_review';error=e instanceof Error&&e.name==='TimeoutError'?'vision_timeout':'worker_interrupted';}
 const finish=await db.rpc('finish_vision_job',{p_id:job.id,p_lease:job.lease_token,p_status:status,p_result:result,p_error:error});
 if(finish.error||!finish.data)return reply(503,{error:'job_completion_unconfirmed'});
 return reply(200,{processed:1,status});
});
