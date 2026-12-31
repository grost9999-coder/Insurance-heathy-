const {test}=require('node:test');const assert=require('node:assert/strict');const OCR=require('../www/policy-ocr');
test('Chinese counts retain quantity units and reject arbitrary codes',()=>{
 assert.deepEqual(OCR.amountCell('二單位'),{kind:'units',value:2,unit:'單位',monetary:false});
 assert.deepEqual(OCR.amountCell('計劃拾伍'),{kind:'plan',value:15,unit:'計劃',monetary:false});
 assert.equal(OCR.amountCell('SN單位'),null);assert.equal(OCR.amount('二單位'),null);
 assert.equal(OCR.amountCell('100萬元').value,1000000);
});
test('application title retains only filled candidate rows and cannot establish coverage',()=>{
 const d=OCR.parse('國華人壽\n人壽保險要保書\n收據號碼 1234567\n契約始期 89/06/21\n保險項目 保額 保費\n主約 國華人壽測試終身壽險 100萬元 4700\n國華人壽測試防癌保險附約 二單位 818\n國華人壽測試重大疾病保險附約\n疾病住院日額 1000');
 assert.equal(d.type,'application');assert.equal(d.no,'');assert.equal(d.start,'');assert.deepEqual(d.cov,{});
 assert.equal(d.riders.length,2);assert.equal(d.riders[1].amountMeta.value,2);assert.match(d.warnings.join(''),/申請內容/);
 assert.equal(OCR.parse('保險單\n本保險單與要保書均為契約構成部分').type,'policy');
});
const {cover,endorsement}=require('./fixtures.cjs');
test('table header prevents a quantity or payment term from becoming premium',()=>{
 const d=OCR.parse('保單號碼 N123456789\n保險項目 份數 保額 保費 繳費年限\n測試意外傷害保險附約 1 1,500,000 2,000 20\n合計保費 2,000');
 assert.equal(d.riders[0].amt,'1,500,000');assert.equal(d.riders[0].prem,2000);assert.equal(d.riders[0].term,'20年');assert.match(d.riders[0].sourceRow,/1,500,000/);
 const b=OCR.parse('保險項目 繳費年期 保額 保費\n測試終身醫療保險 20 30萬元 7,290');
 assert.equal(b.riders[0].amt,'30萬元');assert.equal(b.riders[0].prem,7290);assert.equal(b.riders[0].term,'20年');
});
test('policy report columns retain name and date positions instead of extracting arbitrary numbers',()=>{
 const d=OCR.parse('險種代碼及名稱 繳費年期 保額 被保險人 生效日 保費 投保年齡\n測試重大疾病保險 20 30萬元 測試甲 113/06/24 7,290 25');
 assert.equal(d.riders[0].prem,7290);assert.equal(d.riders[0].amt,'30萬元');assert.equal(d.riders[0].term,'20年');
});
test('ambiguous extra cells and malformed comma groups remain unassigned',()=>{
 const d=OCR.parse('測試意外傷害保險附約 1 1,500,000 2,000 20\n合計保費 2,000');
 assert.equal(d.riders[0].prem,null);assert.equal(d.riders[0].amt,'');assert.match(d.warnings.join(''),/欄位順序/);
 assert.equal(OCR.amount('1,50,000'),null);assert.equal(OCR.amount('1，500，000'),1500000);
 const bad=OCR.parse('測試傷害保險附約 1 1,500,000\n合計保費 17,933');assert.equal(bad.riders[0].prem,null);assert.match(bad.warnings.join(''),/高於文件合計/);
});
test('wrapped headers and separately printed name labels remain readable',()=>{
 const d=OCR.parse('保單號碼\nN123456789\n被保險人姓名:測試甲\n要保人 姓名:測試乙\n保險項目\n繳費年期\n保額\n保費\n測試醫療保險 20 30 萬元 7,290');
 assert.equal(d.no,'N123456789');assert.equal(d.insured,'測試甲');assert.equal(d.holder,'測試乙');assert.equal(d.riders[0].prem,7290);assert.equal(d.riders[0].amt,'30萬元');
});
test('spaced Traditional Chinese, cover table, main/riders, dates and plan',()=>{const d=OCR.parse(cover);assert.equal(d.no,'N123456789');assert.equal(d.insurer,'南山人壽');assert.equal(d.riders.length,4);assert.deepEqual(d.riders.map(r=>r.prem),[8000,7000,3000,5000]);assert.equal(d.prem,23000);assert.equal(d.start,'104/12/01');assert.equal(d.riders[3].amt,'計劃 15');assert.equal(d.riders[3].term,'24年');assert.equal(d.riders.filter(r=>r.main).length,1);assert.deepEqual(d.cov,{});});
test('endorsement attaches without modifying contract or benefits',()=>{const p={...OCR.parse(cover),id:'p',cov:{medExp:[100000]}};const d=OCR.parse(endorsement);assert.equal(d.type,'endorsement');assert.equal(d.no,'N123456789');assert.equal(d.endorsementDate,'108/10/14');const m=OCR.merge(p,d);assert.equal(m.start,p.start);assert.deepEqual(m.riders,p.riders);assert.deepEqual(m.cov,p.cov);assert.match(m.notes[0],/職業/);assert.equal(OCR.merge(m,d).notes.length,m.notes.length);});
test('duplicate reimport preserves manual corrections',()=>{const p=OCR.parse(cover);p.riders[0].prem=9000;p.cov={medExp:[12345]};const m=OCR.merge(p,OCR.parse(cover));assert.equal(m.riders.length,4);assert.equal(m.riders[0].prem,9000);assert.deepEqual(m.cov,p.cov);});
test('unrelated numbers and titles do not become products or benefit amounts',()=>{const p=OCR.parse('南山人壽保險股份有限公司\n本附約續保時，保費按年齡計算\n聯絡電話 0800-000-000\n手術醫療終身保險 600 7,758 20');assert.equal(p.no,'');assert.deepEqual(p.cov,{});assert.equal(p.riders.length,1);assert.equal(p.riders[0].amt,'600');});
test('separate documents retain their identity',()=>{assert.equal(OCR.pages('【圖片 1：a】\n'+cover+'\n【圖片 2：b】\n'+endorsement).length,2);assert.equal(OCR.key(' n123-456789 '),OCR.key('N123456789'));});
test('unknown values stay null and premiums reconcile',()=>{const p=OCR.parse('保單號碼 N123456789\n商品名稱 測試住院醫療保險');assert.equal(p.prem,null);assert.equal(p.riders[0].prem,null);assert.equal(OCR.amount('1.5萬'),15000);const bad=OCR.parse(cover.replace('23,000','24,000'));assert.match(bad.warnings.join(''),/不一致/);});

