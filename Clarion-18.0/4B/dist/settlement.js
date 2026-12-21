(() => {
  'use strict';
  const core=globalThis.RelayImpact, docs=globalThis.ClareonDocuments;
  const now=()=>new Date().toISOString();
  const clean=v=>String(v ?? '').trim();
  const lookup=(file,id)=>docs.current(file).find(row=>row.id===id);
  const entries=file=>file.returns ?? [];
  const key=v=>clean(v).normalize('NFKC').toLowerCase();
  function proof(values) {
    const author=clean(values.author), reference=clean(values.reference);
    if (!author || !reference || author.length>80 || reference.length>180) throw new Error('A reviewer and evidence reference are required.');
    return {author,reference,at:now(),id:crypto.randomUUID()};
  }
  function money(raw,currency) {
    const n=core.amount(raw);
    if (!n || n<0 || n>1e14 || core.declaredCurrency({amount:raw,currency})!==currency)
      throw new Error('Check the positive amount and currency.');
    return n;
  }
  function advance(file,v) {
    const order=file.records.find(row=>row.type==='order' && row.id===v.order);
    const currency=order && core.declaredCurrency(order.fields);
    const event=proof(v);
    if (!order || !order.fields.customer || !currency || !globalThis.RelaySourcing.active(order) || order.revision!==Number(v.revision))
      throw new Error('Check the active order, customer, revision and explicit currency.');
    const prior=file.advances ?? [];
    if (prior.some(item=>key(item.reference)===key(event.reference))) throw new Error('This advance reference already exists.');
    const item={...event,order:order.id,version:order.revision,customer:order.fields.customer,currency,cents:money(v.amount,currency)};
    return {...file,advances:[...prior,item]};
  }
  function available(file,doc) {
    return (file.advances ?? []).filter(row=>row.customer===doc.customer && row.currency===doc.currency &&
      doc.lines.some(line=>line.id===row.order) && doc.sources.some(src=>src.id===row.order && src.revision===row.version) &&
      !docs.current(file).some(other=>other.status!=='Cancelled' && other.id!==doc.id && other.advanceId===row.id));
  }
  function allocated(file,doc) {
    return (file.advances ?? []).find(row=>row.id===doc.advanceId)?.cents || 0;
  }
  function validateAdvance(file,doc,totals) {
    if (!doc.advanceId) return;
    const entry=available(file,doc).find(row=>row.id===doc.advanceId);
    if (!entry || entry.cents>totals.total || entry.cents!==doc.advanceCents) throw new Error('Advance unavailable, already allocated or larger than this invoice.');
  }
  function returned(file,values) {
    const doc=lookup(file,values.document), units=core.integer(values.units);
    const event=proof(values), reason=clean(values.reason);
    if (doc?.status!=='Approved' || ![docs.sale,docs.purchase].includes(doc.kind) || doc.revision!==Number(values.revision) ||
        !units || units<0 || !reason || reason.length>300) throw new Error('Select an approved document, return quantity and reason.');
    event.review=globalThis.ClareonWorkflow?.approval(file,{kind:'Return'},0,event.author,'');
    const line=doc.totals.lines.find(row=>row.id===values.line);
    if (!line) throw new Error('Check the original document line.');
    if (entries(file).some(r=>key(r.reference)===key(event.reference) && r.line===line.id))
      throw new Error('This return reference is already recorded for this line.');
    const prior=entries(file).filter(row=>row.document===doc.id && row.line===line.id).reduce((n,r)=>n+r.units,0);
    const count=core.integer(line.quantity);
    if (prior+units>count) throw new Error('Returns exceed the original units.');
    if (doc.kind===docs.purchase) {
      const accepted=file.records.filter(r=>r.type==='receipt' && r.fields.orderId===doc.order && r.fields.sku===line.sku && r.fields.supplier===doc.seller)
        .reduce((n,r)=>n+core.integer(r.fields.accepted),0);
      if (prior+units>accepted) throw new Error('Supplier returns exceed recorded accepted units.');
    }
    // Allocate net and tax by cumulative share so a final return consumes every residual cent.
    const share=amount=>{
      const upto=q=>Number((2n*BigInt(amount)*BigInt(q)+BigInt(count))/(2n*BigInt(count)));
      return upto(prior+units)-upto(prior);
    };
    const net=share(line.net), tax=share(line.lineTax);
    const entry={...event,document:doc.id,revision:doc.revision,line:line.id,units,reason,net,tax,total:net+tax,
      kind:doc.kind===docs.sale?'Credit note':'Debit note'};
    return {...file,returns:[...entries(file),entry]};
  }
  function note(file,id,exclude) {
    const row=entries(file).find(r=>r.id===id);
    const base=row && lookup(file,row.document);
    if (!base || base.status!=='Approved' || base.revision!==row.revision) throw new Error('Recheck the original document.');
    if (docs.current(file).some(item=>item.returnId===id && item.id!==exclude && item.status!=='Cancelled'))
      throw new Error('A note already covers this return.');
    const original=base.totals.lines.find(line=>line.id===row.line);
    const gross=core.amount(original.price)*row.units;
    if (!row.total) throw new Error("Zero-value return. Review manually.");
    const line={...original,quantity:String(row.units),net:row.net,lineTax:row.tax,total:row.total,discount:((gross-row.net)/100).toFixed(2)};
    const totals={lines:[line],subtotal:gross,discount:gross-row.net,tax:row.tax,total:row.total,freight:0,charges:0};
    const {seller,sellerTax,sellerAddress,customer,buyerAddress,buyerTax,currency,order,root,sources}=base;
    return {kind:row.kind,seller,sellerTax,sellerAddress,customer,buyerAddress,buyerTax,currency,order,root,sources,
      number:docs.nextNumber(file,row.kind,row.kind==='Credit note'?'CN':'DN'),date:globalThis.RelayActions.today(),
      returnId:id,baseId:base.id,baseNumber:base.number,returnReference:row.reference,
      footer:file.documentSettings?.footer,lines:[line],totals};
  }
  function checkNote(file,draft) {
    const generated=note(file,draft.returnId,draft.id);
    for(const field of ['kind','seller','sellerTax','sellerAddress','buyerTax','buyerAddress','customer','currency','order','root','baseId','baseNumber','returnReference','lines','totals','sources'])
      if (JSON.stringify(generated[field])!==JSON.stringify(draft[field])) throw new Error('The adjustment must match the recorded return.');
    return generated.totals;
  }
  function credit(file,base) {
    return docs.current(file).filter(doc=>doc.baseId===base.id && doc.status==='Approved' && doc.kind==='Credit note')
      .reduce((n,doc)=>n+doc.totals.total,0);
  }
  function reconcile(file,v) {
    const item=lookup(file,v.id), event=proof(v);
    if (!item?.returnId || item.status!=='Approved' || item.revision!==Number(v.revision)) throw new Error('Open the approved adjustment.');
    const lines=file.adjustments ?? [];
    if (lines.some(row=>row.document===item.id || key(row.reference)===key(event.reference))) throw new Error('This adjustment or external reference is already matched.');
    if (money(v.amount,item.currency)!==item.totals.total) throw new Error('The ledger amount differs from the approved note.');
    return {...file,adjustments:[...lines,{...event,document:item.id,cents:item.totals.total,currency:item.currency}]};
  }
  function gaps(file) {
    const rows=[], documents=docs.current(file);
    for (const entry of entries(file)) {
      const base=documents.find(row=>row.id===entry.document);
      const item=documents.find(row=>row.returnId===entry.id && row.status!=='Cancelled');
      if (!base || item?.status==='Draft' || item && file.adjustments?.some(row=>row.document===item.id)) continue;
      rows.push({key:'return:'+entry.id,id:item?.id || entry.id,route:item?'view-document':'note-new',group:'Finance',rank:2,
        title:entry.kind+' / '+base.number,status:item?'Ledger evidence needed':'Return awaiting adjustment',
        context:[entry.reference,entry.units+' units',core.money(entry.total,base.currency)].join(' / '),
        detail:item?'Match the approved amount against external evidence.':'Check the return and prepare the missing note. No external adjustment is assumed.'});
    }
    return rows;
  }
  globalThis.ClareonSettlement=Object.freeze({advance,available,allocated,validateAdvance,returned,note,checkNote,credit,reconcile,gaps});
})();
