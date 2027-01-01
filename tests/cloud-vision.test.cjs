const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const mod=()=>import(pathToFileURL(path.resolve('supabase/functions/policy-vision/extraction.mjs')));
const row=(changes={})=>({name:'表格險種',code:'',main:false,selection:'filled',amount:{value:2,unit:'單位',raw:'二單位'},premium:null,evidence:'防癌附約 二單位',uncertain:[],...changes});
const doc=(rows)=>({documentType:'application',rows,warnings:[]});
test('cloud extraction keeps units and plan separate from monetary face; never manufactures claim coverage',async()=>{
 const {toDraft}=await mod();const d=toDraft(doc([row(),row({amount:{value:10,unit:'計劃',raw:'WHI 10'}}),row({amount:{value:100,unit:'萬元',raw:'100萬元'}})]));
 assert.deepEqual(d.riders.map(x=>x.amt),['2單位','計劃10','1000000']);assert.deepEqual(d.cov,{});assert.equal(d.type,'application');assert.equal(d.riders[0].prem,null);
});
test('blank optional riders excluded and uncertain unreadable values remain blank',async()=>{
 const {toDraft}=await mod();const d=toDraft(doc([row({selection:'blank'}),row({amount:{value:null,unit:'unknown',raw:'不清楚'},uncertain:['保額無法確認']})]));
 assert.equal(d.riders.length,1);assert.equal(d.riders[0].amt,'');assert.match(d.warnings[0],/保額無法確認/);
});
test('reject negative amounts, invalid units and malformed responses',async()=>{
 const {validateExtraction}=await mod();
 for(const x of [null,doc([row({premium:-1})]),doc([row({amount:{value:Infinity,unit:'元',raw:''}})]),doc([row({amount:{value:1,unit:'倍',raw:''}})]),doc([{}])])assert.throws(()=>validateExtraction(x));
});
test('backend cannot use arbitrary remote image URLs, client-chosen model or unconsented images',()=>{
 const s=fs.readFileSync('supabase/functions/policy-vision/index.ts','utf8');
 assert.match(s,/body\.consent!==true\|\|body\.redacted!==true/);assert.match(s,/getUser\(bearer/);assert.match(s,/reserve_policy_vision/);assert.match(s,/store:false/);assert.match(s,/AbortSignal\.timeout\(55000\)/);assert.doesNotMatch(s,/body\.model|console\.log/);
});
test('premium source disagreement and explicit uncertainty never become a confirmed premium',async()=>{
 const {toDraft}=await mod();const d=toDraft(doc([row({premium:995,premiumRaw:'975元'}),row({premium:1200,premiumRaw:'1,200元'}),row({premium:818,premiumRaw:'8?8',uncertain:['保費第二位不清楚']})]));
 assert.deepEqual(d.riders.map(r=>r.prem),[null,1200,null]);assert.match(d.warnings.join(' '),/保費原文與數值/);
});
test('partial names and unknown plan units are retained for review, never completed from catalog assumptions',async()=>{
 const {toDraft}=await mod();const d=toDraft(doc([row({name:'手寫商品片段',nameStatus:'partial',amount:{value:10,unit:'unknown',raw:'QA-10'}})]));
 assert.equal(d.riders[0].name,'手寫商品片段');assert.equal(d.riders[0].amt,'QA-10');assert.match(d.warnings.join(' '),/名稱未完整|單位不明/);assert.deepEqual(d.cov,{});
});

test('unread plan code remains visible while the cloud draft always requires human review',async()=>{
 const {toDraft}=await mod();const d=toDraft(doc([row({amount:{value:null,unit:'unknown',raw:'QA-10'},premiumRaw:'?20'})]));
 assert.equal(d.riders[0].amt,'QA-10');assert.equal(d.riders[0].sourcePremium,'?20');assert.equal(d.cloudReviewRequired,true);assert.equal(d.cloudReviewed,false);
});
