const test=require('node:test');const assert=require('node:assert');
const Benefit=require('../www/benefit-structure.js');
const PolicyReview=require('../www/policy-review.js');
/* Anonymized structure only; no client data. */
const client={policies:[{id:'1',insurer:'南山人壽',freq:'年繳',riders:[
 {name:'南山人壽真安心手術醫療終身保險',main:1,amt:'600',prem:7758},
 {name:'南山人壽特定傷病終身健康保險附約',amt:'500,000',prem:7400},
 {name:'南山人壽傷害保險附約',amt:'1,000,000',prem:3700},
 {name:'南山人壽住院醫療保險附約',amt:'15',prem:5826}],cov:{}}]};
test('clause formulas derive amounts from listed face/plan with sources',()=>{
 const {cov,derivations}=Benefit.derivePolicy(client.policies[0]);
 assert.deepStrictEqual(cov.hospDaily,[1500]);
 assert.deepStrictEqual(cov.medExp,[75000]);
 assert.deepStrictEqual(cov.hospSurgery,[600,48000]);
 assert.deepStrictEqual(cov.outSurgery,[600,48000]);
 assert.deepStrictEqual(cov.major,[500000]);
 assert.deepStrictEqual(cov.accDeath,[1000000]);
 assert.ok(derivations.every(d=>d.source&&d.source.document&&d.formula));
});
test('overview no longer all unknown; unverified items stay unknown',()=>{
 const r=PolicyReview.build(client);
 const byKey=Object.fromEntries(r.summary.map(s=>[s.key,s]));
 assert.strictEqual(byKey.hospDaily.total,1500);
 assert.strictEqual(byKey.medExp.total,75000);
 assert.strictEqual(byKey.accDeath.total,1000000);
 assert.strictEqual(byKey.major.total,500000);
 assert.strictEqual(byKey.cancerLump.status,'待確認');
 assert.strictEqual(byKey.accMed.status,'待確認');
 assert.ok(r.claimCases.length>=3);
 assert.ok(!r.next.includes('補拍'));
});
test('confirmed amounts are never overwritten; unknown products derive nothing',()=>{
 const c={policies:[{insurer:'南山人壽',riders:[{name:'南山人壽住院醫療保險附約',amt:'15'}],cov:{hospDaily:[2000]}}]};
 assert.deepStrictEqual(Benefit.applyClient(c).policies[0].cov.hospDaily,[2000]);
 const unknown={insurer:'某公司',riders:[{name:'未知商品',amt:'1000000'}],cov:{}};
 assert.deepStrictEqual(Benefit.derivePolicy(unknown).cov,{});
 assert.strictEqual(Benefit.listedNumber('50萬'),500000);
 assert.strictEqual(Benefit.listedNumber(''),null);
});
