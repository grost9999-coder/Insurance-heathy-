const test=require('node:test');const assert=require('node:assert');
const PolicyReview=require('../www/policy-review.js');
const client={assumptionsConfirmed:true,assume:{income:80,debt:200,years:10,room:2000},policies:[
 {id:'1',insurer:'南山人壽',no:'A1',riders:[{name:'真安心手術醫療終身保險',main:1,amt:'600',prem:10000,productRef:{termsUrl:'https://example.com/terms.pdf'}},{name:'住院醫療保險附約',main:0,prem:5000}],cov:{hospSurgery:[600,48000],hospDaily:[1500],medExp:[75000],outSurgery:[0],cancerLump:[0],death:[0],accDeath:[1000000],accMed:[50000],criticalIllness:[0],disIncome:[0],ltcMonthly:[0]}}
]};
test('overview covers death to annuity, unknown stays unknown',()=>{
 const r=PolicyReview.build(client);
 assert.ok(r.overview.length>=12);
 assert.strictEqual(r.overview.find(f=>f.key==='annuityMonthly').missing,1);
 assert.strictEqual(r.overview.find(f=>f.key==='death').total,0);
});
test('needs and upsell quantify family-responsibility gap',()=>{
 const r=PolicyReview.build(client);
 const n=r.needs.find(x=>x.title.startsWith('家庭責任'));
 assert.strictEqual(n.target,80*10000*10+200*10000);
 assert.strictEqual(n.gap,n.target);
 assert.ok(r.upsell[0].title.includes('身故'));
 assert.ok(r.upsell.some(u=>u.title.includes('門診手術')));
 assert.ok(r.upsell.some(u=>u.title.includes('失能')));
});
test('terms carry clause link and focus, unmatched flagged',()=>{
 const r=PolicyReview.build(client);
 assert.strictEqual(r.terms[0].termsUrl,'https://example.com/terms.pdf');
 assert.strictEqual(r.terms[1].termsUrl,'');
 assert.ok(r.terms[0].focus.includes('手術'));
});
test('five risk cases and claim estimates from confirmed amounts only',()=>{
 const r=PolicyReview.build(client);
 assert.strictEqual(r.riskCases.length,5);
 assert.ok(r.claimCases.length>=3&&r.claimCases.length<=5);
 assert.strictEqual(r.claimCases.find(x=>x.coverage.includes('住院日額')).estimate,7500);
});
test('empty client does not throw and yields no invented amounts',()=>{
 const r=PolicyReview.build({policies:[]});
 assert.strictEqual(r.claimCases.length,0);
 assert.strictEqual(r.upsell.length,0);
});
test('summary table flags blank, insufficient and covered at a glance',()=>{
 const r=PolicyReview.build(client);
 assert.strictEqual(r.summary.find(s=>s.key==='cancerLump').status,'空白');
 assert.strictEqual(r.summary.find(s=>s.key==='death').status,'空白');
 assert.strictEqual(r.summary.find(s=>s.key==='hospDaily').status,'有保障');
 assert.strictEqual(r.summary.find(s=>s.key==='annuityMonthly').status,'待確認');
 assert.ok(r.summaryCounts['空白']>=3);
});

test('confirmed needs use complete evidence and report budget without treating incomplete rider evidence as a full gap',()=>{const c={assume:{},needs:{confirmed:true,hospital:3000,budget:30000},policies:[{id:'a',freq:'年繳',riders:[{prem:23000}],cov:{hospDaily:[1500]},covEvidence:{hospDaily:{complete:false}}}]};let r=PolicyReview.build(c);assert.equal(r.needGaps[0].gap,null);assert.equal(r.budgetRemaining,7000);c.policies[0].covEvidence.hospDaily.complete=true;r=PolicyReview.build(c);assert.equal(r.needGaps[0].gap,1500);assert.ok(r.recommendations.some(x=>x.gap===1500));c.policies[0].riders[0].prem=null;assert.equal(PolicyReview.build(c).budgetRemaining,null);});

test('name and listed plan alone expose blockers and conditional directions, never an invented gap',()=>{
 const c={policies:[{insurer:'國華人壽',riders:[{name:'國華人壽安家保本終身壽險',code:'AH',amt:'200000',prem:0},{name:'國華人壽安心住院醫療日額給付終身保險附約',amt:'10'}],cov:{}}]};
 const r=PolicyReview.build(c);assert.equal(r.knownAmountCount,0);assert.equal(r.flow.goalCount,0);assert.equal(r.flow.pendingGroups.length,14);assert.equal(r.annualPremium,null);assert.ok(r.planningDirections.length>0);assert.ok(r.planningDirections.every(d=>d.gap===null));assert.equal(r.recommendations.length,0);
 c.needs={confirmed:true,hospital:3000};c.policies[0].cov={hospDaily:[1000]};c.policies[0].covEvidence={hospDaily:{complete:true,source:'手動核對輸入'}};
 const after=PolicyReview.build(c);assert.equal(after.needGaps[0].gap,2000);assert.ok(after.recommendations.some(d=>d.gap===2000));assert.equal(after.facts.find(f=>f.key==='hospDaily').known[0].source,'手動核對輸入');
});
test('one confirmed need is analyzable independently; other unconfirmed targets never produce gaps',()=>{const c={needs:{hospital:3000,medical:200000,confirmed:false,confirmedKeys:['hospital']},policies:[{id:'a',riders:[],cov:{hospDaily:[1200],medExp:[50000]}}]};const r=PolicyReview.build(c);assert.equal(r.needGaps.length,1);assert.equal(r.needGaps[0].gap,1800);assert.ok(r.recommendations.some(x=>x.gap===1800));assert.equal(r.budget,null);});
