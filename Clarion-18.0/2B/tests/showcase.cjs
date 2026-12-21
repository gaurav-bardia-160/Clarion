for(const mod of ['brand','engine','impact','intake','memory','sourcing','actions','revisions','firewall','commitments','suppliers','transactions','directory','documents','settlement','workflow','attention','services','operations','messages','inbox','showcase']) require('../dist/'+mod+'.js');
const assert=require('node:assert/strict');
(async()=>{
  for (const n of [8,5,9]) {
    const r=await ClareonShowcase.scenario(n);
    assert.equal(r.order.revision,2);
    assert.match(r.original.source,/WhatsApp/);
    assert.match(r.offer.source,/Gmail/);
    assert.equal(r.linked.length,4);
    assert.equal(r.before.state,'Contradictory');
    assert.match(r.block,/requires all current checks/);
    assert.match(r.draft.text,/AB-172/);
    assert.equal(r.after.state,'Verified');
    assert.equal(r.difference,12000-n*1000);
    assert.equal(r.outcome.status,'Fulfilled');
    assert.ok(r.obsolete);
    assert.equal(r.request.records[0].fields.quantity,n);
    assert.doesNotMatch(JSON.stringify(r.request),/Elm Works|Arbor|LK-102|AT-817|AQ-701|AB-172|total|amount/);
  }
  console.log('Passed three imported quantity variants, policy block, revised evidence, commitment review and local preview.');
})();