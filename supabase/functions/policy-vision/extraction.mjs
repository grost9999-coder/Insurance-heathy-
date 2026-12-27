const str = { type: 'string' };
const nullableNumber = { type: ['number','null'] };
export const schema = {
 type:'object', additionalProperties:false,
 required:['documentType','rows','warnings'], properties:{
 documentType:{type:'string',enum:['application','policy','endorsement','unknown']},
 rows:{type:'array',maxItems:30,items:{type:'object',additionalProperties:false,
 required:['name','code','main','selection','amount','premium','evidence','uncertain'],properties:{
 name:str,code:str,main:{type:'boolean'},selection:{type:'string',enum:['filled','blank','uncertain']},
 amount:{type:'object',additionalProperties:false,required:['value','unit','raw'],properties:{value:nullableNumber,unit:{type:'string',enum:['元','萬元','單位','計劃','unknown']},raw:str}},
 premium:nullableNumber,evidence:str,uncertain:{type:'array',items:str}
 }}},warnings:{type:'array',items:str}
 }
};
export const instruction = `你是繁體中文舊保單表格轉錄員。只讀圖片實際可見文字，不猜測商品全名、保費、繳別、保障或生效狀態。不把相鄰列串在一起。空白印刷選項不是已投保。每個有填寫的列個別輸出，並逐字保留 evidence、amount.raw；無法讀清楚的數字一律 null 並列入 uncertain。保額單位萬元不可丟失；計劃與單位數不是金額，不可推成日額或理賠金。premium 是該列右側保費，不能把代碼、年期、保額移入保費。不要輸出圖片沒有的個資。依可見文件標題辨識 documentType；沒有標題且未提供文件類型時為 unknown。要保書不是承保或現行保障證明。`;
export function validateExtraction(x) {
 if(!x || !['application','policy','endorsement','unknown'].includes(x.documentType) || !Array.isArray(x.rows) || x.rows.length>30 || !Array.isArray(x.warnings)) throw Error('invalid_structure');
 for(const r of x.rows){
  if(typeof r.name!=='string'||r.name.length>300||typeof r.code!=='string'||typeof r.main!=='boolean'||!['filled','blank','uncertain'].includes(r.selection)||!r.amount||!['元','萬元','單位','計劃','unknown'].includes(r.amount.unit)||typeof r.amount.raw!=='string'||typeof r.evidence!=='string'||!Array.isArray(r.uncertain))throw Error('invalid_row');
  for(const n of [r.amount.value,r.premium]) if(n!==null && (typeof n!=='number'||!Number.isFinite(n)||n<0||n>1e10))throw Error('invalid_number');
 }
 return x;
}
export function toDraft(x){
 validateExtraction(x);
 const riders=x.rows.filter(r=>r.selection!=='blank').map(r=>({
 name:r.name,code:r.code,main:r.main?1:0,cat:/傷害|平安|意外/.test(r.name)?'acc':/壽險|壽保/.test(r.name)?'life':'med',
 amt:r.amount.value===null?'':r.amount.unit==='萬元'?String(r.amount.value*10000):r.amount.unit==='元'?String(r.amount.value):r.amount.unit==='單位'?r.amount.value+'單位':r.amount.unit==='計劃'?'計劃'+r.amount.value:r.amount.raw,
 prem:r.premium,term:'',sourceRow:r.evidence,uncertain:r.uncertain,
 }));
 return {type:x.documentType==='unknown'?'policy':x.documentType,insurer:'',no:'',name:riders.find(r=>r.main)?.name||'',insured:'',holder:'',start:'',prem:null,freq:'',riders,cov:{},notes:['雲端影像辨識；請逐欄核對，表列保額不是理賠金額。'],warnings:x.warnings.concat(x.rows.flatMap(r=>r.uncertain.map(w=>r.name+'：'+w))),raw:x.rows.map(r=>r.evidence).join('\n')};
}
