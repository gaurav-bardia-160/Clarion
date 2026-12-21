(() => {
  'use strict';
  const docs = globalThis.ClareonDocuments;
  const core = globalThis.RelayImpact;
  function read(item, values) {
    const result = { ...item };
    if (item.returnId) return {...item,number:values.number.trim()};
    if (item.kind===docs.sale) {
      const [id,value]=(values.advance || '').split('|');
      result.advanceId=id;
      result.advanceCents=Number(value || 0);
    }
    const fields = item.lines ? ['number','date','paymentDue','seller','sellerAddress','sellerTax','customer','buyerAddress','buyerTax','terms','currency','freight','charges','place'] : ['recipient','subject','text'];
    if (item.kind==='Payment statement') return result;
    for (const name of fields) result[name] = values[name]?.trim() || '';
    if (item.kind===docs.quotation) result.validThrough=values.validThrough || '';
    if (item.kind===docs.purchase) result.deliveryDate=values.deliveryDate || '';
    if (item.lines) {
      result.remember = values.remember === 'on';
      result.lines = item.lines.map((line, index) => {
        const next = { ...line };
        for (const name of ['description','hsn','quantity','price','rate','discount']) next[name] = values[name + index]?.trim() || '';
        return next;
      });
    }
    if(item.shipping!==undefined)result.shipping=values.shipping?.trim()||'';
    if(item.fieldOrigins?.terms?.state==='Conflicting'&&!result.terms)return item.terms?{...result,fieldOrigins:item.fieldOrigins}:result;
    return globalThis.ClareonMaster?ClareonMaster.decision(item,result,values.confirmFields==='on'):result;
  }
  function editor(item, ui, file) {
    const { esc, option, button } = ui;
    const field = (name, label, value = item[name], type = 'text') => `<label>${label}<input type="${type}" name="${name}" value="${esc(value)}" maxlength="300"></label>`;
    const sale = item.kind === docs.sale, buy=item.kind===docs.purchase, offer=item.kind===docs.quotation;
    if (item.returnId) return `<section class="panel business-panel"><div class="business-body">
      ${button('Close editor','document-close')}<p>Review the allocated discount and tax on the returned units. Freight and other charges stay on the original.</p>
      ${preview({...item,status:'Preview',revision:1},esc)}
      <form class="business-form edit-form document-editor" data-business-form="document">${field('number','Adjustment number')}
        <button class="button button-dark button-small">Save draft for review</button></form></div></section>`;
    const advances=sale?globalThis.ClareonSettlement.available(file,item):[];
    const buyers = sale ? docs.priorBuyers(file,item) : [];
    const reuse = buyers.length ? `<details><summary>Use billing details from an approved invoice</summary>
      <p>Check the customer, address and tax identifier before copying. This replaces billing details and place of supply.</p>
      ${buyers.map(row=>`<p>${esc([row.customer,row.buyerAddress,row.buyerTax,row.place].filter(Boolean).join(' · '))}</p>${button('Use ' + esc(row.number),'reuse-buyer','data-id="' + esc(row.id) + '"')}`).join('')}</details>` : '';
    const lines = item.lines?.map((row, i) => `<fieldset><legend>Line ${i+1} · ${esc(row.sku || 'Order item')}</legend>${sale && !item.quoteSource ? '<small>Available to bill: '+esc(docs.allocations(file,globalThis.ClareonTransactions.byId(file,row.id),item.id).billable ?? 'Check order')+'</small>':''}<div class="record-fields">
      ${field('description'+i,'Description',row.description)}${field('hsn'+i,'HSN / SAC',row.hsn)}
      ${field('quantity'+i,'Quantity',row.quantity)}${field('price'+i,buy?'Quoted unit price':'Selling price',row.price)}
      ${field('discount'+i,'Line discount',row.discount)}${field('rate'+i,'Tax %',row.rate)}</div></fieldset>`).join('');
    return `<section class="panel business-panel"><div class="panel-heading"><h2>${esc(item.kind)} · ${esc(item.order || item.number)}</h2>${button('Close editor','document-close')}</div>
      <form class="business-form edit-form business-body document-editor" data-business-form="document">
      ${globalThis.ClareonMaster?.provenance(item,esc)||''}
      ${item.fieldOrigins?'<label class="auto-toggle"><input type="checkbox" name="confirmFields"> I confirmed the displayed source values</label>':''}
      ${item.directoryRefs?.length ? '<p>Company directory details included. Confirm them before approval. ' + esc(item.contact) + '</p>' : ''}
      ${item.lines ? `<p class="muted-copy">${buy?'Check the supplier, remaining units and quoted freight against '+esc(item.quoteNumber)+'. Split demand using one order per supplier. Existing purchases and receipts reduce available demand.':'Review the saved order details.'} ${item.quoteSource?'Terms from approved quotation '+esc(item.quoteSource.number)+'. Confirm customer acceptance before invoicing.':''} Enter any missing prices and tax rates. Use 0 for a confirmed zero rate. Tax rounds per line after discounts. Freight and charges are added after tax.</p>
      ${sale && !item.quoteSource?'<p>Check any tax rate copied from a previous approved invoice for this order line. Set the units to bill now. Use 0 to leave a line for later. Saved drafts reserve units.</p>':''}
      ${advances.length?`<label>Apply one verified order advance<select name="advance"><option value="">Leave unapplied</option>
      ${advances.map(row=>option(row.id+'|'+row.cents,row.reference+' / '+core.money(row.cents,row.currency),row.id===item.advanceId)).join('')}</select></label>`:''}
      ${item.placeSource?'<p>Place of supply copied from an approved invoice for this order. Confirm the delivery location.</p>':''}
      ${reuse}${item.copied ? '<p>Billing details copied from ' + esc(item.copied.number) + '. Verify before approval.</p>' : ''}
      ${item.references?.length ? '<p>Product descriptions include approved catalogue data.</p>' : ''}
      <div class="record-fields">${field('number',sale?'Invoice number':buy?'Purchase order number':'Quotation number')}${field('date',sale?'Invoice date':'Issue date',item.date,'date')}
      <label>Currency<select name="currency">${['','INR','USD','GBP','EUR'].map(code => option(code, code || 'Confirm currency', item.currency === code)).join('')}</select></label>
      ${field('seller',buy?'Supplier':'Seller')}${field('sellerAddress','Seller address')}${field('sellerTax','Seller GSTIN')}
      ${field('customer',buy?'Purchasing company':'Customer')}${field('buyerAddress','Billing address')}${field('buyerTax',buy?'Buyer GSTIN':'Customer GSTIN')}
      ${item.shipping!==undefined?field('shipping','Delivery address'):''}${field('place','Place of supply')}${field('terms','Payment terms')}${offer?field('validThrough','Valid through',item.validThrough,'date'):buy?field('deliveryDate','Requested delivery',item.deliveryDate,'date'):field('paymentDue','Payment due date',item.paymentDue,'date')}</div>${lines}
      <div class="record-fields">${field('freight','Freight')}${field('charges','Additional charges')}</div>
      ${sale?`<label class="auto-toggle"><input type="checkbox" name="remember" ${item.remember ? 'checked' : ''}> Use seller details and terms for future drafts</label>`:''}<output data-total></output>` :
      item.kind==='Payment statement' ? `<strong>${esc(item.subject)} / ${esc(item.recipient)}</strong><p class="letter-text">${esc(item.text)}</p>` :
      `${field('recipient','Recipient')}${field('subject','Subject')}<label for="letter-body">Message</label><textarea id="letter-body" rows="10" name="text" maxlength="10000">${esc(item.text)}</textarea>`}
      <button class="button button-dark button-small">Save draft for review</button></form></section>`;
  }

  // Adapted from V3 gst.js. No lookup, correction or tax decision.
  function taxReview(item) {
    const chars='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', notes=[];
    for(const [label,raw] of [['Seller',item.sellerTax],['Buyer',item.buyerTax]]) {
      const id=String(raw??'').trim().toUpperCase();
      if(!id) continue;
      if(!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$/.test(id)){
        notes.push(label+' GSTIN has an unexpected format.');
        continue;
      }
      let sum=0;
      for(let i=0;i<14;i++){
        const n=chars.indexOf(id[i])*(1+i%2);
        sum+=Math.floor(n/36)+n%36;
      }
      if(chars[(36-sum%36)%36]!==id[14])notes.push(label+' GSTIN checksum mismatch.');
    }
    return notes.length?'<p role="alert"><strong>Check against the source.</strong> '+notes.join(' ')+' Registration has not been verified.</p>':'';
  }
  globalThis.ClareonTaxReview=taxReview;
  function preview(item, esc) {
    const money = cents => esc(core.money(cents, item.currency));
    const { totals } = item;
    return `<article class="print-document${item.layout==='Compact'?' compact-print':''}"><header><div><strong>${esc(item.seller || globalThis.ClareonBrand.name)}</strong><p>${esc(item.sellerAddress)} ${esc(item.sellerTax)}</p></div>
      <div><h2>${item.internal?'Internal document':esc(item.kind)} · ${esc(item.number)}</h2><p>${esc(item.status)} · revision ${esc(item.revision)} ${esc(item.date)}</p></div></header>
      ${totals ? `<p><strong>Bill to · ${esc(item.customer)}</strong><br>${esc(item.buyerAddress)} ${esc(item.buyerTax)}</p>${item.shipping?'<p>Deliver to · '+esc(item.shipping)+'</p>':''}
        <p>Order ${esc(item.order)} ${item.quoteNumber?' / Supplier quotation '+esc(item.quoteNumber):''}${item.quoteSource?' / Quotation '+esc(item.quoteSource.number):''}${item.validThrough?' / Valid through '+esc(item.validThrough):''}${item.deliveryDate?' / Delivery requested '+esc(item.deliveryDate):''} · ${esc(item.currency)} ${item.place ? ' · Place of supply ' + esc(item.place) : ''}</p>
        <div class="table-wrap"><table><thead><tr><th>Item / HSN</th><th>Units</th><th>Unit price</th><th>Discount</th><th>Tax</th><th>Amount</th></tr></thead>
        <tbody>${totals.lines.map(row => `<tr><td>${esc([row.sku,row.description,row.hsn].filter(Boolean).join(' · '))}</td><td>${esc(row.quantity)}</td><td>${money(core.amount(row.price))}</td><td>${money(core.amount(row.discount || '0'))}</td><td>${esc(row.rate)}% · ${money(row.lineTax)}</td><td>${money(row.total)}</td></tr>`).join('')}</tbody></table></div>
        <dl>${Object.entries({subtotal:'Subtotal',discount:'Discount',tax:'Tax',freight:'Freight',charges:'Charges',total:item.kind===docs.sale?'Invoice total':'Total'}).map(([key,name])=>`<div><dt>${name}</dt><dd>${money(totals[key])}</dd></div>`).join('')}</dl>
        ${item.advanceId?'<p>Advance applied '+money(item.advanceCents)+' / Due after advance '+money(totals.total-item.advanceCents)+'</p>':''}
        ${item.returnId?'<p>Against '+esc(item.baseNumber)+' / Return '+esc(item.returnReference)+'</p>':''}
        <p>${esc(item.terms)} ${item.paymentDue ? ' · Payment due ' + esc(item.paymentDue) : ''}</p>` : `<p>To · ${esc(item.recipient)}</p><strong>${esc(item.subject)}</strong><p class="letter-text">${esc(item.text)}</p>`}
      ${item.footer?'<p>'+esc(item.footer)+'</p>':''}${item.replacedNumber?'<p>Replaces '+esc(item.replacedNumber)+'</p>':''}
      <footer>${esc(globalThis.ClareonBrand.name)} · ${esc(globalThis.ClareonBrand.tagline)} ${item.reviewer ? (item.status==='Cancelled'?' · Cancelled by ':' · Approved by ') + esc(item.reviewer) : ''}</footer></article>`;
  }

  function settings(file,ui) {
    const {esc}=ui, prefs=file.documentSettings || {}, seller=file.seller || {};
    const fields=(items,data,max)=>Object.entries(items).map(([key,label])=>`<label>${label}<input name="${key}" maxlength="${max}" value="${esc(data[key] ?? (max===15?key:''))}"></label>`).join('');
    return `<details class="panel business-panel message-import"><summary>Company document defaults and numbering</summary>
      <form class="business-form edit-form business-body" data-business-form="doc-settings">
      <input type="hidden" name="revision" value="${prefs.revision || 0}">
      <p>Defaults apply to new priced documents. Reserved numbers stay in history, including cancelled documents.</p>
      <div class="record-fields">${fields({name:'Company name',address:'Registered address',tax:'Company GSTIN',terms:'Standard sales terms'},seller,300)}
      <label>Print layout<select name="layout"><option>Standard</option><option ${prefs.layout==='Compact'?'selected':''}>Compact</option></select></label>
      ${fields({footer:'Document footer'},prefs,300)}
      ${fields({SI:'Invoice prefix',CQ:'Quotation prefix',PO:'Purchase prefix',CN:'Credit prefix',DN:'Debit prefix'},prefs.prefixes || {},15)}</div>
      <button class="button button-outline button-small">Save document defaults</button></form></details>`;
  }
  function lifecycle(file,item,ui) {
    const {esc,button}=ui;
    if (item.status==='Cancelled') return '<p>Cancelled by '+esc(item.reviewer)+' / '+esc(item.reason)+'</p>'+
      ([docs.sale,docs.purchase,docs.quotation].includes(item.kind)?button('Prepare replacement','doc-replace','data-id="'+esc(item.id)+'"'):'');
    return `<details class="record-revisions"><summary>Cancel this document</summary>
      <form class="business-form edit-form" data-business-form="doc-cancel">
      <input type="hidden" name="id" value="${esc(item.id)}"><input type="hidden" name="revision" value="${item.revision}">
      <p>Cancellation retains history and releases reserved quantities. No external record changes.</p>
      ${item.status==='Approved'?'<label class="auto-toggle"><input required type="checkbox" name="confirm"> I verified this document was withdrawn or never issued externally.</label>':''}
      <label>Cancellation reviewer<input required name="reviewer" maxlength="80"></label>
      <label>Reason and evidence<input required name="reason" maxlength="300"></label>
      <button class="button button-outline button-small">Confirm cancellation</button></form></details>`;
  }
  function adjustments(file,item,ui) {
    if (item.status!=='Approved') return '';
    const {esc,option,button}=ui;
    const proof=`<input type="hidden" name="revision" value="${item.revision}">
      <label>Evidence reference<input required name="reference" maxlength="180"></label>
      <label>Verified by<input required name="author" maxlength="80"></label>`;
    if (item.returnId) {
      const match=file.adjustments?.find(row=>row.document===item.id);
      const link=button('Original '+esc(item.baseNumber),'view-document','data-id="'+esc(item.baseId)+'"');
      return link+(match?'<p>Matched by '+esc(match.author)+' / '+esc(match.reference)+'</p>':
        `<form class="business-form edit-form" data-business-form="reconcile">
          <p>Check against an independent ledger entry. Matching records evidence only.</p>
          <input name="id" type="hidden" value="${esc(item.id)}"><label>Ledger amount (${esc(item.currency)})<input name="amount" required></label>
          ${proof}<button class="button button-dark button-small">Match ledger entry</button></form>`);
    }
    if (![docs.sale,docs.purchase].includes(item.kind)) return '';
    const notes=docs.current(file);
    const history=(file.returns || []).filter(row=>row.document===item.id).map(row=>{
      const note=notes.find(doc=>doc.returnId===row.id && doc.status!=='Cancelled');
      return `<p>${esc([row.reference,row.units+' units',row.reason,row.author,core.money(row.total,item.currency)].join(' / '))}
        ${button(note?esc(note.number)+' / '+esc(note.status):'Prepare '+row.kind.toLowerCase(),note?'view-document':'note-new','data-id="'+esc(note?.id || row.id)+'"')}</p>`;
    }).join('');
    return history+`<details class="record-revisions"><summary>Record ${item.kind===docs.sale?'customer':'supplier'} return</summary>
      <form class="business-form edit-form" data-business-form="returned"><input name="document" type="hidden" value="${esc(item.id)}">
      <p>Only confirm documented returns. The original stays in history. A note needs separate approval.</p>
      <label>Original line<select name="line">${item.lines.map(row=>option(row.id,row.sku+' / '+row.description,false)).join('')}</select></label>
      <label>Returned units<input required name="units" inputmode="numeric"></label>
      <label>Return reason<input required name="reason" maxlength="300"></label>${proof}
      <button class="button button-outline button-small">Record return</button></form></details>`;
  }
  function render(file, ui, state) {
    const { headline, button, option, esc, recordLink } = ui;
    const title = headline('Documents', 'Prepare quotations, purchase orders, invoices and correspondence. Review each revision before export.');
    if (state.documentDraft) return title + editor(state.documentDraft, ui, file);
    const saved = docs.current(file).reverse();
    const item = saved.find(entry => entry.id === state.documentId) ?? saved[0];
    const orders = file.records.filter(row => row.type === 'order' && globalThis.RelaySourcing.active(row));
    const choice = row => option(row.id, [row.label, row.fields.customer || row.fields.supplier, row.fields.sku].filter(Boolean).join(' · '), false);
    const style=file.messageStyle || {};
    const start = globalThis.ClareonLedger.panel(file,ui,state)+globalThis.ClareonLetters.panel(file,ui)+settings(file,ui) + globalThis.ClareonAccounting.panel(ui) + `<details class="panel business-panel message-import"><summary>Company message wording</summary>
      <form class="business-form edit-form business-body" data-business-form="message-style"><input type="hidden" name="revision" value="${style.revision || 0}">
      <p>Applied to new messages only. Keep confidential details out of shared wording.</p>
      <label>Opening note<textarea maxlength="400" name="intro">${esc(style.intro)}</textarea></label>
      <label>Company signature<textarea maxlength="400" name="closing">${esc(style.closing)}</textarea></label>
      <button class="button button-outline button-small">Save wording</button></form></details>` + `<section class="panel business-panel"><div class="business-body business-columns">
      <form class="business-form edit-form" data-business-form="prepare-sale"><label>Customer order<select name="source" required>${orders.map(choice).join('')}</select></label><button class="button button-dark button-small" ${orders.length ? '' : 'disabled'}>Draft sales invoice</button><button class="button button-outline button-small" name="method" value="offer" ${orders.length?'':'disabled'}>Draft customer quotation</button></form>
      <form class="business-form edit-form" data-business-form="prepare-letter"><label>Supporting record<select name="source" required>${file.records.map(choice).join('')}</select></label><button class="button button-outline button-small" ${file.records.length ? '' : 'disabled'}>Prepare message</button></form></div></section>`;
    if (!item) return title + start + '<a class="business-link" href="#intake">Import an order or supporting document</a>';
    const stale = docs.stale(file, item);
    const ref = `data-id="${esc(item.id)}" data-revision="${item.revision}"`;
    const checked = globalThis.ClareonWorkflow.balance(file,item);
    const collections = item.kind === docs.sale && !stale && item.status==='Approved' ? `<details class="record-revisions"><summary>Payment status · ${checked ? esc(core.money(Math.abs(item.totals.total-checked.cents),item.currency)) + (checked.cents>item.totals.total?' customer credit':' outstanding') : 'Check ledger'}</summary>
      ${globalThis.ClareonLedger.captured(file,item).length?'<p>Allocations are recorded in Payments and credits. Use that journal for further changes.</p>':`<form class="business-form edit-form" data-business-form="collection"><input type="hidden" name="id" value="${esc(item.id)}"><input type="hidden" name="revision" value="${item.revision}"><input type="hidden" name="count" value="${file.collections?.length ?? 0}">
      <p>Check the ledger first. Enter the total received to date, including earlier payments and any applied advance. Exclude credit notes. Approved credits of ${esc(core.money(globalThis.ClareonSettlement.credit(file,item),item.currency))} are counted separately. This does not post a transaction.</p>
      <label>Received to date (${esc(item.currency)})<input name="amount" required inputmode="decimal"></label>
      <label>Checked by<input name="author" maxlength="80" required value="${esc(state.workPerson)}"></label>
      <label>Ledger evidence<input name="note" maxlength="240" required></label>
      <button class="button button-outline button-small">Confirm payment status</button></form>`}
      ${(file.collections ?? []).filter(row=>row.id===item.id).slice(-6).reverse().map(row=>`<p>Revision ${row.revision} · ${esc(core.money(row.cents,item.currency))} received · ${esc(row.author)} · ${esc(row.note)}</p>`).join('')}</details>` : '';
    const policy = file.operatingRules;
    const requirement = item.totals && globalThis.ClareonWorkflow.requiresManager(policy,item,item.totals.total)
      ? `<p>Manager approval · ${esc(policy.manager)}</p>${policy.substitute ? `<label>Exception reason if reviewed by ${esc(policy.substitute)}<input name="exception" maxlength="300"></label>` : ''}` : '';
    const picker = saved.map(row => option(row.id, [row.kind,row.number,row.kind===docs.purchase?row.seller:row.customer || row.recipient,row.status].join(' · '),row.id === item.id)).join('');
    const confirmation=item.confirmation && !stale && item.status==='Approved';
    const proof=confirmation && file.confirmations?.find(row=>row.order===item.root && row.version===item.sources[0].revision);
    const history = file.documents.filter(row => row.id === item.id).reverse();
    return title + start + `<section class="panel business-panel"><div class="business-body privacy-body"><label for="document-picker">Saved documents</label><select id="document-picker">${picker}</select>
      <div class="linked-records">${[...item.sources,...(item.references ?? [])].map(row => recordLink(row.id, globalThis.ClareonTransactions.byId(file,row.id)?.label)).join('')}</div>
      ${stale && item.status!=='Cancelled' ? '<p class="business-notice warn">Evidence changed. Review current records before preparing a replacement.</p>' : ''}
      ${taxReview(item)}${preview(item,esc)}${globalThis.ClareonMaster?.provenance(item,esc)||''}${!stale&&globalThis.ClareonMaster?ClareonMaster.ackPanel(file,item,esc):''}${item.rule ? `<p>Rule ${item.rule.revision} · ${esc(item.rule.role)} ${esc(item.rule.reason)}</p>` : ''}${collections}${adjustments(file,item,ui)}${stale?'':globalThis.ClareonLetters.tools(file,item,ui)}
      ${item.kind===docs.quotation && item.status==='Approved' && !stale ? item.validThrough>=globalThis.RelayActions.today() ? button('Create invoice from quotation','convert-offer',ref) : '<p>Quotation expired. Revise before invoicing.</p>' : ''}
      ${collections && checked ? button('Prepare payment statement','statement',ref):''}
      ${confirmation ? proof ? '<p>Confirmation recorded for this order revision by '+esc(proof.author)+' / '+esc(proof.reference)+'</p>' :
        `<details class="record-revisions"><summary>Record confirmation evidence</summary>
        <form class="business-form edit-form" data-business-form="confirm-order">
        <p>Only record a message already sent outside Clarion. This form sends nothing.</p>
        <input type="hidden" name="id" value="${esc(item.id)}"><input type="hidden" name="revision" value="${item.revision}">
        <label>External message reference<input required name="reference" maxlength="240"></label>
        <label>Verified by<input required name="author" value="${esc(state.workPerson)}" maxlength="80"></label>
        <button class="button button-dark button-small">Save confirmation evidence</button></form></details>` : ''}
      ${item.promiseId ? button('Review commitment','open-commitment','data-commitment-id="'+esc(item.promiseId)+'"'):''}
      ${collections && checked && checked.cents<item.totals.total && item.paymentDue && item.paymentDue<globalThis.RelayActions.today() ? button('Prepare payment reminder','remind',ref) : ''}
      <div class="page-actions">${item.returnId || item.intent && stale || item.status==='Cancelled' || item.status==='Approved' && [docs.sale,docs.purchase].includes(item.kind)?'':button(stale ? 'Rebuild from records' : 'Revise draft','document-edit',ref)}
      ${item.kind===docs.sale && item.status==='Approved' && !stale && item.sources.some(src=>docs.allocations(file,globalThis.ClareonTransactions.byId(file,src.id)).billable>0)?button('Bill remaining units','sale-new','data-record-id="'+esc(item.root)+'"'):''}
      ${!stale && item.status === 'Approved' ? button('Print / Save PDF','document-print',ref) + button('Export CSV','document-export',ref) + (item.text ? button('Copy message','document-copy',ref) : '') : ''}</div>
      ${!stale && item.status === 'Draft' ? `<form class="business-form edit-form" data-business-form="document-approve" ${ref}>${requirement}${item.kind===docs.sale?'<label class="auto-toggle"><input required type="checkbox" name="verifiedTax"> I verified the tax rates and applicable tax IDs against the source for this invoice revision.</label>':''}<label>Document reviewer<input name="reviewer" required maxlength="80"></label><button class="button button-dark button-small">Approve document</button></form>` : ''}
      ${lifecycle(file,item,ui)}<details><summary>Document history (${history.length})</summary>${history.map(row => `<details><summary>Revision ${row.revision} · ${esc(row.status)} · ${esc(new Date(row.at).toLocaleString())}</summary>${preview(row,esc)}</details>`).join('')}</details>
      </div></section>`;
  }
  function updateTotal(form, draft) {
    const output = form.querySelector('[data-total]');
    if (!output) return;
    try {
      const item = read(draft, Object.fromEntries(new FormData(form)));
      if (item.kind===docs.sale && !item.quoteSource) item.lines=item.lines.filter(row=>core.integer(row.quantity)!==0);
      output.textContent = (item.kind===docs.sale?'Total due · ':'Total · ') + core.money(docs.calculate(item).total, item.currency);
    } catch (error) { output.textContent = error.message; }
  }
  globalThis.ClareonDocumentView = Object.freeze({ render, read, updateTotal,preview });
})();
