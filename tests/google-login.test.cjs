const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../www/platform-client.js');
const create = () => new PolicyPlatform.Platform({
  enabled:true, url:'https://example.supabase.co', publishableKey:'sb_publishable_test'
});
const redirect = 'com.hanben.policycheckup://auth/callback';
test('Google PKCE uses system browser, never exchanges a cancelled or foreign callback',async()=>{
  const platform = create();
  for (const url of ['other://auth/callback?code=x',redirect+'?error=access_denied',redirect+'?code=x&code=y']) {
    let called = false;
    await assert.rejects(platform.googleLogin(async opts=>{
      called = true;
      const q = new URL(opts.url).searchParams;
      assert.equal(q.get('provider'),'google');
      assert.equal(q.get('redirect_to'),redirect);
      assert.ok(q.get('code_challenge'));
      return {url};
    }), /未完成/);
    assert.ok(called);
    assert.equal(platform.user,null);
  }
  let active=true;
  await assert.rejects(platform.googleLogin(async()=>{active=false;return {url:redirect+'?code=x'}},()=>active),/未完成/);
  assert.equal(platform.user,null);
});
test('Google login exchanges the code with verifier and binds verified user in memory',async t=>{
  const user={id:'fixture',email_confirmed_at:new Date().toISOString()};
  let exchanged=false;
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    assert.match(String(url),/token.*pkce/);
    const data=JSON.parse(opts.body);
    assert.equal(data.auth_code,'test');
    assert.ok(data.code_verifier.length>=43);
    exchanged=true;
    return Response.json({access_token:'mock',refresh_token:'mock2',expires_in:3600,user});
  });
  const platform=create();
  platform.db.auth.setSession=async tokens=>{
    assert.equal(tokens.access_token,'mock');
    return {data:{user}};
  };
  await platform.googleLogin(async()=>({url:redirect+'?code=test'}));
  assert.ok(exchanged);
  assert.equal(platform.uid(),'fixture');
});
