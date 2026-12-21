(() => {
  'use strict';
  const core = globalThis.RelayImpact;
  const key = record => core.supplierKey(record.fields.supplier);
  const line = record => [core.ref(record.fields.orderId), core.ref(record.fields.sku)].join('|');
  const orderLine = record => core.ref(record.fields.orderId) && core.ref(record.fields.sku);
  const iso = date => new Date(date).toISOString().slice(0, 10);
  const group = (rows, by) => {
    const output = new Map();
    for (const row of rows) {
      const id = by(row);
      if (!id) continue;
      const entries = output.get(id) ?? [];
      entries.push(row);
      output.set(id, entries);
    }
    return output;
  };

  function deliveryEvents(file, records, today, liveOrders) {
    const quotes = group(records.filter(row => row.type === 'quote' && orderLine(row) &&
      globalThis.RelayFirewall.isQuoteApproved(row, file.quoteApprovals?.[row.id])), line);
    const receipts = group(records.filter(row => row.type === 'receipt' && orderLine(row)), line);
    const events = [];
    for (const [item, options] of quotes) {
      const dates = options.map(quote => core.date(quote.fields.promisedDelivery));
      const planned = dates[0];
      const order = liveOrders.get(item);
      if (order?.length !== 1 || planned === null || dates.some(date => date !== planned)) continue;
      if (options.some(quote => core.date(quote.fields.date) === null || core.date(quote.fields.date) > planned)) continue;
      const quotation = options[0];
      const quoted = Math.min(...options.map(item => core.date(item.fields.date)));
      const relevant = (receipts.get(item) ?? []).filter(receipt => {
        const at = core.date(receipt.fields.date);
        return at === null || at >= quoted;
      });
      const confirmed = relevant.filter(receipt => !core.missing('receipt', receipt.fields).length && core.integer(receipt.fields.accepted) > 0)
        .sort((a, b) => core.date(a.fields.date) - core.date(b.fields.date));
      const first = confirmed[0], actual = first ? core.date(first.fields.date) : null;
      const bad = relevant.some(receipt => core.missing('receipt', receipt.fields).length);
      if (!first && !globalThis.RelaySourcing.active(order[0])) continue;
      let status = 'Upcoming';
      if (bad) status = 'Receipt needs review';
      else if (first) status = actual > planned ? 'First acceptance late' : 'First acceptance on time';
      else if (today === planned) status = 'Due today';
      else if (today > planned) status = 'Past due · acceptance unrecorded';
      events.push({ order: order[0], quotation, first, planned: iso(planned), actual: actual === null ? '' : iso(actual), status });
    }
    return events.sort((a, b) => b.planned.localeCompare(a.planned) || a.order.id.localeCompare(b.order.id));
  }

  function build(file, options = {}) {
    const assessment = options.assessment ?? core.assess(file.records, file.events, file.decisions, file.reviewHistory);
    const today = core.date(options.date) ?? core.date(globalThis.RelayActions.today());
    const receiving = [...assessment.receivingByOrder.values()].flat();
    const receiptsBySupplier = group(receiving, row => core.supplierKey(row.supplier));
    const recentReviews = [...new Map((file.reviewHistory ?? []).map(item => [item.id, item])).values()];
    const reviews = group(recentReviews.filter(item => item.status === 'Confirmed'), item => core.supplierKey(item.supplier));
    const findings = group(assessment.issues.filter(issue => !issue.decision), issue => core.supplierKey(issue.supplier));
    const liveOrders = group(file.records.filter(row => row.type === 'order' && orderLine(row)), line);
    return new Map([...group(file.records, key)].map(([seller, records]) => {
      const rows = receiptsBySupplier.get(seller) ?? [];
      const valid = records.filter(row => row.type === 'receipt' && !core.missing('receipt', row.fields).length);
      const accepted = valid.reduce((sum, row) => sum + core.integer(row.fields.accepted), 0);
      const rejected = valid.reduce((sum, row) => sum + core.integer(row.fields.rejected || '0'), 0);
      const groups = group(reviews.get(seller) ?? [], item => item.kind);
      const repeated = [...groups.values()].filter(entries => entries.length > 1)
        .map(entries => ({ title: entries.at(-1).title, total: entries.length })).sort((a, b) => b.total - a.total);
      const name = records[0].fields.supplier;
      return [seller, { seller, name, records, accepted: Number.isSafeInteger(accepted) && valid.length ? accepted : null,
        rejected: Number.isSafeInteger(rejected) && valid.length ? rejected : null, receivingGaps: rows.filter(row => row.unmatched > 0),
        findings: findings.get(seller) ?? [], repeated, deliveries: deliveryEvents(file, records, today, liveOrders) }];
    }));
  }

  function defects(profile){
    const receipts=profile.records.filter(r=>r.type==='receipt'&&r.fields.supplier===profile.name&&!core.missing('receipt',r.fields).length);
    const periods=group(receipts,r=>r.fields.date.slice(0,7));
    return [...periods].sort(([a],[b])=>b.localeCompare(a)).map(([month,rows])=>{
      const documented=rows.filter(r=>r.fields.defect?.trim());
      const sum=key=>rows.reduce((n,r)=>n+core.integer(r.fields[key]||'0'),0);
      const rejected=sum('rejected'),units=rejected+sum('accepted');
      return {month,rows,documented,rate:Number.isSafeInteger(units)&&units?(rejected*100/units).toFixed(2)+'%':'Unknown'};
    });
  }
  function investigate(profile,question,provider){
    const pool=profile.records.filter(r=>r.fields.supplier===profile.name).map(r=>({id:r.id,text:[r.type,r.label,r.fields.sku,r.fields.defect,r.fields.paymentTerms,r.fields.date].filter(Boolean).join(' ')}));
    return ClareonMaster.rank(pool,provider,question).slice(0,10).map(row=>profile.records.find(r=>r.id===row.id));
  }
  function commercial(file,profile) {
    const {records,seller}=profile;
    const docs=globalThis.ClareonDocuments;
    const purchases=docs.current(file).filter(d=>d.kind===docs.purchase && d.status==='Approved' && core.supplierKey(d.seller)===seller);
    const notes=docs.current(file).filter(d=>d.kind==='Debit note' && d.status!=='Cancelled' && purchases.some(po=>po.id===d.baseId));
    const promises=globalThis.RelayCommitments.build(file).filter(p=>core.supplierKey(p.supplier)===seller);
    const quotes=records.filter(r=>r.type==='quote').map(row=>({row,approved:globalThis.RelayFirewall.isQuoteApproved(row,file.quoteApprovals?.[row.id])}));
    const invoices=records.filter(r=>r.type==='invoice').map(row=>{
      const f=row.fields, currency=core.declaredCurrency(f),total=core.amount(f.total);
      const payments=file.records.filter(r=>r.type==='payment' && core.ref(r.fields.invoiceId)===core.ref(f.invoiceId) &&
        (!r.fields.supplier || key(r)===seller) && !['reversed','cancelled','void'].includes(core.normalize(r.fields.status)));
      const valid=currency && total!==null && total>=0 && core.amount(f.tax)!==null && core.amount(f.subtotal)!==null &&
        total===core.amount(f.tax)+core.amount(f.subtotal) && payments.every(r=>r.fields.supplier===f.supplier &&
          r.fields.invoiceId===f.invoiceId && core.declaredCurrency(r.fields)===currency && core.amount(r.fields.amount)>0 &&
          ['paid','settled','cleared','completed'].includes(core.normalize(r.fields.status)));
      const sum=payments.reduce((n,p)=>n+core.amount(p.fields.amount),0);
      const revisions=file.events.filter(e=>e.id===row.id && e.type==='Revised').length;
      const review=file.invoiceReviews?.findLast(entry=>entry.id===row.id);
      return {row,currency,total,revisions,review,net:valid && payments.length && Number.isSafeInteger(sum)?total-sum:null};
    });
    return {purchases,notes,promises,quotes,invoices};
  }
  function fit(file,quote,approved=core.approvedSpecs(file.records,file.events)){
    const f=quote.fields;
    const eligible=file.records.filter(r=>r.type==='order'&&RelaySourcing.active(r)&&f.orderId&&f.sku&&
      r.fields.orderId===f.orderId&&r.fields.sku===f.sku);
    if(eligible.length!==1)return ['Check order and product identity'];
    const order=eligible[0],spec=approved.get(core.ref(f.sku));
    const result=RelaySourcing.solve(order,[quote],spec,{start:RelayActions.today(),limit:1});
    const offer=result.offers[0];
    return ['Required '+(order.fields.quantity||'unknown')+' by '+(order.fields.due||'date missing'),
      spec?'Approved specification '+spec.label+' v'+spec.revision:'No approved specification',
      ...(offer?[...offer.blocked,...offer.caveats,offer.eta?'Expected '+offer.eta:'']:result.problems)];
  }
  function details(file,profile,ui) {
    const {esc,recordLink,button}=ui;
    const {purchases,notes,promises,quotes,invoices}=commercial(file,profile);
    const money=(value,currency)=>value===null || !currency?'Check source':core.money(value,currency);
    const item=(link,parts)=>'<li>'+link+' / '+esc(parts.filter(Boolean).join(' / '))+'</li>';
    const approvedSpecs=core.approvedSpecs(file.records,file.events);
    const rendered=[
      ...defects(profile).slice(0,12).map(period=>item(period.rows.map(r=>recordLink(r.id,r.label)).join(' '),[period.month,period.rate+' units rejected',period.documented.length+' receipts with documented defects',...period.documented.map(r=>r.fields.sku+' · '+r.fields.defect)])),
      ...quotes.slice(-12).map(({row,approved})=>{
        const f=row.fields,c=core.declaredCurrency(f);
        return item(recordLink(row.id,row.label),[approved?'Approved offer':'Offer for review',f.date,f.sku,'Unit '+money(core.amount(f.unitPrice),c),
          ...fit(file,row,approvedSpecs),f.minQuantity?'Minimum '+f.minQuantity:'',f.available?'Available '+f.available:'',f.validThrough?'Valid through '+f.validThrough:'',f.paymentTerms,'Freight and fees '+money(core.amount(f.fees),c),f.promisedDelivery?'Promised '+f.promisedDelivery:'',...core.specs.filter(k=>f[k]).map(k=>core.fieldLabels[k]+' '+f[k])]);
      }),
      ...invoices.slice(-12).map(({row,currency,total,revisions,review,net})=>item(recordLink(row.id,row.label),[
        row.fields.date,'Billed '+money(total,currency),row.fields.quantity?row.fields.quantity+' units':'',
        net===null?'Check payments against ledger':(net<0?'Recorded excess ':'Recorded balance ')+money(Math.abs(net),currency),
        revisions+' revisions',review?'Last decision '+review.status+' by '+review.author:'Review pending'])),
      ...[...purchases,...notes].slice(-12).map(doc=>item(button(esc(doc.number),'view-document','data-id="'+esc(doc.id)+'"'),
        [doc.kind,doc.status,money(doc.totals.total,doc.currency),doc.returnId?(file.adjustments?.some(r=>r.document===doc.id)?'Ledger matched':'Awaiting match'):''])),
      ...promises.slice(-12).map(p=>item(button(esc(p.kind),'open-commitment','data-commitment-id="'+esc(p.id)+'"'),[p.orderId,p.status,p.due,p.summary]))
    ];
    const hold=core.supplierHold(file,profile.name);
    return `<section class="panel business-panel"><div class="panel-heading"><h2>Purchasing and settlement history</h2></div>
      <div class="business-body">${hold?'<p class="business-notice warn">'+esc(hold)+'</p>':''}
      <p>Up to 12 per group in register order. Balances use exact settled payments only. Confirm ledger completeness and debit adjustments independently. Last decisions can be outdated.</p>
      <ul class="plain-list">${rendered.join('') || '<li>No priced evidence yet.</li>'}</ul></div></section>`;
  }
  function render(file, ui, state) {
    const { headline, esc, option, button, badge, recordLink } = ui;
    const profiles = build(file);
    const options = [...profiles.values()].sort((a, b) => a.name.localeCompare(b.name));
    const profile = profiles.get(state.supplierProfile) ?? options[0];
    const head = headline('Supplier evidence', 'Review what the workspace records about deliveries, inspection and billing before choosing a supplier.');
    if (!profile) return `${head}<div class="business-empty"><h2>No suppliers in the register</h2><a class="button button-outline button-small" href="#intake">Import supplier records</a></div>`;
    const { deliveries, records, repeated, findings, receivingGaps } = profile;
    const shown = records.filter(row => ['quote', 'invoice', 'receipt'].includes(row.type)).slice().reverse().slice(0, 15);
    const available = value => value === null ? '—' : value;
    return `${head}<section class="panel business-panel"><div class="business-body">
      <div class="business-form business-field"><label for="supplier-profile">Supplier</label><select id="supplier-profile">${options.map(item => option(item.seller, item.name, item === profile)).join('')}</select></div></div></section>
      <div class="stats business-stats" aria-label="Supplier evidence totals">
      ${[[available(profile.accepted), 'Recorded accepted units'], [available(profile.rejected), 'Recorded rejected units'], [receivingGaps.length, 'Matched lines with a billing gap']].map(([value, label]) =>
        `<div class="stat"><div><strong>${value}</strong><span>${label}</span></div></div>`).join('')}</div>
      ${details(file,profile,ui)}
      <section class="panel business-panel"><div class="panel-heading"><h2>Delivery commitments</h2></div><div class="business-body">
        <p class="muted-copy">Uses dates stated in current approved quotes and the first recorded acceptance of each matching order line.</p>
        ${deliveries.length ? `<div class="table-wrap"><table><thead><tr><th>Order / item</th><th>Quote</th><th>Promised</th><th>First acceptance</th><th>Evidence status</th></tr></thead>
          <tbody>${deliveries.map(item => `<tr><td>${recordLink(item.order.id, item.order.label + ' · ' + item.order.fields.sku)}</td>
            <td>${recordLink(item.quotation.id, item.quotation.label)} ${ui.button('Follow up','delivery-follow','data-id="' + esc(item.quotation.id) + '"')}</td><td>${esc(item.planned)}</td>
            <td>${item.first ? recordLink(item.first.id, item.actual) : '—'}</td><td>${badge(item.status, item.status.startsWith('Past due') || item.status.endsWith('late') || item.status.endsWith('review') ? 'amber' : 'blue')}</td></tr>`).join('')}</tbody></table></div>`
          : '<p class="muted-copy">No current approved quote supplies a clear promised date for a matching order line.</p>'}</div></section>
      <div class="business-columns"><section class="panel business-panel"><div class="panel-heading"><h2>Recorded findings</h2></div><div class="business-body">
        ${findings.length ? `<ul class="plain-list">${findings.slice(0, 12).map(issue => `<li>${button(esc(issue.title), 'desk-issue', `data-issue-id="${esc(issue.id)}"`)} · ${esc(issue.certainty)}</li>`).join('')}</ul>` : '<p class="muted-copy">No open findings are linked to this supplier.</p>'}
        ${repeated.length ? `<h3 class="record-subheading">Repeated confirmed issues</h3><ul class="plain-list">${repeated.map(entry => `<li>${esc(entry.title)} · ${entry.total} reviewed occurrences</li>`).join('')}</ul>` : ''}</div></section>
        <section class="panel business-panel"><div class="panel-heading"><h2>Supplier records</h2></div><div class="business-body">
        ${shown.length ? `<ul class="plain-list">${shown.map(row => `<li>${esc(core.types[row.type].name)} · ${recordLink(row.id, row.label)}${row.fields.date ? ' · ' + esc(row.fields.date) : ''}</li>`).join('')}</ul>` : '<p class="muted-copy">No quotations, invoices, or receipts are recorded for this supplier.</p>'}</div></section></div>`;
  }

  globalThis.RelaySuppliers = Object.freeze({ fit, commercial, build, render, defects, investigate });
})();
