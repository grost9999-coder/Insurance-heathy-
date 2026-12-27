/* Evidence-based advisor review. Amounts come only from confirmed coverage
   fields; unknown is never treated as zero, and no policy term or claim
   outcome is inferred from a product name. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.PolicyReview=api;})(globalThis,function(root){
let Benefit=root.PolicyBenefitStructure||null;
if(!Benefit&&typeof require==='function'){try{Benefit=require('./benefit-structure.js');}catch(e){Benefit=null;}}
'use strict';
const groups=[
 {key:'death',name:'一般身故保障',unit:'元'},
 {key:'accDeath',name:'意外身故保障',unit:'元'},
 {key:'hospDaily',name:'疾病住院日額',unit:'元／日',example:'因肺炎住院 5 天',yes:'若契約涵蓋該疾病、符合住院定義及等待期等條件，可依約申請住院日額。',no:'若該契約只保障意外，而此次住院由疾病造成，疾病事故不屬該意外保障範圍。'},
 {key:'medCombined',name:'醫療及手術共用限額',unit:'元'},
 {key:'medExp',name:'住院醫療雜費限額',unit:'元',example:'住院使用自費醫材，費用 6 萬元',yes:'若醫材屬約定項目且符合必要性、承保與申請條件，可在適用限額及約定機制內申請。',no:'若該費用被條款明列除外，或超出本次適用限額，相關部分可能不給付；額度不等於可領現金。'},
 {key:'hospSurgery',name:'疾病住院手術',unit:'元',example:'住院接受手術治療',yes:'若手術及住院均符合條款定義，可按約定項目、倍數或給付表申請。',no:'若該手術項目不符條款定義或明列除外，該項可能不給付；門診與住院手術不可直接互換。'},
 {key:'outSurgery',name:'疾病門診手術',unit:'元'},
 {key:'accMed',name:'意外傷害醫療限額',unit:'元',example:'跌倒受傷後至門診就醫',yes:'若符合條款的意外定義，且涵蓋門診傷害醫療，可依文件及約定申請。',no:'若實際屬疾病且只申請意外傷害保障，可能不符承保事故；須核對事故與診斷。'},
 {key:'cancerLump',name:'癌症（重度）一次金',unit:'元',example:'首次確診癌症，需安排後續治療',yes:'若診斷符合約定癌症定義、程度、首次罹患及等待期等條件，才可依約申請。',no:'若診斷程度不符所申請項目的定義，該項可能不給付；初期與重度給付應分別核對。'},
 {key:'criticalIllness',name:'重大傷病一次金',unit:'元'},
 {key:'major',name:'重大疾病一次金',unit:'元'},
 {key:'disIncome',name:'失能／喪失工作能力月給付',unit:'元／月'},
 {key:'ltcMonthly',name:'長期照顧月給付',unit:'元／月'},
 {key:'annuityMonthly',name:'年金月給付',unit:'元／月'}
];
function evidence(client,key){const policies=client.policies||[],known=policies.filter(p=>Array.isArray(p.cov?.[key])&&p.cov[key][0]!=null&&Number.isFinite(p.cov[key][0]));return {known:known.map(p=>({id:p.id,company:p.insurer||'公司待補',policyNo:p.no||'號碼待補',source:p.covEvidence?.[key]?.source||'已填保障欄位，請核對原保單',value:p.cov[key].slice()})),total:known.reduce((s,p)=>s+p.cov[key][0],0),complete:policies.length>0&&known.length===policies.length&&policies.every(p=>p.covEvidence?.[key]?.complete!==false),missing:policies.filter(p=>!known.includes(p)||p.covEvidence?.[key]?.complete===false).length};}
function focusOf(name){return /手術/.test(name)?'核對住院與門診手術是否分列、手術定義與給付倍數表；首頁保額不是每次手術固定可領金額。':/意外|傷害/.test(name)?'核對意外身故／失能、傷害醫療與骨折是否各有承保；疾病事故不能由名稱推成意外保障。':/癌/.test(name)?'核對初期與重度癌症、一次金及療程給付的定義和等待期。':/住院|醫療|健康/.test(name)?'核對疾病與意外住院、病房費、雜費、手術及自負額；計劃數字須對照該版本給付表。':/失能|長照|長期照顧/.test(name)?'核對失能等級、給付期間與免責期；疾病與意外失能常分開承保。':/年金|還本|生存/.test(name)?'核對給付起始年齡、保證期間與身故退還機制。':'核對承保事故、保險期間與給付條件，不能只依名稱認定保障。';}
function build(input){
 const client=Benefit?Benefit.applyClient(input):input;
 const policies=client.policies||[],facts=groups.map(g=>({...g,...evidence(client,g.key)}));
 const byKey={};facts.forEach(f=>byKey[f.key]=f);
 const a=client.assume||{},assumeOk=client.assumptionsConfirmed===true&&[a.income,a.debt,a.years].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0);
 /* ---- 需求整理 ---- */
 const needs=[];
 if(assumeOk){
  const family=a.income*10000*a.years+a.debt*10000;
  needs.push({title:'家庭責任需求（身故）',basis:'年收入 '+a.income+' 萬 × 家庭責任 '+a.years+' 年 ＋ 負債 '+a.debt+' 萬',target:family,current:byKey.death.complete?byKey.death.total:null,gap:byKey.death.complete?Math.max(0,family-byKey.death.total):null});
  if(typeof a.room==='number'&&a.room>0)needs.push({title:'住院病房差額預留（30 天）',basis:'單人房每日差額 '+a.room+' 元 × 30 天',target:a.room*30,current:null,gap:null});
  if(a.income>0)needs.push({title:'收入中斷預留（12 個月）',basis:'年收入 '+a.income+' 萬，失能／長照時的生活費來源',target:a.income*10000,current:(byKey.disIncome.complete&&byKey.ltcMonthly.complete)?(byKey.disIncome.total+byKey.ltcMonthly.total)*12:null,gap:(byKey.disIncome.complete&&byKey.ltcMonthly.complete)?Math.max(0,a.income*10000-(byKey.disIncome.total+byKey.ltcMonthly.total)*12):null});
 }
 /* ---- 加保方向（依缺口優先序） ---- */
 const upsell=[];
 const deathNeed=needs.find(n=>n.title.startsWith('家庭責任'));
 if(deathNeed&&deathNeed.gap>0)upsell.push({title:'補足身故保障',gap:deathNeed.gap,direction:'定期壽險為主，依預算與可承保條件決定額度與年期',talk:'先把家庭責任缺口補起來，保費負擔用定期險控制。'});
 const zeroDir={medExp:['補住院實支實付（雜費）','自費醫材與雜費是住院支出大宗，先確認現有雜費限額與正副本理賠規則。'],cancerLump:['補癌症一次金','確診後先有一筆可自由運用的治療與收入補償金。'],accMed:['補意外傷害醫療','門診外傷、骨折等小額高頻支出靠這一項。'],criticalIllness:['評估重大傷病一次金','核對是否以健保重大傷病證明為依據，以及條款的承保範圍與排除項目。']};
 for(const k of['medExp','cancerLump','accMed','criticalIllness']){const f=byKey[k];if(f.complete&&f.total===0)upsell.push({title:zeroDir[k][0],gap:null,direction:zeroDir[k][1],talk:'這項目前確認為 0，先確認有無未建檔保單，再談補強額度。'});}
 if(byKey.outSurgery.complete&&byKey.outSurgery.total===0&&byKey.hospSurgery.total>0)upsell.push({title:'補門診手術保障',gap:null,direction:'現有手術保障以住院為主，門診手術（白內障、痔瘡等）可能不在範圍',talk:'現在很多手術不用住院，門診手術這一塊要另外確認。'});
 if(byKey.disIncome.complete&&byKey.ltcMonthly.complete&&byKey.disIncome.total+byKey.ltcMonthly.total===0)upsell.push({title:'補失能扶助／長照月給付',gap:null,direction:'長期無法工作時的每月現金流，依職業與健康狀況評估',talk:'醫療險賠的是醫療費，生活費要靠失能／長照月給付。'});
 const recommendations=upsell.map(u=>({title:u.title,reason:u.direction,gap:u.gap,action:u.talk+' 加保前確認健康告知、職業、既有保障與可負擔保費。'}));
 const goals=client.needs||{},needGaps=[];
 if(goals.confirmed||goals.confirmedKeys?.length){for(const [goal,key,title]of [['hospital','hospDaily','疾病住院日額'],['medical','medExp','住院醫療雜費'],['combined','medCombined','醫療及手術共用限額'],['cancer','cancerLump','癌症一次金']]){if(!goals.confirmed&&!goals.confirmedKeys?.includes(goal))continue;const target=goals[goal];if(typeof target!=='number'||!Number.isFinite(target)||target<=0)continue;const e=evidence(client,key);const gap=e.complete?Math.max(0,target-e.total):null;needGaps.push({title,key,target,current:e.total,missing:e.missing,gap,complete:e.complete});if(gap>0){const i=recommendations.findIndex(r=>r.title===title);if(i>=0)recommendations.splice(i,1);recommendations.push({title,reason:'對照客戶已確認的需求目標 '+target+' 元與本次完整建檔金額',gap,action:'優先比較可補足此項的保障內容、年度保費與核保條件；不要先解約舊保單。'});}}}
 const periods={'年繳':1,'半年繳':2,'季繳':4,'月繳':12};
 const premiumsKnown=policies.length>0&&policies.every(p=>periods[p.freq]&&(p.riders||[]).length>0&&p.riders.every(r=>typeof r.prem==='number'&&Number.isFinite(r.prem)&&r.prem>=0));
 const annualPremium=premiumsKnown?policies.reduce((n,p)=>n+p.riders.reduce((t,r)=>t+r.prem,0)*periods[p.freq],0):null;
 const budget=goals.confirmed&&typeof goals.budget==='number'?goals.budget:null;
 const budgetRemaining=budget!==null&&annualPremium!==null?budget-annualPremium:null;
 if(budgetRemaining!==null&&budgetRemaining<=0)recommendations.forEach(r=>r.action='目前沒有已確認的年度保費餘額，先檢視保障優先順序與保費配置，勿直接增加支出或先解約舊保單。');
 const termReviews=policies.flatMap(p=>(p.termReviews||[]).filter(t=>t.confirmed).map(t=>({...t,policyNo:p.no||'號碼待補',company:p.insurer||'公司待補'})));
 const pattern={hospDaily:/住院日額|日額保險金/,medExp:/醫療雜費|醫院各項雜費/,accMed:/傷害醫療|意外醫療/,cancerLump:/癌症.*一次|初次罹患癌症/,hospSurgery:/住院手術|手術保險金/};
 const scenarios=policies.length?facts.filter(f=>f.example).map(f=>{const terms=termReviews.flatMap(t=>{const clauses=[...new Map(t.clauses.filter(c=>pattern[f.key]?.test(c.text)||(['waiting','exclusions'].includes(c.topic)&&t.clauses.some(x=>pattern[f.key]?.test(x.text)))).map(c=>[c.page+'|'+c.article+'|'+c.text,c])).values()].slice(0,6);return clauses.length?[{source:t.source,product:t.product,version:t.version,plan:t.plan,policyNo:t.policyNo,clauses}]:[];});const illustration=terms.length&&f.key==='hospDaily'&&f.complete&&f.total>0?{days:5,daily:f.total,total:5*f.total,label:'若 5 天均符合條款且無其他限制，按已讀日額的條件式試算；不是核賠金額'}:null;return {title:f.example,coverage:f.name,sources:f.known,terms,illustration,verdict:terms.length?'已附適用版本條文摘錄；仍須核對事故與全部給付條件':'條款待核對，無法判定這份保單必賠或拒賠',possible:f.yes,notCovered:f.no,checks:['承保期間與契約效力','等待期及除外責任','診斷／事故與給付定義','給付限制、收據與申請文件']};}):[];

 /* ---- 條款整理 ---- */
 const extractedRiders=policies.flatMap(p=>(p.riders||[]).map(r=>({company:p.insurer||'公司待補',policyNo:p.no||'號碼待補',name:r.name||'險種待補',code:r.code||'',main:!!r.main,listedAmount:r.amt||'',premium:r.prem,termsUrl:(r.productRef&&/^https?:\/\//i.test(r.productRef.termsUrl||''))?r.productRef.termsUrl:'',detailUrl:(r.productRef&&/^https?:\/\//i.test(r.productRef.detailUrl||''))?r.productRef.detailUrl:'',matched:!!r.productRef})));
 const terms=extractedRiders.map(r=>({...r,focus:focusOf(r.name)}));
 const reviewPoints=terms.map(r=>({name:r.name,company:r.company,focus:r.focus}));
 const knownAmountCount=policies.reduce((n,p)=>n+Object.values(p.cov||{}).filter(v=>Array.isArray(v)&&v[0]!=null&&Number.isFinite(v[0])).length,0);
 const missing=policies.length?facts.filter(f=>f.missing).map(f=>f.name):[];
 /* ---- 理賠案例：可理賠 5 ＋ 賠很少／不賠 5 ---- */
 const claimCases=[],riskCases=[];
 const est=(f,amount,note)=>({coverage:f.name,estimate:amount,note,sources:f.known});
 if(byKey.hospDaily.complete&&byKey.hospDaily.total>0)claimCases.push({title:'因病住院 5 天',...est(byKey.hospDaily,byKey.hospDaily.total*5,'住院日額 × 5 天（符合住院定義與等待期時）')});
 if(byKey.medExp.complete&&byKey.medExp.total>0)claimCases.push({title:'住院自費醫材 6 萬元',...est(byKey.medExp,Math.min(60000,byKey.medExp.total),'在雜費限額內、屬約定項目且符合必要性時')});
 if(byKey.accMed.complete&&byKey.accMed.total>0)claimCases.push({title:'意外受傷門診醫療 2 萬元',...est(byKey.accMed,Math.min(20000,byKey.accMed.total),'符合意外定義且涵蓋門診傷害醫療時')});
 if(byKey.cancerLump.complete&&byKey.cancerLump.total>0)claimCases.push({title:'首次確診重度癌症',...est(byKey.cancerLump,byKey.cancerLump.total,'符合約定定義、程度與等待期時一次給付')});
 if(byKey.hospSurgery.complete&&byKey.hospSurgery.total>0)claimCases.push({title:'住院接受手術',...est(byKey.hospSurgery,byKey.hospSurgery.total,'依手術項目與倍數表，金額為已確認區間下限合計')});
 if(byKey.death.complete&&byKey.death.total>0)claimCases.push({title:'一般身故',...est(byKey.death,byKey.death.total,'各保單身故保障合計，實際依契約效力與除外條款')});
 if(byKey.accDeath.complete&&byKey.accDeath.total>0)claimCases.push({title:'意外身故',...est(byKey.accDeath,byKey.accDeath.total,'符合意外定義時，含一般身故與否須逐張核對')});
 const riskPool=[
  {when:byKey.outSurgery.complete&&byKey.outSurgery.total===0,title:'門診手術（未住院）',why:'門診手術保障確認為 0，住院手術保障通常不涵蓋未住院手術，可能不賠或只賠少部分。',check:'核對手術附約是否含門診手術及項目表。'},
  {when:byKey.medExp.complete&&byKey.medExp.total>0&&byKey.medExp.total<100000,title:'住院自費費用超過雜費限額',why:'雜費限額合計 '+byKey.medExp.total+' 元，自費醫材或病房差額超過部分須自付。',check:'核對各保單雜費限額、正副本與自負額。'},
  {when:byKey.medExp.complete&&byKey.medExp.total===0,title:'住院大額自費雜費',why:'雜費保障確認為 0，定額給付通常不足以覆蓋自費醫材與病房差額。',check:'確認有無未建檔的實支實付保單。'},
  {when:byKey.cancerLump.complete&&byKey.cancerLump.total===0,title:'確診癌症需長期治療',why:'癌症一次金確認為 0，治療期間收入中斷與自費藥物缺乏一次金支援。',check:'核對癌症療程型給付與重大傷病保障。'},
  {when:byKey.disIncome.complete&&byKey.ltcMonthly.complete&&byKey.disIncome.total+byKey.ltcMonthly.total===0,title:'失能或長照、長期無法工作',why:'本次失能／長照月給付確認為 0，需另行確認生活費與照顧費的資金來源。',check:'核對失能等級定義與給付期間。'},
  {when:true,title:'投保後等待期內發病',why:'部分醫療／癌症契約約定等待期，須依該契約的起算、定義及例外核對期間內事故。',check:'逐張核對等待期天數與起算日。'},
  {when:true,title:'診斷程度未達給付定義',why:'初期癌、輕度重大疾病等若只保重度項目，可能不給付或金額明顯較低。',check:'核對初期／輕度／重度分級給付表。'},
  {when:true,title:'職業變更未申報',why:'職業等級提高未批註，意外險理賠可能依比例打折或拒賠。',check:'確認目前職業與保單登載一致，變更即辦批註。'}
 ];
 for(const r of riskPool){if(r.when&&riskCases.length<5)riskCases.push({title:r.title,why:r.why,check:r.check});}
 /* ---- 客戶保單總表：一看就知道缺什麼 ---- */
 const needGap={death:deathNeed?deathNeed.gap:null};needGaps.forEach(g=>needGap[g.key]=g.gap);
 const summary=facts.map(f=>{
  let status,gap=null;
  if(!f.known.length)status='待確認';
  else if(f.complete&&f.total===0){status='空白';gap=needGap[f.key]||null;}
  else if(needGap[f.key]>0){status='不足';gap=needGap[f.key];}
  else if(f.missing)status='部分待確認';
  else status='有保障';
  return {key:f.key,name:f.name,unit:f.unit,total:f.known.length?f.total:null,status,gap,policies:f.known.length,missing:f.missing};
 });
 const goalCount=needGaps.length;
 const flow={hasPolicies:policies.length>0,knownGroups:facts.filter(f=>f.known.length).length,pendingGroups:facts.filter(f=>!f.complete).map(f=>({key:f.key,name:f.name,missing:f.missing})),goalCount,goalsConfirmed:goals.confirmed===true,assumptionsConfirmed:assumeOk,premiumsKnown};
 // Missing evidence yields a discussion checklist, never a fabricated shortfall.
 const topics=[
  ['death','家庭責任與壽險','先確認身故給付與家庭責任年數；若低於已確認需求，再比較壽險額度、保障年期及保費。'],
  ['medExp','住院自費與門診保障','先核對雜費、病房、門診手術、自負額與共用限額；若不足，再依預算比較對應醫療保障。'],
  ['cancerLump','癌症一次金與療程給付','先分清一次金和住院、療程型給付；若一次金不足，再討論治療與收入中斷的資金安排。'],
  ['accMed','意外傷害醫療','先確認傷害醫療限額與是否涵蓋門診；若不足，再討論傷害醫療補強。'],
  ['ltcMonthly','長期照顧與收入中斷','先核對月給付、給付條件與照顧支出；再討論保險或其他資金來源。']
 ];
 const planningDirections=policies.length?topics.filter(([key])=>!byKey[key].complete).map(([key,title,action])=>({key,title,action,status:'待核對後評估',gap:null})):[];
 const summaryCounts={空白:0,不足:0,有保障:0,待確認:0,'部分待確認':0};
 summary.forEach(s=>summaryCounts[s.status]++);

 return {flow,planningDirections,summary,summaryCounts,policyCount:policies.length,extractedRiders,knownAmountCount,reviewPoints,facts,overview:facts,needs,terms,upsell,recommendations,missing,scenarios,termReviews,needGaps,needsProfile:goals.confirmed?{age:goals.age,note:goals.note}:null,budget,annualPremium,budgetRemaining,claimCases:claimCases.slice(0,5),riskCases,benefitDerivations:policies.flatMap(p=>(p.benefitDerivations||[]).map(d=>({...d,company:p.insurer||'公司待補'}))),next:policies.length?'金額依條款給付結構自動判斷並標示出處；查無條款給付結構的商品維持待確認，請核對適用版本條款。加保前再確認健康告知、職業、既有保障及可負擔保費。實際理賠依保單條款與保險公司認定。':'先拍攝保單首頁與附約明細，系統依條款給付結構自動判斷金額。'};
}
return {build,evidence};
});
