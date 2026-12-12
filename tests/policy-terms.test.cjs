const {test}=require('node:test'),assert=require('node:assert/strict'),terms=require('../www/policy-terms.js'),ocr=require('../www/policy-ocr.js');
const text=`【第 1 頁】
測試人壽住院醫療附約 TEST
第1條 定義
住院係指經醫師診斷必須入住醫院並辦理住院手續。
第2條 等待期間
本附約等待期間為三十日。
第3條 給付限額
計劃 10 計劃 15 計劃 20
住院日額 1,000 1,500 2,000
每日病房費用限額 1,000 1,500 2,000
醫院各項雜費及手術費共用限額 50,000 100,000 150,000
【第 2 頁】
第4條 除外責任
對於本條所列情形不負給付責任。
第5條 申請文件
須檢附診斷證明及收據。`;
test('plan table aligns the exact selected column, keeps shared limits distinct and retains article/page citations',()=>{const r=terms.analyze(text,{plan:'15',benefitsParser:ocr.benefits});assert.deepEqual(r.amounts.hospDaily,[1500]);assert.deepEqual(r.amounts.roomDiff,[1500]);assert.deepEqual(r.amounts.medCombined,[100000]);assert.equal(r.amounts.medExp,undefined);assert.ok(r.clauses.some(c=>c.topic==='waiting'&&c.page===1));assert.ok(r.clauses.some(c=>c.topic==='exclusions'&&c.page===2&&c.article.includes('第4條')));assert.ok(r.tableEvidence.length===3);const missing=terms.analyze(text,{plan:'99',benefitsParser:ocr.benefits});assert.deepEqual(missing.amounts,{});assert.equal(missing.planMatched,false);assert.deepEqual(terms.analyze(text,{benefitsParser:ocr.benefits}).amounts,{});});
test('formulas and ambiguous tables are not fixed benefit amounts',()=>{const r=terms.analyze(text.replace('住院日額 1,000 1,500 2,000','住院日額 100% 150% 200%'),{plan:'15',benefitsParser:ocr.benefits});assert.equal(r.amounts.hospDaily,undefined);assert.ok(r.warnings.length);});
test('application needs source/product/version confirmation and never overwrites an existing amount',()=>{const policy={id:'test',cov:{hospDaily:[777]},riders:[]},analysis=terms.analyze(text,{plan:'15',benefitsParser:ocr.benefits}),draft={id:'t',source:'測試條款.pdf',product:'測試醫療附約',version:'測試第1版',analysis,confirmed:false};assert.throws(()=>terms.apply(policy,draft,['roomDiff']));const {policy:next,applied}=terms.apply(policy,{...draft,confirmed:true},['roomDiff','hospDaily']);assert.deepEqual(applied,['roomDiff']);assert.deepEqual(next.cov.hospDaily,[777]);assert.deepEqual(next.cov.roomDiff,[1500]);assert.equal(policy.cov.roomDiff,undefined);assert.equal(next.termReviews[0].plan,'15');assert.throws(()=>terms.apply(policy,{...draft,sourceType:'listing',confirmed:true},[]));});
module.exports={text};
test('reference documents cannot become confirmed contracts even if manually relabelled',()=>{const analysis=terms.analyze('商品差異說明\n第1條 給付\n住院日額 1000',{benefitsParser:ocr.benefits});assert.equal(analysis.referenceOnly,true);assert.equal(terms.canConfirm({source:'參考.pdf',product:'測試',version:'v1',confirmed:true,analysis}),false);});
test('conditional elevated limits never replace ordinary plan limits and conflicting rows stay unknown',()=>{const source='第1條 給付\n計劃 10 計劃 15 計劃 20\n住院日額 1000 1500 2000\n加護病房住院日額 2000 3000 4000';assert.deepEqual(terms.analyze(source,{plan:'15',benefitsParser:ocr.benefits}).amounts.hospDaily,[1500]);const conflict=source+'\n住院日額 1200 1700 2200';assert.equal(terms.analyze(conflict,{plan:'15',benefitsParser:ocr.benefits}).amounts.hospDaily,undefined);});
test('explicit plan-number formulas are auditable and shared limits never become separate medical amounts',()=>{const analysis=terms.analyze('第1條 給付\n每日病房費用限額 計劃數 × 100\n醫院各項雜費及外科手術費限額 計劃數 × 5,000',{plan:'15',benefitsParser:ocr.benefits});assert.deepEqual(analysis.amounts.roomDiff,[1500]);assert.deepEqual(analysis.amounts.medCombined,[75000]);assert.equal(analysis.amounts.medExp,undefined);assert.ok(analysis.tableEvidence.some(e=>e.formula));const noPlan=terms.analyze('第1條 給付\n每日病房費用限額 計劃數 × 100',{benefitsParser:ocr.benefits});assert.equal(noPlan.amounts.roomDiff,undefined);});
