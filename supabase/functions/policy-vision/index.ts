import { createClient } from 'npm:@supabase/supabase-js@2.121.0';
import { schema, instruction, validateExtraction } from './extraction.mjs';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-policy-test-token','Access-Control-Allow-Methods':'POST, GET, OPTIONS'};
function reply(status:number,body:unknown){return new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});}
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method==='GET'&&new URL(req.url).pathname.endsWith('/health'))return reply(200,{configured:Boolean(Deno.env.get('OPENAI_API_KEY')),inferenceEnabled:true,authenticationRequired:true});
 if(req.method!=='POST')return reply(405,{error:'method_not_allowed'});
 const testToken=req.headers.get('x-policy-test-token');
 const bearer=req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
 if(!testToken&&!bearer)return reply(401,{error:'authentication_required'});
 if(Number(req.headers.get('content-length')||0)>5600000)return reply(413,{error:'image_too_large'});
 const service=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 let uid:string|null=null, hash:string|null=null;
 if(testToken){
  if(!/^[a-f0-9]{64}$/.test(testToken))return reply(401,{error:'invalid_test_grant'});
  hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(testToken)))).map(b=>b.toString(16).padStart(2,'0')).join('');
 }else{
  const {data,error}=await service.auth.getUser(bearer!);
  if(error||!data.user||!data.user.email_confirmed_at)return reply(401,{error:'verified_login_required'});
  uid=data.user.id;
 }
 let body;
 try{const raw=await req.text();if(raw.length>5600000)return reply(413,{error:'image_too_large'});body=JSON.parse(raw);}catch{return reply(400,{error:'invalid_json'});}
 if(body.consent!==true||body.redacted!==true)return reply(400,{error:'redacted_image_and_consent_required'});
 const img=body.image;
 if(typeof img!=='string'||img.length>5500000||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(img))return reply(400,{error:'invalid_image'});
 const key=Deno.env.get('OPENAI_API_KEY');if(!key)return reply(503,{error:'vision_not_configured'});
 const {data:allowed,error:quotaError}=await service.rpc('reserve_policy_vision',{p_user:uid,p_test_hash:hash});
 if(quotaError)return reply(503,{error:'quota_service_unavailable'});
 if(!allowed)return reply(429,{error:'daily_limit_or_expired_grant'});
 const started=Date.now();
 try{
  const upstream=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},signal:AbortSignal.timeout(55000),body:JSON.stringify({model:'gpt-6.1-terra',store:false,reasoning:{effort:'medium'},max_output_tokens:6500,input:[{role:'user',content:[{type:'input_text',text:instruction+(body.documentContext==='application'?' 此裁圖由使用者確認來自要保書，documentType 為 application。':'')},{type:'input_image',image_url:img,detail:'high'}]}],text:{format:{type:'json_schema',name:'policy_table',strict:true,schema}}})});
  const out=await upstream.json();
  if(!upstream.ok){const code=String(out.error?.code||'upstream_error');return reply(upstream.status===429?429:502,{error:code,upstreamStatus:upstream.status,message:code==='credit_balance_exhausted'?'辨識服務的 API 額度已耗盡，請由平台管理員檢查帳務；尚未產生辨識結果。':'影像辨識服務暫時無法完成，原資料未變更。'});}
  if(out.status!=='completed')return reply(502,{error:'incomplete_extraction'});
  const text=(out.output||[]).flatMap((o:any)=>o.content||[]).filter((c:any)=>c.type==='output_text').map((c:any)=>c.text).join('');
  const extracted=validateExtraction(JSON.parse(text));
  return reply(200,{extracted,elapsedMs:Date.now()-started,model:out.model,usage:out.usage});
 }catch(e){return reply(502,{error:e instanceof Error&&e.name==='TimeoutError'?'vision_timeout':'vision_response_invalid'});}
});
