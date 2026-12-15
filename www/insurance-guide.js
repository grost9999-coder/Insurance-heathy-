(function(root){
 'use strict';
 const sources=[
  {title:'金管會：人身保險商品問答集（基礎觀念）',url:'https://www.fsc.gov.tw/websitedowndoc?file=chib%2F202208041559480.pdf'},
  {title:'金管會：人身保險商品審查應注意事項',url:'https://law.fsc.gov.tw/LawContent.aspx?id=FL040352'},
  {title:'金管會：投資型保險投資管理辦法',url:'https://law.fsc.gov.tw/LawContent.aspx?id=FL006834'},
  {title:'金融消費評議中心：爭議處理入口',url:'https://www.foi.org.tw/'}
 ];
 // Educational examples, never policy benefits or a product recommendation.
 const products=[
  ['life','壽險','家人生活、房貸與身故後的經濟責任。','符合身故等約定事故時，依條款給付受益人。','定期保障一段期間；終身通常保障較長，仍須看契約效力。','身故符合承保條件，可申請約定身故金；解約拿回的金額不等於身故保額。','除外責任、受益人、保單借款、停效與保障期間。','家庭 房貸 身故 定期 終身'],
  ['daily','住院日額／手術險','住院期間的生活與照顧支出。','定額給付：按符合條款的天數、手術項目或倍數計算。','日額是每天給付的基準；手術保額可能還要乘上手術表比例。','假設約定日額 1,000 元且這次 5 天全部符合，示例為 5,000 元；不是你的實際理賠。','住院必要性、疾病或意外範圍、門診手術是否涵蓋、天數及次數上限。','醫療 疾病住院 意外住院 癌症住院 手術 骨折'],
  ['expense','實支實付醫療險','符合條款的住院、手術與醫療費用。','依符合約定的實際支出，在各項限額、比例與自負額等規則內給付。','限額是上限，不是一定可領的現金；自費項目不一定全部涵蓋。','醫材花 6 萬元，不代表一定賠 6 萬元；須先看是否承保、雜費限額與其他約定。','收據要求、非健保就醫比例、自負額、門診手術、年度與共用限額及多張保單的適用機制。','住院 雜費 醫材 病房 收據 醫療'],
  ['accident','意外險','意外事故造成的身故、失能或醫療支出。','可能包含定額身故／失能、骨折給付、住院日額或實支醫療，各項分開看。','通常要符合非由疾病引起的外來突發事故等契約定義。','跌倒骨折可能符合傷害保障；肺炎住院不能只因有住院就套用意外保障。','事故原因、職業分類、除外活動、骨折未住院是否有給付。','跌倒 骨折 意外住院 意外未住院 失能'],
  ['cancer','癌症險','癌症確診與治療時的資金需求。','有一次金，也有按住院、手術、放療或化療等療程給付的設計。','一次金與療程型是不同保障；有其中一種不代表兩種都有。','符合癌症定義可依約申請；原位癌、輕度或重度癌症可能金額不同。','等待期間、癌症分級、標靶／免疫治療是否符合約定、給付次數與上限。','癌症住院 化療 標靶 免疫 原位癌'],
  ['critical','重大疾病險','符合契約列舉重大疾病時的一筆資金。','依約定疾病定義、嚴重程度及給付比例申請，常見為一次金。','不是所有嚴重疾病都在承保清單內。','診斷疾病名稱相同，仍可能因未達條款要求程度而不符合該項給付。','疾病項目、診斷標準、程度、等待期間及是否扣抵其他給付。','中風 心肌梗塞 癌症 一次金'],
  ['illness','重大傷病險','符合約定重大傷病範圍時的資金。','依契約約定的認定方式及排除項目申請，常見為一次金。','與重大疾病險不同；通常參照健保重大傷病範圍，但不是全部照單全收。','取得重大傷病證明後仍要核對承保範圍；不能把所有證明都視為一定理賠。','證明或診斷要求、排除項目、等待期間及證明有效狀態。','健保 重大傷病證明 一次金'],
  ['care','長照險／失能險','長期照顧費與失去工作能力後的生活支出。','可有一次金或分期給付；長照看約定照顧狀態，失能看約定失能等級。','長照與失能認定不同，也不等於政府長照服務資格。','中風後需照顧，可核對日常生活能力或認知障礙條件；不是不能工作就一定給付。','免責期間、狀態持續多久、複查、失能等級與給付年限。','照顧 失智 中風 每月 失能 退休'],
  ['annuity','年金險','退休後按約定領取的生活資金。','依約定開始日、期間及方式領取年金，不是醫療理賠。','累積期與領取期不同，提前退出要看解約規則。','到約定年齡開始領取；能領多久與身故後如何處理，依保證期間等約定。','費用、解約損失、保證與非保證部分、通膨及外幣匯率風險。','退休 儲蓄 生活費'],
  ['saving','儲蓄取向壽險','在壽險契約中安排滿期、生存或資金累積需求。','依契約給付生存金、滿期金或身故金；各項不能直接當成同時可領。','「儲蓄險」是常用稱呼，不是銀行定存。','提前解約可能領回少於已繳保費；宣告利率不等於保單實際報酬率。','資金可動用時間、解約金、保證金額、非保證部分及外幣風險。','儲蓄 還本 滿期 利變 外幣'],
  ['investment','投資型保險','結合保障與投資帳戶的需求。','保險給付依契約；投資帳戶價值另受市場與費用影響。','投資可能虧損，不能把預期配息當保證報酬。','帳戶價值下跌仍可能收取相關費用，需留意是否影響契約持續有效。','保險成本、管理費、投資風險、解約費及帳戶不足的處理。','基金 投資 配息 退休'],
  ['travel','旅遊／旅平險','旅途中意外、突發疾病或行程損失等風險。','不同保障分別按定額、實支或約定損失給付；須有投保該項目。','旅平險與旅遊不便險內容不同。','班機延誤要符合約定時數與原因；海外突發疾病須看承保定義。','承保地區、期間、既有疾病、延誤原因及事故證明。','旅遊 出國 延誤 行李'],
  ['property','車險／住宅／責任險','財物損失或依法應負的賠償責任。','依投保項目、損失、責任比例與限額等約定處理。','自己的車損與對別人的責任，通常是不同保障。','第三人責任險處理對他人的責任，不代表自己的車損也在該項保障內。','承保事故、自負額、折舊、責任比例、除外責任與通知方式。','汽車 火災 住宅 地震 賠償']
 ].map(([id,title,purpose,payment,meaning,example,checks,keywords])=>({id,title,purpose,payment,meaning,example,checks,keywords,sourceIds:id==='investment'?[2]:[0,1]}));
 const exclusions={
 life:'若事故屬契約除外責任，或事故發生時契約已失效，可能無法依該契約申請。',
 daily:'若只做門診治療，而該項只承保住院，可能不符合該項給付。',
 expense:'若支出不屬承保項目，或已超過適用限額，該部分可能不給付。',
 accident:'若屬疾病造成的住院，而該項只保障意外，可能不符合給付。',
 cancer:'若尚未達該項約定的癌症分級，可能無法領取該分級金額。',
 critical:'若診斷未達條款要求的疾病程度，可能不符合該項給付。',
 illness:'若疾病屬契約排除項目，即使有相關證明，仍可能不符合該項給付。',
 care:'若未符合約定的長照狀態或失能等級，可能無法領取該項保險金。',
 annuity:'若尚未到約定開始領取的日期，通常不能直接要求領取該期年金。',
 saving:'若尚未達約定生存或滿期條件，不能直接把預期滿期金當成現在可領金額。',
 investment:'投資虧損通常由保戶承擔，不能因此要求保險公司補回本金；特定保證另依約定。',
 travel:'若延誤時數或原因不符合條款，可能無法申請該項不便險給付。',
 property:'若只有第三人責任保障，自己的車損可能不在該項承保範圍。'
 };
 const methods=[
 ['定額給付','符合條件後，按日額、倍數或約定金額計算；不直接按醫療收據金額給付。'],
 ['實支實付','先確認哪些費用在承保範圍，再看實際支出、限額、自負額與其他約定；多張限額不能直接相加當理賠額。'],
 ['一次金','符合約定診斷或事故後領取一筆；不是只要生病就能領，也不代表所有疾病都涵蓋。'],
 ['分期／按月給付','依期間或狀態持續給付，須核對每期資格、複查、保證期間與總上限。']
 ];
 const steps=[
 ['先處理就醫與安全','記下事故日期、原因、就醫及住院經過；保存診斷、收據與事故證明。'],
 ['確認有哪些保單可申請','查契約效力、保障期間、事故與給付定義。疾病住院、意外住院與癌症住院分別核對。'],
 ['向承保公司確認文件','依案件準備申請書、身分／受益人資料、診斷書、收據明細、事故或其他必要證明；正影本與電子送件要求依適用規定確認。'],
 ['送件並保留紀錄','記錄送件日期、案件編號與文件副本；補件時確認原因與項目，追蹤處理進度。'],
 ['核對結果與提出疑問','核對給付項目、計算與扣除原因；有疑義先向公司申訴，仍有爭議可洽金融消費評議中心並確認申請條件及期限。']
 ];
 function search(query){const q=String(query||'').normalize('NFKC').trim().toLowerCase();return products.filter(p=>(p.title+' '+p.purpose+' '+p.keywords+' '+p.payment).toLowerCase().includes(q));}
 function mount(doc,onPersonal){
  const dialog=doc.createElement('dialog');dialog.id='insurance-guide';dialog.className='insurance-guide';dialog.setAttribute('aria-labelledby','guide-title');
  dialog.innerHTML='<header><h2 id="guide-title" tabindex="-1">看懂保險</h2><button type="button" class="btn" data-guide-close>關閉</button></header><p>先選想了解的保障，展開看怎麼給付。</p><label class="field">你想了解什麼？<input type="search" data-guide-search placeholder="例如：住院、骨折、癌症、退休"></label><div class="actions" data-guide-topics></div><p role="status" aria-live="polite" data-guide-count></p><div data-guide-products></div><details><summary>理賠的錢怎麼算？</summary><div data-guide-methods></div></details><details><summary>發生事故後，怎麼申請理賠？</summary><ol data-guide-steps></ol></details><details><summary>常見用語，一次看懂</summary><p>保額：計算保障的基準，不一定是本次能領的金額。保費：付給公司的費用。</p><p>主約：主要契約。附約：附加的保障，須留意與主約的存續關係。</p><p>等待期間：生效後特定期間內發生約定疾病，可能不在給付範圍。除外責任：條款約定不承保的情況。</p><p>自負額：先自行負擔的部分。保證續保：依約可續保，不代表費率永遠不變。</p><p>定期／終身說的是保障期間；繳費年期說的是要繳多久，兩者不同。</p></details><div class="card"><h3>連到自己的保單</h3><p data-guide-personal-note></p><button class="btn primary" type="button" data-guide-personal>查看我的保障</button></div><details><summary>資料來源與適用範圍</summary><p>內容檢視：2026-12-16。這是商品類型的入門說明，並非個別商品條款；不同投保年度、版本與批註可能不同。示例不會填入你的保障或缺口。</p><ul data-guide-sources></ul></details>';
  const add=(tag,text,parent)=>{const el=doc.createElement(tag);el.textContent=text;parent.append(el);return el;};
  function link(s,parent){const a=add('a',s.title,parent);a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';}
  function render(q){const list=search(q),host=dialog.querySelector('[data-guide-products]');host.replaceChildren();dialog.querySelector('[data-guide-count]').textContent=list.length?'找到 '+list.length+' 類保障':'沒有相符項目，試試「住院」或「癌症」，或清除搜尋。';
   for(const p of list){const card=add('article','',host);card.className='card';add('h3',p.title,card);add('p',p.purpose,card);add('p','怎麼給付：'+p.payment,card);const detail=add('details','',card);add('summary','看例子與注意事項',detail);add('p','先懂這句：'+p.meaning,detail);add('p','情境示例：'+p.example,detail);add('p','可能不給付：'+exclusions[p.id],detail);add('p','申請前核對：'+p.checks,detail);p.sourceIds.forEach(i=>{link(sources[i],add('p','',detail));});}
  }
  const input=dialog.querySelector('[data-guide-search]');input.addEventListener('input',()=>render(input.value));
  for(const word of ['全部','住院','意外','癌症','照顧','退休']){const b=add('button',word,dialog.querySelector('[data-guide-topics]'));b.className='btn sm';b.type='button';b.addEventListener('click',()=>{input.value=word==='全部'?'':word;render(input.value);});}
  methods.forEach(([title,text])=>{const h=dialog.querySelector('[data-guide-methods]');add('h3',title,h);add('p',text,h);});steps.forEach(([title,text])=>add('li',title+'：'+text,dialog.querySelector('[data-guide-steps]')));sources.forEach(s=>link(s,add('li','',dialog.querySelector('[data-guide-sources]'))));
  let opener;const close=()=>{if(dialog.close)dialog.close();else dialog.removeAttribute('open');};
  dialog.querySelector('[data-guide-close]').addEventListener('click',close);dialog.addEventListener('close',()=>opener?.focus());dialog.querySelector('[data-guide-personal]').addEventListener('click',()=>{close();onPersonal();});doc.body.append(dialog);render('');
  return {open(hasClient){opener=doc.activeElement;input.value='';render('');dialog.querySelector('[data-guide-personal-note]').textContent=hasClient?'查看已匯入的保障、條款與待補資料。未查明的項目會保留待確認。':'先選擇或新增客戶，再拍照匯入保單查看個人保障。';dialog.querySelector('[data-guide-personal]').textContent=hasClient?'查看我的保障':'前往客戶保單';if(!dialog.open){if(dialog.showModal)dialog.showModal();else dialog.setAttribute('open','');}dialog.scrollTop=0;dialog.querySelector('#guide-title').focus();},close};
 }
 const api={products,sources,methods,steps,search,mount};if(typeof module==='object'&&module.exports)module.exports=api;root.InsuranceGuide=api;
})(typeof globalThis!=='undefined'?globalThis:this);
