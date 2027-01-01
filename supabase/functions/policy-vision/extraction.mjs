const str = { type: 'string' };
const nullableNumber = { type: ['number','null'] };
export const schema = {
 type:'object', additionalProperties:false,
 required:['documentType','rows','warnings'], properties:{
 documentType:{type:'string',enum:['application','policy','endorsement','unknown']},
 rows:{type:'array',maxItems:30,items:{type:'object',additionalProperties:false,
 required:['name','nameStatus','code','main','selection','amount','premium','premiumRaw','evidence','uncertain'],properties:{
 name:str,nameStatus:{type:'string',enum:['complete','partial','unreadable']},code:str,main:{type:'boolean'},selection:{type:'string',enum:['filled','blank','uncertain']},
 amount:{type:'object',additionalProperties:false,required:['value','unit','raw'],properties:{value:nullableNumber,unit:{type:'string',enum:['元','萬元','單位','計劃','unknown']},raw:str}},
 premium:nullableNumber,premiumRaw:str,evidence:str,uncertain:{type:'array',items:str}
 }}},warnings:{type:'array',items:str}
 }
};
export const instruction = `你是繁體中文舊保單表格轉錄員。只讀圖片實際可見文字，不猜測商品全名、保費、繳別、保障或生效狀態。不把相鄰列串在一起。空白印刷選項不是已投保。每個有填寫的列個別輸出，並逐字保留 evidence、amount.raw；無法讀清楚的數字一律 null 並列入 uncertain。保額單位萬元不可丟失；計劃與單位數不是金額，不可推成日額或理賠金。premium 是該列右側保費，不能把代碼、年期、保額移入保費。不要輸出圖片沒有的個資。依可見文件標題辨識 documentType；沒有標題且未提供文件類型時為 unknown。要保書不是承保或現行保障證明。
逐列執行以下核對：先讀左側印刷標籤與手寫商品名稱，再讀中間保額與單位，最後獨立逐位讀右側保費。不得把欄位標籤當成完整商品名稱；商品名稱不完整時仍保留實際讀到的片段，nameStatus=partial，不可用保險常識、商品目錄或相似名稱補上「終身」、版本、甲型等看不到的字。原表只印「二單位」且已勾選時輸出單位數；單獨 WHI-10 之類代碼不能推斷是 10 元或計劃 10，保留原文並標記 amount.unit=unknown。
premiumRaw 必須只轉錄該列右側保費格內實際看見的字元。先逐位辨別手寫的 1/4、5/8、7/9 等，再與 premium 的數值互相比對；任一位仍有兩種可能時 premium=null，premiumRaw 可用 ? 保留不確定位置，uncertain 說明是哪一位。空白保費格用空字串和 null，不可從鄰列複製。evidence 只轉錄看見的原文，不可把「數字不清」等說明寫成原文；說明放 uncertain。輸出前逐列重讀影像核對一次，刪除只有印刷空格且未勾選、未填金額的選項。`;
export function validateExtraction(x) {
 if(!x || !['application','policy','endorsement','unknown'].includes(x.documentType) || !Array.isArray(x.rows) || x.rows.length>30 || !Array.isArray(x.warnings)) throw Error('invalid_structure');
 if(x.warnings.some(w=>typeof w!=='string'||w.length>1000))throw Error('invalid_warnings');
 for(const r of x.rows){
  if(typeof r.name!=='string'||r.name.length>300||typeof r.code!=='string'||typeof r.main!=='boolean'||!['filled','blank','uncertain'].includes(r.selection)||!r.amount||!['元','萬元','單位','計劃','unknown'].includes(r.amount.unit)||typeof r.amount.raw!=='string'||typeof r.evidence!=='string'||!Array.isArray(r.uncertain))throw Error('invalid_row');
  if(r.uncertain.some(w=>typeof w!=='string'||w.length>1000)||r.code.length>100||r.evidence.length>4000||r.amount.raw.length>300)throw Error('invalid_evidence');
  if(r.nameStatus!==undefined&&!['complete','partial','unreadable'].includes(r.nameStatus))throw Error('invalid_name_status');
  if(r.premiumRaw!==undefined&&(typeof r.premiumRaw!=='string'||r.premiumRaw.length>100))throw Error('invalid_premium_raw');
  for(const n of [r.amount.value,r.premium]) if(n!==null && (typeof n!=='number'||!Number.isFinite(n)||n<0||n>1e10))throw Error('invalid_number');
 }
 return x;
}
// Provenance checks can catch transcription inconsistencies, not independently verify pixels.
export function checkedPremium(r){
 if(r.premium===null)return null;
 if(r.uncertain.some(w=>/premium|保費/.test(w)))return null;
 if(r.premiumRaw===undefined)return r.premium; // Legacy persisted jobs remain reviewable.
 const raw=r.premiumRaw.normalize('NFKC').replace(/[,，\s]/g,'').replace(/元$/,'');
 return /^\d+(\.\d+)?$/.test(raw)&&Number(raw)===r.premium?r.premium:null;
}
export function toDraft(x){
 validateExtraction(x);
 const riders=x.rows.filter(r=>r.selection!=='blank').map(r=>({
 name:r.name,code:r.code,main:r.main?1:0,cat:/傷害|平安|意外/.test(r.name)?'acc':/壽險|壽保/.test(r.name)?'life':'med',
 amt:r.amount.value===null?(r.amount.unit==='unknown'&&/^[A-Z]{2,10}[- ]\d+[A-Z0-9-]*$/i.test(r.amount.raw.trim())?r.amount.raw:''):r.amount.unit==='萬元'?String(r.amount.value*10000):r.amount.unit==='元'?String(r.amount.value):r.amount.unit==='單位'?r.amount.value+'單位':r.amount.unit==='計劃'?'計劃'+r.amount.value:r.amount.raw,
 sourcePremium:r.premiumRaw||'',prem:checkedPremium(r),term:'',sourceRow:r.evidence,uncertain:r.uncertain,
 }));
 return {cloudReviewRequired:true,cloudReviewed:false,type:x.documentType==='unknown'?'policy':x.documentType,insurer:'',no:'',name:riders.find(r=>r.main)?.name||'',insured:'',holder:'',start:'',prem:null,freq:'',riders,cov:{},notes:['雲端影像辨識；請逐欄核對，表列保額不是理賠金額。'],warnings:[...new Set(x.warnings.concat(x.rows.filter(r=>r.selection!=='blank').flatMap(r=>[...r.uncertain.map(w=>r.name+'：'+w),...(r.nameStatus&&r.nameStatus!=='complete'?[r.name+'：商品名稱未完整讀取，請核對原件後選擇目錄商品。']:[]),...(r.amount.unit==='unknown'&&r.amount.raw?[r.name+'：表列單位不明，原文 '+r.amount.raw+'；不換算保障金額。']:[]),...(r.premium!==null&&checkedPremium(r)===null?[r.name+'：保費原文與數值不一致或未確認，已保留待補。']:[])])))],raw:x.rows.map(r=>r.evidence).join('\n')};
}
