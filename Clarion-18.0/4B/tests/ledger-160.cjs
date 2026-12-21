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
   assert.equal(r[3],old[i][3]);
 });
 const history=hybrid(read(process.argv[2]+'/HYBRID-ACCEPTANCE.md'));assert.equal(history.length,h.length);
 h.forEach((r,i)=>{for(const k of [1,2,3,4])assert.equal(r[k],history[i][k]);});
 console.log('Compared 15.0 wording, statuses, original and Hybrid IDs and historical master text.');
}
const checks=[...read('PHASE5-ACCEPTANCE.md').matchAll(/^\| P(\d+) \| ([\d,]+) \| (Pass|Open) \| (.*?) \| (.*?) \|/gm)];
assert.equal(checks.length,40);
const sections=new Set();
checks.forEach((r,i)=>{
 assert.equal(+r[1],i+1);assert.equal(r[3],'Pass');
 r[2].split(',').forEach(s=>sections.add(+s));
 assert(r[4]&&r[5]);
 if(i===39)assert(r[5].includes('archive-verification.txt'));
 else {
   const matches=[...r[5].matchAll(/\((evidence\/[-a-z0-9]+\.log)\)/g)];assert(matches.length);
   for(const [,file] of matches)assert(read(file).trim());
 }
});
for(let i=1;i<=21;i++)assert(sections.has(i));
console.log('16.0 verified. 40/40 local Phase 5 checks. 822/854 original, 815/845 applicable, 30/45 sections, 41/52 Hybrid.');