test('OCR candidate selection rewards usable policy fields over unrelated text',()=>{assert.ok(OCR.quality(cover)>OCR.quality('南山人壽\n本保單請詳閱契約條款'));assert.ok(OCR.quality(endorsement)>OCR.quality('客戶服務電話'));});
test('wrapped numeric table cells stay with their product',()=>{const d=OCR.parse('保單號碼 N123456789\n南山人壽手術醫療終身保險\n600\n7,758\n20\n南山人壽住院醫療保險附約\n計劃 15\n5,826\n24');assert.equal(d.riders.length,2);assert.equal(d.riders[0].prem,7758);assert.equal(d.riders[1].prem,5826);assert.equal(d.riders[1].term,'24年');});
test('hospitalization causes are distinct and legacy cancer treatment is not reassigned',()=>{const d=OCR.parse('疾病住院日額:1000\n意外住院日額:2000\n癌症住院日額:3000\n癌症化學治療:4000');assert.deepEqual(d.cov.hospDaily,[1000]);assert.deepEqual(d.cov.accHosp,[2000]);assert.deepEqual(d.cov.cancerHosp,[3000]);assert.deepEqual(d.cov.cancerChemo,[4000]);assert.equal(d.cov.cancerTx,undefined);});
test('explicit benefit amounts retain ranges and separate critical illness from major disease',()=>{const p=require('../www/policy-ocr.js');const t='疾病住院日額 1,000\n意外住院日額 2,000\n癌症住院日額 3,000\n住院醫療雜費限額 50,000～200,000\n重大傷病一次金 50萬元\n重大疾病一次金 30萬元';const d=p.parse(t);assert.deepEqual(d.cov.medExp,[50000,200000]);assert.deepEqual(d.cov.criticalIllness,[500000]);assert.deepEqual(d.cov.major,[300000]);assert.deepEqual(d.cov.cancerHosp,[3000]);assert.deepEqual(p.benefits('住院日額 1000 2000'),{});assert.deepEqual(p.benefits('疾病住院日額 1000\n疾病住院日額 2000\n疾病住院日額 1000'),{});});

