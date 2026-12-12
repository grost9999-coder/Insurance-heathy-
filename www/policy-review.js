/* Evidence-based discussion aid. No policy terms or claim decisions are inferred from product names. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PolicyReview=api;})(globalThis,function(){
'use strict';
const groups=[
 {key:'hospDaily',name:'疾病住院日額',unit:'元／日',example:'因肺炎住院 5 天',yes:'若契約涵蓋該疾病、符合住院定義及等待期等條件，可依約申請住院日額。',no:'若該契約只保障意外，而此次住院由疾病造成，疾病事故不屬該意外保障範圍。'},
 {key:'medExp',name:'住院醫療雜費',unit:'元',example:'住院使用自費醫材，費用 6 萬元',yes:'若醫材屬約定項目且符合必要性、承保與申請條件，可在適用限額及約定機制內申請。',no:'若該費用被條款明列除外，或超出本次適用限額，相關部分可能不給付；額度不等於可領現金。'},
 {key:'accMed',name:'意外傷害醫療',unit:'元',example:'跌倒受傷後至門診就醫',yes:'若符合條款的意外定義，且涵蓋門診傷害醫療，可依文件及約定申請。',no:'若實際屬疾病且只申請意外傷害保障，可能不符承保事故；須核對事故與診斷。'},
 {key:'cancerLump',name:'癌症一次金',unit:'元',example:'首次確診癌症，需安排後續治療',yes:'若診斷符合約定癌症定義、程度、首次罹患及等待期等條件，才可依約申請。',no:'若診斷程度不符所申請項目的定義，該項可能不給付；初期與重度給付應分別核對。'},
 {key:'hospSurgery',name:'疾病住院手術',unit:'元',example:'住院接受手術治療',yes:'若手術及住院均符合條款定義，可按約定項目、倍數或給付表申請。',no:'若該手術項目不符條款定義或明列除外，該項可能不給付；門診與住院手術不可直接互換。'}
];
function evidence(client,key){const policies=client.policies||[],known=policies.filter(p=>Array.isArray(p.cov?.[key])&&p.cov[key][0]!=null&&Number.isFinite(p.cov[key][0]));return {known:known.map(p=>({id:p.id,company:p.insurer||'公司待補',policyNo:p.no||'號碼待補',value:p.cov[key].slice()})),total:known.reduce((s,p)=>s+p.cov[key][0],0),complete:policies.length>0&&known.length===policies.length,missing:policies.length-known.length};}
function build(client){
 const policies=client.policies||[],facts=groups.map(g=>({...g,...evidence(client,g.key)}));
 const recommendations=[];const death=evidence(client,'death'),a=client.assume||{};
 if(client.assumptionsConfirmed===true&&[a.income,a.debt,a.years].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0)){
  const target=a.income*10000*a.years+a.debt*10000;
  if(death.complete&&target>death.total)recommendations.push({title:'家庭責任保障',reason:'依已確認收入、家庭責任年數與負債估算',gap:target-death.total,action:'可比較定期壽險等方案，依保費預算與可承保條件決定額度。'});
 }
 for(const f of facts){if(f.complete&&f.total===0)recommendations.push({title:f.name,reason:'本次建檔保單的此項金額均已確認為 0',gap:null,action:'先確認是否另有未建檔保單，再依需求、現有保單條款、預算與核保結果評估補強。'});}
 const missing=policies.length?facts.filter(f=>f.missing).map(f=>f.name):[];
 const extractedRiders=policies.flatMap(p=>(p.riders||[]).map(r=>({company:p.insurer||'公司待補',policyNo:p.no||'號碼待補',name:r.name||'險種待補',code:r.code||'',listedAmount:r.amt||'',premium:r.prem})));
 const knownAmountCount=policies.reduce((n,p)=>n+Object.values(p.cov||{}).filter(v=>Array.isArray(v)&&v[0]!=null&&Number.isFinite(v[0])).length,0);
 const reviewPoints=extractedRiders.map(r=>({name:r.name,company:r.company,focus:/手術/.test(r.name)?'核對住院與門診手術是否分列、手術定義與給付倍數表；首頁保額不是每次手術固定可領金額。':/意外|傷害/.test(r.name)?'核對意外身故／失能、傷害醫療與骨折是否各有承保；疾病事故不能由名稱推成意外保障。':/癌/.test(r.name)?'核對初期與重度癌症、一次金及療程給付的定義和等待期。':/住院|醫療|健康/.test(r.name)?'核對疾病與意外住院、病房費、雜費、手術及自負額；計劃數字須對照該版本給付表。':'核對承保事故、保險期間與給付條件，不能只依名稱認定保障。'}));
 return {policyCount:policies.length,extractedRiders,knownAmountCount,reviewPoints,facts,recommendations,missing,scenarios:policies.length?facts.map(f=>({title:f.example,coverage:f.name,sources:f.known,verdict:'條款待核對，無法判定這份保單必賠或拒賠',possible:f.yes,notCovered:f.no,checks:['承保期間與契約效力','等待期及除外責任','診斷／事故與給付定義','給付限制、收據與申請文件']})):[],next:policies.length?'請補拍保障給付表、住院醫療附約計劃表、手術倍數表與適用版本條款；加保前再確認健康告知、職業、既有保障及可負擔保費。':'先拍攝保單首頁、附約明細及保障給付頁。'};
}
return {build,evidence};
});
