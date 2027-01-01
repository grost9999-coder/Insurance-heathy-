const {test}=require('node:test'),assert=require('node:assert/strict');
test('cloud trial admits only an affirmative server staff result and fails closed',async()=>{
 const {trialAccess}=await import('../supabase/functions/policy-vision-jobs/trial-access.mjs');
 for(const result of [{data:false,error:null},{data:null,error:null},{data:'true',error:null},{data:true,error:{message:'unavailable'}}])assert.equal(await trialAccess({rpc:async()=>result}),false);
 assert.equal(await trialAccess({rpc:async()=>{throw Error('offline')}}),false);
 assert.equal(await trialAccess({rpc:async name=>{assert.equal(name,'is_platform_staff');return {data:true,error:null}}}),true);
});
