const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validateRequest(body){
 if(!body||!['submit','list','get','cancel','retry','forget'].includes(body.action))throw Error('invalid_action');
 if(['get','cancel','retry','forget'].includes(body.action)&&!uuid.test(body.id||''))throw Error('invalid_job_id');
 if(body.action==='submit'){
  if(!uuid.test(body.requestKey||''))throw Error('invalid_request_key');
  if(body.consent!==true||body.redacted!==true||body.retentionConsent!==true)throw Error('consent_required');
  if(typeof body.image!=='string'||body.image.length>5500000||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(body.image))throw Error('invalid_image');
  if(!['application','policy','endorsement','unknown'].includes(body.documentContext))throw Error('document_context_required');
  return {action:'submit',requestKey:body.requestKey,payload:{image:body.image,documentContext:body.documentContext,consent:true,redacted:true,retentionConsent:true}};
 }
 return {action:body.action,id:body.id};
}
export function classifyFailure(status,code){
 if(['credit_balance_exhausted','insufficient_quota','billing_hard_limit_reached'].includes(code))return 'billing_unavailable';
 if(status===429)return 'rate_limited';
 if(status>=500)return 'provider_unavailable';
 return 'provider_rejected';
}

export async function readLimitedJSON(req,maxBytes=5600000){
 if(Number(req.headers.get('content-length')||0)>maxBytes)throw Error('image_too_large');
 if(!req.body)throw Error('invalid_request');
 const reader=req.body.getReader(),decoder=new TextDecoder();let size=0,text='';
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();throw Error('image_too_large')}text+=decoder.decode(value,{stream:true});}text+=decoder.decode();return JSON.parse(text);}finally{reader.releaseLock();}
}
