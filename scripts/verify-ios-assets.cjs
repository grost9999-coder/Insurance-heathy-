const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const files=['index.html','policy-ocr.js','policy-review.js','product-catalog.js','product-catalog-data.js','build-info.js'];
for(const file of files){const source=fs.readFileSync(path.join('www',file)),bundled=fs.readFileSync(path.join('ios/App/App/public',file));if(!source.equals(bundled))throw Error('iOS bundled asset is outdated: '+file);console.log('Verified bundled asset: '+file+' '+crypto.createHash('sha256').update(source).digest('hex').slice(0,12));}
