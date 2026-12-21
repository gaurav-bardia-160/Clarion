for(const mod of ['brand','engine','impact','intake','memory','sourcing','actions','revisions','firewall','commitments','suppliers','transactions','directory','documents','settlement','workflow','attention','services','operations','messages','inbox','showcase']) require('../dist/'+mod+'.js');
const assert=require('node:assert/strict');
const services=ClareonServices,ops=ClareonOperations;
const invoice=RelayImpact.makeRecord('invoice',{invoiceId:'AA-55',supplier:'Pike',quantity:'5',currency:'USD',total:'34',tax:'1',subtotal:'30'});
const source=RelayMemory.save(RelayMemory.blank(),[invoice]);
const file=ops.saveReview(source,{record:invoice.id,references:'on',revision:0,quantity:'on',difference:'on'});
file.records[0].fields.notes={address:'Private Street'};
file.records[0].fields.attachments=[{path:'Secret'}];
file.records[0].origin={token:'Secret'};
file.events[0].record.fields.private='Private history';
file.records[0].fields.supplier='Pike and Secret';
const profile=services.edition('Offline');
const view=services.workspace(file,profile,services.actions);
assert.equal(view.available.length,31);
for (const key of services.actions) {
  assert.ok(services.contracts[key].output);
  assert.throws(()=>view.execute(key,{unsafe:'Secret'}),/Invalid/);
}
const req=view.execute('privacy',{id:invoice.id});
assert.ok(ops.validRequest(req));
assert.doesNotMatch(JSON.stringify(req),/Private|Secret|AA-55|Pike|token|history|attachments/);
for (const field of [{supplier:'Supplier 1 Secret'},{quantity:['5']},{comments:'private'},{difference:{minorUnits:1,currency:'USD',secret:42}}])
  assert.equal(ops.validRequest({...req,records:[{type:'invoice',fields:field}]}),false);
const finding=RelayActions.build(file)[0];
const preview=view.execute('assignment',{id:finding.id,assignee:'Dan'});
assert.throws(()=>view.commitAssignment(preview,'Confirm assignment'),/approval/);
const scoped=services.workspace(file,profile,['assignment','assign']);
assert.throws(()=>scoped.commitAssignment(preview,'no'),/approval/);
const next=scoped.commitAssignment(preview,'Confirm assignment');
assert.equal(next.actions[finding.id].assignee,'Dan');
assert.throws(()=>services.workspace(next,profile,['assignment','assign']).commitAssignment(preview,'Confirm assignment'),/changed/);
console.log('Passed 31 action input checks, privacy payload screening and stale assignment rejection.');