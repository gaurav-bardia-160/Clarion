(() => {
  'use strict';
  const core = globalThis.RelayImpact;
  const docs = globalThis.ClareonDocuments;
  const columns = {
    reference:['Voucher number','invoice number','invoice no','voucher no','reference','invoice'],
    party:['Party name','supplier','customer','party','party ledger name','ledger name'],
    currency:['Currency','currency code'],
    total:['Invoice total','total','amount','voucher amount','gross amount']
  };
  const clean = value => String(value ?? '').trim();
  const key = (reference,party) => JSON.stringify([reference,party].map(value => clean(value).normalize('NFKC').toLowerCase()));
  function map(input) {
    const table = globalThis.RelayIntake.columns(input);
    if (!table || input.truncated || table.rows.length - table.index > 251)
      throw new Error('Use one header row and up to 250 whole-invoice rows in a single sheet.');
    const suggested = {};
    for (const [field,names] of Object.entries(columns)) {
      const matching = table.headers.flatMap((name,i)=>names.map(core.normalize).includes(core.normalize(name)) ? [i] : []);
      suggested[field] = matching.length === 1 ? String(matching[0]) : '';
    }
    return { ...table, suggested };
  }
  function compare(file, table, mapping) {
    const indices = Object.keys(columns).map(field => mapping[field]);
    if (!['Sale','Purchase'].includes(mapping.direction) || new Set(indices).size !== indices.length ||
        indices.some(i=>!/^(0|[1-9]\d*)$/.test(i) || Number(i)>=table.headers.length)) throw new Error('Choose four different columns and a ledger type.');
    const sales = mapping.direction === 'Sale';
    const local = new Map();
    const add = (ref,name,entry) => {
      const id = key(ref,name);
      local.set(id,local.has(id) ? null : entry);
    };
    if (sales) {
      for (const row of docs.current(file)) if (row.kind === docs.sale && row.status!=='Cancelled') add(row.number,row.customer,{
        id:row.id, amount:row.totals.total, currency:row.currency,
        approved:row.status === 'Approved' && !docs.stale(file,row) });
    } else {
      for (const row of file.records) if (row.type === 'invoice') add(row.fields.invoiceId,row.fields.supplier,{
        id:row.id,amount:core.amount(row.fields.total),currency:core.declaredCurrency(row.fields) });
    }
    const entries = table.rows.slice(table.index+1).filter(row=>row.some(cell=>clean(cell))).map(row=>{
      const [reference,party,currency,total] = indices.map(i=>clean(row[i]));
      return {reference,party,currency:currency.toUpperCase(),total,identity:key(reference,party)};
    });
    const counts = new Map();
    for (const entry of entries) counts.set(entry.identity,(counts.get(entry.identity) ?? 0)+1);
    let assessment;
    return entries.map(({reference,party,currency,total,identity})=>{
      const found = local.get(identity);
      const amount = core.amount(total);
      let status;
      if (!reference || !party || amount === null || amount < 0 || !currency || core.declaredCurrency({currency,total}) !== currency) status = 'Invalid or incomplete';
      else if (counts.get(identity)>1) status = 'Duplicate ledger reference';
      else if (found === null) status = 'Ambiguous local record';
      else if (!found) status = 'No exact local match';
      else if (found.currency !== currency || found.amount === null) status = 'Check currency or total';
      else if (found.amount !== amount) status = 'Difference · ledger minus local ' + core.money(amount-found.amount,currency);
      else {
        if (!sales) {
          assessment ??= core.assess(file.records,file.events,file.decisions,file.reviewHistory);
          found.approved = Boolean(globalThis.RelayFirewall.evaluate(file,found.id,assessment).approval);
        }
        status = found.approved ? 'Matches approved invoice' : 'Totals agree · review approval';
      }
      return { reference,party,currency,total,status,id:found?.id,sales };
    });
  }
  function voucher(file,input){
    const report=RelayFirewall.evaluate(file,input.id);
    const r=report.invoice,f=r.fields,amount=core.amount(f.total),currency=core.declaredCurrency(f);
    const author=input.author?.trim(),ledger=input.ledger?.trim();
    if(!report.approval||report.state!=='Verified'||r.revision!==Number(input.revision)||report.approval.at!==input.approved||
      !author||author.length>80||!currency||!amount||amount<0||core.date(f.date)===null||!ledger||ledger!==f.supplier||
      input.number?.trim()!==f.invoiceId||input.confirm!=='on')throw Error('Check the approved invoice, its date, exact supplier ledger, number and reviewer.');
    const canonical=parts=>JSON.stringify(parts.map(value=>value.normalize('NFKC').trim().toLowerCase()));
    const key=canonical([f.supplier,f.invoiceId]);
    const previous=e=>{
      try{const parts=JSON.parse(e.key);return Array.isArray(parts)&&parts.length===2?canonical(parts):null;}
      catch{return null;}
    };
    if(file.purchaseExports?.some(e=>previous(e)===key||e.id===r.id))throw Error('Export already prepared. Check the ledger before handling a correction.');
    const audit={key,id:r.id,revision:r.revision,ledger,author,approved:report.approval.at,at:new Date().toISOString()};
    const rows=[['Voucher type','Voucher number','Date','Supplier','Currency','Subtotal','Tax','Invoice total','Source','Revision','Approved by','Export reviewer'],
      ['Purchase',f.invoiceId,f.date,ledger,currency,(core.amount(f.subtotal)/100).toFixed(2),(core.amount(f.tax)/100).toFixed(2),(amount/100).toFixed(2),r.source,r.revision,report.approval.author,author]];
    return {rows,file:{...file,purchaseExports:[...(file.purchaseExports||[]),audit]}};
  }
  function voucherPanel(file,report,esc){
    const r=report.invoice,f=r.fields;
    if(!report.approval)return '';
    const prior=file.purchaseExports?.find(e=>e.id===r.id);
    if(prior)return '<p>Purchase export prepared · '+esc(prior.ledger+' / v'+prior.revision+' / '+prior.author+' / '+prior.at)+'</p>';
    return '<details><summary>Prepare purchase CSV</summary><form class="business-form edit-form" data-business-form="purchase-export">'+
      '<p>'+esc([f.date,f.invoiceId,f.supplier,f.currency,f.total].join(' / '))+'</p><p>Check your accounting ledger first. Clarion prepares one local CSV per purchase. No posting. The downloaded file is unencrypted.</p>'+
      '<input type="hidden" name="id" value="'+esc(r.id)+'"><input type="hidden" name="revision" value="'+r.revision+'"><input type="hidden" name="approved" value="'+esc(report.approval.at)+'">'+
      '<label>Exact supplier ledger name<input name="ledger" required></label><label>Invoice number<input name="number" required></label><label>Export reviewer<input name="author" required maxlength="80"></label>'+
      '<label class="auto-toggle"><input type="checkbox" required name="confirm"> I checked the target ledger and found no previous entry</label><button class="button button-outline button-small">Approve local export</button></form></details>';
  }
  function panel(ui) {
    return `<details class="panel business-panel message-import"><summary>Compare an accounting ledger</summary>
      <form class="business-form edit-form business-body" data-business-form="ledger">
      <p>Choose a CSV, TSV or single-sheet XLSX export with one row per invoice. Match exact party and reference, including punctuation. This check never posts entries.</p>
      <label>Ledger file<input data-ledger type="file" accept=".csv,.tsv,.xlsx" required></label>
      <label>Ledger type<select name="direction" required><option value="">Select ledger</option><option value="Purchase">Supplier purchases</option><option value="Sale">Customer sales</option></select></label>
      <div class="record-fields" data-ledger-columns></div><button class="button button-dark button-small" disabled>Compare ledger</button>
      <p role="status"></p><div data-ledger-result></div></form></details>`;
  }
  const tables = new WeakMap();
  async function read(target,ui) {
    const form = target.form, source = target.files[0];
    const status = form.querySelector('[role=status]');
    form.querySelector('[data-ledger-columns]').replaceChildren();
    form.querySelector('button').disabled = true;
    tables.delete(form);
    status.textContent = '';
    if (!source) return;
    try {
      if (source.size > 15*1024*1024 || !/\.(csv|tsv|xlsx)$/i.test(source.name)) throw new Error('Choose a supported ledger up to 15 MB.');
      const sheets = /\.xlsx$/i.test(source.name) ? await globalThis.RelayIntake.workbook(source) : [{name:source.name,text:await source.text()}];
      if (target.files[0] !== source) return;
      if (sheets.length!==1) throw new Error('Export the relevant sheet separately.');
      const table = map(sheets[0]);
      tables.set(form,table);
      form.querySelector('[data-ledger-columns]').innerHTML = Object.entries(columns).map(([field,names])=>
        `<label>${names[0]}<select name="${field}" required><option value="">Map a column</option>${table.headers.map((value,i)=>
          ui.option(i,(i+1)+' · '+value+' · '+clean(table.rows[table.index+1]?.[i]).slice(0,48),table.suggested[field]===String(i))).join('')}</select></label>`).join('');
      form.querySelector('button').disabled = false;
    } catch (error) { if (target.files[0]===source) status.textContent = error.message; }
  }
  async function review(form,values,ui,load) {
    const status = form.querySelector('[role=status]');
    const output = form.querySelector('[data-ledger-result]');
    try {
      const file = await load();
      if (!form.isConnected || !tables.has(form) || Object.entries(values).some(([name,value])=>name!=='archive' && form.elements[name].value!==value)) return;
      const results = compare(file,tables.get(form),values);
      const matches = results.filter(row=>row.status==='Matches approved invoice').length;
      status.textContent = matches + ' of ' + results.length + ' rows match approved invoices. Snapshot at ' + new Date().toLocaleTimeString() + '.';
      output.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Invoice</th><th>Party</th><th>Ledger total</th><th>Check</th></tr></thead>
        <tbody>${results.map(row=>`<tr><td>${row.id ? ui.button(ui.esc(row.reference),row.sales ? 'view-document' : 'open-verification',
          (row.sales ? 'data-id="' : 'data-record-id="') + ui.esc(row.id) + '"') : ui.esc(row.reference)}</td><td>${ui.esc(row.party)}</td>
          <td>${ui.esc(row.currency + ' ' + row.total)}</td><td>${ui.esc(row.status)}</td></tr>`).join('')}</tbody></table></div>`;
    } catch (error) { status.textContent = error.message; output.replaceChildren(); }
  }
  globalThis.ClareonAccounting = Object.freeze({voucher,voucherPanel,map,compare,panel,read,review});
})();
