/* Benefit-structure database: amounts are derived ONLY from clause-stated
   formulas recorded here with their source. A listed face amount / plan
   number is never converted by guesswork; products without a verified
   entry stay unknown (待確認). Actual claims follow the policy terms and
   the insurer's determination. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PolicyBenefitStructure=api;})(globalThis,function(){
'use strict';
const norm=s=>String(s||'').normalize('NFKC').replace(/[\s　]/g,'').replace(/臺/g,'台');
/* Parse a listed amount like "600", "500,000", "50萬", "100萬元", "計劃15". */
function listedNumber(amt){
  const s=String(amt||'').normalize('NFKC').replace(/,/g,'').trim();
  const m=s.match(/(\d+(?:\.\d+)?)\s*(萬)?/);
  if(!m)return null;
  const n=Number(m[1])*(m[2]?10000:1);
  return Number.isFinite(n)&&n>0?n:null;
}
/* Each entry: match(company, riderName) -> benefits[] or null.
   benefit: {key, value:[lo,hi?], formula, note}
   source: clause document + article/appendix + URL, verified date. */
const entries=[
 {
  id:'nanshan-psi',
  company:/南山/,
  name:/真安心手術醫療終身保險/,
  source:{document:'南山人壽真安心手術醫療終身保險條款（樣本，第8次部分變更，2014-05-01修訂）',article:'第8條住院手術醫療保險金、第9條門診手術醫療保險金：手術醫療保險金額×附表一手術類別及手術保險金額倍數表',url:'https://finfo-production-public.s3.ap-northeast-1.amazonaws.com/products/%E5%8D%97%E5%B1%B1%E4%BA%BA%E5%A3%BD/pdf/%E5%8D%97%E5%B1%B1%E4%BA%BA%E5%A3%BD%E7%9C%9F%E5%AE%89%E5%BF%83%E6%89%8B%E8%A1%93%E9%86%AB%E7%99%82%E7%B5%82%E8%BA%AB%E4%BF%9D%E9%9A%AA(%E7%AC%AC8%E6%AC%A1%E9%83%A8%E5%88%86%E8%AE%8A%E6%9B%B4)_%E6%A2%9D%E6%AC%BE_2014-05-01.pdf',verified:'2026-12-13'},
  derive(amt){
    const face=listedNumber(amt);if(face==null||face>100000)return null;
    /* Multiplier table range verified 2026-12-12: face 1000 -> NT$1,000-80,000
       (multipliers 1x-80x). Range only; per-surgery amount follows 附表一. */
    const lo=face,hi=face*80;
    return [
      {key:'hospSurgery',value:[lo,hi],formula:'手術醫療保險金額 '+face+' × 附表一倍數（1–80倍）',note:'定額給付，依手術項目倍數；同位置同保單年度僅給付一次'},
      {key:'outSurgery',value:[lo,hi],formula:'手術醫療保險金額 '+face+' × 附表一倍數（1–80倍）',note:'門診手術同依附表一；不在表內項目不給付'}
    ];
  }
 },
 {
  id:'nanshan-hs',
  company:/南山/,
  name:/住院醫療保險附約/,
  exclude:/補償|刪除|批註/,
  source:{document:'南山人壽住院醫療保險附約（HS）條款附表二及南山人壽官方HS商品差異說明',article:'附表二：每一單位計劃每日病房費用保險金100元、醫院各項雜費及外科手術費保險金5,000元，按單位計劃數比例提高；重大手術限額提高為3倍；最高續保至保險年齡74歲之保單年度末',url:'https://www.nanshanlife.com.tw/eservice/file/PAD/1051221_HS.pdf',verified:'2026-12-13'},
  derive(amt){
    const plan=listedNumber(amt);if(plan==null||plan>100||!Number.isInteger(plan))return null;
    return [
      {key:'hospDaily',value:[plan*100],formula:'計劃數 '+plan+' × 100',note:'每日病房費用限額（實支實付上限，非定額日額）；最高給付365天；住院定義不含日間住院'},
      {key:'medExp',value:[plan*5000],formula:'計劃數 '+plan+' × 5,000',note:'醫院各項雜費及外科手術費限額；符合重大手術定義時限額提高為3倍（'+(plan*15000)+'元）'}
    ];
  }
 },
 {
  id:'nanshan-ndlr',
  company:/南山/,
  name:/特定傷病終身健康保險附約/,
  source:{document:'南山人壽特定傷病終身健康保險附約（NDLR）商品資料',article:'罹患條款所列特定傷病並符合定義時，按保險金額一次給付',url:'https://finfo.tw/products/NDLR-%E5%8D%97%E5%B1%B1%E4%BA%BA%E5%A3%BD%E7%89%B9%E5%AE%9A%E5%82%B7%E7%97%85%E7%B5%82%E8%BA%AB%E5%81%A5%E5%BA%B7%E4%BF%9D%E9%9A%AA%E9%99%84%E7%B4%84-2008-05-26?version=new',verified:'2026-12-13'},
  derive(amt){
    const face=listedNumber(amt);if(face==null||face<10000)return null;
    return [
      {key:'major',value:[face],formula:'保險金額 '+face+' 一次給付',note:'限條款所列特定傷病且符合定義門檻（如心臟瓣膜手術、主動脈外科置換術、阿爾茨海默氏症、帕金森氏症、嚴重燒燙傷等）；不含癌症一次金，定義未達標不給付'}
    ];
  }
 },
 {
  id:'nanshan-acc-rider',
  company:/南山/,
  name:/^南山人壽傷害保險附約$|傷害保險附約$/,
  exclude:/醫療|住院|骨折|燒燙傷|成意|實足/,
  source:{document:'南山人壽傷害保險附約（依保單首頁表列保險金額）',article:'意外身故/失能按保險金額給付（失能依等級比例）；傷害醫療限額未查證，不推估',url:'',verified:'2026-12-13'},
  derive(amt){
    const face=listedNumber(amt);if(face==null||face<10000)return null;
    return [
      {key:'accDeath',value:[face],formula:'保險金額 '+face,note:'意外身故按保險金額；意外失能依失能等級比例給付，最高以保險金額為限。傷害醫療限額條款未查證，維持待確認'}
    ];
  }
 }
];
function matchEntry(company,rider){
  const c=norm(company),n=norm(rider&&rider.name);
  if(!n)return null;
  return entries.find(e=>e.company.test(c)&&e.name.test(n)&&!(e.exclude&&e.exclude.test(n)))||null;
}
/* Derive benefits for one policy from its riders. Returns
   {cov:{key:[lo,hi?]}, derivations:[{rider,entryId,key,value,formula,note,source}]}.
   Only fills keys; caller decides not to overwrite confirmed amounts. */
