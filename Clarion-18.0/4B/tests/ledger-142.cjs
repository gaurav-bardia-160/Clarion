'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync(require('node:path').join(process.env.CLAREON_142_ROOT||'.',name+'.md'),'utf8').replaceAll('\r\n','\n');
const [current,history]=read('IMPLEMENTATION-CHECKLIST').split('## Historical master text');
const parse=text=>[...text.matchAll(/^- \[([ x])\] (\d+\.\d+) · (Met|Open|External|Deferred) · (.+)$/gm)].map(([,check,id,status,wording])=>({id,status,wording,check}));
const rows=parse(current),newIds=[...read('ACCEPTANCE-EVIDENCE').split('## Prior acceptance evidence')[0].matchAll(/^## (\d+\.\d+) · Open → Met/gm)].map(m=>m[1]);
assert.equal(rows.length,854);
assert.equal(new Set(rows.map(r=>r.id)).size,854);
assert.equal(new Set(newIds).size,32);
assert.equal(newIds.length,32);
const historical='2.03 2.04 2.09 4.01 4.13 4.15 24.02 36.13 45.03'.split(' ');
const met=r=>r.status==='Met';
assert(rows.every(r=>met(r)===(r.check==='x')));
assert.equal(rows.filter(met).length,820);
const applicable=rows.filter(r=>!historical.includes(r.id));
assert.equal(applicable.length,845);assert.equal(applicable.filter(met).length,813);
for(const [key,n] of Object.entries({Open:15,Deferred:15,External:4}))assert.equal(rows.filter(r=>r.status===key).length,n);
assert.equal(Array.from({length:45},(_,i)=>rows.filter(r=>parseInt(r.id)===i+1)).filter(g=>g.length&&g.every(met)).length,29);
if(process.argv[2]){
 const [last,body]=fs.readFileSync(process.argv[2],'utf8').replaceAll('\r\n','\n').split('## Historical master text');
 assert.equal(history.trimEnd(),body.trimEnd());
 const old=parse(last);
 assert.equal(old.length,854);
 rows.forEach((r,i)=>{
   assert.equal(r.id,old[i].id);
   assert.equal(r.wording,old[i].wording);
   if(newIds.includes(r.id)){assert.equal(old[i].status,'Open');assert(met(r));}
   else assert.equal(r.status,old[i].status);
 });
 console.log('All original lines, prior statuses outside the 32 changes, supersession set and historical body checked against 14.1.');
}
console.log('14.2 verified. Original 820/854. Applicable 813/845. Complete sections 29/45. Open 15, deferred 15, external 4.');
