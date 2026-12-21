(() => {
  'use strict';
  const core = globalThis.RelayImpact, memory = globalThis.RelayMemory;
  const graph = file => core.assess(file.records,file.events,file.decisions,file.reviewHistory);
  const identity = row => row.identity ?? row.id;
  // Re-assess the proposed batch before any write. A risky line keeps its order or quote together.
  function route(file, entries, autoSave) {
    const policy = globalThis.RelayAutomationPolicy;
    const pending = (file.automation?.inbox ?? []).filter(item=>item.status==='Open');
    const flags = new Map(), pendingGroups = new Set();
    for (const ticket of pending) for (const candidate of ticket.analysis?.candidates ?? []) {
      const group = policy.lineGroup(candidate.record);
      if (group) pendingGroups.add(group);
      flags.set(identity(candidate.record),['Another import with this reference is still awaiting review.']);
    }
    for (const entry of entries) for (const {record} of entry.analysis?.candidates ?? []) {
      if (pendingGroups.has(policy.lineGroup(record)))
        flags.set(identity(record),['This order or quotation has other pending entries. Review the source lines together.']);
    }
    const initial = policy.route(entries,file.records,{autoSave,flags});
    let plan = initial;
    if (initial.save.length) {
      const trial = memory.save(file,initial.save);
      const projected = graph(trial);
      const blocked = new Map();
      for (const issue of projected.issues) for (const id of issue.ids) {
        if (!blocked.has(id)) blocked.set(id,[]);
        blocked.get(id).push(issue.title);
      }
      const index = memory.indexRecords(trial);
      const priorCount = flags.size;
      for (const row of initial.save) {
        const reasons = [...(blocked.get(index.get(identity(row))?.id) ?? []), ...controls(file,row)];
        if (reasons.length) flags.set(identity(row),reasons);
      }
      if (flags.size>priorCount) plan = policy.route(entries,file.records,{autoSave,flags});
    }
    const next = plan.save.length ? memory.save(file,plan.save) : file;
    const preview = financePreview(next,[...pending,...plan.review]);
    for (const item of plan.review) for (const candidate of item.analysis.candidates ?? []) {
      candidate.intakeReasons = candidate.automationReasons;
      candidate.automationReasons = [...candidate.intakeReasons,...(preview.get(candidate)?.notes ?? [])];
    }
    return { next,plan };
  }
  function intakeReasons(ticket) {
    const reasons = ticket.analysis.candidates?.[0]?.intakeReasons ?? ticket.reasons ?? [];
    const marker = reasons.findIndex(text=>text.startsWith('Batch preview includes'));
    return marker<0 ? reasons : reasons.slice(0,marker);
  }
  function liveTickets(file,tickets) {
    const preview = financePreview(file,tickets);
    return tickets.map(ticket=>{
      const result = preview.get(ticket.analysis.candidates?.[0]);
      return result ? {...ticket,financeGroup:result.group,reasons:[...intakeReasons(ticket),...result.notes]} : ticket;
    });
  }
  function financePreview(next,items) {
    const results = new Map();
    const existing = memory.indexRecords(next);
    // One shadow register for new financial rows. Exclude every colliding or incomplete identity.
    const proposed = new Map();
    for (const item of items) for (const candidate of item.analysis.candidates ?? []) {
      const row = candidate.record, key = identity(row);
      if (!['invoice','payment'].includes(row.type)) continue;
      if (existing.has(key)) {
        results.set(candidate,{notes:['Saved reference. Review changes in the editor.']});
        continue;
      }
      const fallback = {notes:['Incomplete or repeated reference. Check each copy before combining.']};
      if (proposed.get(key)) results.set(proposed.get(key),fallback);
      results.set(candidate,fallback);
      proposed.set(key, proposed.has(key) || candidate.missing?.length ? null : candidate);
    }
    const candidates = [...proposed.values()].filter(Boolean);
    if (next.records.length+candidates.length>3000) {
      for (const candidate of candidates) results.set(candidate,{notes:['Preview exceeds capacity. Review a smaller batch.']});
    } else if (candidates.length) {
      const trial = memory.save(next,candidates.map(candidate=>candidate.record));
      const projected = graph(trial), index=memory.indexRecords(trial);
      const pending = new Map(candidates.map(item=>[index.get(identity(item.record)).id,item.record]));
      const groups = new Map();
      for (const edge of projected.links) {
        const a=pending.get(edge.a), b=pending.get(edge.b);
        if (edge.confidence!=='Matched' || !a || !b || a.type===b.type) continue;
        const key = identity(a.type==='invoice' ? a : b);
        groups.set(edge.a,key);
        groups.set(edge.b,key);
      }
      for (const candidate of candidates) {
        const row = index.get(identity(candidate.record));
        const notes = verify(trial,row,projected);
        results.set(candidate,{group:groups.get(row.id),notes:['Preview with pending records.',...notes]});
      }
    }
    return results;
  }
  function verify(trial,proposed,assessment) {
    const notes = [];
    const ids = new Set(assessment.links.filter(edge=>edge.confidence==='Matched' && [edge.a,edge.b].includes(proposed.id))
      .map(edge=>edge.a===proposed.id ? edge.b : edge.a));
    const linked = trial.records.filter(record=>ids.has(record.id)).slice(0,5);
    if (linked.length) notes.push('Related records · ' + linked.map(record=>record.label).join(', '));
    const related = assessment.issues.filter(issue=>issue.ids.includes(proposed.id));
    const priority = issue => /^(paid-excess|pending-excess|payment-|unmatched-payment)/.test(issue.kind) ? 0 : 1;
    for (const issue of related.sort((a,b)=>priority(a)-priority(b)).slice(0,5))
      notes.push(issue.title + ' - ' + issue.evidence.join(' '));
    if (proposed.type==='invoice') {
      const report = globalThis.RelayFirewall.evaluate(trial,proposed.id,assessment);
      notes.push('Preliminary checks · ' + report.state);
      for (const check of report.checks.filter(c=>c.state!=='Verified' && !related.some(issue=>issue.title===c.name)).slice(0,3)) notes.push(check.name + ' · ' + check.evidence[0]);
    }
    return notes;
  }
  function receiving(file,order) {
    const matches = row => row.fields.orderId === order.fields.orderId && row.fields.sku === order.fields.sku;
    const approved = file.records.filter(row=>row.type==='quote' && matches(row) &&
      globalThis.RelayFirewall.isQuoteApproved(row,file.quoteApprovals?.[row.id]));
    const names = new Set(approved.map(row=>row.fields.supplier).filter(Boolean));
    const accepted = file.records.filter(row=>row.type==='receipt' && matches(row)).map(row=>core.integer(row.fields.accepted));
    const expected = core.integer(order.fields.quantity);
    const received = accepted.reduce((n,q)=>n+q,0);
    return { supplier:names.size===1 ? [...names][0] : '', remaining:expected && Number.isSafeInteger(received) &&
      !accepted.includes(null) ? Math.max(0,expected-received) : null };
  }
  function matchInvoice(file,row) {
    if (!['invoice','receipt'].includes(row.type) || !row.fields.orderId || !row.fields.supplier || row.fields.invoiceItems) return null;
    const f = row.fields;
    const candidates = file.records.filter(item=>item.type==='order' && item.fields.orderId===f.orderId &&
      (!f.sku || f.sku===item.fields.sku) && globalThis.RelaySourcing.active(item));
    if (candidates.length!==1 || !candidates[0].fields.sku) return null;
    const sku = candidates[0].fields.sku;
    const quotes = file.records.filter(item=>item.type==='quote' && item.fields.orderId===f.orderId && item.fields.sku===sku &&
      item.fields.supplier===f.supplier && globalThis.RelayFirewall.isQuoteApproved(item,file.quoteApprovals?.[item.id]));
    if (quotes.length!==1 || (f.quoteId && f.quoteId!==quotes[0].fields.quoteId)) return null;
    const fields = {};
    if (!f.sku) fields.sku = sku;
    if (row.type==='invoice' && !f.quoteId && quotes[0].fields.quoteId) fields.quoteId = quotes[0].fields.quoteId;
    return Object.keys(fields).length ? fields : null;
  }
  const documents = globalThis.ClareonDocuments;
  function balance(file,item) {
    const prior=(file.collections ?? []).findLast(entry=>entry.id===item.id && entry.revision===item.revision);
    const entry=globalThis.ClareonLedger?.balance(file,item,prior) || prior;
    if (!entry) return;
    const credit=globalThis.ClareonSettlement?.credit(file,item) || 0;
    return credit?{...entry,received:entry.cents,cents:entry.cents+credit,credit,key:entry.key+'-'+credit}:entry;
  }
  function recordBalance(file,values) {
    const item = documents.current(file).find(doc=>doc.id===values.id);
    const cents = core.amount(values.amount);
    if (!item || item.kind!==documents.sale || item.status!=='Approved' || item.revision!==Number(values.revision) ||
        documents.stale(file,item) || Number(values.count)!==(file.collections?.length ?? 0)) throw new Error('Reopen the current approved invoice.');
    if (globalThis.ClareonLedger?.captured(file,item).length) throw new Error('Use the movement journal for invoices with allocated payments.');
    if (cents===null || cents<(item.advanceCents || 0) || cents>item.totals.total || core.declaredCurrency({currency:item.currency,amount:values.amount})!==item.currency ||
        !values.author.trim() || !values.note.trim()) throw new Error('Confirm the cumulative amount received, reviewer and ledger reference.');
    const entry = {id:item.id,revision:item.revision,cents,author:values.author.trim(),note:values.note.trim(),at:new Date().toISOString(),key:crypto.randomUUID()};
    return {...file,collections:[...(file.collections ?? []),entry]};
  }
  function reminder(file,id,date=globalThis.RelayActions.today()) {
    const item = documents.current(file).find(doc=>doc.id===id);
    if (!item || item.kind!==documents.sale || item.status!=='Approved' || documents.stale(file,item) ||
        !item.paymentDue || core.date(item.paymentDue)>=core.date(date)) throw new Error('Choose an overdue approved sales invoice.');
    const checked = balance(file,item);
    if (!checked || checked.cents>=item.totals.total) throw new Error('Confirm the outstanding balance against the ledger first.');
    const amount = core.money(item.totals.total-checked.cents,item.currency);
    return {kind:'Correspondence',root:item.root,number:item.number,sources:item.sources,saleId:id,balanceKey:checked.key,
      subject:'Payment reminder · ' + item.number, recipient:item.customer,
      text:`Dear ${item.customer},\n\nOur records show ${amount} outstanding on invoice ${item.number}, due ${item.paymentDue}. Please confirm the expected payment date or share the transaction reference if payment has already been made.\n\nThank you,\n${item.seller}`};
  }
  function followUp(file,id) {
    const quote = file.records.find(row=>row.id===id && row.type==='quote');
    if (!quote || !globalThis.RelayFirewall.isQuoteApproved(quote,file.quoteApprovals?.[id]) || !core.date(quote.fields.promisedDelivery)) throw new Error('Review the approved delivery date first.');
    const f=quote.fields;
    const item=documents.letter(file,id);
    return {...item, delivery:true, subject:'Delivery update · '+f.orderId,
      text:`Dear ${f.supplier},\n\nPlease confirm the delivery status of ${f.sku} for order ${f.orderId}. Quotation ${quote.label} lists ${f.promisedDelivery} as the delivery date. Please share the dispatch reference and any revised arrival date.\n\nThank you.`};
  }
  function planBasis(file,order) {
    const receipts=file.records.filter(r=>r.type==='receipt' && r.fields.orderId===order.fields.orderId && r.fields.sku===order.fields.sku);
    return JSON.stringify([order.revision,receipts.map(r=>[r.id,r.revision]).sort()]);
  }
  function deliveryPlan(file,values) {
    const order=file.records.find(row=>row.type==='order' && row.id===values.order);
    const plans=file.deliveryPlans || [];
    const author=String(values.author || '').trim(),reference=String(values.reference || '').trim();
    if (!order || !globalThis.RelaySourcing.active(order) || !author || !reference || reference.length>240 || author.length>80 ||
        core.date(values.due)===null || core.date(values.due)<core.date(globalThis.RelayActions.today()) ||
        values.basis!==planBasis(file,order) || Number(values.count)!==plans.length)
      throw new Error('Recheck the order, current receipts, plan reference, date and reviewer.');
    const {remaining}=receiving(file,order);
    if (!remaining || remaining>=core.integer(order.fields.quantity)) throw new Error('Select a partially received order.');
    const entry={order:order.id,basis:values.basis,remaining,author,reference,due:values.due,at:new Date().toISOString()};
    return {...file,deliveryPlans:[...plans,entry]};
  }
  function currentPlan(file,order) {
    return file.deliveryPlans?.findLast(row=>row.order===order.id && row.basis===planBasis(file,order));
  }
  function missing(file,date) {
    const rows = globalThis.ClareonSettlement?.gaps(file) || [];
    const today = core.date(date);
    if (today===null) return rows;
    rows.push(...(globalThis.ClareonQuality?.gaps(file) || []));
    const review=file.operatingRules;
    if(review?.outgoing && activeReview(review,date)){
      for(const doc of documents.current(file)) if(doc.kind==='Correspondence' && doc.status==='Approved' && !doc.internal &&
        !documents.stale(file,doc) && !file.correspondenceLog?.some(e=>e.id===doc.id && e.revision===doc.revision))
          rows.push({key:'dispatch:'+doc.id,id:doc.id,title:doc.subject,context:doc.recipient,route:'view-document',group:'Team',rank:3,
            status:'Check external confirmation',detail:'No sent reference is saved for this approval. Check the external account to avoid duplicate messages.'});
    }
    rows.push(...(globalThis.ClareonLetters?.pending(file,date) || []),...(globalThis.ClareonLedger?.gaps(file) || []));
    if(review?.acknowledge && activeReview(review,date)){
      for(const item of documents.current(file).filter(d=>d.kind===documents.purchase&&d.status==='Approved'&&!documents.stale(file,d))){
        if(!(file.acknowledgements||[]).some(a=>a.id===item.id&&a.revision===item.revision&&a.supplier===item.seller))
          rows.push({key:'ack:'+item.id,id:item.id,title:item.number,route:'view-document',group:'Orders and quality',rank:3,
            status:globalThis.ClareonMaster?.missingReply(file,item)?'Confirmed missing supplier acknowledgement':'Verify supplier acknowledgement',context:item.seller,detail:'No acknowledgement imported for this purchase revision. Check the supplier response.'});
      }
    }
    const grace = (file.operatingRules?.grace || 0)*86400000;
    const confirmations=new Map();
    for (const item of documents.current(file)) {
      if (item.status==='Cancelled') continue;
      if (item.confirmation && !documents.stale(file,item)) confirmations.set(item.root,item);
      const open = item.status==='Draft';
      const obsolete = documents.stale(file,item);
      const checked = balance(file,item);
      if (item.kind===documents.sale && !open && !obsolete) {
        const credit=globalThis.ClareonSettlement?.credit(file,item) || 0;
        const extra=(checked?.cents ?? (item.advanceCents || 0)+credit)-item.totals.total;
        if (extra>0 || credit && !checked) {
          rows.push({key:'net:'+item.id,id:item.id,group:'Finance',title:item.number,rank:2,route:'view-document',
            status:extra>0?'Review customer credit':'Recheck payment after credit',context:item.customer,
            detail:extra>0?core.money(extra,item.currency)+' above net charges. Check ledger and refund evidence.':'Confirm cumulative receipts before requesting payment.'});
          continue;
        }
      }
      const due = core.date(item.paymentDue);
      const overdue = item.kind===documents.sale && due!==null && due+grace<today && (!checked || checked.cents<item.totals.total);
      if (!open && !obsolete && !overdue) continue;
      const status = obsolete ? 'Source changed' : open ? 'Missing approval' : checked ? 'Payment follow-up' : 'Check receipt of payment';
      rows.push({key:'doc:'+item.id,id:item.id,group:item.kind==='Correspondence'?'Team':'Finance',title:item.subject || item.number,status,rank:obsolete || overdue ? 2 : 4,
        route:'view-document',context:item.customer || item.recipient,due:item.paymentDue || '',
        detail:obsolete ? 'Review current evidence before reuse.' : open ? 'Review the prepared '+item.kind.toLowerCase()+'.' :
        checked ? core.money(item.totals.total-checked.cents,item.currency)+' outstanding at the last ledger check. Verify before contacting the customer.' :
          'Payment date passed. Check the ledger before assuming a missed payment.'});
    }
    const reviewed = new Set((file.invoiceReviews ?? []).map(item=>item.id));
    for (const record of file.records) {
      const f = record.fields;
      if (record.type==='invoice' && !reviewed.has(record.id)) {
        rows.push({key:'invoice:'+record.id,id:record.id,route:'open-verification',group:'Finance',rank:4,title:record.label,
          status:'Missing approval',context:f.supplier,detail:'Run the invoice checkpoint before releasing payment.'});
      }
      if (record.type!=='order') continue;
      if (!globalThis.RelaySourcing.active(record)) {
        if (['cancelled','canceled','void','withdrawn'].includes(core.normalize(f.status))) {
          const live=documents.current(file).filter(d=>d.status!=='Cancelled' && [documents.sale,documents.purchase].includes(d.kind) && d.lines.some(line=>line.id===record.id));
          const advances=(file.advances || []).filter(a=>a.order===record.id);
          if (live.length || advances.length) rows.push({key:'withdrawn:'+record.id,id:record.id,route:'trace',group:'Finance',rank:1,title:record.label,
            status:'Cancelled order with financial history',context:f.sku,detail:live.length+' active documents and '+advances.length+' advances. Verify any obligations or refunds before closure.'});
        }
        continue;
      }
      if (file.operatingRules?.confirm && !file.confirmations?.some(entry=>entry.order===record.id && entry.version===record.revision)) {
        const draft=confirmations.get(record.id);
        if (!draft || draft.status==='Approved') rows.push({key:'confirm:'+record.id,id:draft?.id || record.id,rank:3,
          group:'Orders and quality',route:draft?'view-document':'letter-new',status:'Confirmation evidence needed',title:record.label,
          context:[f.customer,f.sku].filter(Boolean).join(' / '),detail:draft?'Check whether the approved message was sent and record the external reference.':'No confirmation is recorded for this revision. Check correspondence before preparing another.'});
      }
      if (!f.sku || !f.orderId) continue;
      if (file.operatingRules?.plans) {
        const {remaining}=receiving(file,record);
        const plan=currentPlan(file,record);
        if (remaining && remaining<core.integer(f.quantity) && (!plan || core.date(plan.due)+grace<today)) {
          rows.push({key:'plan:'+record.id,id:record.id,route:'trace',group:'Orders and quality',rank:2,title:record.label,
            status:plan?'Remaining delivery overdue':'Check remaining delivery plan',context:f.sku,
            detail:remaining+' units remain. Check for an unimported update and record the confirmed plan.'});
          continue;
        }
      }
      const due=core.date(f.due);
      if (due===null || due+grace>=today) continue;
      const progress=receiving(file,record);
      if (!progress.remaining || progress.remaining===core.integer(f.quantity)) continue;
      rows.push({key:'short:'+record.id,id:record.id,group:'Orders and quality',route:'open-action',rank:2,
        title:'Partial receipt · '+record.label,status:'Check remaining units',due:f.due,context:f.sku,
        detail:progress.remaining+' units remain unaccounted for across all receipts after the needed-by date. Check for other shipments or credits.'});
    }
    return rows;
  }
  function confirmOrder(file,values) {
    const item=documents.current(file).find(doc=>doc.id===values.id);
    const order=file.records.find(row=>row.id===item?.root && row.type==='order');
    if (!order || !item.confirmation || item.status!=='Approved' || documents.stale(file,item) ||
        item.revision!==Number(values.revision) || !values.author.trim() || !values.reference.trim() ||
        !order.fields.customer || item.recipient!==order.fields.customer || !globalThis.RelaySourcing.active(order))
      throw new Error('Review the current approved confirmation, customer and external evidence.');
    const history=file.confirmations ?? [];
    if (history.some(row=>row.order===order.id && row.version===order.revision)) throw new Error('Confirmation evidence already exists for this order line.');
    return {...file,confirmations:[...history,{id:item.id,revision:item.revision,order:order.id,version:order.revision,
      author:values.author.trim(),reference:values.reference.trim(),at:new Date().toISOString()}]};
  }

  function activeReview(rules,date=globalThis.RelayActions.today()){
    return (!rules.reviewStart || rules.reviewStart<=date) && (!rules.reviewEnd || date<=rules.reviewEnd);
  }
  function requiresManager(rules,draft,total,date) {
    if(rules && activeReview(rules,date) && (
       rules.supplierReview && draft.kind===documents.purchase && !rules.authorised?.includes(draft.seller) ||
       rules.outgoing && draft.kind==='Correspondence' && !draft.internal ||
       rules.quality && ['Packaging','Specification'].includes(draft.kind) ||
       rules.adjustments && (draft.returnId || ['Return','Cash movement'].includes(draft.kind))))return true;
    return Boolean(rules?.limit && (draft.kind===documents.sale || draft.kind==='Cash movement' || draft.returnId || rules.trade && [documents.quotation,documents.purchase].includes(draft.kind)) &&
      draft.currency===rules.currency && total>=rules.limit);
  }
  function replay(file,values) {
    const proposed=saveRules(file,{...values,author:values.author || 'Preview',note:values.note || 'Preview'});
    const revisions=file.events.filter(event=>event.record && ['Added','Revised'].includes(event.type));
    const holds=revisions.filter(event=>controls(proposed,event.record).length);
    const approvals=[...(file.documents || []).filter(item=>item.status==='Approved'),
      ...(file.cashJournal || []).filter(e=>e.status==='Approved').map(e=>({...e,number:e.reference,kind:'Cash movement',totals:{total:e.total}})),
      ...(file.returns||[]).map(e=>({number:e.reference,kind:'Return'})),
      ...(file.packagingReviews||[]).map(e=>({number:e.id,kind:'Packaging'})),
      ...file.events.filter(e=>e.type==='Approved specification').map(e=>({number:e.record.label,kind:'Specification'}))];
    const on=proposed.operatingRules.reviewStart || RelayActions.today();
    const escalated=approvals.filter(item=>requiresManager(proposed.operatingRules,item,item.totals?.total,on));
    const changes=missing(proposed,globalThis.RelayActions.today()).filter(row=>row.key.startsWith('plan:') || row.key.startsWith('confirm:') || row.key.startsWith('short:') || ['Payment follow-up','Check receipt of payment'].includes(row.status));
    const restricted=approvals.filter(doc=>restrictions(proposed,doc).length);
    return {checked:revisions.length,holds,restricted,approvals:approvals.length,escalated,changes};
  }
  function proposal(file,text,provider){
    if(typeof text!=='string'||!text.trim()||text.length>1500)throw Error('Select a short policy excerpt.');
    const allowed=['terms','delivery','supplierReview','priceLock','acknowledge','quotes','confirm','quality','trade','adjustments','outgoing','plans'];
    const suggestions=provider(text,Object.freeze(allowed));
    if(!Array.isArray(suggestions)||!suggestions.length||suggestions.length>allowed.length||new Set(suggestions.map(s=>s.key)).size!==suggestions.length||
      suggestions.some(s=>!allowed.includes(s.key)||!s.quote?.trim()||!text.includes(s.quote)||Object.keys(s).length!==2))
      throw Error('Each proposed rule needs a distinct control and an exact source excerpt.');
    return {revision:file.operatingRules?.revision||0,review:suggestions.map(s=>({control:s.key,evidence:s.quote})),requiresReview:true};
  }
  function discover(file,date,provider){
    const facts=missing(file,date).map(r=>Object.freeze({key:r.key,status:r.status,group:r.group}));
    const selected=provider(Object.freeze(facts));
    if(!Array.isArray(selected)||new Set(selected).size!==selected.length||selected.some(key=>!facts.some(r=>r.key===key)))throw Error('Unknown dependency.');
    return selected.map(key=>facts.find(r=>r.key===key));
  }
  function saveRules(file,values) {
    const previous = file.operatingRules?.revision ?? 0;
    const grace=Number(values.grace), units=values.units ? core.integer(values.units) : null;
    const limit=values.limit ? core.amount(values.limit) : null;
    const [author,manager,substitute,note]=['author','manager','substitute','note'].map(key=>String(values[key] ?? '').trim());
    if (Number(values.revision)!==previous) throw new Error('Another employee changed these rules. Refresh to review them.');
    if (!author || !note || !Number.isInteger(grace) || grace<0 || grace>90 || (values.units && !units) ||
        (values.limit && (!limit || limit<0 || !manager || !/^(USD|GBP|INR|EUR)$/.test(values.currency) ||
        core.declaredCurrency({currency:values.currency,amount:values.limit})!==values.currency)) ||
        (substitute && (!manager || manager.toLowerCase()===substitute.toLowerCase())))
      throw new Error('Check the limits, currency, named reviewers, author and reason.');
    const blocked=String(values.blocked || '').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    const maxPurchase=values.maxPurchase?core.integer(values.maxPurchase):null;
    if (blocked.length>100 || blocked.some(name=>!core.supplierKey(name) || name.length>150) ||
        new Set(blocked.map(name=>core.supplierKey(name))).size!==blocked.length || values.maxPurchase && !maxPurchase)
      throw new Error('Check distinct supplier names and the positive whole-unit purchase limit.');
    const reviewStart=String(values.reviewStart||''),reviewEnd=String(values.reviewEnd||'');
    const outgoing=values.outgoing==='on',adjustments=values.adjustments==='on',quality=values.quality==='on';
    const invalid=date=>date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || core.date(date)===null);
    if(invalid(reviewStart)||invalid(reviewEnd)||reviewEnd && reviewEnd<(reviewStart || RelayActions.today())||
       (outgoing || adjustments || quality) && !manager)
      throw Error('Choose a named manager and a valid review period.');
    const authorised=String(values.authorised||'').split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
    const supplierReview=values.supplierReview==='on',priceLock=values.priceLock==='on',acknowledge=values.acknowledge==='on';
    const keys=authorised.map(core.supplierKey);
    if(authorised.length>100 || authorised.some(n=>!core.supplierKey(n)||n.length>150) || new Set(keys).size!==keys.length ||
      blocked.some(s=>keys.includes(core.supplierKey(s))) || (supplierReview&&!manager))
      throw Error('Use distinct approved suppliers, separate from held suppliers. Supplier review needs a manager.');
    if(values.billingEvidence&&!['optional','confirmed','received'].includes(values.billingEvidence))throw Error('Choose an invoice prerequisite.');
    const rules={billingEvidence:values.billingEvidence||'optional',authorised,supplierReview,priceLock,acknowledge,reviewStart,reviewEnd,outgoing,adjustments,quality,blocked,maxPurchase,delivery:values.delivery==='on',terms:values.terms==='on',plans:values.plans==='on',revision:previous+1,grace,units,limit,currency:values.currency,manager,substitute,author,note,
      confirm:values.confirm==='on',trade:values.trade==='on',quotes:values.quotes==='on',at:new Date().toISOString()};
    return {...file,operatingRules:rules,operatingHistory:[...(file.operatingHistory ?? []),rules]};
  }
  function controls(file,row) {
    const rules=file.operatingRules;
    if (!rules) return [];
    const hold=core.supplierHold(file,row.fields.supplier);
    if (hold) return [hold];
    if (row.type==='order' && rules.units && core.integer(row.fields.quantity)>rules.units) return ['Company rule · order line exceeds '+rules.units+' units.'];
    if (row.type==='quote' && rules.quotes) return ['Company rule · review every quotation before import.'];
    return [];
  }
  function restrictions(file,draft) {
    const rules=file.operatingRules;
    if (!rules) return [];
    const issues=[];
    if (draft.kind===documents.purchase) {
      const hold=core.supplierHold(file,draft.seller);
      if (hold) issues.push(hold);
      if (rules.delivery && core.date(draft.deliveryDate)===null) issues.push('Enter the required delivery date.');
      if (rules.maxPurchase && draft.lines.reduce((n,line)=>n+core.integer(line.quantity),0)>rules.maxPurchase)
        issues.push('This purchase exceeds the '+rules.maxPurchase+' unit limit.');
    }
    if(draft.kind===documents.sale&&activeReview(rules)&&['confirmed','received'].includes(rules.billingEvidence)){
      for(const line of draft.lines){
        const row=file.records.find(r=>r.id===line.id&&r.type==='order');
        if(!row||!file.confirmations?.some(a=>a.order===row.id&&a.version===row.revision&&a.reference?.trim())){
          issues.push('Verify customer confirmation for the current '+line.sku+' order revision.');
          continue;
        }
        if(rules.billingEvidence==='confirmed')continue;
        const matches=r=>r.fields.orderId===row.fields.orderId&&r.fields.sku===row.fields.sku;
        const receipts=file.records.filter(r=>r.type==='receipt'&&matches(r));
        const ambiguous=file.records.filter(r=>r.type==='order'&&matches(r)).length!==1;
        const {billed}=documents.allocations(file,row,draft.id);
        const {remaining}=receiving(file,row);
        if(!row.fields.sku||!row.fields.orderId||ambiguous||remaining===null||!receipts.length||
          receipts.some(r=>core.missing('receipt',r.fields).length||core.date(r.fields.date)>core.date(RelayActions.today()))||
          billed+core.integer(line.quantity)>core.integer(row.fields.quantity)-remaining)
          issues.push('Check accepted receipts before billing '+line.sku+'.');
        if(rules.plans&&remaining>0&&remaining<core.integer(row.fields.quantity)){
          const plan=currentPlan(file,row);
          if(!plan||plan.due<RelayActions.today())issues.push('Confirm the remaining delivery plan for '+line.sku+'.');
        }
      }
    }
    if(rules.priceLock && activeReview(rules) && draft.kind===documents.sale){
      const live=documents.current(file).filter(q=>q.kind===documents.quotation&&q.status==='Approved'&&!documents.stale(file,q)&&
        q.validThrough>=RelayActions.today()&&q.date<=draft.date&&q.validThrough>=draft.date&&q.seller===draft.seller&&q.customer===draft.customer&&q.currency===draft.currency);
      for(const line of draft.lines){
        const options=live.filter(q=>q.lines.some(l=>l.id===line.id&&l.sku===line.sku));
        const rates=new Set(options.map(q=>core.amount(q.lines.find(l=>l.id===line.id).price)));
        if(rates.size!==1 || !rates.has(core.amount(line.price)) || options.some(q=>{
          const item=q.lines.find(l=>l.id===line.id);
          return core.amount(item.rate)!==core.amount(line.rate) || core.amount(item.discount||'0')!==core.amount(line.discount||'0') ||
            (core.amount(item.discount||'0')>0&&item.quantity!==line.quantity);
        }))issues.push('A current approved customer quotation must agree on price, discount and tax for '+line.sku+'. Resolve conflicting quotations first.');
      }
    }
    if (rules.terms && draft.kind===documents.sale && (!draft.terms?.trim() || !draft.paymentDue))
      issues.push('Enter payment terms and the invoice due date.');
    return issues;
  }
  function approval(file,draft,total,reviewer,reason) {
    const errors=restrictions(file,draft);
    if (errors.length && draft.status!=='Approved') throw new Error('Rule '+file.operatingRules.revision+' / '+errors.join(' '));
    const rules=file.operatingRules;
    if (!requiresManager(rules,draft,total)) return null;
    const match = name => name && name.toLowerCase()===reviewer.trim().toLowerCase();
    if (match(rules.manager)) return {revision:rules.revision,role:'Manager'};
    if (match(rules.substitute) && reason?.trim()) return {revision:rules.revision,role:'Delegate',reason:reason.trim()};
    throw new Error('This document requires '+rules.manager+(rules.substitute ? ' or '+rules.substitute+' with an exception reason.' : '.'));
  }
  function panel(file,ui) {
    const rules = file.operatingRules || {};
    const {esc,option}=ui;
    return `<details class="panel business-panel message-import"><summary>Company operating rules · revision ${rules.revision || 0}</summary>
      <form class="business-form edit-form business-body" data-business-form="operating-rules">
      <p>Applies to future automated intake and new sales invoice, customer quotation and purchase order approvals. Blank thresholds disable those checks. Purchase verification remains separate. Protected policy changes require a separate signed-in Manager. Personal workspaces use recorded reviewer names.</p>
      <input type="hidden" name="revision" value="${rules.revision || 0}">
      <label class="auto-toggle"><input type="checkbox" name="confirm" ${rules.confirm?'checked':''}> Flag active order lines without confirmation evidence for the current revision</label>
      <label>Suppliers on hold, one name per line<textarea name="blocked" maxlength="15099" rows="3">${esc((rules.blocked || []).join('\n'))}</textarea></label>
      <p>Held suppliers are excluded from manual allocation and blocked for quote approval, purchase orders and invoice release. Check alternate spellings separately.</p>
      <label class="auto-toggle"><input type="checkbox" name="supplierReview" ${rules.supplierReview?'checked':''}> Require manager approval for purchases from unlisted suppliers during the review period</label>
      <label>Approved suppliers, one exact name per line<textarea name="authorised" rows="3" maxlength="15099">${esc((rules.authorised||[]).join('\n'))}</textarea></label>
      <label class="auto-toggle"><input type="checkbox" name="priceLock" ${rules.priceLock?'checked':''}> Require matching approved customer quotation prices, discounts and taxes during the review period</label>
      <label class="auto-toggle"><input type="checkbox" name="acknowledge" ${rules.acknowledge?'checked':''}> Flag approved purchase orders awaiting supplier acknowledgement</label>
      <label>Sales invoice prerequisites during the review period<select name="billingEvidence">
        ${option('optional','No additional evidence',!rules.billingEvidence||rules.billingEvidence==='optional')}
        ${option('confirmed','Current customer confirmation',rules.billingEvidence==='confirmed')}
        ${option('received','Confirmation and accepted units',rules.billingEvidence==='received')}
      </select></label><p>With accepted units and partial receipt checks enabled, a current delivery plan must cover the remaining units. Exceptions stay visible for review and cannot override billing safeguards.</p>
      <label>Maximum units per purchase order<input type="number" min="1" name="maxPurchase" value="${rules.maxPurchase || ''}"></label>
      <label class="auto-toggle"><input type="checkbox" name="terms" ${rules.terms?'checked':''}> Require payment terms and due date on approved sales invoices</label>
      <label class="auto-toggle"><input type="checkbox" name="delivery" ${rules.delivery?'checked':''}> Require a purchase delivery date</label>
      <label class="auto-toggle"><input type="checkbox" name="plans" ${rules.plans?'checked':''}> Flag partial receipts without a remaining delivery plan</label>
      <label class="auto-toggle"><input type="checkbox" name="quotes" ${rules.quotes ? 'checked':''}> Require review for all incoming quotations</label>
      <div class="record-fields">
      <label>Review order lines above (units)<input type="number" name="units" min="1" value="${rules.units || ''}"></label>
      <label>Grace days for partial receipts and payment alerts<input type="number" min="0" max="90" name="grace" required value="${rules.grace || 0}"></label>
      <label class="auto-toggle"><input type="checkbox" name="trade" ${rules.trade?'checked':''}> Apply sales threshold to customer quotations and purchase orders too</label>
      <label>Sales approval at or above<input name="limit" inputmode="decimal" value="${rules.limit ? (rules.limit/100).toFixed(2):''}"></label>
      <label>Sales threshold currency<select name="currency">${['INR','USD','EUR','GBP'].map(code=>option(code,code,(rules.currency||globalThis.ClareonCompany?.currency?.())===code)).join('')}</select></label>
      <label>Additional reviews from<input type="date" name="reviewStart" value="${esc(rules.reviewStart)}"></label>
      <label>Additional reviews through<input type="date" name="reviewEnd" value="${esc(rules.reviewEnd)}"></label>
      </div>
      <p>These dates apply only to the three additional reviews below. Blank dates leave that end open. Preview uses the start date or today. Specifications, packaging and returns require the named manager directly.</p>
      <label class="auto-toggle"><input type="checkbox" name="quality" ${rules.quality?'checked':''}> Require the manager for specifications and packaging</label>
      <label class="auto-toggle"><input type="checkbox" name="adjustments" ${rules.adjustments?'checked':''}> Require manager review for returns, credit and debit notes and bank movements</label>
      <label class="auto-toggle"><input type="checkbox" name="outgoing" ${rules.outgoing?'checked':''}> Require manager approval for outgoing messages and flag missing sent references</label>
      <div class="record-fields">
      <label>Sales manager<input name="manager" maxlength="80" value="${esc(rules.manager)}"></label>
      <label>Authorised delegate (optional)<input name="substitute" maxlength="80" value="${esc(rules.substitute)}"></label>
      <label>Rule author<input name="author" maxlength="80" required></label><label>Reason for change<input name="note" maxlength="300" required></label>
      </div><button class="button button-outline button-small" name="method" value="test" formnovalidate>Test against saved history</button><div data-policy-results role="status"></div>
      <button class="button button-dark button-small">Activate operating rules</button>
      ${(file.operatingHistory ?? []).slice(-5).reverse().map(item=>`<p>Revision ${item.revision} · ${esc(item.author)} · ${esc(item.note)} · ${esc([item.reviewStart,item.reviewEnd,item.quality&&'Quality',item.adjustments&&'Adjustments',item.outgoing&&'Messages'].filter(Boolean).join(' / '))}</p>`).join('')}</form></details>`;
  }
  globalThis.ClareonWorkflow = Object.freeze({ proposal,discover,route,deliveryPlan,currentPlan,planBasis,restrictions,confirmOrder,requiresManager,replay,liveTickets,intakeReasons,verify,controls,receiving,matchInvoice,recordBalance,balance,reminder,followUp,missing,saveRules,approval,panel });
})();