function derivePolicy(policy){
  const cov={},derivations=[];
  for(const rider of (policy&&policy.riders)||[]){
    const entry=matchEntry(policy.insurer,rider);
    if(!entry)continue;
    const benefits=entry.derive(rider.amt);
    if(!benefits)continue;
    for(const b of benefits){
      if(cov[b.key]){ /* same key from two riders: sum lo/hi, keep both records */
        cov[b.key]=[cov[b.key][0]+b.value[0],(cov[b.key][1]??cov[b.key][0])+(b.value[1]??b.value[0])];
        if(cov[b.key][0]===cov[b.key][1])cov[b.key]=[cov[b.key][0]];
      }else cov[b.key]=b.value.slice();
      derivations.push({rider:rider.name,entryId:entry.id,key:b.key,value:b.value.slice(),formula:b.formula,note:b.note,source:entry.source});
    }
  }
  return {cov,derivations};
}
/* Return a client copy whose policies carry clause-derived amounts for keys
   not already confirmed, with covEvidence marking the clause source.
   Confirmed amounts are never overwritten. */
function applyClient(client){
  if(!client||!Array.isArray(client.policies))return client;
  const policies=client.policies.map(p=>{
    const {cov,derivations}=derivePolicy(p);
    if(!derivations.length)return p;
    const next={...p,cov:{...(p.cov||{})},covEvidence:{...(p.covEvidence||{})},benefitDerivations:derivations};
    for(const [key,value] of Object.entries(cov)){
      const existing=next.cov[key];
      if(Array.isArray(existing)&&existing[0]!=null&&Number.isFinite(existing[0]))continue;
      next.cov[key]=value;
      const d=derivations.find(x=>x.key===key);
      next.covEvidence[key]={complete:true,source:'條款給付結構：'+d.source.document+' '+d.source.article,formula:d.formula};
    }
    return next;
  });
  return {...client,policies};
}
return {entries,listedNumber,matchEntry,derivePolicy,applyClient};
});
