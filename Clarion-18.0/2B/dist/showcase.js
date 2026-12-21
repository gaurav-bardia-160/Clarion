(() => {
  'use strict';
  const {RelayImpact:core,RelayMemory:memory,RelayFirewall:gate,RelayCommitments:promises,
    ClareonOperations:privacy,ClareonDocuments:docs,ClareonMessages:messages}=globalThis;
  function read(input,kind) {
    const result=globalThis.RelayIntake.inspect(input,kind);
    if (result.candidates?.length!==1 || result.candidates[0].missing.length)
      throw new Error('Check '+input.name+' fields '+(result.candidates?.[0]?.missing || result.error));
    const row=result.candidates[0].record;
    if (input.message) row.origin=globalThis.ClareonInbox.provenance(input);
    return row;
  }
  // Every run uses a new, in-memory workspace. Only synthetic import inputs are fixed.
  async function scenario(quantity=8) {
    if (!Number.isInteger(quantity) || quantity<1 || quantity>9) throw new Error('Choose 1 to 9 units.');
    const chat=async(units,time)=>{
      const conversation='01/12/26, '+time+' - Iris: Order ID: AT-817\nCustomer: Elm Works\nSKU: LK-102\nQuantity: '+units+'\nCurrency: USD';
      const [input]=await messages.identify(messages.prepare({channel:'WhatsApp export',conversation,sender:'Iris',first:1,subject:'',label:''}));
      return read(input,'order');
    };
    const agreement='We will reduce the rate from USD 12 to USD 10 per unit.';
    const body=['Quote ID: AQ-701','Supplier: Arbor Parts','Order ID: AT-817','SKU: LK-102','Available: 20',
      'Unit price: 10.00','Freight: 0','Currency: USD','Width: 5 cm','Document date: 2026-12-02',agreement].join('\n');
    const mail={id:'sample-Q7',labelIds:['QUOTES'],payload:{headers:[{name:'From',value:'Arbor <quotes@arbor.example>'},
      {name:'Subject',value:'Supplier quote for AT-817'}],mimeType:'text/plain',body:{data:btoa(body)}}};
    const [email]=await messages.identify(messages.prepare({channel:'Gmail JSON',conversation:JSON.stringify(mail),
      label:'QUOTES',sender:'quotes@arbor.example',first:1,subject:'Supplier quote'}));
    const original=await chat(10,'09:00'), offer=read(email,'quote');
    const spec=core.makeRecord('spec',{sku:'LK-102',title:'Lock bracket',width:'50 mm'},'Engineering sheet');
    let data=memory.save(memory.blank(),[original,offer,spec]);
    data=memory.approve(data,spec.id,'Sample engineer','Verified drawing');
    data=gate.approveQuote(data,offer.id,{revision:1,author:'Sample buyer',note:'Checked supplier terms.'});
    data=promises.save(data,{kind:'Discount',author:'Sample buyer',summary:agreement,source:email.text,quote:agreement,
      supplier:offer.fields.supplier,orderId:offer.fields.orderId,due:'2026-12-04'});
    const receipt=read({name:'receipt.csv',text:'Goods receipt number,Purchase order,SKU,Supplier,Accepted units,Rejected units,Document date\nR-831,AT-817,LK-102,Arbor Parts,'+quantity+',0,2026-12-06'},'receipt');
    const purchase=(units,total,name)=>read({name,text:['Invoice no: AB-172','Supplier: Arbor Parts','Order ID: AT-817',
      'Quote ID: AQ-701','SKU: LK-102','Quantity: '+units,'Subtotal: '+total,'Tax: 0','Total: '+total,
      'Currency: USD','Document date: 2026-12-07'].join('\n')},'invoice');
    const bad=purchase(10,120,'Original invoice.txt');
    data=memory.save(data,[await chat(quantity,'11:30'),receipt,bad]);
    const order=data.records.find(r=>r.id===original.id);
    const before=gate.evaluate(data,bad.id);
    const transaction=globalThis.ClareonTransactions.reconstruct(data,bad.id);
    const mismatch=transaction.issues.find(i=>i.kind==='excess-billed') || transaction.issues.find(i=>i.kind==='quote-variance');
    let block='';
    try { gate.reviewInvoice(data,bad.id,{author:'Sample reviewer',note:'Synthetic approval check',signature:before.signature,status:'Approved'}); }
    catch(error) {block=error.message;}
    if (!block || !mismatch) throw new Error('Check revised order and invoice evidence.');
    const draft=docs.letter(data,bad.id,mismatch.id);
    const promise=promises.build(data)[0];
    const correction=purchase(quantity,quantity*10,'Supplier revision.txt');
    let fixed=memory.save(data,[correction]);
    const pending=gate.evaluate(fixed,bad.id);
    const difference=core.amount(bad.fields.total)-core.amount(correction.fields.total);
    if (pending.checks.some(c=>c.name==='Approved price' && c.state==='Verified') && pending.checks.every(c=>c.state==='Verified' || c.name==='Unverified supplier commitment')) fixed=promises.update(fixed,promise.id,{status:'Fulfilled',author:'Sample reviewer',revision:promise.revision,
      evidenceId:bad.id,note:'Matched the corrected invoice to the approved quote and receipt.'});
    const after=gate.evaluate(fixed,bad.id);
    const result=privacy.inspect(privacy.saveReview(fixed,{revision:'0',record:bad.id,references:'on',quantity:'on'}),bad.id);
    return {reviewCopy:fixed,original,order,offer,bad,correction,receipt,promise,outcome:promises.build(fixed)[0],before,after,block,difference,draft,
      obsolete:docs.stale(fixed,draft),linked:[...transaction.linked.keys()].map(id=>data.records.find(row=>row.id===id)?.label),
      request:result.request,excluded:result.fields.filter(row=>row.reason.startsWith('Excluded')).length};
  }
  function panel(ui,state) {
    const {esc,button}=ui;
    if (!state.show) return '';
    if (state.show.loading) return '<p>Reading synthetic samples locally…</p>';
    const {data:r,index}=state.show;
    if (!r) return '<p>'+esc(state.show.error)+'</p>'+button('Close demo','show-stop');
    const money=v=>core.money(v,r.bad.fields.currency);
    const pages=[
      ['Match the incoming order',r.original.source,r.original.fields.customer+' / '+r.original.label+' / '+r.original.fields.quantity+' units of '+r.original.fields.sku,
        r.offer.source,r.offer.label+' / '+r.offer.fields.supplier+' / '+money(core.amount(r.offer.fields.unitPrice))+' per unit',r.promise.quote],
      ['Review the revised quantity',r.order.source,'Order revision '+r.order.revision+' / '+r.order.fields.quantity+' required / '+r.receipt.fields.accepted+' accepted',
        r.bad.label+' / '+r.bad.fields.quantity+' invoiced / '+money(core.amount(r.bad.fields.total)),'Linked evidence • '+r.linked.join(' / '),
        r.promise.kind+' commitment • '+r.promise.status],
      ['Test the approval rule',r.before.state,...r.before.checks.filter(c=>c.state==='Contradictory').map(c=>c.name+' • '+c.evidence.join(' ')),
        'Approval attempt • '+r.block, 'Expected subtotal at agreed terms • '+money(core.integer(r.order.fields.quantity)*core.amount(r.offer.fields.unitPrice)+core.amount(r.offer.fields.fees))],
      ['Prepare a correction',r.draft.subject,r.draft.text,r.promise.quote,'Local draft only. Nothing sent.'],
      ['Import the corrected invoice',r.correction.source+' / '+r.correction.fields.quantity+' units / '+money(core.amount(r.correction.fields.total)),
        'Invoice decrease • '+money(r.difference),'Verification • '+r.after.state,'Commitment review • '+r.outcome.status,
        'Old draft • '+(r.obsolete?'Obsolete':'Current'),'A human still decides whether to approve the invoice.'],
      ['Review the Privacy Gateway',r.excluded+' fields excluded. Only aliases and permitted quantities are enabled.',
        JSON.stringify(r.request,null,2),'Local preview only. No model or cloud service was called.']
    ];
    const [title,...lines]=pages[index];
    const sample='SKU '+r.order.fields.sku+' '+r.original.fields.quantity+' pcs\nSKU '+r.order.fields.sku+' अब '+r.order.fields.quantity+' पीस';
    const translation=globalThis.ClareonConnected?.showLines(sample,esc);
    const captions=['Intake','Revision','Approval','Correction','Recheck','Privacy'];
    const steps=captions.map((s,i)=>'<li '+(index===i?'aria-current="step"':'')+'>'+String(i+1).padStart(2,'0')+' · '+s+'</li>').join('');
    return `<header class="business-head"><div><h1>Meridian Works</h1><p>Demonstration company · Temporary records only</p></div></header><ol class="show-steps">${steps}</ol><section class="panel business-panel"><div class="panel-heading"><h2>Offline demo · ${index+1} / ${pages.length}</h2>${button('Close demo','show-stop')}</div>
      <div class="business-body" data-show style="overflow-wrap:anywhere"><p>Synthetic workspace · Deterministic checks · Sample reviewer decisions</p>
      ${index===0?(globalThis.ClareonAiWorkspace?.demoPanel()||''):''}<h3>${esc(title)}</h3>${index===1&&translation?'<div class="revision-exhibit"><strong>Cross-check the revised order · Hindi and English</strong><p>'+esc(sample)+'</p>'+translation+'</div>':''}${lines.map(line=>'<p class="letter-text">'+esc(line)+'</p>').join('')}${index===4?(r.reviewed?'<p class="review-record" role="status">Sample approval recorded by '+esc(r.reviewed.author)+' · Demonstration only</p>':button('Approve corrected sample as reviewer','show-review')):''}
      <div class="page-actions">${index?button('Back','show-back'):''}
      ${index<pages.length-1?button('Next step','show-next','',true):button('Restart demo','show-start')}</div>
      </div></section>`;
  }
  globalThis.ClareonShowcase=Object.freeze({scenario,panel});
})();
