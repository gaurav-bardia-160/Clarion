(() => {
  'use strict';
  const core = globalThis.RelayImpact;
  const { byId } = globalThis.ClareonTransactions;
  const sale = 'Sales invoice';
  const money = (value, currency) => core.money(value, currency);
  const current = file => [...new Map((file.documents ?? []).map(item => [item.id, item])).values()];
  const source = row => ({ id: row.id, revision: row.revision });
  const signature = sources => JSON.stringify(sources);
  const clean = value => String(value ?? '').trim();
  const exact = value => {
    if (!Number.isSafeInteger(value) || value < 0 || value > 100000000000000) throw new Error('The amount exceeds the supported range.');
    return value;
  };
  function cents(raw, field, currency) {
    const value = core.amount(raw);
    if (value === null || value < 0 || core.declaredCurrency({ currency, amount: raw }) !== currency) throw new Error('Check ' + field + ' and its currency.');
    return exact(value);
  }
  function calculate(input) {
    const { currency } = input;
    if (!['INR', 'USD', 'GBP', 'EUR'].includes(currency)) throw new Error('Confirm the invoice currency.');
    if (!input.lines?.length || input.lines.length > 100) throw new Error('Choose between 1 and 100 order lines.');
    let subtotal = 0, discount = 0, tax = 0;
    const lines = input.lines.map((line, index) => {
      const quantity = core.integer(line.quantity);
      if (!quantity || !clean(line.description)) throw new Error('Enter the description and positive whole units for line ' + (index + 1) + '.');
      const price = cents(line.price, 'unit price', currency);
      const gross = exact(quantity * price);
      const reduction = cents(line.discount || '0', 'line discount', currency);
      if (reduction > gross) throw new Error('The discount exceeds the line value.');
      const rate = clean(line.rate);
      if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(rate) || core.amount(rate) > 10000) throw new Error('Confirm each tax percentage from 0 to 100. Enter 0 explicitly if applicable.');
      const net = gross - reduction;
      const lineTax = Number((BigInt(net) * BigInt(core.amount(rate)) + 5000n) / 10000n);
      subtotal = exact(subtotal + gross);
      discount = exact(discount + reduction);
      tax = exact(tax + lineTax);
      return { ...line, net, lineTax, total: exact(net + lineTax) };
    });
    const freight = cents(input.freight || '0', 'freight', currency);
    const charges = cents(input.charges || '0', 'additional charges', currency);
    return { lines, subtotal, discount, tax, freight, charges, total: exact(subtotal - discount + tax + freight + charges) };
  }

  function group(file, root) {
    if (root?.type !== 'order' || !globalThis.RelaySourcing.active(root)) throw new Error('Choose an active customer order.');
    const f = root.fields;
    return file.records.filter(row => row.type === 'order' && globalThis.RelaySourcing.active(row) && (row.id === root.id ||
      (clean(f.customer) && clean(row.fields.customer) === clean(f.customer) && clean(row.fields.orderId) === clean(f.orderId))));
  }
  function allocations(file,order,exclude) {
    const lines=kind=>current(file).filter(doc=>doc.id!==exclude && doc.status!=='Cancelled' && doc.kind===kind)
      .flatMap(doc=>doc.lines.filter(line=>line.id===order.id).map(line=>({doc,units:core.integer(line.quantity)})));
    const sales=lines(sale), orders=lines(purchase);
    const sum=entries=>entries.reduce((n,row)=>exact(n+row.units),0);
    const ordered=core.integer(order.fields.quantity);
    const opening=(file.openingPositions||[]).flatMap(p=>p.lines).filter(l=>l.id===order.id).reduce((n,l)=>exact(n+core.integer(l.quantity)),0);
    const billed=opening+sum(sales.filter(row=>row.doc.status==='Approved'));
    const reserved=opening+sum(sales), committed=sum(orders);
    const accepted=file.records.filter(row=>row.type==='receipt' && row.fields.orderId===order.fields.orderId && row.fields.sku===order.fields.sku)
      .reduce((n,row)=>exact(n+core.integer(row.fields.accepted)),0);
    return {ordered,billed,reserved,committed,accepted,sales,orders,
      billable:ordered===null?null:ordered-reserved,available:ordered===null?null:ordered-accepted-committed};
  }
  function cancel(file,values) {
    const doc=current(file).find(item=>item.id===values.id);
    const reviewer=clean(values.reviewer),reason=clean(values.reason);
    if (!doc || doc.status==='Cancelled' || doc.revision!==Number(values.revision) || !reviewer || !reason)
      throw new Error('Reopen the current document and enter the reviewer and cancellation evidence.');
    if ((file.cashJournal || []).some(entry=>entry.status!=='Rejected' && entry.lines.some(line=>line.id===doc.id)) ||
        (file.correspondenceLog ?? []).some(entry=>entry.id===doc.id) ||
        (file.collections ?? []).some(item=>item.id===doc.id && item.cents) ||
        (file.returns ?? []).some(item=>item.document===doc.id) ||
        (file.confirmations ?? []).some(item=>item.id===doc.id) ||
        current(file).some(item=>item.status!=='Cancelled' && (item.quoteSource?.id===doc.id || item.saleId===doc.id)))
      throw new Error('Resolve linked payments, returns, confirmations or dependent documents before cancellation.');
    if (doc.status==='Approved') {
      if (doc.returnId || doc.advanceId) throw new Error('An approved adjustment or advance requires separate accounting review.');
      if (values.confirm!=='on') throw new Error('Confirm the original has been withdrawn externally before cancellation.');
      globalThis.ClareonWorkflow?.approval(file,doc,doc.totals?.total,reviewer,reason);
    }
    const event={...doc,revision:doc.revision+1,at:new Date().toISOString(),status:'Cancelled',reviewer,reason};
    return {...file,documents:[...file.documents,event]};
  }
  function template(file,values) {
    const old=file.documentSettings;
    if ((old?.revision || 0)!==Number(values.revision)) throw new Error('Settings changed. Reopen the document settings.');
    const prefixes={};
    for (const key of ['SI','PO','CQ','CN','DN']) {
      const prefix=clean(values[key] || key).toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9-]{0,14}$/.test(prefix) || Object.values(prefixes).some(other=>core.ref(other)===core.ref(prefix)))
        throw new Error('Use distinct prefixes of up to 15 letters, numbers or hyphens.');
      prefixes[key]=prefix;
    }
    const footer=clean(values.footer),terms=clean(values.terms),name=clean(values.name),address=clean(values.address),tax=clean(values.tax);
    if ([footer,terms,name,address,tax].some(v=>v.length>300) || !name) throw new Error('Enter your business name and limit each field to 300 characters.');
    const documentSettings={layout:values.layout==='Compact'?'Compact':'Standard',revision:Number(values.revision)+1,prefixes,footer,at:new Date().toISOString()};
    return {...file,seller:{name,address,tax,terms},documentSettings};
  }
  function prepare(file, id, exclude, full=false) {
    const root = byId(file, id);
    const orders = group(file, root);
    const codes = new Set(orders.map(row => core.declaredCurrency(row.fields)));
    const known = codes.size === 1 ? [...codes][0] : '';
    const number=nextNumber(file,sale,'SI');
    const remaining=new Map(orders.map(row=>[row.id,allocations(file,row,exclude)]));
    function priorRate(id) {
      if (full) return '';
      const previous=remaining.get(id).sales.filter(({doc})=>doc.status==='Approved' && !stale(file,doc));
      const rates=new Set(previous.map(({doc})=>doc.lines.find(line=>line.id===id).rate));
      return rates.size===1?[...rates][0]:'';
    }
    const included=full?orders:orders.filter(row=>{
      const a=remaining.get(row.id);
      return a.billable===null ? !a.reserved : a.billable>0;
    });
    if (!included.length) throw new Error('This order is already covered. Check saved drafts and invoices.');
    const catalogue = new Map(file.records.filter(row => row.type === 'spec' && row.approved && row.fields.title && row.fields.sku)
      .map(row => [row.fields.sku,row]));
    const knownPlaces=full?[]:orders.flatMap(row=>remaining.get(row.id).sales)
      .map(({doc})=>doc).filter(doc=>doc.status==='Approved' && doc.seller===file.seller?.name && doc.customer===root.fields.customer && doc.place && !stale(file,doc));
    const previousPlace=new Set(knownPlaces.map(doc=>doc.place)).size===1?knownPlaces[0]:null;
    const references = orders.filter(row => !row.fields.title && catalogue.has(row.fields.sku)).map(row => source(catalogue.get(row.fields.sku)));
    const buyer = globalThis.ClareonDirectory?.lookup(file,'Customer',root.fields.customer);
    const products = new Map(orders.map(({fields})=>[fields.sku,globalThis.ClareonDirectory?.lookup(file,'Product',fields.sku)]));
    const directoryRefs = [buyer,...products.values()].filter(Boolean).map(source);
    const draft={ kind: sale, root: id, layout:file.documentSettings?.layout,shipping:buyer?.shipping||'', place:previousPlace?.place, placeSource:previousPlace?source(previousPlace):undefined, buyerAddress:buyer?.address, buyerTax:buyer?.gstin, directoryRefs, sources: orders.map(source), number, footer:file.documentSettings?.footer, date: globalThis.RelayActions.today(),
      customer: root.fields.customer || '', order: root.fields.orderId, due: root.fields.due, references, currency: known || '',
      seller: file.seller?.name || '', sellerAddress: file.seller?.address || '', sellerTax: file.seller?.tax || '', terms: buyer?.terms || file.seller?.terms || '',
      lines: included.map(({ id, fields }) => ({ id, description: fields.title || catalogue.get(fields.sku)?.fields.title || products.get(fields.sku)?.name || fields.sku || '', sku: fields.sku, hsn:products.get(fields.sku)?.hsn,
        quantity: full ? fields.quantity || '' : String(remaining.get(id).billable ?? ''), price: fields.unitPrice || '', rate: priorRate(id), discount: '' })) };
    const orderTerms=[...new Set(included.map(r=>r.fields.paymentTerms).filter(Boolean))];
    if(orderTerms.length===1&&!buyer?.terms)draft.terms=orderTerms[0];
    if(globalThis.ClareonMaster){
      draft.fieldOrigins=ClareonMaster.prefill(file,draft);
      if(draft.fieldOrigins.terms.state==='Conflicting')draft.terms='';
    }
    return draft;
  }

  const quotation = 'Customer quotation', purchase = 'Purchase order';
  function nextNumber(file,kind,prefix) {
    prefix=file.documentSettings?.prefixes?.[prefix] || prefix;
    const used = new Set((file.documents ?? []).filter(item=>item.kind===kind).map(item=>core.ref(item.number)));
    for(const p of file.openingPositions||[])used.add(core.ref(p.number));
    let i=1, number;
    do { number=prefix+'-'+String(i++).padStart(5,'0'); } while (used.has(core.ref(number)));
    return number;
  }
  function offer(file,id) {
    const draft=prepare(file,id,undefined,true);
    return {...draft,kind:quotation,number:nextNumber(file,quotation,'CQ'),validThrough:''};
  }
  function convert(file,id) {
    const quote=current(file).find(item=>item.id===id && item.kind===quotation);
    if (!quote || quote.status!=='Approved' || stale(file,quote) || quote.validThrough<globalThis.RelayActions.today())
      throw new Error('Use a current, approved customer quotation within its validity period.');
    if (current(file).some(doc=>doc.kind===sale && doc.status!=='Cancelled' && doc.lines.some(line=>quote.lines.some(item=>item.id===line.id))))
      throw new Error('This order is already invoiced. Review the saved invoice.');
    const draft=prepare(file,quote.root);
    for (const field of ['customer','buyerAddress','shipping','buyerTax','seller','sellerAddress','sellerTax','place','terms','currency','freight','charges','lines','references','directoryRefs'])
      draft[field]=structuredClone(quote[field]);
    draft.quoteSource={id,revision:quote.revision,number:quote.number};
    if(globalThis.ClareonMaster)draft.fieldOrigins=ClareonMaster.prefill(file,draft);
    return draft;
  }
  function purchaseContext(file,id,exclude) {
    const row=byId(file,id), f=row?.fields;
    if (row?.type!=='quote' || !globalThis.RelayFirewall.isQuoteApproved(row,file.quoteApprovals?.[id]))
      throw new Error('Approve the current supplier quotation first.');
    const hold=core.supplierHold(file,f.supplier);
    if (hold) throw new Error(hold);
    const orders=file.records.filter(r=>r.type==='order' && r.fields.orderId===f.orderId && r.fields.sku===f.sku);
    const order=orders[0];
    if (!f.orderId || !f.sku || !f.quoteId || !f.supplier || orders.length!==1 || !globalThis.RelaySourcing.active(order))
      throw new Error('A unique active order line, supplier and quotation reference are required.');
    const currency=core.declaredCurrency(f);
    const available=core.integer(f.available), required=core.integer(order.fields.quantity);
    const minimum=f.minQuantity ? core.integer(f.minQuantity) : 1;
    if (!currency || !available || !required || !minimum || minimum>Math.min(available,required) ||
        !(core.amount(f.unitPrice)>0) || !(core.amount(f.fees)>=0 && core.amount(f.fees)!==null))
      throw new Error('Check price, explicit freight, currency, stock, minimum and required units.');
    if (f.validThrough && (core.date(f.validThrough)===null || core.date(f.validThrough)<core.date(globalThis.RelayActions.today())))
      throw new Error('Check quotation validity or request a renewal.');
    const receipts=file.records.filter(r=>r.type==='receipt' && r.fields.orderId===f.orderId && r.fields.sku===f.sku);
    const accepted=receipts.map(r=>core.integer(r.fields.accepted));
    const position=allocations(file,order,exclude);
    if (position.orders.some(item=>core.supplierKey(item.doc.seller)===core.supplierKey(f.supplier)))
      throw new Error('A purchase order already covers this supplier and order line. Review its revision.');
    const remaining=position.available;
    if (accepted.includes(null) || remaining<minimum) throw new Error('Recheck receipt quantities and remaining demand before ordering.');
    return {row,f,order,currency,minimum,maximum:Math.min(available,remaining),receipts};
  }
  function buy(file,id,exclude) {
    const {row,f,order,currency,maximum,receipts}=purchaseContext(file,id,exclude);
    const vendor=globalThis.ClareonDirectory?.lookup(file,'Supplier',f.supplier);
    const product=globalThis.ClareonDirectory?.lookup(file,'Product',f.sku);
    const buyer=file.seller;
    return {kind:purchase,layout:file.documentSettings?.layout,footer:file.documentSettings?.footer,number:nextNumber(file,purchase,'PO'),root:id,order:f.orderId,quoteNumber:f.quoteId,
      date:globalThis.RelayActions.today(),currency,customer:buyer?.name || '',buyerAddress:buyer?.address,buyerTax:buyer?.tax,
      seller:f.supplier,sellerAddress:vendor?.address,sellerTax:vendor?.gstin,terms:vendor?.terms || '',
      directoryRefs:[vendor,product].filter(Boolean).map(source),sources:[row,order,...receipts].map(source),
      freight:f.fees,deliveryDate:core.date(f.promisedDelivery)!==null ? new Date(core.date(f.promisedDelivery)).toISOString().slice(0,10) : '',lines:[{id:order.id,sku:f.sku,description:f.title || product?.name || f.sku,
        hsn:product?.hsn,quantity:String(maximum),price:f.unitPrice,rate:'',discount:''}]};
  }
  function validatePurchase(file,draft) {
    const {f,order,currency,minimum,maximum}=purchaseContext(file,draft.root,draft.id);
    const line=draft.lines[0], units=core.integer(line?.quantity);
    if (draft.lines.length!==1 || line.id!==order.id || line.sku!==f.sku || draft.seller!==f.supplier ||
        draft.currency!==currency || !units || units<minimum || units>maximum || core.amount(line.price)!==core.amount(f.unitPrice) ||
        core.amount(draft.freight)!==core.amount(f.fees) || core.amount(line.discount || '0')!==0 || core.amount(draft.charges || '0')!==0)
      throw new Error('Match the approved supplier, price, freight and available units. Revise the quotation for other charges or discounts.');
    if (draft.deliveryDate && (core.date(draft.deliveryDate)===null || draft.deliveryDate<draft.date))
      throw new Error('Check the requested delivery date.');
    return calculate(draft);
  }
  function priorBuyers(file,draft) {
    if (!clean(draft.customer)) return [];
    return current(file).filter(row=>row.kind===sale && row.id!==draft.id && row.status==='Approved' &&
      row.customer===draft.customer && row.seller===draft.seller && (row.buyerAddress || row.buyerTax) && !stale(file,row));
  }
  function reuseBuyer(file,draft,id) {
    const prior = priorBuyers(file,draft).find(item=>item.id===id);
    if (!prior) throw new Error('Choose an approved invoice for the same seller and customer.');
    return { ...draft, buyerAddress:prior.buyerAddress, buyerTax:prior.buyerTax, place:prior.place,
      copied:{id,number:prior.number,revision:prior.revision} };
  }
  function commitmentLetter(file,id) {
    const row=globalThis.RelayCommitments.build(file).find(item=>item.id===id);
    if (!row?.supplier || ['Cancelled','Fulfilled','Superseded'].includes(row.status))
      throw new Error('Choose an outstanding commitment with a named supplier.');
    const vendor=globalThis.ClareonDirectory?.lookup(file,'Supplier',row.supplier);
    const label=row.orderId || row.kind;
    return {kind:'Correspondence',root:'',number:label,recipient:row.supplier,subject:'Commitment follow-up - '+label,
      contact:vendor?.email,contactParty:row.supplier,directoryRefs:vendor?[source(vendor)]:[],sources:[],promiseId:id,promiseRevision:row.revision,promiseStatus:row.status,
      text:['Dear '+row.supplier+',','Please confirm the status of the following commitment'+(row.orderId?' for order '+row.orderId:'')+'.',
        row.summary,row.due?'Recorded due date: '+row.due+'.':'','Please share the completion reference or an updated date.','Thank you.'].filter(Boolean).join('\n\n')};
  }
  function statement(file,id) {
    const invoice=current(file).find(item=>item.id===id && item.kind===sale);
    const balance=invoice && globalThis.ClareonWorkflow.balance(file,invoice);
    if (!balance || invoice.status!=='Approved' || stale(file,invoice)) throw new Error('Check the approved invoice against the ledger first.');
    const amount=cents=>money(cents,invoice.currency);
    return {kind:'Payment statement',number:invoice.number,root:invoice.root,sources:invoice.sources,saleId:id,balanceKey:balance.key,
      subject:'Payment statement - '+invoice.number,recipient:invoice.customer,
      text:['Issued by '+invoice.seller,'Invoice '+invoice.number+' dated '+invoice.date,'Order '+invoice.order,
        'Invoice total: '+amount(invoice.totals.total),'Recorded receipts at '+balance.at.slice(0,10)+' UTC'+': '+amount(balance.received ?? balance.cents),
        balance.credit?'Approved credits: '+amount(balance.credit):'',
        (balance.cents>invoice.totals.total?'Customer credit: ':'Outstanding: ')+amount(Math.abs(invoice.totals.total-balance.cents)),invoice.paymentDue?'Payment due: '+invoice.paymentDue:''].filter(Boolean).join('\n')};
  }
  function wording(file,draft) {
    if (draft.kind!=='Correspondence' || !file.messageStyle) return draft;
    const {intro,closing}=file.messageStyle;
    return {...draft,text:[intro,draft.text,closing].filter(Boolean).join('\n\n')};
  }
  function saveStyle(file,values) {
    if (Number(values.revision)!==(file.messageStyle?.revision || 0)) throw new Error('Message wording changed. Reload the latest wording.');
    const intro=clean(values.intro), closing=clean(values.closing);
    if (intro.length>400 || closing.length>400) throw new Error('Keep each template section within 400 characters.');
    return {...file,messageStyle:{revision:Number(values.revision)+1,intro,closing}};
  }
  function letter(file, id, issueId) {
    const assessment = core.assess(file.records, file.events, file.decisions, file.reviewHistory);
    const issue = assessment.issues.find(row => row.id === issueId);
    if (issueId && !issue) throw new Error('The finding changed. Review the updated evidence.');
    const related = issue ? issue.ids.map(key => byId(file, key)).filter(Boolean) : [byId(file, id)].filter(Boolean);
    const row = issue?.kind.startsWith('invoice-history-') || issue?.kind==='freight-history' || issue?.kind==='price-history'
      ? related.slice().sort((a,b)=>core.date(b.fields.date)-core.date(a.fields.date))[0]
      : related.find(record => record.type === 'invoice') ?? related[0];
    if (!row) throw new Error('Choose a record first.');
    const f = row.fields;
    const recipient = f.supplier || f.customer || '';
    const contact = globalThis.ClareonDirectory?.lookup(file,f.supplier ? 'Supplier':'Customer',recipient);
    const instructions={
      order:'Please check the item, quantity and requested delivery date. Reply with any corrections before fulfilment.',
      quote:'Please provide a renewed quotation including current unit price, stock, freight, lead time and validity.',
      invoice:'Please provide the delivery note and supporting documents for the billed items.',
      receipt:'Please confirm the recorded receipt quantities and advise how any rejected units will be handled.',
      spec:'Please review the specification and provide the revised technical details for approval.',
      packaging:'Please check the packaging proof and confirm approval or list the required changes.',
      listing:'Please check the listing against the current product details and return any corrections.'
    };
    const attributes=['barcode','pack','voltage','current','connector','weight','width','warning'].filter(key=>f[key])
      .map(key=>core.fieldLabels[key]+' '+f[key]).join(' / ');
    const subject = issue ? issue.title : row.type === 'quote' ? 'Request for updated quotation' : row.type === 'order' ? 'Order confirmation' :
      row.type === 'receipt' ? 'Delivery acknowledgement' : row.type === 'payment' ? 'Payment status enquiry' :
      row.type==='spec'?'Specification correction request':row.type==='packaging'?'Packaging approval request':'Request for supporting information';
    const privateIssue = issue && (issue.kind.startsWith('invoice-history-') || new Set(related.map(item=>item.fields.supplier).filter(Boolean)).size>1 ||
      ['peer-price','price-history','freight-history','payment-repeat'].includes(issue.kind));
    const details = issue ? privateIssue ? issue.kind==='freight-history'?'Please confirm the freight breakdown, delivery destination and service level on this quotation.':'Please verify the terms and references on this document.' : issue.evidence.join('\n') : [f.sku, attributes, f.orderId && 'Order ' + f.orderId, f.quantity && f.quantity + ' units', f.due && 'Requested delivery ' + f.due,
      f.invoiceId && 'Invoice ' + f.invoiceId, f.accepted && 'Accepted ' + f.accepted, f.rejected && 'Rejected ' + f.rejected,
      f.date && 'Document date ' + f.date, f.amount && f.currency && 'Recorded amount ' + f.currency + ' ' + f.amount,
      f.validThrough && 'Quoted validity ' + f.validThrough].filter(Boolean).join(' · ');
    const text = [recipient ? 'Dear ' + recipient + ',' : 'Hello,', 'Please review ' + row.label + '.', details,
      issue && !privateIssue && issue.kind==='quote-variance' && issue.exposure?'Difference to check '+money(issue.exposure.cents,issue.exposure.currency)+'.':'',
      issue ? 'Please confirm the correct details and provide any revised documents.' : instructions[row.type] || 'Please confirm the details and advise of any changes.', 'Thank you.'].filter(Boolean).join('\n\n');
    return { kind: 'Correspondence', root: row.id, confirmation:!issue && row.type==='order', sources: related.map(source), issueId, evidence: issue?.signature,
      number: row.label, subject: (privateIssue ? 'Request for verification' : subject) + ' · ' + row.label, recipient, text,
      contact:contact?.email, contactParty:recipient, directoryRefs:contact ? [source(contact)] : [] };
  }
  function stale(file, item) {
    if (item.status==='Cancelled' || item.intent && globalThis.ClareonLetters.outdated(file,item)) return true;
    if (item.returnId) {
      try { globalThis.ClareonSettlement.checkNote(file,item); return false; } catch { return true; }
    }
    if (item.promiseId) {
      const promise=globalThis.RelayCommitments.build(file).find(row=>row.id===item.promiseId);
      if (!promise || promise.revision!==item.promiseRevision || promise.status!==item.promiseStatus) return true;
    }
    if (item.kind===quotation && item.status==='Draft' && item.validThrough<globalThis.RelayActions.today()) return true;
    if (item.kind===purchase) {
      try {
        const {row,order,receipts}=purchaseContext(file,item.root,item.id);
        if (signature([row,order,...receipts].map(source))!==signature(item.sources)) return true;
      } catch { return true; }
    }
    if (item.quoteSource) {
      const quote=current(file).find(row=>row.id===item.quoteSource.id && row.kind===quotation);
      if (!quote || quote.status!=='Approved' || quote.revision!==item.quoteSource.revision || stale(file,quote) || (item.status!=='Approved' && quote.validThrough<globalThis.RelayActions.today())) return true;
    }
    if (item.directoryRefs?.some(ref=>file.directory?.entries.find(row=>row.id===ref.id)?.revision!==ref.revision)) return true;
    if (item.contact && item.contactParty && item.recipient!==item.contactParty) return true;
    if (item.saleId) {
      const original = current(file).find(doc=>doc.id===item.saleId && doc.kind===sale);
      if (!original || original.status!=='Approved' || stale(file,original) || globalThis.ClareonWorkflow.balance(file,original)?.key!==item.balanceKey) return true;
    }
    if (item.delivery && !globalThis.RelayFirewall.isQuoteApproved(byId(file,item.root),file.quoteApprovals?.[item.root])) return true;
    if (item.references?.some(ref => {
      const row = byId(file,ref.id);
      return !row?.approved || row.revision !== ref.revision;
    })) return true;
    if (item.placeSource && !current(file).some(doc=>doc.id===item.placeSource.id && doc.revision===item.placeSource.revision && doc.status==='Approved'))return true;
    if (item.copied && !current(file).some(row=>row.id===item.copied.id && row.revision===item.copied.revision && row.status==='Approved')) return true;
    if (item.sources.some(ref => byId(file, ref.id)?.revision !== ref.revision)) return true;
    if (item.kind === sale || item.kind===quotation) {
      const root = byId(file, item.root);
      return !root || !globalThis.RelaySourcing.active(root) || signature(group(file, root).map(source)) !== signature(item.sources);
    }
    if (!item.issueId) return false;
    return core.assess(file.records, file.events, file.decisions, file.reviewHistory).issues.find(issue => issue.id === item.issueId)?.signature !== item.evidence;
  }
  function validate(file, draft) {
    if (stale(file, draft)) throw new Error('Source records changed. Start a new draft from the latest evidence.');
    if(draft.fieldOrigins?.terms?.state==='Conflicting'&&!draft.terms?.trim())throw Error('Resolve conflicting payment terms before saving.');
    if(draft.contactParty && draft.recipient!==draft.contactParty)throw Error('Review the recipient against the current directory entry.');
    if (draft.internal && !['approval','report'].includes(draft.intent)) throw new Error('Check the internal document type.');
    if (draft.intent==='rfq' && draft.recipient!==draft.contactParty) throw new Error('Check the selected directory supplier.');
    if (draft.kind==='Payment statement') {
      const expected=statement(file,draft.saleId);
      if (['text','recipient','subject','number'].some(key=>draft[key]!==expected[key])) throw new Error('Rebuild the statement from the checked ledger.');
    }
    if (!draft.returnId && ![sale,purchase,quotation].includes(draft.kind)) {
      if (![draft.subject, draft.recipient, draft.text].every(clean)) throw new Error('Enter the recipient, subject and message.');
      return;
    }
    if (![draft.number, draft.seller, draft.customer, draft.date].every(clean) || core.date(draft.date) === null) throw new Error('Complete the number, date, seller and buyer.');
    if (!core.ref(draft.number) || file.openingPositions?.some(p=>core.ref(p.number)===core.ref(draft.number)) || (file.documents ?? []).some(row=>row.kind===draft.kind && row.id!==draft.id && core.ref(row.number)===core.ref(draft.number)))
      throw new Error('That document number is invalid or already reserved.');
    if (draft.returnId) return globalThis.ClareonSettlement.checkNote(file,draft);
    if (draft.kind===purchase) return validatePurchase(file,draft);
    if (draft.kind===quotation && (core.date(draft.validThrough)===null || draft.validThrough<draft.date || draft.validThrough<globalThis.RelayActions.today()))
      throw new Error('Enter a quotation validity date on or after issue and today.');
    if (draft.quoteSource) {
      const quote=current(file).find(row=>row.id===draft.quoteSource.id);
      if (['buyerTax','sellerTax','terms','buyerAddress','shipping'].some(k=>clean(draft[k])!==clean(quote[k])))
        throw Error('Billing details changed. Review a new quotation first.');
      if (draft.date<quote.date || draft.date>quote.validThrough || quote.validThrough<globalThis.RelayActions.today() || quote.currency!==draft.currency || quote.seller!==draft.seller ||
          JSON.stringify(calculate(draft))!==JSON.stringify(quote.totals))
        throw new Error('The quotation expired or the priced lines changed. Review a new quotation first.');
    }
    if (draft.paymentDue && (core.date(draft.paymentDue)===null || core.date(draft.paymentDue)<core.date(draft.date))) throw new Error('Check the payment due date against the invoice date.');
    const orders = group(file, byId(file, draft.root));
    if (draft.copied && !priorBuyers(file,draft).some(row=>row.id === draft.copied.id)) throw new Error('Recheck the seller and customer before reusing saved details.');
    if ((draft.kind===quotation && draft.lines.length!==orders.length) || !draft.lines.length ||
        new Set(draft.lines.map(line=>line.id)).size!==draft.lines.length) throw new Error('Check the selected order lines.');
    for (const line of draft.lines) {
      const order=orders.find(item=>item.id===line.id);
      if (!order || (order.fields.sku || '')!==(line.sku || '')) throw new Error('The selected order lines changed.');
      const f=order.fields;
      const currency = core.declaredCurrency(f);
      if (currency === null || currency && draft.currency !== currency) throw new Error('Resolve the order currency conflict first.');
      if (f.customer && clean(f.customer) !== clean(draft.customer)) throw new Error('The customer differs from the saved order.');
      if (draft.kind===sale) {
        const a=allocations(file,order,draft.id);
        if (a.billable===null || core.integer(line.quantity)>a.billable)
          throw new Error('Quantity exceeds the remaining billable units. Check other invoices and drafts.');
        if (a.sales.some(item=>item.doc.currency!==draft.currency || item.doc.customer!==draft.customer))
          throw new Error('Review the customer and currency on earlier invoices for this line.');
      } else if (f.quantity && core.integer(f.quantity)!==core.integer(line.quantity)) throw new Error('Check the quoted quantity.');
      if (f.unitPrice && core.amount(f.unitPrice) !== core.amount(line.price)) throw new Error('The selling price differs from the saved order.');
    }
    return calculate(draft);
  }
  function save(file, draft, reviewer = '', reason = '', verifiedTax = false) {
    const old = current(file).find(row => row.id === draft.id);
    if (draft.id && (!old || old.revision!==draft.revision)) throw new Error('Another reviewer changed this document. Reopen it.');
    if (old?.status==='Cancelled' || old?.status==='Approved' && (old.returnId || [sale,purchase].includes(old.kind)))
      throw new Error('Cancel the issued document before replacing it.');
    if (draft.replaces && current(file).some(row=>row.id!==draft.id && row.status!=='Cancelled' && row.replaces===draft.replaces))
      throw new Error('This document already has a replacement.');
    if (old && old.kind!==draft.kind) throw new Error('Document type cannot change.');

    if (!reviewer && draft.kind===sale && !draft.quoteSource)
      draft={...draft,lines:draft.lines.filter(line=>core.integer(line.quantity)!==0)};
    if (reviewer && (!old || old.status !== 'Draft' || JSON.stringify(old) !== JSON.stringify(draft) || !clean(reviewer))) throw new Error('Review the saved draft and enter a reviewer.');
    const totals = validate(file, draft);
    if (draft.advanceId || draft.advanceCents) {
      if (!draft.advanceId || draft.kind!==sale) throw new Error('Check advance allocation.');
      globalThis.ClareonSettlement.validateAdvance(file,draft,totals);
    }
    const rule = reviewer ? globalThis.ClareonWorkflow?.approval(file,draft,totals?.total,reviewer,reason) : null;
    const issuing=reviewer && draft.kind===sale;
    if(issuing){
      if(verifiedTax!==true)throw Error('Verify tax rates and identifiers against the source before approval.');
      if((draft.buyerTax||draft.sellerTax)&&(!globalThis.ClareonTaxReview||ClareonTaxReview(draft)))
        throw Error('Correct the GSTIN format or checksum before approval.');
      if(signature(draft.totals)!==signature(totals))throw Error('Review recalculated totals in a new draft.');
    }
    const entry = { ...draft, rule, totals,
      ...(issuing?{taxCheck:{draft:old.revision,reviewer:clean(reviewer),confirmed:true}}:{}), id: draft.id || crypto.randomUUID(), revision: (old?.revision ?? 0) + 1,
      status: reviewer ? 'Approved' : 'Draft', reviewer: clean(reviewer), at: new Date().toISOString() };
    const next = { ...file, documents: [...(file.documents ?? []), entry] };
    if (draft.kind === sale && draft.remember) next.seller = { name: draft.seller, address: draft.sellerAddress, tax: draft.sellerTax, terms: draft.terms };
    return next;
  }
  function rows(item) {
    const amount = cents => (cents / 100).toFixed(2);
    if (!item.totals) return [['Recipient', 'Subject', 'Message', 'Reviewer'], [item.recipient, item.subject, item.text, item.reviewer]];
    return [[item.kind===sale?'Invoice':item.kind, 'Date', 'Order', 'Seller', 'Seller GSTIN', 'Customer', 'Customer GSTIN', 'Currency', 'SKU', 'Description', 'HSN/SAC', 'Quantity', 'Unit price', 'Discount', 'Tax %', 'Tax', 'Line total', 'Freight once', 'Charges once', item.kind===sale?'Invoice total once':'Total once', item.kind===purchase?'Delivery requested':item.kind===quotation?'Valid through':'Payment due',...(item.returnId?['Original','Return reference']:[]),...(item.advanceId?['Advance once','Due after advance once']:[])],
      ...item.totals.lines.map((line, i) => [item.number, item.date, item.order, item.seller, item.sellerTax, item.customer, item.buyerTax, item.currency,
        line.sku || '', line.description, line.hsn || '', line.quantity, line.price, line.discount || '0', line.rate, amount(line.lineTax), amount(line.total),
        ...(i ? ['', '', ''] : [amount(item.totals.freight), amount(item.totals.charges), amount(item.totals.total)]),item.paymentDue || item.deliveryDate || item.validThrough || '',...(item.returnId?[item.baseNumber,item.returnReference]:[]),...(item.advanceId?[i?'':amount(item.advanceCents),i?'':amount(item.totals.total-item.advanceCents)]:[])])];
  }
  globalThis.ClareonDocuments = Object.freeze({ sale, quotation, purchase, allocations, cancel, template, nextNumber, statement, commitmentLetter, wording, saveStyle, offer, buy, convert, current, calculate, prepare, priorBuyers, reuseBuyer, letter, stale, save, rows, money });
})();
