/* Cloud UI is staged behind an explicit deployment flag. No automatic upload. */
(function(root){
 const labels={queued:'排隊中',running:'辨識中',succeeded:'完成，待核對',failed:'未完成',needs_review:'處理中斷，請核對',cancelled:'已取消',expired:'已到期'};
 const errors={vision_trial_staff_only:'雲端辨識目前僅開放管理員測試；本機整理仍可使用。',vision_queue_disabled:'雲端辨識尚未開放。',member_queue_full:'暫存頁面已達上限，請先核對或刪除舊任務。',platform_queue_full:'目前排隊已滿，請稍後再送出。',billing_unavailable:'服務辨識額度不足，請等待管理員處理。',rate_limited:'辨識服務暫時限流，可稍後手動重試。',provider_unavailable:'辨識服務暫時無法使用。',vision_timeout:'辨識逾時，可能已產生服務費用，請核對後再決定是否重試。',worker_interrupted:'處理中斷，可能已產生服務費用，請核對後再決定是否重試。',daily_limit:'今日辨識次數已達上限。',idempotency_conflict:'這次送出與先前圖片不同，請重新選取。'};
 function el(tag,text){const e=document.createElement(tag);if(text)e.textContent=text;return e;}
 function button(text,fn){const b=el('button',text);b.type='button';b.className='btn';b.addEventListener('click',fn);return b;}
 function asDataURL(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('讀取圖片失敗'));r.readAsDataURL(file);});}
 root.PolicyVisionJobsUI={mount({host,enabled,request,getFiles,getContext,onDraft,toDraft,onLogin,isMember}){
  const panel=el('section');panel.hidden=!enabled;host.after(panel);if(!enabled)return {destroy:()=>panel.remove()};
  panel.className='card';panel.append(el('h3','雲端圖片辨識試用（管理員）'),el('p','先用上方裁切工具移除姓名、地址、證號及保單號碼。選用後僅將這一頁送至 Supabase 暫存，並交由 OpenAI API 辨識；不會自動建立或覆寫客戶保單。刪除執行中的任務無法撤回已送出的辨識請求或服務用量。成功後刪除輸入圖片；其他暫存於 24 小時到期，清理作業最多再需 1 小時。'));
  const picker=el('select');picker.setAttribute('aria-label','選擇要雲端辨識的頁面');
  const refresh=button('更新可送出的圖片',()=>syncFiles());
  function syncFiles(){const previous=picker.value;picker.replaceChildren();getFiles().forEach((f,i)=>{const o=el('option','第 '+(i+1)+' 張 · '+f.name);o.value=String(i);picker.append(o);});if([...picker.options].some(o=>o.value===previous))picker.value=previous;if(consentedFile!==getFiles()[Number(picker.value)]){consent.checked=false;consentedFile=null;}}
  const type=el('select');for(const [value,text]of [['unknown','文件類型待確認'],['policy','保單'],['application','要保書'],['endorsement','批註書']]){const o=el('option',text);o.value=value;type.append(o);}
  const consent=el('input');consent.type='checkbox';const consentLabel=el('label');consentLabel.append(consent,document.createTextNode(' 我已遮蔽此頁個資，並同意將此頁送至 Supabase 暫存及 OpenAI API 辨識。'));
  const retryConsent=el('input');retryConsent.type='checkbox';const retryLabel=el('label');retryLabel.append(retryConsent,document.createTextNode(' 我了解重試可能再計一次服務用量，仍要手動重試。'));
  const status=el('p');status.setAttribute('role','status');const jobs=el('div');
  let busy=false,pending=null,disposed=false,consentedFile=null,consentedType=null;
  consent.addEventListener('change',()=>{consentedFile=consent.checked?getFiles()[Number(picker.value)]:null;consentedType=type.value;});
  for(const input of [picker,type])input.addEventListener('change',()=>{consent.checked=false;consentedFile=null;});
  async function safe(work){if(busy)return;busy=true;try{await work()}catch(e){status.textContent=errors[e.message]||e.message||'連線失敗，請稍後更新任務狀態。'}finally{busy=false}}
  function render(rows){jobs.replaceChildren();for(const job of rows){
   const item=el('div');item.className='card';item.append(el('p',(labels[job.status]||job.status)+' · '+job.id.slice(0,8)+' · 已嘗試 '+job.attempts+' 次'));
   if(job.error_code)item.append(el('p',errors[job.error_code]||'此頁尚未完成，請核對原圖。'));
   if(job.status==='succeeded')item.append(button('放入目前健檢的核對表',()=>safe(async()=>{
    const context=getContext();if(!context)throw Error('請先開啟要放入的健檢對象。');
    const out=await request({action:'get',id:job.id});const current=getContext();
    if(disposed||!current||current.id!==context.id)throw Error('健檢對象已切換，請在正確對象重新選擇。');
    const result=out.jobs?.[0];if(result?.status!=='succeeded'||!result.result?.extracted)throw Error('結果已到期或尚未完成，請更新任務。');
    onDraft(toDraft(result.result.extracted),context.id);status.textContent='已放入核對表，請補齊公司、被保險人及保單號碼，再確認匯入。';
   })));
   if(['failed','needs_review'].includes(job.status)&&job.attempts<2&&['rate_limited','provider_unavailable','vision_timeout','worker_interrupted'].includes(job.error_code))item.append(button('手動重試此頁',()=>safe(async()=>{
    if(!retryConsent.checked)throw Error('請先勾選確認重試的服務用量。');
    const out=await request({action:'retry',id:job.id});retryConsent.checked=false;if(!out.changed)throw Error('目前無法重試，請更新任務。');await load();
   })));
   if(job.status==='queued')item.append(button('取消排隊',()=>safe(async()=>{await request({action:'cancel',id:job.id});await load()})));
   item.append(button('刪除此任務與暫存',()=>safe(async()=>{await request({action:'forget',id:job.id});await load()})));jobs.append(item);
  }}
  async function load(){const out=await request({action:'list'});if(!disposed){render(out.jobs||[]);status.textContent='已更新任務；關閉畫面不會取消已排入的任務。';}}
  const send=button('送出這一頁',()=>safe(async()=>{
   if(isMember&&!isMember())throw Error('請先按「登入／查看雲端會員」完成 Google 登入，再送出圖片。');
   if(type.value==='unknown')throw Error('請先對照原件選擇保單、要保書或批註書。');
   if(!consent.checked||consentedFile!==getFiles()[Number(picker.value)]||consentedType!==type.value)throw Error('請先確認遮蔽個資並勾選本頁同意；更換圖片後須重新確認。');
   const file=getFiles()[Number(picker.value)];if(!file)throw Error('請選擇圖片。');
   // Retain the same request UUID after a network error so a repeat click cannot duplicate a job.
   if(!pending||pending.file!==file||pending.context!==type.value)pending={file,context:type.value,key:crypto.randomUUID()};
   status.textContent="正在準備圖片…";const image=await (root.PolicyDocumentImages?root.PolicyDocumentImages.cloud(file):asDataURL(file));const out=await request({action:'submit',requestKey:pending.key,image,documentContext:pending.context,consent:true,redacted:true,retentionConsent:true});
   consent.checked=false;pending=null;status.textContent='已受理 '+out.id.slice(0,8)+'；請更新任務查看狀態。';await load();
  }));
  send.classList.add('primary');
  if(onLogin)panel.append(button('登入／查看雲端會員',()=>safe(async()=>{await onLogin();})));
  panel.append(refresh,picker,type,consentLabel,send,button('更新／恢復我的任務',()=>safe(load)),retryLabel,status,jobs);
  const changed=()=>syncFiles();root.addEventListener('policy-ref-change',changed);syncFiles();
  return {destroy(){disposed=true;pending=null;root.removeEventListener('policy-ref-change',changed);panel.remove()}};
 }};
})(globalThis);
