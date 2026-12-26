/* Bundled product references only. Never derives benefits, premiums or customer records. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.PolicyCatalog=api;})(globalThis,function(root){
'use strict';
const norm=s=>String(s||'').normalize('NFKC').toUpperCase().replace(/[\s\p{P}\p{S}]/gu,'').replace(/臺/g,'台');
const insurer=s=>norm(s).replace(/保險股份有限公司|股份有限公司|保險公司|有限公司/g,'').replace(/^中國人壽$/,'凱基人壽');
const grams=s=>new Set(Array.from({length:Math.max(0,s.length-1)},(_,i)=>s.slice(i,i+2)));
let pending;const indexes=new WeakMap();
function registryId(url){return (String(url||'').match(/[?&]productId=([A-Za-z0-9-]+)/i)||[])[1]||'';}
// Public name/code references supplement missing legacy products. No pricing or benefits.
const legacyNames=[
 ['AH','國華人壽安家保本終身壽險','https://finfo.tw/products/AH-國華人壽安家保本終身壽險-1998-12-21','Finfo 商品名稱參考'],
 ['AG','國華人壽安家還本終身保險','https://finfo.tw/products/AG-國華人壽安家還本終身保險-1998-12-16','Finfo 商品名稱參考'],
 ['BE','國華人壽安家還本終身保險','https://www.i835.com.tw/product/prod_info.php?no=18497','保險e聊站 商品名稱參考'],
 ['H8','國華人壽安家增額保本終身壽險','https://www.i835.com.tw/product/prod_info.php?no=18494','保險e聊站 商品名稱參考']
].map(([code,name,detailUrl,source])=>({id:'legacy-guohua-'+code,nameReference:true,company:'國華人壽',name,code,detailUrl,source,rows:[],references:[],document:'',saleDate:'',notes:'公開商品頁名稱參考，非已核實的投保版本；請對照原保單名稱、代號與條款，不自動填入保費、保額或理賠金額。查詢日期：2026-12-26。'}));
function index(data){
 const refs=new Map();for(const r of Object.values(data.references||{})){if(!refs.has(r.registryId))refs.set(r.registryId,[]);refs.get(r.registryId).push(r);}
 const source=data.products.map(a=>Object.fromEntries(data.fields.map((k,i)=>[k,a[i]])));
 const extra=data.companies ? legacyNames.filter(p=>!source.some(x=>x.company===p.company&&x.name===p.name&&x.code===p.code)) : [];
 return source.concat(extra).map(a=>{const p=a,registry=registryId(p.detailUrl);return {...p,registryId:registry,references:refs.get(registry)||[],_registry:norm(registry),_name:norm(p.name),_company:insurer(p.company),_code:norm(p.code)};});
}
function companyMatches(name,query){const c=insurer(query),n=insurer(name);return !c||n===c||(c.length>=2&&n.startsWith(c));}
function companies(data,query=''){const q=norm(query);return [...new Set(data.products.map(p=>p[data.fields.indexOf('company')]))].filter(n=>!q||norm(n).includes(q)||companyMatches(n,query)).sort((a,b)=>a.localeCompare(b));}
function search(data,{query='',company='',limit=12,offset=0,browse=false}={}){
 const q=norm(query),c=insurer(company);if(!q&&!browse)return [];if(!q&&!c)return [];
 let items=indexes.get(data);if(!items){items=index(data);indexes.set(data,items);}const g=grams(q);
 const matches=items.filter(p=>companyMatches(p.company,company)).map(p=>{
 let score=0,reason='';
 if(!q&&browse){score=1;reason='公司商品清單';}
 else if(p._registry&&p._registry===q){score=100;reason='保發中心登錄編號相符（非保單險種代號）';}
 else if(p._code&&p._code===q){score=100;reason='代號相符';}
 else if(q.length>=2&&p._code.startsWith(q)){score=95;reason='代號前綴相符';}
 else if(p._name===q){score=100;reason='名稱相符';}
 else if(p._name.includes(q)){score=90;reason='名稱包含搜尋文字';}
 else if(q.includes(p._name)&&p._name.length>=6){score=85;reason='原文包含商品名稱';}
 else if(q.length>=5){const pg=grams(p._name);let overlap=0;for(const x of g)if(pg.has(x))overlap++;const ratio=2*overlap/(g.size+pg.size);if(ratio>=.55){score=Math.round(ratio*75);reason='近似名稱，需核對';}}
 return {...p,score,reason};
 }).filter(p=>p.score>0).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 const start=Math.max(0,Math.floor(Number(offset)||0)),size=Math.max(1,Math.min(100,Number(limit)||12));
 const page=matches.slice(start,start+size);page.total=matches.length;return page;
}
function loadScript(src){return new Promise((resolve,reject)=>{const s=root.document.createElement('script');s.src=src;const timeout=setTimeout(()=>{s.remove();reject(new Error('商品目錄載入逾時，請重試。'));},30000);s.onload=()=>{clearTimeout(timeout);resolve();};s.onerror=()=>{clearTimeout(timeout);s.remove();reject(new Error('商品目錄無法載入，請檢查檔案或網路後重試。'));};root.document.head.appendChild(s);});}
function assemble(manifest,shards,references=root.PolicyProductCatalogReferences||{}){
 if(!manifest||!Array.isArray(manifest.shards)||!Array.isArray(shards)||shards.length!==manifest.shards.length)throw new Error('商品目錄格式不正確。');
 const products=shards.flat();
 if(products.length!==manifest.count||manifest.shards.some((sh,i)=>!Array.isArray(shards[i])||shards[i].length!==sh.count))throw new Error('商品目錄不完整，未以部分目錄配對。');
 if(manifest.referenceShards?.length&&Object.keys(references).length!==manifest.referenceShards.reduce((n,s)=>n+s.count,0))throw new Error('商品來源索引不完整，請重新載入。');
 return {...manifest,products,references};
}
function load(){
 if(root.PolicyProductCatalogData)return Promise.resolve(root.PolicyProductCatalogData);
 if(root.PolicyProductCatalogManifest&&Array.isArray(root.PolicyProductCatalogShards)&&root.PolicyProductCatalogShards.length===root.PolicyProductCatalogManifest.shards.length){try{root.PolicyProductCatalogData=assemble(root.PolicyProductCatalogManifest,root.PolicyProductCatalogShards);return Promise.resolve(root.PolicyProductCatalogData);}catch(e){/* fall through to script loading */}}
 if(pending)return pending;
 pending=(async()=>{
  if(!root.PolicyProductCatalogManifest)await loadScript('product-catalog-manifest.js');
  const manifest=root.PolicyProductCatalogManifest;
  if(!manifest||!Array.isArray(manifest.shards))throw new Error('商品目錄格式不正確。');
  root.PolicyProductCatalogShards=[];
  for(const shard of manifest.shards)await loadScript(shard.file);
  root.PolicyProductCatalogReferences={};
  for(let i=0;i<(manifest.referenceShards||[]).length;i+=6)await Promise.all(manifest.referenceShards.slice(i,i+6).map(s=>loadScript(s.file)));
  root.PolicyProductCatalogData=assemble(manifest,root.PolicyProductCatalogShards);
  return root.PolicyProductCatalogData;
 })().catch(err=>{pending=null;root.PolicyProductCatalogData=undefined;root.PolicyProductCatalogShards=[];throw err;});
 return pending;
}
return {norm,insurer,companyMatches,companies,search,load,assemble,registryId};
});