test('vertically separated report cells keep the printed six-column order',()=>{const d=OCR.parse('險種代碼及名稱 繳費年期 保額 被保險人 生效日 保費 投保年齡\n測試重大疾病保險\n20\n30萬元\n測試甲\n113/06/24\n7,290\n25');assert.equal(d.riders[0].prem,7290);assert.equal(d.riders[0].amt,'30萬元');assert.equal(d.riders[0].term,'20年');});

test('hundreds, plans, shares and units remain distinct without inventing claim amounts',()=>{
 const d=OCR.parse('保險項目 繳費年期 保額 保費\nDHI 南山人壽意外傷害醫療日額給付附加條款 1 20百元 95\nHS 南山人壽住院醫療保險附約 55 20計劃 447\n20PCHI 南山人壽全心守護醫療終身保險 20 1單位 2,380\n1HSDD 南山人壽自負額住院醫療健康保險附約 50 1份 69');
 assert.equal(d.riders.length,4);assert.deepEqual(d.riders.map(r=>r.prem),[95,447,2380,69]);assert.deepEqual(d.riders.map(r=>r.code),['DHI','HS','20PCHI','1HSDD']);
 assert.deepEqual(d.riders.map(r=>r.amountMeta.kind),['money','plan','units','shares']);assert.equal(d.riders[0].amountMeta.value,2000);assert.equal(d.riders[1].amountMeta.monetary,false);assert.deepEqual(d.cov,{});
 assert.equal(OCR.amount('0.216萬元'),2160);assert.equal(OCR.amount('20百元'),2000);assert.equal(OCR.amount('20計劃'),null);assert.equal(OCR.amount('1單位'),null);
});
test('benefit payment clauses and parenthesized product versions are not discarded',()=>{
 const d=OCR.parse('AMN 南山人壽新傷害醫療保險金附加條款 3萬元 71 1\n南山人壽測試終身壽險（定期給付型） 0.216萬元 0 6');
 assert.equal(d.riders.length,2);assert.equal(d.riders[0].code,'AMN');assert.equal(d.riders[0].prem,71);assert.match(d.riders[1].name,/定期給付型/);assert.equal(d.riders[1].prem,0);
});
test('one photograph with separate policy blocks becomes separate documents',()=>{
 const raw='南山人壽\n保單號碼 N123456789\n被保險人 測試甲\n測試醫療保險 1000 200 20\n合計保費 200\n保單號碼 N987654321\n被保險人 測試乙\n測試傷害保險附約 1000000 300 1\n合計保費 300';
 const docs=OCR.pages(raw);assert.equal(docs.length,2);assert.deepEqual(docs.map(d=>d.no),['N123456789','N987654321']);assert.deepEqual(docs.map(d=>d.prem),[200,300]);assert.deepEqual(docs.map(d=>d.insured),['測試甲','測試乙']);
 const company=OCR.pages('南山人壽 N123456789（幣別：新台幣）\n測試醫療保險 1000 200\n南山人壽 N987654321（幣別：新台幣）\n測試傷害保險附約 1000000 300');assert.equal(company.length,2);
});
test('identity conflicts cannot transfer notes, riders or amounts into an existing policy',()=>{
 const a={no:'N123456789',insurer:'南山人壽',insured:'測試甲',notes:['original'],riders:[],cov:{}};
 const b={...a,insured:'測試乙',notes:['private'],riders:[{name:'other'}],cov:{death:[1000000]}};
 assert.equal(OCR.identityCompatible(a,b),false);const merged=OCR.merge(a,b);assert.deepEqual(merged.riders,[]);assert.deepEqual(merged.cov,{});assert.deepEqual(merged.notes,['original']);assert.match(merged.warnings.join(''),/停止/);
});
test('calendar validation handles ROC leap years and rejects impossible dates',()=>{
 assert.equal(OCR.validDate('113/02/29'),true);assert.equal(OCR.validDate('112/02/29'),false);assert.equal(OCR.validDate('115/13/01'),false);assert.equal(OCR.validDate('115/04/31'),false);assert.equal(OCR.validDate('115/12/17'),true);
});

