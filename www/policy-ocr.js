/* Local-only insurance OCR parsing. No customer data or network calls. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PolicyOCR=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const normalize=s=>String(s||'').normalize('NFKC').replace(/\r/g,'').replace(/[：]/g,':').replace(/(?<=[\u3400-\u9fff])[ \t]+(?=[\u3400-\u9fff])/g,'');
  const key=s=>normalize(s).replace(/[\s-]/g,'').toUpperCase();
  const amount=s=>{const m=String(s||'').replace(/[,，\s]/g,'').match(/^(\d+(?:\.\d+)?)(萬|千)?(?:元)?$/);return m?Math.round(+m[1]*(m[2]==='萬'?10000:m[2]==='千'?1000:1)):null;};
  const category=s=>/意外|傷害/.test(s)?'acc':/壽險|年金|儲蓄/.test(s)?'life':'med';
  function date(s){const m=String(s).match(/(\d{2,4})\s*[年/.-]\s*(\d{1,2})\s*[月/.-]\s*(\d{1,2})/);if(!m)return '';let y=+m[1];if(y>1911)y-=1911;return y+'/'+m[2].padStart(2,'0')+'/'+m[3].padStart(2,'0');}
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
    const person=label=>{const value=field(label).split(/\s|契約|民國|性別/)[0];return /^[\u3400-\u9fff]{2,5}$/.test(value)&&!/(?:保險|要保|契約|保單)/.test(value)?value:'';};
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
    const explicit=field('商品名稱|險種名稱|主契約|主約').replace(/\s+民國.*$/,'').trim();
    const reject=/本契約|當期|保費請|應於|收據|不分紅|分配|給付|注意|本附約|股份|繳費|保險金|保險費|條款/;
    const add=(name,tail,main)=>{
      name=name.replace(/\s/g,'').replace(/^[主附][:約]*/,'');
      if(name.length<5||name.length>65||reject.test(name)||!/保險|壽險|附約|年金/.test(name))return;
      const previous=draft.riders.find(r=>key(r.name)===key(name));
      const values=(tail||'').match(/\d[\d,]*(?:\.\d+)?(?:萬|千)?/g)||[];
      const r={name,cat:category(name),main:main?1:0,prem:null,term:'',code:'',amt:''};
      if(values.length>=2&&!/\d[,，]\d{1,2}(?!\d)/.test(tail)){r.amt=(/計[劃畫]/.test(tail)?'計劃 ':'')+values[0];r.prem=amount(values[1]);if(values[2]&&+values[2]<=100)r.term=values[2]+'年';}
      if(previous){for(const f of ['prem','amt','term'])if((previous[f]===null||previous[f]==='')&&r[f]!=null)previous[f]=r[f];}else draft.riders.push(r);
    };
    for(let i=0;i<lines.length;i++){
      let line=lines[i];if(reject.test(line))continue;
      // Table rows may wrap after the product name. Only consume a following numeric row.
      if(/(?:保險|附約|壽險)\s*$/.test(line)){
        // OCR often emits each numeric table cell on its own line.
        let j=i+1,count=0;
        while(j<lines.length&&count<3&&/^(?:計[劃畫]\s*)?\d[\d,，.萬千元年\s]*$/.test(lines[j])){line+=' '+lines[j];j++;count++;}
      }
      const m=line.match(/(?:商品名稱|險種名稱|主契約|主約)?\s*:?\s*((?:[\u3400-\u9fff]+人壽)?[\u3400-\u9fff\s\d()（）-]{3,65}?(?:保險附約|保險|壽險|附約|年金))(.*)$/);
      if(m)add(m[1],m[2],/主約|主契約/.test(line));
    }
    if(explicit)add(explicit,'',true);
    if(draft.riders.length){if(!draft.riders.some(r=>r.main))draft.riders[0].main=1;draft.riders.forEach(r=>{r.main=r===draft.riders.find(x=>x.main)?1:0;});draft.name=draft.riders.find(r=>r.main).name;}
    const total=compact.match(/(?:保費總額|合計保費|保費合計|年繳保費)(?:為)?(?:新[臺台]幣)?[:]?([\d,]+)(?:元)?/);
    if(total)draft.prem=amount(total[1]);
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
  function quality(text){const d=parse(text);return (d.no?3:0)+(d.insurer?1:0)+(d.start?1:0)+(d.type==='endorsement'?3:0)+d.riders.length+d.riders.filter(r=>r.prem!==null).length*2;}
  return {normalize,key,amount,parse,pages,merge,quality,benefits};
});
