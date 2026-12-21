(() => {
  'use strict';
  const core = globalThis.RelayImpact;
  const kinds = ['Customer','Supplier','Product'];
  const clean = value => String(value ?? '').trim();
  const key = (type,value) => JSON.stringify([type,clean(value).normalize('NFC').toLowerCase()]);
  const aliases = {
    type:['role','type','record type'], name:['name','company','party name','product name','description','customer name','supplier name','customer','supplier','vendor name','item name'],
    sku:['sku','item code','product code'], address:['address','billing address'], gstin:['gstin','gst no'], hsn:['hsn','hsn sac'],
    shipping:['shipping address','delivery address'],email:['email','email address','e mail'], terms:['payment terms','terms']
  };
  function lookup(file,type,value) {
    if (!clean(value)) return;
    const id=key(type,value);
    return file.directory?.entries.find(item=>item.id===id);
  }
  function parse(file,sheets,defaultType) {
    const entries = new Map((file.directory?.entries ?? []).map(item=>[item.id,item]));
    const changes = [], batch = new Map();
    let unchanged=0;
    for (const sheet of sheets) {
      const table=globalThis.RelayIntake.columns(sheet);
      if (!table || sheet.truncated || table.rows.length>1001) throw new Error('Select a sheet with headings and up to 1,000 entries.');
      const fields=table.headers.map(header=>Object.keys(aliases).find(field=>aliases[field].includes(core.normalize(header))));
      const known=fields.filter(Boolean);
      if (!known.includes('name') || new Set(known).size!==known.length) throw new Error('Include one Name column and avoid duplicate headings.');
      for (const [index,values] of table.rows.entries()) {
        if (index<=table.index || !values.some(value=>clean(value))) continue;
        const line = (sheet.sheet || sheet.name)+' · row '+(index+1);
        const get = field=>clean(values[fields.indexOf(field)]);
        const type=kinds.find(label=>label.toLowerCase()===(get('type') || defaultType || '').toLowerCase());
        const name=get('name'), sku=get('sku');
        if (!type || !name || (type==='Product' && !sku)) throw new Error(line+' · Check type, name and product SKU.');
        const id=key(type,type==='Product' ? sku : name);
        const old=entries.get(id);
        const data={type,name,id};
        for (const field of type==='Product' ? ['sku','hsn'] : ['address','shipping','gstin','email','terms']) {
          const value=get(field) || old?.[field];
          if (value) data[field]=value;
        }
        if (Object.values(data).some(value=>value.length>400) || (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))) throw new Error(line+' · Check email or shorten long fields.');
        if (batch.has(id) && JSON.stringify(batch.get(id))!==JSON.stringify(data)) throw new Error(line+' · Conflicting entries for '+name+'.');
        if (batch.has(id) || old && Object.keys(data).every(field=>data[field]===old[field])) unchanged++;
        else changes.push({data,old,line});
        batch.set(id,data);
      }
    }
    if (new Set([...batch.keys(),...entries.keys()]).size>3000) throw new Error('Directory limit is 3,000 entries.');
    return {changes,unchanged,version:file.directory?.version ?? 0};
  }
  function save(file,plan,reviewer) {
    if (!plan?.changes.length || !reviewer?.trim()) throw new Error('Preview new or changed entries and enter the reviewer.');
    if ((file.directory?.version ?? 0)!==plan.version) throw new Error('Directory changed. Preview the file again.');
    const entries=new Map((file.directory?.entries ?? []).map(item=>[item.id,item]));
    const at=new Date().toISOString();
    const history=[...(file.directory?.history ?? [])];
    for (const {data,old,line} of plan.changes) {
      if (old) history.push(old);
      entries.set(data.id,{...data,source:line,revision:(old?.revision ?? 0)+1,at,reviewer:reviewer.trim()});
    }
    return {...file,directory:{version:plan.version+1,entries:[...entries.values()],history}};
  }
  function aliasesFor(file,type,value){
    const latest=new Map();
    for(const row of file.partyAliases||[])if(row.type===type)latest.set(key(type,row.alias),row);
    return [...latest.values()].filter(row=>row.active&&lookup(file,type,row.canonical)?.revision===row.revision&&
      !lookup(file,type,row.alias)&&[key(type,row.alias),key(type,row.canonical)].includes(key(type,value)));
  }
  function alias(file,v){
    const entry=file.directory?.entries.find(e=>e.id===v.id);
    const history=file.partyAliases||[];
    const name=clean(v.alias),reviewer=clean(v.reviewer),proof=clean(v.proof);
    if(!entry||!['Supplier','Customer'].includes(entry.type)||Number(v.count)!==history.length||file.directory.version!==Number(v.version)||
      !name||name.length>150||!proof||proof.length>240||!reviewer||reviewer.length>80||lookup(file,entry.type,name))
      throw Error('Refresh the directory and check the distinct alias, evidence and reviewer.');
    const old=history.findLast(a=>key(a.type,a.alias)===key(entry.type,name));
    const active=v.action==='approve';
    if(!['approve','revoke'].includes(v.action)||active&&old?.active||!active&&(!old?.active||old.canonical!==entry.name))
      throw Error('Review the existing alias. Revoke an active mapping before replacing it.');
    const row={type:entry.type,canonical:entry.name,revision:entry.revision,alias:name,reviewer,proof,active,at:new Date().toISOString()};
    return {...file,partyAliases:[...history,row]};
  }
  function panel(file,ui) {
    const entries=file.directory?.entries ?? [];
    const label=entry=>[entry.type,entry.name,entry.sku,entry.email,entry.address,entry.shipping,entry.gstin,entry.hsn,entry.terms].filter(Boolean).join(' · ');
    return `<details class="panel business-panel message-import"><summary>Company directory · ${entries.length} customers, suppliers and products</summary>
      <form class="business-form edit-form business-body" data-business-form="directory">
      <p>Start with a CSV, TSV or XLSX. Use Name and Type (Customer, Supplier or Product). Products require SKU. Optional columns include Address, Shipping Address, GSTIN, Email, Payment terms and HSN. Blank cells keep previous details.</p>
      <p>Orders, invoices and payments go through <a class="business-link" href="#intake">Universal import</a> for verification.</p>
      <label>Default type for rows without Type<select name="kind"><option value="">Read Type column</option>${kinds.map(type=>ui.option(type,type,false)).join('')}</select></label>
      <label>Directory spreadsheet<input required type="file" name="sheet" accept=".csv,.tsv,.xlsx"></label>
      <button class="button button-outline button-small" name="method" value="preview" formnovalidate>Preview directory</button>
      <p role="status"></p><div data-directory-preview></div>
      <label>Directory reviewer<input required maxlength="80" name="author"></label>
      <button class="button button-dark button-small" name="method" value="save" disabled>Save checked entries</button>
      ${entries.length ? `<details><summary>Saved entries</summary><ul class="plain-list">${entries.map(row=>`<li>${ui.esc(label(row))}</li>`).join('')}</ul></details>` : ''}</form>${aliasPanel(file,ui)}</details>`;
  }
  function aliasPanel(file,ui){
    const entries=file.directory?.entries.filter(e=>e.type!=='Product')||[];
    if(!entries.length)return '';
    return '<details><summary>Customer and supplier aliases</summary><form class="business-form edit-form business-body" data-business-form="alias">'+
      '<p>Use checked names for search and link suggestions only. Financial checks still require original references. Recheck aliases when a directory entry changes.</p>'+
      '<input type="hidden" name="version" value="'+file.directory.version+'"><input type="hidden" name="count" value="'+(file.partyAliases||[]).length+'">'+
      '<label>Directory entry<select name="id">'+entries.map(e=>ui.option(e.id,e.type+' / '+e.name,false)).join('')+'</select></label>'+
      '<label>Alternate name<input name="alias" maxlength="150" required></label><label>Evidence<input name="proof" maxlength="240" required></label><label>Checked by<input name="reviewer" required maxlength="80"></label>'+
      '<button class="button button-outline button-small" name="action" value="approve">Approve alias</button><button class="button button-outline button-small" name="action" value="revoke">Revoke alias</button></form>'+
      (file.partyAliases||[]).slice().reverse().map(a=>'<p>'+ui.esc([a.active?'Approved':'Revoked',a.type,a.canonical+' v'+a.revision,a.alias,a.reviewer,a.proof].join(' / '))+'</p>').join('')+'</details>';
  }
  function reviewTax(data,old) {
    if(!data.gstin)return '';
    const warning=globalThis.ClareonTaxReview(data.type==='Supplier'?{sellerTax:data.gstin}:{buyerTax:data.gstin});
    const changed=old?.gstin && old.gstin.toUpperCase()!==data.gstin.toUpperCase();
    return warning+(changed?'<p role="alert">GSTIN changed for this name. Confirm the legal entity before updating the existing entry.</p>':'');
  }
  const plans = new WeakMap();
  function reset(form) {
    plans.delete(form);
    form.querySelector('[value="save"]').disabled=true;
    form.querySelector('[data-directory-preview]').replaceChildren();
    form.querySelector('[role=status]').textContent='';
  }
  async function preview(form,file,ui) {
    reset(form);
    const input=form.elements.sheet.files[0], kind=form.elements.kind.value;
    const status=form.querySelector('[role=status]');
    try {
      if (!input || input.size>15*1024*1024 || !/\.(xlsx|csv|tsv)$/i.test(input.name)) throw new Error('Choose a supported file under 15 MB.');
      const sheets=/\.xlsx$/i.test(input.name) ? await globalThis.RelayIntake.workbook(input) : [{name:input.name,text:await input.text()}];
      if (form.elements.sheet.files[0]!==input || kind!==form.elements.kind.value) return;
      const plan=parse(file,sheets,kind);
      plans.set(form,plan);
      status.textContent=plan.changes.length+' new or changed · '+plan.unchanged+' unchanged. Check names and identifiers before saving.';
      form.querySelector('[data-directory-preview]').innerHTML=`<ul class="plain-list">${plan.changes.map(({data,old,line})=>`<li><strong>${ui.esc(line)} · ${old?'Update':'New'} · ${ui.esc(data.name)}</strong><br>${Object.entries(data).filter(([field])=>field!=='id').map(([field,value])=>ui.esc(field+' · '+(old?.[field] && value!==old[field] ? old[field]+' → ':'')+value)).join(' / ')}${reviewTax(data,old)}</li>`).join('')}</ul>`;
      form.querySelector('[value="save"]').disabled=!plan.changes.length;
    } catch(error) {status.textContent=error.message;}
  }
  globalThis.ClareonDirectory=Object.freeze({reviewTax,parse,save,lookup,alias,aliasesFor,panel,preview,reset,plan:form=>plans.get(form)});
})();
