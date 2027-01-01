/* Local PDF rasterization and bounded cloud-image encoding. No network upload here. */
(function(root){
 'use strict';
 function withTimeout(work,ms,message){let timer;return Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(timer));}
 const MAX_BYTES=20*1024*1024,MAX_PIXELS=6000000,MAX_EDGE=3000;
 function size(width,height){
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw Error('圖片尺寸無效。');
  const scale=Math.min(1,MAX_EDGE/Math.max(width,height),Math.sqrt(MAX_PIXELS/(width*height)));
  return {width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale))};
 }
 function bytes(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('檔案讀取失敗，請重新選取。'));r.readAsArrayBuffer(file);});}
 const blob=(canvas,quality)=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('圖片轉換失敗。')),'image/jpeg',quality));
 async function loadPDF(){
  const api=await import('./vendor/pdfjs/pdf.mjs');
  api.GlobalWorkerOptions.workerSrc=new URL('vendor/pdfjs/pdf.worker.mjs',document.baseURI).href;
  return api;
 }
 async function pdf(file,{maxPages=12,onProgress=()=>{},cancelled=()=>false,loader=loadPDF,canvasFactory=()=>document.createElement('canvas')}={}){
  if(!file?.size||file.size>MAX_BYTES)throw Error('PDF 必須為 20 MB 內的非空白檔案。');
  let task,doc;
  try{
   const api=await withTimeout(loader(),45000,'PDF 引擎載入逾時，請重新開啟 App 或檢查網路。');
   if(cancelled())throw Error('PDF 匯入已取消。');
   const data=new Uint8Array(await bytes(file));
   task=api.getDocument({data,isEvalSupported:false,cMapUrl:new URL('vendor/pdfjs/cmaps/',document.baseURI).href,cMapPacked:true,standardFontDataUrl:new URL('vendor/pdfjs/standard_fonts/',document.baseURI).href});
   doc=await withTimeout(task.promise,45000,'PDF 讀取逾時，請分割文件後再試。');
   if(!Number.isInteger(doc.numPages)||doc.numPages<1)throw Error('PDF 沒有可讀取頁面。');
   if(doc.numPages>maxPages)throw Error('PDF 共 '+doc.numPages+' 頁，目前可加入 '+maxPages+' 頁；請分割 PDF 或清除已選圖片後再匯入。');
   const pages=[];
   for(let n=1;n<=doc.numPages;n++){
    if(cancelled())throw Error('PDF 匯入已取消。');
    onProgress(n,doc.numPages);
    const page=await doc.getPage(n),base=page.getViewport({scale:2}),bounded=size(base.width,base.height),viewport=page.getViewport({scale:2*Math.min(bounded.width/base.width,bounded.height/base.height)}),canvas=canvasFactory();
    try{
     canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
     const context=canvas.getContext('2d');if(!context)throw Error('無法建立 PDF 頁面，請重新開啟 App。');
     const rendering=page.render({canvasContext:context,viewport,background:'rgb(255,255,255)'});
     try{await withTimeout(rendering.promise,30000,'PDF 頁面轉換逾時，請分割文件後再試。');}catch(error){rendering.cancel?.();throw error;}
     if(cancelled())throw Error('PDF 匯入已取消。');
     const image=await blob(canvas,.94);
     pages.push(new File([image],file.name.replace(/\.pdf$/i,'')+'-第'+n+'頁.jpg',{type:'image/jpeg',lastModified:file.lastModified}));
    }finally{page.cleanup();canvas.width=canvas.height=0;}
   }
   return pages;
  }catch(e){
   if(e?.name==='PasswordException')throw Error('PDF 有密碼保護，請先在原檔解除密碼後再匯入。');
   if(e?.name==='InvalidPDFException'||e?.name==='MissingPDFException')throw Error('PDF 已損壞或格式無法讀取，請重新下載原始檔。');
   throw e;
  }finally{if(doc)await doc.destroy();else if(task)await task.destroy();}
 }
 async function cloud(file){
  if(!file?.size||file.size>MAX_BYTES)throw Error('請選擇 20 MB 內的圖片。');
  if(file.type==='application/pdf'||/\.pdf$/i.test(file.name))throw Error('請先匯入 PDF，選擇轉換後的單頁圖片。');
  const url=URL.createObjectURL(file),image=new Image(),canvas=document.createElement('canvas');
  try{
   await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('此圖片格式無法讀取，請改用 JPEG／PNG 或重新拍攝。'));image.src=url;});
   const bounded=size(image.naturalWidth,image.naturalHeight);canvas.width=bounded.width;canvas.height=bounded.height;
   const context=canvas.getContext('2d');if(!context)throw Error('圖片處理無法啟動。');
   context.fillStyle='white';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
   let imageBlob;
   for(const quality of [.94,.87,.78]){imageBlob=await blob(canvas,quality);if(imageBlob.size<=3900000)break;}
   if(imageBlob.size>3900000)throw Error('圖片轉換後仍過大，請先裁切保障表格。');
   return await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('圖片讀取失敗。'));r.readAsDataURL(imageBlob);});
  }finally{URL.revokeObjectURL(url);canvas.width=canvas.height=0;}
 }
 root.PolicyDocumentImages={pdf,cloud,size};
})(globalThis);
