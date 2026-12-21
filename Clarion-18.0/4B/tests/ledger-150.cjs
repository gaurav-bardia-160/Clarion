'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync(name,'utf8').replaceAll('\r\n','\n');
const rows=s=>[...s.split('## Historical master text')[0].matchAll(/^- \[([ x])\] (\d+\.\d+) · (Met|Open|External|Deferred) · (.*)$/gm)];
const current=read('IMPLEMENTATION-CHECKLIST.md'),list=rows(current);
const met=r=>r[3]==='Met',superseded='2.03 2.04 2.09 4.01 4.13 4.15 24.02 36.13 45.03'.split(' ');
assert.equal(list.length,854);assert.equal(new Set(list.map(r=>r[2])).size,854);
assert(list.every(r=>met(r)===(r[1]==='x')));
for(const [status,count] of Object.entries({Met:822,Deferred:9,Open:15,External:8}))assert.equal(list.filter(r=>r[3]===status).length,count);
const applicable=list.filter(r=>!superseded.includes(r[2]));
assert.equal(applicable.length,845);assert.equal(applicable.filter(met).length,815);
assert.equal(Array.from({length:45},(_,i)=>list.filter(r=>parseInt(r[2])===i+1)).filter(g=>g.length&&g.every(met)).length,30);
const hybrid=s=>[...s.matchAll(/^\| H(\d+) \| (.*?) \| (Open|Pass) \| (.*?) \|/gm)];
const h=hybrid(read('HYBRID-ACCEPTANCE.md'));
assert.equal(h.length,52);assert.equal(h.filter(r=>r[3]==='Pass').length,41);
if(process.argv[2]){
 const prior=read(process.argv[2]+'/IMPLEMENTATION-CHECKLIST.md');
 assert.equal(current.split('## Historical master text')[1].trimEnd(),prior.split('## Historical master text')[1].trimEnd());
 const old=rows(prior);assert.equal(old.length,list.length);
 list.forEach((r,i)=>{
   assert.equal(r[2],old[i][2]);assert.equal(r[4],old[i][4]);
   const changed=['4.09','33.13'].includes(r[2])?'Met':['4.08','4.11','5.12','7.23'].includes(r[2])?'External':null;
   if(changed)assert.equal(old[i][3],'Deferred');
   assert.equal(r[3],changed||old[i][3]);
 });
 const history=hybrid(read(process.argv[2]+'/HYBRID-ACCEPTANCE.md'));assert.equal(history.length,h.length);
 h.forEach((r,i)=>{
  for(const k of [1,2,4])assert.equal(r[k],history[i][k]);
  assert.equal(r[3],[15,16,17,46].includes(i+1)?'Pass':history[i][3]);
 });
 console.log('14.2 comparison passed for all original and Hybrid IDs, criteria, status transitions and historical master text.');
}
console.log('15.0 verified. 822/854 original, 815/845 applicable, 30/45 sections, 41/52 Hybrid.');
