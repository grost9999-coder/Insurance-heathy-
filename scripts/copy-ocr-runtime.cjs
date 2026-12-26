const fs=require('node:fs'),path=require('node:path');
const out='www/vendor/ocr';fs.mkdirSync(out,{recursive:true});
for(const file of ['tesseract.min.js','worker.min.js'])fs.copyFileSync(path.join('node_modules/tesseract.js/dist',file),path.join(out,file));
fs.copyFileSync('node_modules/tesseract.js/LICENSE.md',path.join(out,'Tesseract-LICENSE'));
const core=path.join(out,'core');fs.mkdirSync(core,{recursive:true});
for(const variant of ['','-simd','-lstm','-simd-lstm'])for(const ext of ['.wasm','.wasm.js']){const file='tesseract-core'+variant+ext;fs.copyFileSync(path.join('node_modules/tesseract.js-core',file),path.join(core,file));}
fs.copyFileSync('node_modules/tesseract.js-core/LICENSE',path.join(core,'LICENSE'));
const lang=path.join(out,'lang');fs.mkdirSync(lang,{recursive:true});
for(const code of ['chi_tra','eng'])fs.copyFileSync(path.join('node_modules/@tesseract.js-data',code,'4.0.0_best_int',code+'.traineddata.gz'),path.join(lang,code+'.traineddata.gz'));
fs.writeFileSync(path.join(lang,'SOURCE.txt'),'Tesseract.js language data 1.0.0, 4.0.0_best_int (LSTM integer models). Source: https://github.com/naptha/tessdata ; MIT license. Models contain no customer records.\n');

for(const file of ['tesseract.min.js.LICENSE.txt','worker.min.js.LICENSE.txt'])fs.copyFileSync(path.join('node_modules/tesseract.js/dist',file),path.join(out,file));
