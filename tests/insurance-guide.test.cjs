const {test}=require('node:test'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const guide=require('../www/insurance-guide.js');
test('everyday concerns find distinct insurance categories and explain common claim misconceptions',()=>{
 assert.ok(guide.search('住院').some(p=>p.id==='expense'));
 assert.ok(guide.search('癌症').some(p=>p.id==='cancer'));
 assert.ok(guide.search('骨折').some(p=>p.id==='accident'));
 assert.ok(guide.search('重大疾病').some(p=>p.id==='critical'));
 assert.ok(guide.search('重大傷病').some(p=>p.id==='illness'));
 assert.match(guide.products.find(p=>p.id==='care').meaning,/認定不同/);
 assert.match(guide.products.find(p=>p.id==='expense').meaning,/不是一定/);
 assert.match(guide.products.find(p=>p.id==='investment').meaning,/可能虧損/);
 assert.deepEqual(guide.search('<script>'),[]);
});
test('guide supports no-client reading, search, reset, claims steps and explicit personal navigation',()=>{
 const dom=new JSDOM('<button id="launch">開啟</button>'),d=dom.window.document;let navigations=0;const ui=guide.mount(d,()=>navigations++);
 ui.open(false);const dialog=d.querySelector('dialog');assert.equal(dialog.open,true);assert.equal(dialog.querySelectorAll('article').length,13);
 const input=d.querySelector('[data-guide-search]');input.value='不存在的險種';input.dispatchEvent(new dom.window.Event('input'));assert.equal(dialog.querySelectorAll('article').length,0);assert.match(d.querySelector('[data-guide-count]').textContent,/沒有相符/);
 [...dialog.querySelectorAll('[data-guide-topics] button')].find(b=>b.textContent==='癌症').click();assert.ok(dialog.querySelectorAll('article').length>0);assert.equal(input.value,'癌症');
 assert.equal(d.querySelectorAll('[data-guide-steps] li').length,5);assert.equal(navigations,0);d.querySelector('[data-guide-personal]').click();assert.equal(navigations,1);assert.equal(dialog.open,false);
 ui.open(true);assert.equal(input.value,'');assert.match(d.querySelector('[data-guide-personal-note]').textContent,/待確認/);assert.equal(dialog.querySelectorAll('article').length,13);
 for(const a of dialog.querySelectorAll('a')){assert.equal(new URL(a.href).protocol,'https:');assert.match(a.rel,/noopener/);}
 ui.close();dom.window.close();
});
