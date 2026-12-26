const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {buildSync}=require('esbuild');
const {JSDOM}=require('jsdom');
test('registration, resend and numeric OTP use Auth without auto-creating sign-in accounts or persisting sessions',async()=>{
 const calls=[];let options;
 const auth={
  signUp:async x=>(calls.push(['signup',x]),{data:{user:{id:'synthetic'},session:null},error:null}),
  resend:async x=>(calls.push(['resend',x]),{data:{},error:null}),
  signInWithOtp:async x=>(calls.push(['send',x]),{data:{},error:null}),
  verifyOtp:async x=>(calls.push(['verify',x]),{data:{user:{id:'synthetic'}},error:null})
 };
 const compiled=buildSync({entryPoints:['src/platform-client.js'],bundle:true,format:'cjs',platform:'node',write:false,external:['@supabase/supabase-js']}).outputFiles[0].text;
 const context={require(name){assert.equal(name,'@supabase/supabase-js');return {createClient(u,k,o){options=o;return {auth}}};},URLSearchParams};
 vm.runInNewContext(compiled,context);
 const api=new context.PolicyPlatform.Platform({enabled:true,url:'https://example.supabase.co',publishableKey:'sb_publishable_synthetic'});
 await api.register('person@example.test','Synthetic-passphrase-123');assert.equal(api.user,null);
 await api.resendRegistrationCode('person@example.test');
 await api.sendCode('person@example.test');
 await assert.rejects(()=>api.verifyCode('person@example.test','123'),/完整數字/);
 assert.equal(calls.some(([name])=>name==='verify'),false);
 await api.verifyCode('person@example.test','123456');
 assert.equal(api.uid(),'synthetic');
 assert.equal(calls.find(([n])=>n==='resend')[1].type,'signup');
 assert.equal(calls.find(([n])=>n==='send')[1].options.shouldCreateUser,false);
 assert.equal(calls.find(([n])=>n==='verify')[1].type,'email');
 assert.equal(options.auth.persistSession,false);assert.equal(options.auth.detectSessionInUrl,false);
 for(const f of ['confirm-signup.html','magic-link-or-otp.html']){
  const body=fs.readFileSync('supabase/templates/'+f,'utf8');assert.match(body,/\{\{ \.Token \}\}/);assert.doesNotMatch(body,/ConfirmationURL|TokenHash/);
 }
});
test('verification landing removes credentials from the URL and shows only a safe generic failure',()=>{
 const html=fs.readFileSync('www/auth-confirmed.html','utf8'),script=fs.readFileSync('www/auth-confirmed.js','utf8');
 for(const suffix of ['#access_token=synthetic-secret&refresh_token=synthetic-refresh','?code=synthetic-code','#error=expired&error_description=%3Cimg%20src=x%20onerror=alert(1)%3E']){
  const dom=new JSDOM(html,{url:'https://example.test/auth-confirmed.html'+suffix,runScripts:'outside-only'});
  try{
   const w=dom.window;w.fetch=()=>{throw Error('credentials must not be transmitted')};w.eval(script);w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
   assert.equal(w.location.href,'https://example.test/auth-confirmed.html');assert.equal(w.localStorage.length,0);
   assert.doesNotMatch(w.document.body.textContent,/synthetic-secret|synthetic-refresh|synthetic-code|onerror/);
   if(suffix.includes('error='))assert.match(w.document.getElementById('title').textContent,/尚未完成/);
  }finally{dom.window.close();}
 }
});
