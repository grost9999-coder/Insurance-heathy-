const fs=require('node:fs'),{execFileSync}=require('node:child_process');
const revision=execFileSync('git',['rev-parse','--short','HEAD'],{encoding:'utf8'}).trim();
fs.writeFileSync('www/build-info.js','globalThis.PolicyBuildInfo='+JSON.stringify({revision,searchVersion:'2.1'})+';\n');
console.log('Bundling product search 2.1, revision '+revision);
