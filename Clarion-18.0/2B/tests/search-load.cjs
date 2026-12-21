'use strict';
const assert=require('node:assert/strict');
for(const name of ['brand','engine','impact','intake','memory','sourcing','actions','revisions','firewall','commitments','suppliers','transactions','directory','documents','settlement','ledger','letters','workflow','attention','services','operations'])require('../dist/'+name);
const file=RelayMemory.blank();
file.records=Array.from({length:3000},(_,i)=>RelayImpact.makeRecord('order',{orderId:'TEST-'+(10000+i),sku:'ITEM-'+i,customer:'Test '+i,quantity:'2',currency:'USD',unitPrice:'12'}));
const api=ClareonServices.workspace(file,ClareonOperations.edition,['find']);
const times=[];
for(let i=0;i<50;i++){
 const t=performance.now(),hits=api.execute('find',{query:'TEST-'+(12999-i)});
 times.push(performance.now()-t);assert.equal(hits.length,1);assert.equal(hits[0].fields.orderId,'TEST-'+(12999-i));
}
times.sort((a,b)=>a-b);console.log('3000 orders 50 verified searches median and p95 ms',times[24].toFixed(2),times[47].toFixed(2));