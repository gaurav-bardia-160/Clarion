'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const dir=process.argv[2]||'evidence';
const read=name=>fs.readFileSync(path.join(dir,name+'.log'),'utf8').replaceAll('\r','').trim();
const status=read('status').split('\n').map(r=>r.split(' '));
const required='rules boundary gmail governance hybrid phase2-native vault opening company protected-upgrade activation-ui integrated scan-replay search-load upgrade commerce-ui master-ui offline platform decision-ui intake-review layout accessibility prefill automation background phase2-ui queue-ai ai-ui ai-benchmark heldout lifecycle connected-ui protected-timing admin admin-ui notifications updates'.split(' ');
assert.deepEqual(status.map(r=>r[0]).sort(),required.sort());
for(const [group,code] of status){
 assert.equal(code,'0',group);assert(read(group).length>0,group);
}
for(const [name,count,questions,calls] of [['ai-benchmark',31,3,1],['heldout',40,14,3]]){
 const rows=read(name).split('\n').filter(r=>r[0]==='{').map(r=>JSON.parse(r));
 const docs=rows.filter(r=>r.ai),actions=rows.filter(r=>r.question);
 assert.equal(docs.length,name==='heldout'?12:8);
 for(const k of ['expected','correct','returned'])assert.equal(docs.reduce((a,r)=>a+r.ai[k],0),count);
 assert.equal(actions.length,questions);assert(actions.every(r=>r.correct&&r.expected===r.answer.operation));
 assert.equal(rows.filter(r=>r.status==='Completed').length,calls);
 assert(rows.every(r=>['Completed','Source rules'].includes(r.status)));
 console.log(name,count,'exact fields,',questions,'actions,',calls,'Qwen calls observed,',docs.reduce((a,r)=>a+r.wallMs,0),'ms aggregate document wall time');
}
assert.match(read('rules'),/"good":16,"n":16,"refs":25,"exact":25/);
assert.match(read('rules'),/expected: 16,\s*returned: 16,\s*tp: 16,\s*actionHits: 12/);
assert.match(read('hybrid'),/Passed 56 expected denials/);
assert.match(read('phase2-native'),/Denials 61 wire bytes 622/);
assert.match(read('vault'),/27 denials/);
assert.match(read('boundary'),/12\/12/);assert.match(read('boundary'),/Rejected 13/);
assert.match(read('protected-timing'),/Protected owner history/);
const demo=read('connected-ui'),duration=Number(demo.match(/Total through interpretation ms (\d+)/)[1]);
assert(duration>0&&duration<180000);assert.match(demo,/Zero browser egress attempts/);assert.match(demo,/appPeakBytes=\d+/);
const life=read('lifecycle');
for(const part of ['first Completed','second Completed','cancel Cancelled','failure Inference failed','shutdown'])assert(life.includes(part));
const samples=life.split('\n').filter(x=>x.includes(' sample ')).map(x=>x.split(' '));
const workers=new Set(samples.map(r=>+r[5]).filter(Boolean));
assert.equal(workers.size,5);assert(samples.slice(-5).every(r=>+r[2]===0&&+r[4]===0&&+r[5]===0));
console.log('Distinct worker processes',workers.size,'all absent in final five observations. Demo through interpretation',duration,'ms.');
assert.match(read('admin'),/First write recovered byte for byte/);
assert.match(read('admin'),/Denials 63/);
assert.match(read('admin-ui'),/Qwen digest.*zero live records passed/);
assert.match(read('notifications'),/Ten grouped alerts.*23 Help topics/);
assert.match(read('boundary'),/Both idle and absolute session expiry enforced/);
assert.match(read('updates'),/Rejections 17.*rollback verified/);
assert.match(read('updates'),/Separate model channel staged, installed and rolled back/);
assert.match(read('protected-upgrade'),/second restart passed/);
assert.match(read('upgrade'),/Prior binary record preserved/);
assert.match(read('company'),/Passed seven native roles/);
assert.match(read('ai-ui'),/actual local inference/);
assert.match(read('background'),/"queue":9/);
console.log(required.length,'execution groups verified.');
