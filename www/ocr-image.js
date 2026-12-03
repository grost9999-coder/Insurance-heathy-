/* Bounded-memory, local OCR preprocessing. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.OCRImage=api;})(globalThis,function(){
 'use strict';
 function normalize(pixels,width,height){
  const stride=width+1, integral=new Float64Array(stride*(height+1)), gray=new Uint8Array(width*height);
  for(let y=0;y<height;y++){let sum=0;for(let x=0;x<width;x++){const i=y*width+x,j=i*4;gray[i]=Math.round(.299*pixels[j]+.587*pixels[j+1]+.114*pixels[j+2]);sum+=gray[i];integral[(y+1)*stride+x+1]=integral[y*stride+x+1]+sum;}}
  const radius=Math.max(12,Math.round(Math.min(width,height)/35));
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const x0=Math.max(0,x-radius),x1=Math.min(width,x+radius+1),y0=Math.max(0,y-radius),y1=Math.min(height,y+radius+1);
   const mean=(integral[y1*stride+x1]-integral[y0*stride+x1]-integral[y1*stride+x0]+integral[y0*stride+x0])/((x1-x0)*(y1-y0));
   const i=y*width+x,j=i*4,v=Math.round(Math.min(255,gray[i]*240/Math.max(20,mean)));
   pixels[j]=pixels[j+1]=pixels[j+2]=v;pixels[j+3]=255;
  }
  return pixels;
 }
 function skew(pixels,width,height){
  // Compare horizontal text projection after small rotations; ignore page edges.
  const points=[];const step=Math.max(1,Math.floor(Math.max(width,height)/600));
  for(let y=Math.floor(height*.06);y<height*.94;y+=step)for(let x=Math.floor(width*.06);x<width*.94;x+=step)if(pixels[(y*width+x)*4]<100)points.push([x-width/2,y-height/2]);
  if(points.length<100)return 0;
  const score=angle=>{const rad=angle*Math.PI/180,bins=new Uint32Array(Math.ceil(height+width*.15)+10),offset=Math.floor(bins.length/2);for(const [x,y]of points){const j=Math.round((y*Math.cos(rad)+x*Math.sin(rad))/step)+offset;if(j>=0&&j<bins.length)bins[j]++;}return bins.reduce((s,n)=>s+n*n,0);};
  const baseline=score(0);let best=baseline,angle=0;
  for(let a=-5;a<=5;a+=.5){const s=score(a);if(s>best){best=s;angle=a;}}
  return best>baseline*1.12?angle:0;
 }
 return {normalize,skew};
});
