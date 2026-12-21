'use strict';
const assert=require('node:assert/strict');
require('../dist/impact');
const check=RelayImpact.reconciliation;
const row={id:'A',reference:'Bank 1',status:'Approved',type:'Receipt',amount:'10.12',total:1012,currency:'INR',lines:[{id:'1',amount:'10',cents:1000},{id:'2',amount:'0.12',cents:12}]};
const other={...row,id:'B',reference:'Bank 2'};
const negative=row.lines.map(r=>({...r,cents:-r.cents}));
assert.deepEqual(check([row,other]),{issues:[],groups:['INR / Approved / Receipt / 20.24']});
assert.deepEqual(check([row,{...other,currency:'USD',type:'Refund',lines:negative,status:'Pending'}]).groups,['INR / Approved / Receipt / 10.12','USD / Pending / Refund / 10.12']);
assert.deepEqual(check([{...row,type:'Reversal',lines:negative}]).groups,['INR / Approved / Reversal / 10.12']);
for(const patch of [{lines:negative},{total:1000},{amount:'USD 10.12'},{currency:'XYZ'},{lines:[row.lines[0]]},{lines:[row.lines[0],{...row.lines[1],id:'1'}]},{lines:[row.lines[0],{...row.lines[1],amount:'USD 0.12'}]},{status:'Other'},{type:'Other'}]){
 const result=check([{...row,...patch}]);assert.equal(result.issues.length,1);assert.equal(result.groups.length,0);
}
for(const patch of [{id:'A'},{reference:' BANK 1 '}])assert.equal(check([row,{...other,...patch}]).issues.length,2);
console.log('Historical reconciliation passed. Split, refund, reversal, status, mixed currency, duplicate and allocation checks.');

const invoice={id:'doc',revision:3,kind:'Sales invoice',number:'SI-813',status:'Approved',customer:'Aria',seller:'S',currency:'USD'};
const movement={id:'m',type:'Receipt',reference:'BA-88',party:'Aria',issuer:'S',status:'Approved',currency:'USD',amount:'1.05',lines:[{id:'doc',number:'SI-813',revision:3,amount:'1.05',cents:105}]};
const rev={...movement,id:'rev',reference:'BA-89',type:'Reversal',original:'m',lines:[{...movement.lines[0],cents:-105}]};
const warnings=(cashJournal,extra={})=>RelayImpact.allocationWarnings({documents:[invoice],cashJournal,...extra});
assert.deepEqual(warnings([movement,rev]),[]);
assert(warnings([rev]).length>=2);
assert(warnings([movement,rev,{...rev,id:'z',reference:'BA-90'}]).some(w=>w.reason.includes('unreversed')));
for(const patch of [{revision:2},{status:'Draft'},{customer:'other'},{currency:'GBP'}])assert(warnings([movement],{documents:[{...invoice,...patch}]}).length);
assert(warnings([movement],{records:[{type:'payment',fields:{paymentId:' ba-88 '}}]}).length);
assert(warnings([{...movement,status:'Pending'}]).length);
console.log('Source revision, duplicate payment, party, approval, currency, pending, reversal origin and unbalanced movement checks passed.');
