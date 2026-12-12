/* Conservative local terms extraction. Source/version confirmation precedes any benefit application. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PolicyTerms=api;})(globalThis,function(){
'use strict';
const topics=[['exclusions','除外／不給付',/除外責任|不負.*給付|不予給付|不保事項/],['waiting','等待期與生效',/等待期|等待期間|生效|責任開始/],['definitions','定義與條件',/定義|所稱|係指|住院.*醫師|手術.*支付標準/],['benefits','給付項目',/給付|保險金/],['limits','額度與限制',/限額|最高|上限|自負額|百分之|倍|計[劃畫]/],['documents','申請文件',/申請.*文件|診斷證明|收據|醫療費用明細/]];
function analyze(text,{fields=[],plan='',benefitsParser}={}){
 text=String(text||'').normalize('NFKC').replace(/\r/g,'');if(text.length<20)throw Error('條款文字不足，請匯入完整條款或清晰 PDF。');if(text.length>300000)throw Error('條款過長，請分份整理（每份最多 30 萬字）。');
 const clauses=[];let page=1,article='未標條號',document='',block=[];
 function flush(){const content=block.join('\n').trim();if(content){for(const [topic,label,re]of topics)if(re.test(content))clauses.push({topic,label,page,article,document,text:content.slice(0,1800),truncated:content.length>1800});}block=[];}
 for(const line of text.split('\n')){const doc=line.match(/^【文件[:：](.*?)】/);if(doc){flush();document=doc[1];page=1;article='未標條號';continue;}const p=line.match(/^【第\s*(\d+)\s*頁】/);if(p){flush();page=+p[1];continue;}const a=line.match(/^\s*(第[一二三四五六七八九十百\d]+條)[\s:：]*(.*)/);if(a){flush();article=a[1]+(a[2]?' '+a[2].slice(0,40):'');}block.push(line);if(block.join('\n').length>6000)flush();}flush();
 const labels=[...new Set([...text.matchAll(/計[劃畫]\s*([A-Z]?\d+|[ABC甲乙丙])/gi)].map(m=>m[1]))];
 let scope=text,planMatched=!plan&&!labels.length;const selected=String(plan||'').replace(/計[劃畫]\s*/,'').trim();
 if(selected&&labels.length){const parts=text.split(/(?=計[劃畫]\s*(?:[A-Z]?\d+|[ABC甲乙丙]))/i);scope=parts.filter(part=>{const m=part.match(/^計[劃畫]\s*([A-Z]?\d+|[ABC甲乙丙])/i);return m&&m[1].toUpperCase()===selected.toUpperCase();}).join('\n');planMatched=!!scope;}
 else if(selected&&!labels.length){scope='';planMatched=false;}
 let amounts=benefitsParser&&planMatched?benefitsParser(scope,fields):{};
 const tableEvidence=[],tableConflicts=new Set();
 // Only an explicit plan-number formula is evaluated, after the plan is supplied.
 if(/^\d+(?:\.\d+)?$/.test(selected)&&Number(selected)>0){
 const formulaKeys=[['medCombined',/雜費及(?:外科)?手術|雜費與手術|醫療及手術共用/],['roomDiff',/每日.*病房.*費用|住院病房費用|病房費差額/],['hospDaily',/住院日額/],['medExp',/醫院各項雜費|住院醫療雜費/],['hospSurgExpense',/住院手術費用/],['outSurgExpense',/門診手術費用/]];
 for(const row of text.split('\n')){if(/加護|燒燙傷|重大|非健保|未以健保|提高|第.+天/.test(row))continue;const key=formulaKeys.find(([,re])=>re.test(row))?.[0],formula=row.match(/計[劃畫](?:數|別)?\s*(?:[×xX*]|乘以)\s*(\d[\d,]*(?:\.\d+)?)/);if(!key||!formula)continue;const value=Number(selected)*Number(formula[1].replace(/,/g,''));if(Number.isFinite(value)&&value>=0){if(amounts[key]&&amounts[key][0]!==value){delete amounts[key];tableConflicts.add(key);}else if(!tableConflicts.has(key)){amounts[key]=[value];tableEvidence.push({key,plan:selected,row,formula:'計劃數 × '+formula[1]});planMatched=true;}}}
 }

 if(selected){const rows=text.split('\n').map(s=>s.trim()).filter(Boolean);
 const rowKeys=[['medCombined',/醫療.*手術.*(?:共用|限額)|雜費及手術|雜費與手術/],['roomDiff',/每日.*病房.*費用|住院病房費用|病房費差額/],['hospDaily',/住院日額|住院日額保險金/],['medExp',/住院醫療雜費|醫院各項雜費|醫療雜費/],['hospSurgExpense',/住院手術費用/],['outSurgExpense',/門診手術費用/]];
 for(let i=0;i<rows.length;i++){const header=[...rows[i].matchAll(/計[劃畫]\s*([A-Z]?\d+|[ABC甲乙丙])/gi)].map(m=>m[1].toUpperCase());if(header.length<2||new Set(header).size!==header.length)continue;const column=header.indexOf(selected.toUpperCase());if(column<0)continue;
 for(let j=i+1;j<Math.min(rows.length,i+35);j++){const row=rows[j];if(/計[劃畫]/.test(row)||/^第.+條/.test(row))break;const pair=rowKeys.find(([,re])=>re.test(row));if(!pair||/百分之|[%％]|倍|乘以|加護|燒燙傷|重大|超過|未滿|以上|以下|特定|提高|另給付|非健保|未以健保/.test(row))continue;const values=[...row.matchAll(/\d[\d,]*(?:\.\d+)?(?:萬|千)?/g)].map(m=>{const v=m[0].replace(/,/g,'');return parseFloat(v)*(v.endsWith('萬')?10000:v.endsWith('千')?1000:1);});if(values.length!==header.length)continue;const key=pair[0];if(tableConflicts.has(key))continue;if(amounts[key]&&amounts[key][0]!==values[column]){delete amounts[key];tableConflicts.add(key);continue;}amounts[key]=[values[column]];tableEvidence.push({key:pair[0],plan:selected,row,header:rows[i]});planMatched=true;}
 }
 }

 return {referenceOnly:/商品差異說明|商品簡介|常見問題|問答集/.test(text),clauses:clauses.slice(0,180),amounts,tableEvidence,plans:labels,plan:selected,planMatched,formulaCount:(text.match(/百分之|保險金額.{0,8}倍|給付倍數|乘以/g)||[]).length,warnings:[...(selected&&!planMatched?['找不到可單獨對應此計劃的文字，未自動換算金額。']:[]),...(labels.length>1?['文件包含多種計劃，橫列表格或跨欄金額需要人工對照。']:[]),'條款摘錄不是核賠結論；百分比、倍數與條件式額度不直接視為固定給付。']};
}
function canConfirm(draft){return !!(draft&&draft.sourceType!=='listing'&&draft.source&&draft.product&&draft.version&&draft.confirmed&&draft.analysis?.clauses?.length&&!draft.analysis.referenceOnly);}
function apply(policy,draft,selectedKeys=[]){if(!canConfirm(draft))throw Error('請核對來源、商品、文號／版本、計劃，並勾選適用版本確認。');const next=JSON.parse(JSON.stringify(policy));const applied=[];next.cov=next.cov||{};for(const key of selectedKeys){const values=draft.analysis.amounts[key];if(values&&next.cov[key]===undefined){next.cov[key]=values;next.covEvidence=next.covEvidence||{};next.covEvidence[key]={reviewId:draft.id,complete:draft.coverageComplete===true,scope:'條款所屬險種；保單其他給付須另行核對'};applied.push(key);}}
 const review={id:draft.id,source:draft.source,product:draft.product,version:draft.version,plan:draft.analysis.plan,confirmed:true,confirmedAt:Date.now(),clauses:draft.analysis.clauses,warnings:draft.analysis.warnings,benefitKeys:applied};next.termReviews=[...(next.termReviews||[]).filter(r=>r.id!==review.id),review];return {policy:next,applied};}
return {analyze,canConfirm,apply};
});
