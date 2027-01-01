const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');const {JSDOM}=require('jsdom');
const source=fs.readFileSync('www/vision-jobs-ui.js','utf8');
const tick=()=>new Promise(resolve=>setTimeout(resolve,30));
function app(request,enabled=true,options={}){const dom=new JSDOM('<p id="host"></p>',{runScripts:'outside-only',url:'https://example.test'});dom.window.eval(source);const {document,File}=dom.window;let context={id:'fictional-client'},drafts=[];const files=[new File(['a'],'redacted.png',{type:'image/png'})];dom.window.PolicyVisionJobsUI.mount({host:document.querySelector('#host'),enabled,request,getFiles:()=>files,getContext:()=>context,onDraft:(d,id)=>drafts.push({d,id}),toDraft:x=>x,...options});return {dom,document,files,drafts,setContext:x=>context=x,button:text=>[...document.querySelectorAll('button')].find(b=>b.textContent===text),status:()=>document.querySelector('[role=status]')?.textContent};}
test('cloud UI is hidden unless explicitly enabled and never sends a picture just by mounting',()=>{let calls=0;const a=app(()=>calls++,false);assert.equal(a.document.querySelector('section').hidden,true);assert.equal(calls,0);a.dom.window.close()});
test('cloud upload requires current-page consent and explicit document type; network retry preserves request UUID',async()=>{
 const submitted=[];let fail=true;const a=app(async body=>{if(body.action==='submit'){submitted.push(body);if(fail){fail=false;throw Error('網路中斷')}return {id:'00000000-0000-4000-8000-000000000001'}}return {jobs:[]}});
 try{
 a.button('更新可送出的圖片').click();a.button('送出這一頁').click();await tick();assert.equal(submitted.length,0);
 const selects=a.document.querySelectorAll('select');selects[1].value='policy';selects[1].dispatchEvent(new a.dom.window.Event('change'));
 a.button('送出這一頁').click();await tick();assert.equal(submitted.length,0);
 const consent=a.document.querySelector('input');consent.checked=true;consent.dispatchEvent(new a.dom.window.Event('change'));
 a.button('送出這一頁').click();await tick();a.button('送出這一頁').click();await tick();
 assert.equal(submitted.length,2);assert.equal(submitted[0].requestKey,submitted[1].requestKey);assert.equal(submitted[0].image,'data:image/png;base64,YQ==');assert.equal(submitted[0].owner_id,undefined);assert.equal(a.drafts.length,0);
 // Replacing the File invalidates consent even when the picker index is unchanged.
 consent.checked=true;consent.dispatchEvent(new a.dom.window.Event('change'));a.files[0]=new a.dom.window.File(['b'],'other.png',{type:'image/png'});a.button('送出這一頁').click();await tick();assert.equal(submitted.length,2);assert.match(a.status(),/更換圖片/);
 }finally{a.dom.window.close()}
});
test('restored results never auto-import; a customer switch during read blocks draft placement',async()=>{
 let resolveGet;const job={id:'00000000-0000-4000-8000-000000000001',status:'succeeded',attempts:1};
 const a=app(body=>body.action==='list'?Promise.resolve({jobs:[job]}):new Promise(resolve=>resolveGet=resolve));
 try{a.button('更新／恢復我的任務').click();await tick();assert.equal(a.drafts.length,0);a.button('放入目前健檢的核對表').click();await tick();a.setContext({id:'other-fictional-client'});resolveGet({jobs:[{...job,result:{extracted:{rows:[]}}}]});await tick();assert.equal(a.drafts.length,0);assert.match(a.status(),/已切換/)}finally{a.dom.window.close()}
});

test('cloud entry offers login and refuses an unsigned submission before processing or sending a file',async()=>{let calls=0,logins=0;const a=app(async()=>{calls++;return {jobs:[]}},true,{isMember:()=>false,onLogin:async()=>{logins++}});try{a.button('送出這一頁').click();await tick();assert.equal(calls,0);assert.match(a.status(),/Google 登入/);a.button('登入／查看雲端會員').click();await tick();assert.equal(logins,1);}finally{a.dom.window.close()}});
test('new PDF pages appear automatically and replacing a consented image clears consent',async()=>{let calls=0;const a=app(async()=>{calls++;return {jobs:[]}});try{const picker=a.document.querySelector('select');assert.equal(picker.options.length,1);const consent=a.document.querySelector('input');consent.checked=true;consent.dispatchEvent(new a.dom.window.Event('change'));a.files[0]=new a.dom.window.File(['b'],'pdf-page-1.jpg',{type:'image/jpeg'});a.files.push(new a.dom.window.File(['c'],'pdf-page-2.jpg',{type:'image/jpeg'}));a.dom.window.dispatchEvent(new a.dom.window.Event('policy-ref-change'));assert.equal(picker.options.length,2);assert.match(picker.options[1].textContent,/pdf-page-2/);assert.equal(consent.checked,false);assert.equal(calls,0);}finally{a.dom.window.close()}});
