(() => {
  'use strict';
  const core = globalThis.RelayImpact;
  const byId = (file, id) => file.records.find(row => row.id === id);
  const pairKey = (a, b) => JSON.stringify([a, b].sort());
  const graph = file => core.assess(file.records, file.events, file.decisions, file.reviewHistory);

  function decide(file, values) {
    const a = byId(file, values.root), b = byId(file, values.other);
    const author = values.author.trim(), note = values.note.trim();
    if (!a || !b || a === b || !author || !note || !['Confirmed', 'Rejected'].includes(values.status)) throw new Error('Select two different records and explain the decision.');
    const history = file.relationships ?? [];
    if (Number(values.version) !== file.version || Number(values.count) !== history.length) throw new Error('The records or links changed. Refresh before deciding.');
    const decision = { a: a.id, b: b.id, revisions: [a.revision, b.revision], author, note, status: values.status, at: new Date().toISOString() };
    return { ...file, relationships: [...history, decision] };
  }

  function issuesForRecord(assessment, id, linked) {
    return assessment.issues.some(row => row.id === id && row.ids.some(key => linked.has(key)));
  }

  function reconstruct(file, id, assessment = graph(file),ranker) {
    const records = new Map(file.records.map(row => [row.id, row]));
    const root = records.get(id);
    if (!root) throw new Error('Select a current record.');
    const history = file.relationships ?? [];
    const edges = new Map(assessment.links.map(link => [pairKey(link.a, link.b), link]));
    for (const decision of history) {
      const { a, b, revisions, status, author, note } = decision;
      const current = records.get(a)?.revision === revisions[0] && records.get(b)?.revision === revisions[1];
      edges.set(pairKey(a, b), { a, b, confidence: current ? status : 'Review changed records', basis: author + ' · ' + note });
    }
    // Name similarity is a reason for review. Only a recorded decision can override a mismatch.
    const mismatch=(a,b)=>['supplier','customer'].some(k=>a?.fields[k]&&b?.fields[k]&&a.fields[k].trim().toLowerCase()!==b.fields[k].trim().toLowerCase());
    for(const [key,e] of edges)if(e.confidence==='Matched'&&mismatch(records.get(e.a),records.get(e.b)))
      edges.set(key,{...e,confidence:'Check business identity'});
    for(const [key,edge] of edges){
      if(edge.confidence!=='Matched')continue;
      const pair=[records.get(edge.a),records.get(edge.b)];
      const order=pair.find(r=>r?.type==='order');
      const other=pair.find(r=>r!==order);
      if(!order||!other||!['invoice','receipt','quote'].includes(other.type))continue;
      const f=other.fields;
      const candidates=file.records.filter(r=>r.type==='order'&&core.ref(r.fields.orderId)===core.ref(order.fields.orderId)&&
        (!f.sku||!r.fields.sku||core.ref(f.sku)===core.ref(r.fields.sku))&&!mismatch(r,other));
      if(candidates.length!==1||candidates[0].id!==order.id)
        edges.set(key,{...edge,confidence:'Ambiguous order line'});
    }
    const linked = new Map([[id, 'Selected record']]);
    const possible = [];
    const direct = new Set();
    for (const edge of edges.values()) {
      if (edge.a !== id && edge.b !== id) continue;
      const other = edge.a === id ? edge.b : edge.a;
      direct.add(other);
      if (!records.has(other)) continue;
      if (edge.confidence === 'Matched' && [root,records.get(other)].some(row => row.type === 'order') &&
          [root,records.get(other)].some(row => ['invoice','quote'].includes(row.type) && !row.fields.sku && !row.fields.invoiceItems) &&
          file.records.filter(row => row.type === 'order' && core.ref(row.fields.orderId) === core.ref(root.fields.orderId)).length > 1) {
        possible.push({ ...edge, other, confidence:'Ambiguous order line' });
        continue;
      }
      if (['Matched', 'Confirmed'].includes(edge.confidence)) linked.set(other, edge.confidence + ' · ' + edge.basis);
      else possible.push({ ...edge, other });
    }
    // Traverse only a unique invoice-payment path. A common SKU must never bridge two orders.
    for (const edge of assessment.links) {
      if (edge.confidence !== 'Matched') continue;
      const via = linked.has(edge.a) ? edge.a : edge.b;
      const other = via === edge.a ? edge.b : edge.a;
      if (!linked.has(via) || direct.has(other) || linked.has(other) || records.get(via)?.type !== 'invoice') continue;
      const target = records.get(other);
      if (!target || !((root.type === 'order' && target.type === 'payment') || (root.type === 'payment' && target.type === 'order'))) continue;
      if (edges.get(pairKey(via, other))?.confidence !== 'Matched') continue;
      const orders = assessment.links.filter(link => link.confidence === 'Matched' && [link.a, link.b].includes(via) &&
        records.get(link.a === via ? link.b : link.a)?.type === 'order');
      if (orders.length === 1) linked.set(other, 'Via ' + records.get(via).label + ' · ' + edge.basis);
    }
    if(globalThis.ClareonDirectory&&file.partyAliases?.length)for(const type of ['Customer','Supplier']){
      const k=type.toLowerCase(),name=root.fields[k];
      if(!name)continue;
      for(const mapping of ClareonDirectory.aliasesFor(file,type,name)){
        for(const row of file.records){
          if(row.id===id||direct.has(row.id)||![mapping.alias,mapping.canonical].includes(row.fields[k])||row.fields[k]===name)continue;
          if(!['orderId','sku','invoiceId'].some(key=>root.fields[key]&&root.fields[key]===row.fields[key]))continue;
          direct.add(row.id);possible.push({a:id,b:row.id,other:row.id,confidence:'Check alias',basis:mapping.alias+' / '+mapping.canonical+' · '+mapping.proof});
        }
      }
    }
    if(ranker){
      const pool=file.records.filter(r=>!linked.has(r.id)&&!direct.has(r.id)).map(r=>({id:r.id,text:[r.label,r.fields.sku,r.fields.title,r.fields.date].filter(Boolean).join(' ')}));
      for(const candidate of ClareonMaster.rank(pool,ranker,[root.label,root.fields.title,root.fields.sku].join(' ')).slice(0,3))
        possible.push({a:id,b:candidate.id,other:candidate.id,confidence:'Review suggestion',basis:'Similarity only. Check the parties and original references.'});
    }
    const issues = assessment.issues.filter(issue => issue.ids.some(key => linked.has(key)));
    return {root,linked,possible,events:chronology(file,id,linked,assessment),issues};
  }

  function chronology(file,id,linked,assessment,role) {
    const history=file.relationships ?? [];
    const party=role && byId(file,id).fields[role];
    const events = [];
    const last = new Map();
    for (const event of file.events) {
      if (!linked.has(event.id) || role && event.record && event.record.fields[role]!==party) continue;
      const before = last.get(event.id);
      const changes = before && event.record && event.type === 'Revised' ? globalThis.RelayRevisions.compare(before, event.record).changes.map(item => item.message) : [];
      if (event.record) last.set(event.id, event.record);
      events.push({ ...event, detail: [event.record?.source, ...changes].filter(Boolean).join(' · ') });
    }
    for (const item of [...(file.quoteApprovalHistory ?? []), ...(file.invoiceReviews ?? []), ...(file.invoiceManagerReviews ?? [])]) {
      if (linked.has(item.id)) events.push({ id: item.id, at: item.at, type: item.status ?? 'Signed off', detail: [item.author, item.note].join(' · ') });
    }
    for (const item of history) if (role ? linked.has(item.a) && linked.has(item.b) : item.a === id || item.b === id) events.push({ id: item.a === id ? item.b : item.a, at: item.at,
      type: 'Link ' + item.status.toLowerCase(), detail: item.author + ' · ' + item.note });
    for (const task of Object.values(file.actions ?? {})) {
      if (!task.issue?.ids.some(key => linked.has(key))) continue;
      for (const change of task.history) events.push({ id:task.issue.ids.find(key=>linked.has(key)) || id, at:change.at, type:'Action · ' + change.status,
        detail:[task.issue.title, change.assignee, change.note].filter(Boolean).join(' · ') });
    }
    for(const row of file.packagingReviews || []) if(linked.has(row.id)||linked.has(row.spec))
      events.push({id:linked.has(row.id)?row.id:row.spec,at:row.at,type:'Packaging approved',detail:['Proof v'+row.revision,'Specification v'+row.baseline,row.author,row.note].join(' / ')});
    for (const row of file.resolutions || []) if(row.ids.some(key=>linked.has(key)))
      events.push({id:row.ids.find(key=>linked.has(key)),at:row.at,type:'Investigation · '+row.stage,detail:[row.author,row.note,row.until].filter(Boolean).join(' / ')});
    for (const row of file.knowledge || []) if(linked.has(row.source)){
      events.push({id:row.source,at:row.at,type:'Knowledge proposed',detail:row.title+' v'+row.revision+' / '+row.author});
      if(row.reviewed)events.push({id:row.source,at:row.reviewed,type:'Knowledge · '+row.status,detail:row.title+' / '+row.reviewer});
    }
    for (const decision of file.reviewHistory) if (decision.ids ? decision.ids.some(key => linked.has(key)) : issuesForRecord(assessment,decision.id,linked)) {
      events.push({id:decision.ids?.find(key=>linked.has(key)) || id,at:decision.at,type:'Finding · ' + decision.status,detail:[decision.title,decision.author,decision.note].filter(Boolean).join(' · ')});
    }
    const evidence = file.records.filter(row=>linked.has(row.id));
    for (const item of file.commitments ?? []) {
      if (!item.orderId || !item.supplier || !evidence.some(row => row.fields.orderId === item.orderId && row.fields.supplier === item.supplier)) continue;
      const related=evidence.find(row=>row.fields.orderId===item.orderId && row.fields.supplier===item.supplier);
      events.push({id:related.id, at:item.at, type:'Commitment recorded', detail:[item.summary,item.author,item.due].filter(Boolean).join(' · '), commitment:item.id});
      for (const entry of item.history) events.push({id:related.id,at:entry.at,type:'Commitment · ' + entry.status,
        detail:[item.summary,entry.author,entry.note].join(' · '),commitment:item.id});
    }
    for (const item of file.documents ?? []) if ([...item.sources,...(item.references ?? [])].some(source => linked.has(source.id))) {
      events.push({ id:linked.has(item.root)?item.root:id, document:item.id,documentRevision:item.revision, at: item.at, type: item.kind + ' · ' + item.status, detail: item.number + ' · revision ' + item.revision });
    }
    for (const event of file.confirmations ?? []) if (linked.has(event.order)) {
      events.push({id:event.order,at:event.at,type:'Confirmation evidence',detail:[event.author,event.reference,'Order revision '+event.version].join(' / '),document:event.id});
    }
    const docs=new Map((file.documents ?? []).map(doc=>[doc.id,doc]));
    const exactDocs=new Map((file.documents??[]).map(doc=>[JSON.stringify([doc.id,doc.revision]),doc]));
    for (const event of file.correspondenceLog || []) {
      const doc=docs.get(event.id);
      if (doc && doc.sources.some(s=>linked.has(s.id))) events.push({id:doc.root,at:event.at,document:doc.id,type:event.status,detail:[event.author,event.reference,event.due].filter(Boolean).join(' / ')});
    }
    for (const row of file.deliveryPlans || []) if (linked.has(row.order))
      events.push({id:row.order,at:row.at,type:'Remaining delivery plan',detail:[row.author,row.reference,row.remaining+' units',row.due].join(' / ')});
    for (const row of file.advances || []) if (linked.has(row.order))
      events.push({id:row.order,at:row.at,type:'Advance recorded',detail:[row.author,row.reference,core.money(row.cents,row.currency)].join(' / ')});
    for (const row of [...(file.returns || []),...(file.adjustments || [])]) {
      const doc=docs.get(row.document);
      if (doc && (linked.has(row.line) || linked.has(doc.root))) events.push({id:doc.root,at:row.at,document:doc.id,
        type:row.units?'Return recorded':'Adjustment matched',detail:[doc.number,row.author,row.reference,core.money(row.total ?? row.cents,doc.currency)].join(' / ')});
    }
    for(const entry of file.cashJournal || [])for(const line of entry.lines){
      const doc=line.revision?exactDocs.get(JSON.stringify([line.id,line.revision])):docs.get(line.id);
      const target=doc?.lines?.find(l=>linked.has(l.id));
      if(!target)continue;
      const original=entry.original&&file.cashJournal.find(e=>e.id===entry.original);
      const detail=[entry.reference,line.number,'v'+doc.revision,core.money(line.cents,entry.currency),
        original&&'Reverses '+original.reference,entry.author].filter(Boolean).join(' / ');
      if(entry.prepared)events.push({id:target.id,document:doc.id,at:entry.prepared,type:entry.type+' / Prepared',detail});
      events.push({id:target.id,document:doc.id,at:entry.at,type:entry.type+' / '+entry.status,detail:[detail,entry.reviewer,entry.reason].filter(Boolean).join(' / ')});
    }
    for (const payment of file.collections ?? []) {
      const item=docs.get(payment.id);
      if (item && linked.has(item.root)) events.push({id:item.root,at:payment.at,type:'Ledger check',document:item.id,
        detail:[item.number,'Revision '+payment.revision,payment.author,payment.note].join(' / ')});
    }
    for(const issue of assessment.issues.filter(i=>i.ids.some(key=>linked.has(key)))){
      const rows=issue.ids.map(k=>byId(file,k)).filter(Boolean);
      const at=rows.map(r=>r.updated).filter(Boolean).sort().at(-1);
      if(at)events.push({id:issue.ids.find(k=>linked.has(k)),at,type:'Discrepancy detected',detail:issue.title+' · current finding, dated by latest source revision · '+issue.evidence.join(' / ')});
    }
    for(const source of globalThis.ClareonMaster?.evidence(file)||[]){
      const linkedSource=source.records.find(r=>linked.has(r.id));
      if(linkedSource)events.push({id:linkedSource.id,at:source.at,type:'Source text · '+source.name,detail:'Revision '+linkedSource.revision,excerpt:source.text});
    }
    for(const a of file.acknowledgements||[]){
      const doc=docs.get(a.id);
      if(doc?.sources.some(s=>linked.has(s.id)))events.push({id:doc.root,at:a.at,type:'Supplier acknowledgement',detail:a.reference,document:a.id});
    }
    for(const row of file.purchaseExports||[]){
      if(linked.has(row.id))events.push({id:row.id,at:row.at,type:'Accounting export prepared',
        detail:[row.ledger,'Source revision '+row.revision].filter(Boolean).join(' / ')});
    }
    return events.sort((a,b)=>String(b.at||'').localeCompare(String(a.at||'')));
  }

  function timeline(file,root,scope) {
    const role=scope==='supplier'?'supplier':scope==='customer'?'customer':null;
    if (!role || !root.fields[role]) throw new Error('Choose a party on this record.');
    const party=root.fields[role];
    const linked=new Map(file.records.filter(row=>row.fields[role]===party).map(row=>[row.id,'Exact '+role+' name']));
    return chronology(file,root.id,linked,graph(file),role);
  }

  function historyRow(file,event,ui) {
    const {esc,recordLink,button}=ui;
    const row=byId(file,event.id);
    const fields=event.record?.fields;
    const original=fields ? `<details class="record-revisions"><summary>Inspect revision ${esc(event.record.revision)}</summary>
      <dl>${Object.entries(fields).map(([key,value])=>'<dt>'+esc(core.fieldLabels[key] || key)+'</dt><dd>'+esc(value)+'</dd>').join('')}</dl></details>` : '';
    const source=event.record?.origin;
    const revision=event.documentRevision&&file.documents.find(r=>r.id===event.document&&r.revision===event.documentRevision);
    const highlight=['Revised','Investigation · Reopened','Investigation · Verified resolved'].includes(event.type);
    return `<li${highlight?' class="history-change"':''}><small>${esc(new Date(event.at).toLocaleString())}</small> <strong>${esc(event.type)}</strong>
      ${row?recordLink(row.id,row.label):''}<p>${esc(event.detail)}</p>
      ${source?'<p>'+esc([source.channel,source.timestamp,source.sender,source.reference].filter(Boolean).join(' / '))+'</p>':''}
      ${event.excerpt?'<details><summary>Read retained text</summary><p class="letter-text">'+esc(event.excerpt)+'</p></details>':''}
      ${revision&&(!revision.totals||Array.isArray(revision.totals.lines))?'<details><summary>Inspect saved document revision '+esc(revision.revision)+'</summary>'+ClareonDocumentView.preview(revision,esc)+'</details>':''}
      ${original}${event.commitment?button('Review commitment','open-commitment','data-commitment-id="'+esc(event.commitment)+'"'):''}
      ${event.document?button('Open document','view-document','data-id="'+esc(event.document)+'"'):''}</li>`;
  }

  function position(file,order,ui) {
    const {esc,button}=ui, docs=globalThis.ClareonDocuments;
    const a=docs.allocations(file,order);
    const amount=a.billable===null?'Quantity required':a.billable<0?(-a.billable)+' over current order':a.billable+' billable';
    const rows=[...a.sales,...a.orders].map(({doc,units})=>{
      const balance=globalThis.ClareonWorkflow.balance(file,doc);
      const stale=docs.stale(file,doc);
      return `<li>${button(esc(doc.number),'view-document','data-id="'+esc(doc.id)+'"')} ${esc(doc.kind)} / ${esc(doc.status)} / ${units} units
        / ${esc(core.money(doc.totals.total,doc.currency))} ${stale?' / Check changed evidence':balance?' / '+esc(core.money(doc.totals.total-balance.cents,doc.currency))+' outstanding':''}</li>`;
    }).join('');
    const flow=globalThis.ClareonWorkflow, planned=flow.currentPlan(file,order);
    const choices=file.records.filter(r=>r.type==='quote' && !core.supplierHold(file,r.fields.supplier) && r.fields.sku===order.fields.sku && r.fields.orderId===order.fields.orderId &&
      globalThis.RelayFirewall.isQuoteApproved(r,file.quoteApprovals?.[r.id]));
    return `<div class="import-impact"><strong>${esc(order.fields.sku || order.label)} / ${esc(amount)}</strong>
      <p>${a.ordered ?? 'Unknown'} ordered · ${a.billed} invoiced · ${a.reserved-a.billed} in drafts · ${a.accepted} accepted · ${a.committed} on purchase documents</p>
      ${(file.advances || []).filter(row=>row.order===order.id).map(row=>{
        const used=docs.current(file).find(doc=>doc.advanceId===row.id && doc.status!=='Cancelled');
        return '<p>Advance '+esc(row.reference)+' / '+esc(core.money(row.cents,row.currency))+' / '+(used?esc(used.number)+' '+esc(used.status):row.version!==order.revision?'Order changed, review':'Unapplied')+'</p>';
      }).join('')}
      ${a.accepted>0 && a.ordered>a.accepted && globalThis.RelaySourcing.active(order)?`<details><summary>Remaining delivery plan · ${planned?esc(planned.due):'Unconfirmed'}</summary>
        <form class="business-form edit-form" data-business-form="delivery-plan">
        <input type="hidden" name="order" value="${esc(order.id)}"><input type="hidden" name="basis" value="${esc(flow.planBasis(file,order))}">
        <input type="hidden" name="count" value="${file.deliveryPlans?.length || 0}">
        <label>Confirmed delivery for ${a.ordered-a.accepted} units<input required type="date" name="due" value="${esc(planned?.due||'')}"></label>
        <label>Shipment plan reference<input required name="reference" maxlength="240"></label>
        <label>Reviewer<input required name="author" maxlength="80"></label>
        <button class="button button-outline button-small">Save delivery plan</button></form></details>`:''}
      <details><summary>Record order advance</summary><form class="business-form edit-form" data-business-form="advance">
        <input type="hidden" name="revision" value="${order.revision}"><input type="hidden" name="order" value="${esc(order.id)}">
        <label>Amount received (${esc(order.fields.currency)})<input required name="amount"></label>
        <label>Bank reference<input required name="reference" maxlength="180"></label>
        <label>Checked by<input required name="author" maxlength="80"></label>
        <button class="button button-outline button-small">Record advance</button></form></details>
      ${rows?'<ul class="plain-list">'+rows+'</ul>':''}
      <div class="page-actions">${choices.map(row=>button('Order from '+esc(row.fields.supplier),'purchase-new','data-record-id="'+esc(row.id)+'"')).join('')}</div>
      </div>`;
  }

  function render(file, ui, state) {
    const { headline, option, esc, recordLink, button } = ui;
    const heading = headline('Transaction history', 'Trace supporting records, changes and employee decisions.');
    const root = byId(file, state.transaction) ?? file.records[0];
    if (!root) return heading + '<a class="business-link" href="#intake">Import a business record</a>';
    const result = reconstruct(file, root.id);
    const roles=['customer','supplier'].filter(role=>root.fields[role]);
    const scope=roles.includes(state.timelineScope)?state.timelineScope:'transaction';
    const history=scope==='transaction'?result.events:timeline(file,root,scope);
    const label = row => [core.types[row.type].name, row.label, row.fields.sku, row.fields.customer || row.fields.supplier].filter(Boolean).join(' · ');
    const choice = row => option(row.id, label(row), row.id === root.id);
    const link = id => recordLink(id, byId(file, id)?.label || 'Record');
    const ref = `data-record-id="${esc(root.id)}"`;
    const affected=globalThis.ClareonDocuments.current(file).filter(doc=>
      ['Draft','Approved'].includes(doc.status)&&doc.sources.some(source=>result.linked.has(source.id))&&
      globalThis.ClareonDocuments.stale(file,doc));
    return heading + `<section class="panel business-panel"><div class="business-body privacy-body">
      <label for="transaction-source">Start with a record</label><select id="transaction-source">${file.records.map(choice).join('')}</select>
      <div class="page-actions">${root.type === 'order' ? button('Draft sales invoice', 'sale-new', ref, true) : ''}
        ${root.type==='order' && root.revision>1?button('Confirm changes','write-revision','data-id="'+esc(root.id)+'"'):''}
        ${root.type==='order'?button('Draft customer quotation','offer-new',ref):''}
        ${root.type==='quote' && globalThis.RelayFirewall.isQuoteApproved(root,file.quoteApprovals?.[root.id])?button('Draft purchase order','purchase-new',ref):''}
        ${root.type === 'invoice' ? button('Verify invoice', 'open-verification', ref) : ''}${button('Prepare message', 'letter-new', ref)}${button('Inspect disclosure', 'inspect-record', ref)}</div>
      ${root.type==='receipt'?button('Acknowledge delivery','write-ack','data-id="'+esc(root.id)+'"'):''}
      ${root.type==='packaging'?button('Request packaging approval','write-package','data-id="'+esc(root.id)+'"'):''}
      ${root.type==='quote'&&core.date(root.fields.validThrough)!==null&&core.date(root.fields.validThrough)<core.date(RelayActions.today())?button('Request renewed quotation','write-renew','data-id="'+esc(root.id)+'"'):''}
      ${root.type==='order'?position(file,root,ui):''}
      <div class="page-actions">${globalThis.ClareonDocuments.current(file).filter(d=>d.status==='Draft'&&[ClareonDocuments.sale,ClareonDocuments.quotation,ClareonDocuments.purchase].includes(d.kind)&&d.sources.some(s=>result.linked.has(s.id))&&ClareonDocuments.stale(file,d)).map(d=>button('Prepare corrected draft · '+esc(d.number),'document-edit','data-id="'+esc(d.id)+'" data-revision="'+d.revision+'"')).join(' ')}</div>
      ${affected.length?'<details><summary>Affected documents · '+affected.length+'</summary><p>Review earlier approvals before preparing corrections.</p><ul>'+affected.map(doc=>'<li>'+button(esc(doc.number)+' · '+esc(doc.status),'view-document','data-id="'+esc(doc.id)+'"')+'</li>').join('')+'</ul></details>':''}
      <h2>Current approved documents</h2><p>Only approvals linked to current evidence appear here. Review earlier versions in the timeline.</p>
      ${globalThis.ClareonDocuments.current(file).filter(d=>d.status==='Approved'&&d.sources.some(s=>result.linked.has(s.id))&&!ClareonDocuments.stale(file,d)).map(d=>button(esc(d.number)+' · v'+d.revision,'view-document','data-id="'+esc(d.id)+'"')).join(' ')||'No current approvals'}
      <h2>Supporting records</h2><ul class="plain-list">${[...result.linked].map(([id, basis]) => `<li>${link(id)} · ${esc(basis)}</li>`).join('')}</ul>
      ${result.possible.length ? `<h3>Outside this transaction</h3><ul class="plain-list">${result.possible.map(edge => `<li>${link(edge.other)} · ${esc(edge.confidence)} · ${esc(edge.basis)}</li>`).join('')}</ul>` : ''}
      ${(file.recoveredLinks||[]).filter(r=>[r.a,r.b].includes(root.id)&&!(file.relationships||[]).some(d=>pairKey(d.a,d.b)===pairKey(r.a,r.b))).map(r=>'<p>Historical link awaiting new review · '+link(r.a===root.id?r.b:r.a)+' · prior decision '+esc(r.prior)+'</p>').join('')}
      <details><summary>Confirm or reject a relationship</summary><p>Updates transaction history and privacy review. Financial checks still require matching source evidence.</p>
      <form class="business-form edit-form" data-business-form="relationship"><input type="hidden" name="root" value="${esc(root.id)}"><input type="hidden" name="version" value="${file.version}"><input type="hidden" name="count" value="${file.relationships?.length ?? 0}">
      <label>Related record<select name="other" required><option value="">Choose record</option>${file.records.filter(row => row !== root).map(choice).join('')}</select></label>
      <label>Relationship<select name="status"><option>Confirmed</option><option>Rejected</option></select></label>
      <label>Reviewer<input name="author" required maxlength="80"></label><label>Reason<input name="note" required maxlength="400"></label>
      <button class="button button-dark button-small">Record relationship</button></form></details></div></section>
      <section class="panel business-panel"><div class="panel-heading"><h2>Related findings</h2></div><div class="business-body">
      ${result.issues.map(issue => `<div class="auto-queue-row"><div><strong>${esc(issue.title)}</strong><p>${esc(issue.action)}</p></div>${button('Review finding','desk-issue',`data-issue-id="${esc(issue.id)}" data-reviewed="${Boolean(issue.decision)}"`)}</div>`).join('') || 'No related findings.'}</div></section>
      <section class="panel business-panel"><div class="panel-heading"><h2>Timeline</h2></div>
        <div class="business-body">${roles.length?`<label>Timeline scope<select id="timeline-scope">${option('transaction','This transaction',scope==='transaction')}
          ${roles.map(role=>option(role,'All '+role+' records / '+root.fields[role],scope===role)).join('')}</select></label>
          <p class="muted-copy">Party views use exact names on current records. Check for namesakes. Times show when evidence was recorded locally.</p>`:''}
        <ol class="plain-list">${history.map(event=>historyRow(file,event,ui)).join('')}</ol></div></section>`;
  }
  globalThis.ClareonTransactions = Object.freeze({ reconstruct, decide, render, byId, timeline });
})();
