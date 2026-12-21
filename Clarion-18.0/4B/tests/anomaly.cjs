'use strict';
const assert=require('node:assert/strict');
require('../dist/engine');require('../dist/impact');require('../dist/anomaly');
const ml=ClareonAnomaly;
assert.equal(ml.score(Array(19).fill(15),190),null);
assert(ml.score(Array(25).fill(15),190).flag);
assert(!ml.score(Array(25).fill(15),15).flag);
let seed=91337;
const uniform=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
const data=[],truth=new Map();
for(let group=0;group<5;group++){
 for(let i=0;i<140;i++){
  const id=group+'-'+i;
  const event=i>=40&&[46,58,71,87,112,130].includes(i);
  const factor=event?[1.12,2.2,0.42,1.54,0.67,1.31][[46,58,71,87,112,130].indexOf(i)]:(i%37===0?1.3:1);
  const amount=(120+group*90)*(1+(uniform()-.5)*(.14+.06*group))*factor;
  data.push({type:'invoice',id,fields:{supplier:'S'+group,sku:'A1',currency:'USD',date:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),total:amount.toFixed(2)}});
  if(i>=40)truth.set(id,event);
 }
}
const scores=ml.inspect(data);
const test=scores.filter(r=>truth.has(r.id));
assert.equal(test.length,500);
let tp=0,fp=0,fn=0,tn=0;
const days=new Map(data.map(r=>[r.id,r.fields.date]));
for(const r of test){
 assert(r.refs.every(id=>days.get(id)<days.get(r.id)&&id.split('-')[0]===r.id.split('-')[0]));
 if(truth.get(r.id)){if(r.flag)tp++;else fn++;}else if(r.flag)fp++;else tn++;
}
const subset=ml.inspect(data.filter(r=>r.fields.date<'2025-04-01'));
assert.deepEqual(scores.filter(r=>days.get(r.id)<'2025-04-01'),subset);
console.log(JSON.stringify({tp,fp,fn,tn,reviewBurden:(tp+fp)/test.length,falsePositiveRate:fp/(tn+fp),recall:tp/(tp+fn)}));
