const fs=require('node:fs'),path=require('node:path');
const out='www/vendor/pdfjs';fs.mkdirSync(out,{recursive:true});
for(const file of ['pdf.mjs','pdf.worker.mjs'])fs.copyFileSync(path.join('node_modules/pdfjs-dist/legacy/build',file),path.join(out,file));
fs.copyFileSync('node_modules/pdfjs-dist/LICENSE',path.join(out,'LICENSE'));

for(const dir of ['cmaps','standard_fonts'])fs.cpSync(path.join('node_modules/pdfjs-dist',dir),path.join(out,dir),{recursive:true});