test('unread payment frequency stays unknown and Chinese twelve-month labels identify annual frequency',()=>{
 assert.equal(OCR.parse('測試醫療保險 1000 200').freq,'');assert.match(OCR.parse('測試醫療保險 1000 200').warnings.join(''),/未讀到繳別/);
 assert.equal(OCR.parse(cover).freq,'年繳');assert.equal(OCR.parse('每陸個月\n測試醫療保險 1000 200').freq,'半年繳');assert.equal(OCR.parse('月繳\n測試醫療保險 1000 200').freq,'月繳');
});
test('old insurer and unknown main contract do not force the first printed rider to main',()=>{
 const d=OCR.parse('國華人壽保險股份有限公司\n國華人壽住院醫療保險附約 1000 2000 20');
 assert.equal(d.insurer,'國華人壽');assert.equal(d.riders.length,1);assert.equal(d.riders[0].main,0);assert.equal(d.name,'');assert.match(d.warnings.join(''),/未確認主約/);
});
test('unchecked options and concatenated rider lists cannot become a single policy product',()=>{
 const d=OCR.parse('國華人壽\n☐ 測試重大疾病保險附約\n成長終身壽險附約得意儲蓄保險附約養老保險附約');
 assert.equal(d.riders.length,0);assert.match(d.warnings.join(''),/未勾選/);assert.match(d.warnings.join(''),/串接/);
});

test('insurer header and dividend boilerplate are not mistaken for a rider',()=>{
 const raw='保險公司：南山人壽保險股份有限公司\n險種名稱\n南山人壽保險\n為不分紅保險契約，不參加紅利分配，並無紅利給付。\n股份有限公司';
 const d=OCR.parse(raw);
 assert.equal(d.insurer,'南山人壽');assert.equal(d.riders.length,0);assert.equal(d.name,'');
 const product=OCR.parse('保險公司：南山人壽\n商品名稱：南山人壽終身醫療保險');
 assert.equal(product.riders.length,1);assert.equal(product.riders[0].name,'南山人壽終身醫療保險');
});
test('severely corrupted Chinese OCR cannot manufacture policy identity, amounts or riders from scattered cues',()=>{
 const noise=Array.from({length:24},(_,i)=>'guwnamERe) TM & % | __ ~ o|Heww 說人讓 '+i).join('\n')+'\n養老保險附約 年期 萬元 元\n國華人壽 保單號碼 A123456789';
 const q=OCR.assessText(noise);assert.equal(q.usable,false);const d=OCR.parse(noise);assert.equal(d.insurer,'');assert.equal(d.no,'');assert.deepEqual(d.riders,[]);assert.deepEqual(d.cov,{});assert.match(d.warnings[0],/辨識失敗/);assert.equal(OCR.quality(noise),-1000);
});
test('readable Chinese tables with English codes and numeric columns are not mistaken for garbage',()=>{
 const text='南山人壽\n保單號碼 N123456789\n險種名稱 保額 保費\n'+Array.from({length:20},()=> '住院醫療保險附約 HS 15 5000').join('\n');assert.equal(OCR.assessText(text).usable,true);
});

test('short fragmented OCR with no policy anchors is rejected rather than treated as usable text',()=>{
 const text='一 ,、 « O W 3 家人\nW NMA 上 -—\n和和人 大 休 me “ 5 WS (we y w 5\nLA\nss\ni.11 G %\n|-\n-\n| 5\n|對\n|\n2\n=\nP\nmEh 只出的\n| awEmann\nbeeaaaeeee字一一一';
 assert.equal(OCR.assessText(text).usable,false);const d=OCR.parse(text);assert.equal(d.recognition.usable,false);assert.equal(d.riders.length,0);assert.deepEqual(d.cov,{});
 for(const valid of ['國華人壽\n安家保本終身壽險\n保額100萬元', 'WHI\nNHR\nAH\n100\n200', 'Policy\nInsurance\nInsured A\nPremium 100\nCoverage 5000\nRider AH\nUSD 100\nBenefit 5000'])assert.equal(OCR.assessText(valid).usable,true);
});

test('identity extraction never accepts age or other field headings as an insured name',()=>{
 for(const label of ['年齡','姓名','性別','出生日期','職業','關係']){const d=OCR.parse('南山人壽\n被保險人 '+label+'\n要保人 測試甲\n保單號碼 N123456789');assert.equal(d.insured,'',label);assert.equal(d.holder,'測試甲');}
 assert.equal(OCR.parse('被保險人 測試甲 年齡 45\n要保人 測試乙').insured,'測試甲');
 assert.equal(OCR.parse('被保險人\n測試甲\n要保人 測試乙').insured,'測試甲');
 assert.equal(OCR.key(' 測 試甲\u200b '),OCR.key('測試甲'));
});
