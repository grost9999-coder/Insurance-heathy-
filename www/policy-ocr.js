/* Local-only insurance OCR parsing. No customer data or network calls. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PolicyOCR=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const normalize=s=>String(s||'').normalize('NFKC').replace(/\r/g,'').replace(/[：]/g,':').replace(/(?<=[\u3400-\u9fff])[ \t]+(?=[\u3400-\u9fff])/g,'');
  const key=s=>normalize(s).replace(/[\s-]/g,'').toUpperCase();
  const amount=s=>{const m=String(s||'').replace(/，/g,',').replace(/\s/g,'').match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(萬|千)?(?:元)?$/);return m?Math.round(Number(m[1].replace(/,/g,'')+(m[2]?'.'+m[2]:''))*(m[3]==='萬'?10000:m[3]==='千'?1000:1)):null;};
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
    const cells=String(tail||'').replace(/((?:萬|千)?元)(?=[\u3400-\u9fff])/g,'$1 ').replace(/計[劃畫]\s+(?=\d)/g,'計劃').replace(/(\d)\s+((?:萬|千)(?:元)?|元|年)(?=\s|$)/g,'$1$2').trim().split(/\s+/).filter(Boolean);
    const out={amt:'',prem:null,term:'',ambiguous:false};
    const numeric=cell=>amount(String(cell||'').replace(/^計[劃畫]/,''));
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
  function parse(text){
    const t=normalize(text), lines=t.split('\n').map(s=>s.trim()).filter(Boolean);
    const compact=t.replace(/\s/g,'');
    const endorsement=/契約內容變更|變更批註|批註書/.test(compact);
    const noMatch=compact.match(/(?:保單號碼|保單編號|保單號|契約號碼)(?:[:#])?([A-Z][A-Z0-9-]{5,23}|\d[\d-]{6,23})/i);
    // A number below the header is common in photographed endorsements.
    const fallback=[...new Set((t.match(/\b[A-Z]\d{8,12}\b/gi)||[]))];
    const no=noMatch?noMatch[1]:(fallback.length===1?fallback[0]:'');
    const company=(compact.match(/(?:南山|國泰|富邦|新光|凱基|中國|保誠|遠雄|台灣|全球|三商美邦|安聯|台新|元大|安達|宏泰|第一金|合庫|合作金庫|友邦|法國巴黎)人壽/)||[])[0]||'';
    const field=label=>{const re=new RegExp('(?:'+label+')\\s*:?\\s*([^\\n]{1,70})');return(t.match(re)||[])[1]||'';};
    const person=label=>{const value=field(label+'(?:姓名)?').replace(/^姓名\s*:?\s*/, '').split(/\s|契約|民國|性別|被保險人|要保人/)[0];return /^[\u3400-\u9fff]{2,5}$/.test(value)&&!/(?:保險|要保|契約|保單)/.test(value)?value:'';};
    const draft={type:endorsement?'endorsement':'policy',insurer:company,no,name:'',prem:null,freq:/月繳|每1個月/.test(compact)?'月繳':/季繳|每3個月/.test(compact)?'季繳':/半年繳|每6個月/.test(compact)?'半年繳':'年繳',start:'',insured:person('被保險人'),holder:person('要保人'),riders:[],cov:{},notes:[],warnings:[]};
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
    const reject=/本契約|當期|保費請|應於|收據|不分紅|分配|給付|注意|本附約|股份|繳費|保險金|保險費|條款/;
    const add=(name,tail,main)=>{
      name=name.replace(/\s/g,'').replace(/^[主附][:約]*/,'');
      if(name.length<5||name.length>65||reject.test(name)||!/保險|壽險|附約|年金/.test(name))return;
      const previous=draft.riders.find(r=>key(r.name)===key(name));
      const values=rowValues(tail,layout);
      const r={sourceRow:(name+' '+(tail||'')).trim(),name,cat:category(name),main:main?1:0,prem:null,term:'',code:'',amt:''};
      r.amt=values.amt;r.prem=values.prem;r.term=values.term;
      if(values.ambiguous)draft.warnings.push('險種「'+name+'」的表格欄位順序或數字不完整，保額與保費保留待核對，請對照原圖。');
      if(previous){for(const f of ['prem','amt','term'])if((previous[f]===null||previous[f]==='')&&r[f]!=null)previous[f]=r[f];}else draft.riders.push(r);
    };
    for(let i=0;i<lines.length;i++){
      let line=lines[i];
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
      if(/(?:保險|附約|壽險)\s*$/.test(line)){
        // OCR often emits each numeric table cell on its own line.
        let j=i+1,count=0;
        while(j<lines.length&&count<(layout?.length||3)&&(/^(?:計[劃畫]\s*)?\d[\d,，.萬千元年/\s]*$/.test(lines[j])||(layout?.[count]==='skip'&&/^[\u3400-\u9fff]{2,5}$/.test(lines[j])))){line+=' '+lines[j];j++;count++;}
      }
      const m=line.match(/(?:商品名稱|險種名稱|主契約|主約)?\s*:?\s*((?:[\u3400-\u9fff]+人壽)?[\u3400-\u9fff\s\d()（）-]{3,65}?(?:保險附約|保險|壽險|附約|年金))(.*)$/);
      if(m)add(m[1],m[2],/主約|主契約/.test(line));
    }
    if(explicit)add(explicit,'',true);
    if(draft.riders.length){if(!draft.riders.some(r=>r.main))draft.riders[0].main=1;draft.riders.forEach(r=>{r.main=r===draft.riders.find(x=>x.main)?1:0;});draft.name=draft.riders.find(r=>r.main).name;}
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
    if(!draft.no)draft.warnings.push('未讀到保單號碼，請補填以避免重複建檔。');
    if(draft.riders.some(r=>r.prem===null))draft.warnings.push('部分險種保費未讀到，未知值保留空白，請核對後補填。');
    if(!draft.riders.length)draft.warnings.push('未讀到險種，請核對原文或重新拍攝。');
    return draft;
  }
  // Only explicit benefit labels qualify. A product insured amount/plan is never substituted.
  function benefits(text,fields=[]){
    const aliases={death:['一般身故','一般身故保險金','身故保險金'],accDeath:['意外身故','意外身故保險金'],cancerDeath:['癌症身故'],hospDaily:['疾病住院日額','醫療住院日額','住院日額'],accHosp:['意外住院日額'],cancerHosp:['癌症住院日額'],medExp:['醫療雜費','醫療雜費限額','住院醫療雜費限額'],roomDiff:['病房費差額','住院病房費差額'],hospSurgery:['疾病住院手術'],outSurgery:['疾病門診手術'],accSurgery:['意外手術'],cancerSurgery:['癌症手術'],cancerChemo:['癌症化學治療'],cancerRadio:['癌症放射治療'],cancerTarget:['癌症標靶治療'],surgery:['手術給付'],major:['重大疾病一次金'],criticalIllness:['重大傷病一次金'],cancerLump:['癌症一次金'],accMed:['意外醫療限額','意外傷害醫療限額']};
    for(const f of fields){const name=f.n.replace(/[（(].*$/,'').trim();(aliases[f.k]||=[]).push(name);}
    const labels=Object.entries(aliases).flatMap(([key,names])=>[...new Set(names)].map(name=>({key,name}))).sort((a,b)=>b.name.length-a.name.length);
    const lines=normalize(text).split('\n').map(s=>s.trim()).filter(Boolean),out={},conflicts=new Set();
    const number='\\d[\\d,]*(?:\\.\\d+)?\\s*(?:萬|千)?(?:元)?';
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

  function pages(text){return String(text).split(/【圖片[^\n]*】\n/).map(s=>s.trim()).filter(Boolean).map(raw=>({...parse(raw),raw}));}
  function merge(existing,incoming){
    const out=JSON.parse(JSON.stringify(existing));
    out.notes=[...new Set([...(out.notes||[]),...(incoming.notes||[])])];
    if(incoming.type==='endorsement')return out;
    // Reimport fills missing fields only; manual corrections remain authoritative.
    for(const f of ['insurer','no','start','startY','freq','payYears'])if(!out[f]&&incoming[f])out[f]=incoming[f];
    out.riders=out.riders||[];
    for(const r of incoming.riders||[]){const old=out.riders.find(x=>key(x.name)===key(r.name));if(!old){out.riders.push({...r,main:out.riders.some(x=>x.main)?0:r.main});}else for(const f of ['prem','term','code','amt','productRef'])if((old[f]===null||old[f]===undefined||old[f]==='')&&r[f]!=null)old[f]=r[f];}
    out.cov=out.cov||{};for(const [k,v]of Object.entries(incoming.cov||{}))if(!out.cov[k])out.cov[k]=v;
    return out;
  }
  function quality(text){const d=parse(text);return -d.warnings.filter(w=>/欄位順序|高於文件合計|不一致/.test(w)).length*3+(d.no?3:0)+(d.insurer?1:0)+(d.start?1:0)+(d.type==='endorsement'?3:0)+d.riders.length+d.riders.filter(r=>r.prem!==null).length*2;}
  return {normalize,key,amount,parse,pages,merge,quality,benefits};
});
