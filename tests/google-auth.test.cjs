const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {buildSync}=require('esbuild'),{webcrypto}=require('node:crypto');
function harness(){let options;const saved=new Map(),calls=[];const storage={getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
 const auth={signInWithOAuth:async x=>{calls.push(x);await options.auth.storage.setItem(options.auth.storageKey+'-code-verifier','fictional-verifier');return {data:{url:'https://example.supabase.co/auth/v1/authorize?provider=google'},error:null}},exchangeCodeForSession:async code=>{calls.push(code);assert.equal(await options.auth.storage.getItem(options.auth.storageKey+'-code-verifier'),'fictional-verifier');await options.auth.storage.setItem(options.auth.storageKey,JSON.stringify({access_token:'fictional-access',refresh_token:'fictional-refresh'}));return {data:{user:{id:'fictional-user',email_confirmed_at:'2027-01-01'}},error:null}}};
 const code=buildSync({entryPoints:['src/platform-client.js'],bundle:true,format:'cjs',platform:'node',write:false,external:['@supabase/supabase-js']}).outputFiles[0].text;
 const context={require:()=>({createClient(u,k,o){options=o;return {auth}}}),URL,URLSearchParams,crypto:webcrypto,sessionStorage:storage};vm.runInNewContext(code,context);
 const create=()=>new context.PolicyPlatform.Platform({enabled:true,googleEnabled:true,url:'https://example.supabase.co',publishableKey:'sb_publishable_fictional',oauthRedirectURL:'https://policy-checkup-friends-hanben.grost9999.chatgpt.site/'});
 return {create,saved,calls,options:()=>options};}
test('Google PKCE survives a web redirect while access/refresh tokens never persist in browser storage',async()=>{
 const h=harness();const first=h.create();await first.startGoogle();assert.equal(h.calls[0].options.skipBrowserRedirect,true);assert.equal(h.options().auth.flowType,'pkce');const oldKey=h.options().auth.storageKey;
 const second=h.create();assert.notEqual(oldKey,h.options().auth.storageKey);await second.completeGoogle('https://policy-checkup-friends-hanben.grost9999.chatgpt.site/?code=fictional-code');assert.equal(second.uid(),'fictional-user');assert.doesNotMatch(JSON.stringify([...h.saved]),/fictional-access|fictional-refresh|fictional-code/);assert.equal(h.saved.has('policy-google-pending'),false);
});
test('uninitiated, wrong-origin and implicit-token callbacks cannot sign in',async()=>{
 const h=harness();let api=h.create();await assert.rejects(()=>api.completeGoogle('https://policy-checkup-friends-hanben.grost9999.chatgpt.site/?code=fictional-code'),/逾時/);
 for(const url of ['https://evil.example/?code=fictional-code','https://policy-checkup-friends-hanben.grost9999.chatgpt.site/#access_token=fictional-access','https://policy-checkup-friends-hanben.grost9999.chatgpt.site/?error=cancelled']){api=h.create();await api.startGoogle();await assert.rejects(()=>api.completeGoogle(url));}assert.equal(h.calls.some(x=>typeof x==='string'),false);
});
test('native Google OAuth uses only the configured custom-scheme callback',async()=>{const h=harness();const api=h.create();const flow=await api.startGoogle(true);assert.equal(flow.redirectTo,'com.hanben.policycheckup://auth/callback');await api.completeGoogle(flow.redirectTo+'?code=fictional-code');assert.equal(api.uid(),'fictional-user');});
