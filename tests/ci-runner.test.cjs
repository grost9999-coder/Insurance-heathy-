const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
test('CI runner preserves failing exit status and saves named assertion diagnostics',()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'policy-ci-fail-'));
 try{
  const file=path.join(temp,'failure.test.cjs');fs.writeFileSync(file,"const {test}=require('node:test');const assert=require('node:assert/strict');test('coverage regression',()=>assert.equal(1,2));");
  const result=spawnSync(process.execPath,['scripts/run-ci-tests.cjs',file],{encoding:'utf8',env:{...process.env,POLICY_TEST_LOG_DIR:temp}});
  assert.equal(result.status,1);assert.match(fs.readFileSync(path.join(temp,'policy-test-failures.txt'),'utf8'),/coverage regression/);
  assert.match(fs.readFileSync(path.join(temp,'policy-tests.log'),'utf8'),/AssertionError/);
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
test('CI runner succeeds only when its actual test process passes',()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'policy-ci-pass-'));
 try{
  const file=path.join(temp,'pass.test.cjs');fs.writeFileSync(file,"require('node:test').test('valid coverage',()=>{});");
  const result=spawnSync(process.execPath,['scripts/run-ci-tests.cjs',file],{encoding:'utf8',env:{...process.env,POLICY_TEST_LOG_DIR:temp}});
  assert.equal(result.status,0);assert.match(fs.readFileSync(path.join(temp,'policy-tests.log'),'utf8'),/ok 1 - valid coverage/);
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
