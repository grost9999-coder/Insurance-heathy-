/* Local-only insurance OCR parsing. No customer data or network calls. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PolicyOCR=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const normalize=s=>String(s||'').normalize('NFKC').replace(/\r/g,'').replace(/[：]/g,':').replace(/(?<=[\u3400-\u9fff])[ \t]+(?=[\u3400-\u9fff])/g,'');
  const key=s=>normalize(s).replace(/[\s\u200B-\u200D\uFEFF-]/g,'').toUpperCase();
  const personLabel=s=>/^(?:姓名|年齡|性別|出生(?:日期|年月日)?|生日|住址|地址|職業|關係|國籍|電話|被保險人|要保人|受益人|身[分份]證(?:字號|號碼)?|保險年齡)$/.test(key(s));
  const amount=s=>{const m=String(s||'').replace(/，/g,',').replace(/\s/g,'').match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(萬|千|百)?(?:元)?$/);return m?Math.round(Number(m[1].replace(/,/g,'')+(m[2]?'.'+m[2]:''))*(m[3]==='萬'?10000:m[3]==='千'?1000:m[3]==='百'?100:1)):null;};
  // Chinese counts are quantities, never currency. Do not reinterpret policy codes.
  function countNumber(value){
    const s=String(value||'').normalize('NFKC'),digits={'零':0,'〇':0,'一':1,'壹':1,'二':2,'貳':2,'兩':2,'三':3,'參':3,'四':4,'肆':4,'五':5,'伍':5,'六':6,'陸':6,'七':7,'柒':7,'八':8,'捌':8,'九':9,'玖':9};
    if(/^\d+(?:\.\d+)?$/.test(s))return Number(s);
    if(Object.hasOwn(digits,s))return digits[s];
    const m=s.match(/^([一壹二貳兩三參四肆五伍六陸七柒八捌九玖])?[十拾]([一壹二貳兩三參四肆五伍六陸七柒八捌九玖])?$/);
    return m?(m[1]?digits[m[1]]:1)*10+(m[2]?digits[m[2]]:0):null;
  }
  function amountCell(value){
    const raw=normalize(value).replace(/\s/g,'');
    const plan=raw.match(/^(?:計[劃畫](.+)|(.+)計[劃畫])$/);
    if(plan){const n=countNumber(plan[1]||plan[2]);if(n!==null)return {kind:'plan',value:n,unit:'計劃',monetary:false};return null;}
    const count=raw.match(/^(.+?)(份|單位)$/);
    if(count){const n=countNumber(count[1]);if(n!==null)return {kind:count[2]==='份'?'shares':'units',value:n,unit:count[2],monetary:false};return null;}
    const v=amount(raw);return v===null?null:{kind:'money',value:v,unit:'元',monetary:true};
  }
  function identityCompatible(a,b){return ['insurer','insured'].every(k=>!a[k]||!b[k]||key(a[k])===key(b[k]));}
  function validDate(value){const m=String(value||'').match(/^(\d{2,4})\/(\d{1,2})\/(\d{1,2})$/);if(!m||Number(m[1])===0)return false;const year=Number(m[1])<1912?Number(m[1])+1911:Number(m[1]);const d=new Date(Date.UTC(year,Number(m[2])-1,Number(m[3])));return d.getUTCFullYear()===year&&d.getUTCMonth()+1===Number(m[2])&&d.getUTCDate()===Number(m[3]);}
  const category=s=>/意外|傷害/.test(s)?'acc':/壽險|年金|儲蓄/.test(s)?'life':'med';
  function date(s){const m=String(s).match(/(\d{2,4})\s*[年/.-]\s*(\d{1,2})\s*[月/.-]\s*(\d{1,2})/);if(!m)return '';let y=+m[1];if(y>1911)y-=1911;return y+'/'+m[2].padStart(2,'0')+'/'+m[3].padStart(2,'0');}
  // Keep the printed column order. A leading payment term or quantity must not become an amount.
  function columns(text){
    text=normalize(text);
    const labels=/(?:保額\s*[/／]\s*計[劃畫]\s*[/／]\s*單位\s*[/／]\s*份數)|繳費年期|繳費年限|繳費期間|投保年齡|被保險人|生效日期|生效日|保額|保費|計[劃畫]|單位|份數/g;
    const hits=[...text.matchAll(labels)].map(m=>/^(?:保額|計|單位)/.test(m[0])?'amt':/^繳費/.test(m[0])?'term':m[0]==='保費'?'prem':m[0]==='份數'?'quantity':'skip');
    return hits.includes('amt')&&hits.includes('prem')?hits:null;
  }
  function rowValues(tail,layout){
    const cells=String(tail||'').replace(/((?:萬|千|百)?元)(?=[\u3400-\u9fff])/g,'$1 ').replace(/(^|\s)計[劃畫]\s+(?=\d)/g,'$1計劃').replace(/(\d)\s+((?:萬|千|百)(?:元)?|元|年|份|單位|計劃)(?=\s|$)/g,'$1$2').trim().split(/\s+/).filter(Boolean);
    const out={amt:'',prem:null,term:'',ambiguous:false};
    const numeric=cell=>amountCell(cell)?.value??null;
    if(layout){
      // Only a final payment-term cell may be absent; missing middle cells are ambiguous.
      if(cells.length!==layout.length&&!(cells.length===layout.length-1&&layout.at(-1)==='term'))return {...out,ambiguous:cells.length>0};
      for(let i=0;i<cells.length;i++){
        const label=layout[i],cell=cells[i];
        if(label==='amt'){if(numeric(cell)===null)return {...out,amt:'',prem:null,term:'',ambiguous:true};out.amt=cell.replace(/^計[劃畫]/,'計劃 ');}
        if(label==='prem'){if(amount(cell)===null)return {...out,amt:'',prem:null,term:'',ambiguous:true};out.prem=amount(cell);}
        if(label==='term'){if(!/^\d{1,3}(?:年)?$/.test(cell))return {...out,amt:'',prem:null,term:'',ambiguous:true};out.term=cell.replace(/年$/,'')+'年';}
      }
      return out;
    }
    // Legacy cover sheets without a readable header use amount / premium / optional term.
    // Extra cells, dates or names cannot safely use that fallback.
    if(cells.length<2||cells.length>3||numeric(cells[0])===null||amount(cells[1])===null||(cells[2]&&!/^\d{1,3}(?:年)?$/.test(cells[2])))return {...out,ambiguous:cells.length>0};
    out.amt=cells[0].replace(/^計[劃畫]/,'計劃 ');out.prem=amount(cells[1]);if(cells[2])out.term=cells[2].replace(/年$/,'')+'年';return out;
  }
  // Reject severely corrupted Traditional-Chinese OCR, independent of engine confidence.
  // Passing this check is not proof of accuracy; numeric fields still require review.
  function assessText(text){
    const raw=normalize(text),compact=raw.replace(/\s/g,''),length=[...compact].length;
    const cjk=(compact.match(/[\u3400-\u9fff]/g)||[]).length;
    const latin=(compact.match(/[A-Za-z]/g)||[]).length;
    const symbols=(compact.match(/[^A-Za-z0-9\u3400-\u9fff]/g)||[]).length;
    const cues=['保單','保險','險種','保費','保額','被保險人','要保人','契約','住院','身故','附約','繳費'].filter(x=>compact.includes(x)).length;
    const lines=raw.split('\n').map(x=>x.trim()).filter(Boolean);
    const fragmented=lines.filter(x=>{const ch=(x.match(/[\u3400-\u9fff]/g)||[]).length;return ch<3&&/[A-Za-z_~^|\\]/.test(x);}).length;
    const reasons=[];
    const englishPolicyCues=/\b(?:policy|insurance|insurer|insured|premium|benefit|coverage|rider)\b/i.test(raw);
    if(length>=60&&lines.length>=8&&cjk/length<0.28&&latin/length>0.35&&fragmented/lines.length>0.45&&cues===0&&!englishPolicyCues)reasons.push('短段文字已破碎為字母與符號，無法可靠辨讀保單欄位');
    if(length>=120&&cjk/length<0.32&&latin/length>0.22&&symbols/length>0.14)reasons.push('大量不成句的英文字母與符號，中文表格文字無法可靠辨讀');
    if(length>=180&&lines.length>=12&&fragmented/lines.length>0.55&&cjk/length<0.42&&cues<3)reasons.push('大部分列已破碎，無法辨認保單欄位與列對應');
    return {usable:reasons.length===0,reasons};
  }
  function parse(text){
    const t=normalize(text), lines=t.split('\n').map(s=>s.trim()).filter(Boolean);
    const compact=t.replace(/\s/g,'');
    const endorsement=/契約內容變更|變更批註|批註書/.test(compact);
    // Only a title establishes document type; policy clauses often mention an attached 要保書.
    const application=lines.slice(0,10).some(line=>/^(?:人壽|人身)?保險要保書$/.test(line.replace(/\s/g,'')));
    const noMatch=compact.match(/(?:保單號碼|保單編號|保單號|契約號碼)(?:[:#])?([A-Z][A-Z0-9-]{5,23}|\d[\d-]{6,23})/i);
    // A number below the header is common in photographed endorsements.
    const fallback=[...new Set((t.match(/\b[A-Z]\d{8,12}\b/gi)||[]))];
    const no=noMatch?noMatch[1]:(fallback.length===1?fallback[0]:'');
    const company=(compact.match(/(?:國華|國寶|幸福|朝陽|安泰|南山|國泰|富邦|新光|凱基|中國|保誠|遠雄|台灣|全球|三商美邦|安聯|台新|元大|安達|宏泰|第一金|合庫|合作金庫|友邦|法國巴黎)人壽/)||[])[0]||'';
    const field=label=>{const re=new RegExp('(?:'+label+')\\s*:?\\s*([^\\n]{1,70})');return(t.match(re)||[])[1]||'';};
    const person=label=>{const value=field(label+'(?:姓名)?').replace(/^姓名\s*:?\s*/, '').split(/\s|契約|民國|性別|年齡|出生|生日|被保險人|要保人|身[分份]證|地址|住址|職業/)[0];return /^[\u3400-\u9fff]{2,5}$/.test(value)&&!personLabel(value)&&!/(?:保險|要保|契約|保單)/.test(value)?value:'';};
    const draft={type:endorsement?'endorsement':application?'application':'policy',insurer:company,no:application?'':no,name:'',prem:null,freq:/月繳|每(?:1|一|壹)個月/.test(compact)?'月繳':/季繳|每(?:3|三|參)個月/.test(compact)?'季繳':/半年繳|每(?:6|六|陸)個月/.test(compact)?'半年繳':/年繳|每(?:12|十二|拾貳)個月/.test(compact)?'年繳':'',start:'',insured:person('被保險人'),holder:person('要保人'),riders:[],cov:{},notes:[],warnings:[]};
    const assessment=assessText(t);if(!assessment.usable){draft.recognition=assessment;draft.insurer='';draft.no='';draft.insured='';draft.holder='';draft.freq='';draft.warnings.push('辨識失敗：'+assessment.reasons.join('；')+'。未擷取或推估任何保額、保費與保障；請裁切重試，或改用手動新增。');return draft;}
    if(!draft.insured)draft.warnings.push('未可靠讀到被保險人姓名，請核對原件；要保人姓名不會自動當成被保險人。');
    if(application)draft.warnings.push('這是要保書，記載的是申請內容；收據號碼不是保單號碼，保險期間不是已承保證明。請以核發保單及後續批註核對，不列為已確認保障。');
    if(endorsement){
      draft.endorsementDate=date((t.match(/(?:本次變更自|變更生效日)[^\n]{0,40}/)||[])[0]||'');
      const types=['職業','收費地址','戶籍地址','行動電話','保額','保費','受益人'].filter(s=>compact.includes(s+'變更'));
      draft.notes=['契約變更批註書'+(draft.endorsementDate?'；生效日 '+draft.endorsementDate:'')+(types.length?'；變更項目：'+types.join('、'):'')+'。內容請核對原件。'];
      draft.warnings.push('批註書僅附加紀錄，不覆蓋既有生效日、險種或保障。');
      return draft;
    }
    draft.start=date(field('保單生效日|生效日期|契約始期'));
    if(!draft.start){const m=t.match(/民國\s*\d{2,3}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日\s*契約始期/);if(m)draft.start=date(m[0]);}
    let layout=null;
    const explicit=field('商品名稱|險種名稱|主契約|主約').replace(/\s+民國.*$/,'').trim();
    const reject=/本契約|本保險契約|當期|保費請|應於|收據|不分紅|分配|注意|本附約|股份|繳費|服務專線|統一編號/;
    const productCue=/醫療|傷害|意外|癌症?|手術|住院|日額|健康|長期照顧|長照|重大疾病|重大傷病|壽險|年金|豁免|骨折|失能|生存|終身|定期|退休|養老|還本|附約|附加|給付|看護|照護/;
    const add=(name,tail,main,code='',explicitLabel=false)=>{
      name=name.replace(/\s/g,'').replace(/^[主附][:約]*/,'');
      if((name.match(/附約/g)||[]).length>1){draft.warnings.push('同一列疑似串接多個附約名稱，已停止建立該險種；請依原圖分列後重試。');return;}
      const companyKey=key(company),candidateKey=key(name),companyOnly=companyKey&&(candidateKey===companyKey||candidateKey===companyKey+'保險');
      if(name.length<5||name.length>65||reject.test(name)||/(?:股份有限公司|有限公司|服務專線)$/.test(name)||companyOnly||(!explicitLabel&&!productCue.test(name))||!/保險|壽險|附約|年金|附加條款|批註條款/.test(name))return;
      const previous=draft.riders.find(r=>key(r.name)===key(name));
      const values=rowValues(tail,layout);
      if(application&&!main&&values.amt===''&&values.prem===null)return;
      const r={sourceRow:(name+' '+(tail||'')).trim(),name,cat:category(name),main:main?1:0,prem:null,term:'',code,amt:''};
      r.amt=values.amt;r.amountMeta=amountCell(r.amt);r.prem=values.prem;r.term=values.term;
      if(values.ambiguous)draft.warnings.push('險種「'+name+'」的表格欄位順序或數字不完整，保額與保費保留待核對，請對照原圖。');
      if(previous){if(main)previous.main=1;for(const f of ['prem','amt','term','code'])if((previous[f]===null||previous[f]==='')&&r[f]!=null)previous[f]=r[f];}else draft.riders.push(r);
    };
    for(let i=0;i<lines.length;i++){
      let line=lines[i];
      if(/^[□☐]\s*/.test(line)){draft.warnings.push('已略過未勾選的印刷選項；是否投保仍須核對原件。');continue;}
      const header=columns(line);
      if(header){layout=header;continue;}
      // Header cells can wrap onto separate OCR lines; never read a product row as a header.
      if(/^(?:險種代碼及名稱|保險項目|險種名稱)$/.test(line)){
        let combined='',j=i+1;
        while(j<lines.length&&j<=i+8&&/^(?:(?:繳費|投保|保額|保費|計[劃畫]|單位|份數|被保險人|生效|年期|年限|日期)|[/／\s])/.test(lines[j])){combined+=' '+lines[j];j++;}
        const wrapped=columns(combined);if(wrapped){layout=wrapped;i=j-1;continue;}
      }
      if(reject.test(line))continue;
      // Table rows may wrap after the product name. Only consume a following numeric row.
      if(/(?:保險|附約|壽險|附加條款|批註條款)(?:[（(][^）)]*[）)])?\s*$/.test(line)){
        // OCR often emits each numeric table cell on its own line.
        let j=i+1,count=0;
        while(j<lines.length&&count<(layout?.length||3)&&(/^(?:計[劃畫]\s*)?\d[\d,，.萬千百元年份單位計劃畫/\s]*$/.test(lines[j])||(layout?.[count]==='skip'&&/^[\u3400-\u9fff]{2,5}$/.test(lines[j])))){line+=' '+lines[j];j++;count++;}
      }
      const m=line.match(/(?:商品名稱|險種名稱|主契約|主約)?\s*:?\s*((?:[\u3400-\u9fff]+人壽)?[\u3400-\u9fff\s\d()（）-]{3,65}?(?:保險附約|附加條款|批註條款|保險|壽險|附約|年金)(?:[（(][^）)]*[）)])?)(?=計[劃畫]|[零〇一壹二貳兩三參四肆五伍六陸七柒八捌九玖十拾]+(?:單位|份)|[^\u3400-\u9fff]|$)(.*)$/);
      if(m){const code=(line.slice(0,m.index).match(/\b([A-Z][A-Z0-9]{0,12}|\d{1,2}[A-Z][A-Z0-9]{0,12})\s*$/i)||[])[1]||'';add(m[1],m[2],/主約|主契約/.test(line),code.toUpperCase());}
    }
    if(explicit&&!draft.riders.some(r=>key(explicit).startsWith(key(r.name))))add(explicit,'',/(?:主契約|主約)\s*:?\s*\S/.test(t),'',true);
    if(draft.riders.length){const main=draft.riders.find(r=>r.main);draft.riders.forEach(r=>{r.main=r===main?1:0;});draft.name=main?.name||'';if(!main)draft.warnings.push('未確認主約，不將第一列自動指定為主約；請核對主附約。');}
    const total=compact.match(/(?:保費總額|合計保費|保費合計|年繳保費)(?:為)?(?:新[臺台]幣)?[:]?([\d,]+)(?:元)?/);
    if(total)draft.prem=amount(total[1]);
    if(draft.prem!==null){for(const r of draft.riders)if(r.prem!==null&&r.prem>draft.prem){
      draft.warnings.push('險種「'+r.name+'」讀到的保費高於文件合計，疑似將保額讀成保費；該保費已留空，請核對原圖。');r.prem=null;
    }}
    const known=draft.riders.filter(r=>r.prem!==null);
    if(draft.prem===null&&known.length===draft.riders.length&&known.length)draft.prem=known.reduce((s,r)=>s+r.prem,0);
    if(draft.prem!==null&&known.length&&known.reduce((s,r)=>s+r.prem,0)!==draft.prem)draft.warnings.push('表列險種保費與合計不一致，請逐項核對後匯入。');
    // Only explicit benefit labels are mapped: insured amount or a plan is not a benefit limit.
    draft.cov=benefits(t);
    if(application){draft.requestedStart=draft.start;draft.start='';draft.cov={};}
    if(!draft.freq)draft.warnings.push('未讀到繳別，保留待補；不假設為年繳，也不先換算年保費。');
    if(!draft.no)draft.warnings.push('未讀到保單號碼，請補填以避免重複建檔。');
    if(draft.riders.some(r=>r.prem===null))draft.warnings.push('部分險種保費未讀到，未知值保留空白，請核對後補填。');
    if(!draft.riders.length)draft.warnings.push('未讀到險種，請核對原文或重新拍攝。');
    return draft;
  }
  // Only explicit benefit labels qualify. A product insured amount/plan is never substituted.
  function benefits(text,fields=[]){
    if(!assessText(text).usable)return {};
    const aliases={death:['一般身故','一般身故保險金','身故保險金'],accDeath:['意外身故','意外身故保險金'],cancerDeath:['癌症身故'],hospDaily:['疾病住院日額','醫療住院日額','住院日額'],accHosp:['意外住院日額'],cancerHosp:['癌症住院日額'],medExp:['醫療雜費','醫療雜費限額','住院醫療雜費限額'],roomDiff:['病房費差額','住院病房費差額'],hospSurgery:['疾病住院手術'],outSurgery:['疾病門診手術'],accSurgery:['意外手術'],cancerSurgery:['癌症手術'],cancerChemo:['癌症化學治療'],cancerRadio:['癌症放射治療'],cancerTarget:['癌症標靶治療'],surgery:['手術給付'],major:['重大疾病一次金'],criticalIllness:['重大傷病一次金'],cancerLump:['癌症一次金'],accMed:['意外醫療限額','意外傷害醫療限額']};
    for(const f of fields){const name=f.n.replace(/[（(].*$/,'').trim();(aliases[f.k]||=[]).push(name);}
    const labels=Object.entries(aliases).flatMap(([key,names])=>[...new Set(names)].map(name=>({key,name}))).sort((a,b)=>b.name.length-a.name.length);
    const lines=normalize(text).split('\n').map(s=>s.trim()).filter(Boolean),out={},conflicts=new Set();
    const number='\\d[\\d,]*(?:\\.\\d+)?\\s*(?:萬|千|百)?(?:元)?';
    for(let i=0;i<lines.length;i++)for(const {key,name}of labels){
      const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      const hit=lines[i].match(new RegExp('^(?:[•·]\\s*)?'+escaped+'\\s*(?:[（(][^）)]*[）)])?\\s*:?\\s*(.*)$'));
      if(!hit)continue;
      let value=hit[1].trim();if(!value&&lines[i+1])value=lines[i+1];
      const m=value.match(new RegExp('^('+number+')(?:\\s*(?:~|～|至|–|—|-)\\s*('+number+'))?\\s*(?:(?:元)?(?:[／/]\\s*(?:日|天|次|月|年)|每(?:日|天|次|月|年)))?\\s*$'));
      if(m){const lo=amount(m[1]),hi=m[2]?amount(m[2]):null;if(lo!==null&&(hi===null||hi>=lo)){const values=hi===null?[lo]:[lo,hi];if(!conflicts.has(key)){if(!out[key])out[key]=values;else if(JSON.stringify(out[key])!==JSON.stringify(values)){delete out[key];conflicts.add(key);}}}}
      break;
    }
    return out;
  }

  function pages(text){
    return String(text).split(/【圖片[^\n]*】\n/).map(s=>s.trim()).filter(Boolean).flatMap(raw=>{
      const lines=raw.split('\n'),headers=[];
      for(let i=0;i<lines.length;i++){
        const line=normalize(lines[i]);
        const labelled=line.match(/保單(?:號碼|編號|號)\s*:?\s*([A-Z][A-Z0-9-]{5,23}|\d[\d-]{6,23})/i);
        const companyHeader=line.match(/^[\u3400-\u9fff]{2,10}人壽\s+([A-Z]\d{8,12}|\d{10,16})(?=\s|[（(])/i);
        const no=(labelled||companyHeader)?.[1];if(no)headers.push({index:i,no:key(no)});
      }
      const distinct=new Set(headers.map(h=>h.no));
      if(distinct.size<2)return [{...parse(raw),raw}];
      const starts=headers.filter((h,i)=>i===0||h.no!==headers[i-1].no),blocks=[];
      for(let i=0;i<starts.length;i++){
        const piece=lines.slice(i===0?0:starts[i].index,starts[i+1]?.index??lines.length).join('\n');
        blocks.push({...parse(piece),raw:piece});
      }
      return blocks;
    });
  }
  function merge(existing,incoming){
    const out=JSON.parse(JSON.stringify(existing));
    if(!identityCompatible(existing,incoming)){out.warnings=[...(out.warnings||[]),'公司或被保險人不同，已停止自動合併。'];return out;}
    out.notes=[...new Set([...(out.notes||[]),...(incoming.notes||[])])];
    if(incoming.type==='endorsement')return out;
    // Reimport fills missing fields only; manual corrections remain authoritative.
    for(const f of ['insurer','no','start','startY','freq','payYears','insured','holder'])if(!out[f]&&incoming[f])out[f]=incoming[f];
    out.riders=out.riders||[];
    for(const r of incoming.riders||[]){const old=out.riders.find(x=>key(x.name)===key(r.name));if(!old){out.riders.push({...r,main:out.riders.some(x=>x.main)?0:r.main});}else for(const f of ['prem','term','code','amt','productRef'])if((old[f]===null||old[f]===undefined||old[f]==='')&&r[f]!=null)old[f]=r[f];}
    out.cov=out.cov||{};for(const [k,v]of Object.entries(incoming.cov||{}))if(!out.cov[k])out.cov[k]=v;
    return out;
  }
  function quality(text){if(!assessText(text).usable)return -1000;const d=parse(text);return -d.warnings.filter(w=>/欄位順序|高於文件合計|不一致/.test(w)).length*3+(d.no?3:0)+(d.insurer?1:0)+(d.start?1:0)+(d.type==='endorsement'?3:0)+d.riders.length+d.riders.filter(r=>r.prem!==null).length*2;}
  return {normalize,key,personLabel,amount,countNumber,amountCell,identityCompatible,validDate,parse,pages,merge,quality,benefits,assessText};
});
