(() => {
  'use strict';
  const c=globalThis.RelayImpact,d=globalThis.ClareonDocuments;
  const items=file=>file.cashJournal || [];
  const key=v=>String(v||'').normalize('NFKC').trim().toLowerCase();
  const eventRows=file=>items(file).filter(row=>row.status==='Approved');
  const captured=(file,doc)=>eventRows(file).filter(e=>e.lines.some(line=>line.id===doc.id));
  const cents=(v,code)=>{
    const n=c.amount(v);
    if(!n || n<0 || n>1e14 || c.declaredCurrency({amount:v,currency:code})!==code) throw Error('Enter a positive amount in the invoice currency.');
    return n;
  };
  function balance(file,doc,old){
    const rows=captured(file,doc);
    if(!rows.length)return old;
    const value=rows.reduce((n,row)=>n+row.lines.find(line=>line.id===doc.id).cents,old?.cents ?? doc.advanceCents ?? 0);
    if(!Number.isSafeInteger(value) || value<0 || value>1e14)throw Error('Review cumulative cash amounts.');
    return {at:rows.at(-1).at,cents:value,key:JSON.stringify([old?.key,...rows.map(row=>row.id)])};
  }
  function normalized(file,v) {
    const lines=[],docs=d.current(file);
    const type=v.type,author=String(v.author || '').trim(),reference=String(v.reference || '').trim();
    if(!['Receipt','Refund','Reversal'].includes(type)||!author||!reference||author.length>80||reference.length>180)
      throw Error('Check the movement type, independent reference and preparer.');
    if(items(file).some(x=>x.status!=='Rejected' && x.id!==v.id && key(x.reference)===key(reference)) ||
       file.advances?.some(x=>key(x.reference)===key(reference)) || file.collections?.some(x=>key(x.note)===key(reference)) ||
       file.records.some(r=>r.type==='payment' && key(r.fields.paymentId)===key(reference)))
      throw Error('Payment reference already used. Check earlier ledger entries.');
    const original=type==='Reversal' && eventRows(file).find(row=>row.id===v.original && row.type==='Receipt');
    if(type==='Reversal' && (!original || items(file).some(e=>e.original===original.id && e.status!=='Rejected' && e.id!==v.id)))
      throw Error('Choose an unreversed receipt.');
    const input=original?original.lines.map(line=>({id:line.id,amount:(line.cents/100).toFixed(2)})):v.lines;
    if(!input?.length || input.length>100 || new Set(input.map(row=>row.id)).size!==input.length) throw Error('Select 1 to 100 distinct invoices.');
    let party,issuer,currency,total=0;
    for(const line of input){
      const doc=docs.find(x=>x.id===line.id && x.kind===d.sale && x.status==='Approved');
      if(!doc || d.stale(file,doc))throw Error('Use current approved sales invoices.');
      if(!currency){currency=doc.currency;party=doc.customer;issuer=doc.seller;}
      if(doc.currency!==currency || doc.customer!==party || doc.seller!==issuer)throw Error('Split payments by exact customer, issuer and currency.');
      const amount=cents(line.amount,currency);
      const cash=globalThis.ClareonWorkflow.balance(file,doc);
      const credit=globalThis.ClareonSettlement.credit(file,doc);
      const received=cash?.received ?? cash?.cents ?? doc.advanceCents ?? 0;
      if(type==='Refund' && amount>received+credit-doc.totals.total) throw Error('Refund exceeds the recorded customer credit.');
      if(type!=='Receipt' && received-amount<(doc.advanceCents || 0))throw Error('This would reverse unallocated or advanced cash. Reconcile the related movements first.');
      if(received+amount>1e14 || (total+=amount)>1e14)throw Error('Amount exceeds supported range.');
      lines.push({id:doc.id,revision:doc.revision,number:doc.number,amount:(amount/100).toFixed(2),cents:type==='Receipt'?amount:-amount,
        basis:[cash?.key || '',credit,doc.totals.total]});
    }
    if(!original && total!==cents(v.amount,currency))throw Error('Invoice allocations must equal the full bank amount.');
    return {type,author,reference,party,issuer,currency,amount:(total/100).toFixed(2),total,original:original?.id,lines,policy:file.operatingRules?.revision || 0};
  }
  function propose(file,values){
    if(values.checked!=='on')throw Error('Verify the bank entry against earlier ledger checks first.');
    const entry=normalized(file,values);
    return {...file,cashJournal:[...items(file),{...entry,id:crypto.randomUUID(),at:new Date().toISOString(),status:'Pending'}]};
  }
  function decide(file,v){
    const entry=items(file).find(row=>row.id===v.id && row.status==='Pending');
    const reviewer=String(v.reviewer||'').trim(),reason=String(v.reason||'').trim();
    if(!entry || !reviewer || reviewer.length>80 || key(entry.author)===key(reviewer) || !reason || reason.length>240 || !['Approved','Rejected'].includes(v.status))
      throw Error('Reopen a pending movement. A different reviewer must give a reason.');
    if(v.status==='Approved'){
      const fresh=normalized(file,entry);
      const comparable=lines=>lines.map(line=>({...line,amount:(Math.abs(line.cents)/100).toFixed(2)}));
      if(JSON.stringify(comparable(fresh.lines))!==JSON.stringify(comparable(entry.lines))||fresh.policy!==entry.policy)throw Error('Evidence or policy changed. Reject and prepare again.');
      globalThis.ClareonWorkflow.approval(file,{kind:'Cash movement',currency:entry.currency},entry.total,reviewer,reason);
    }
    const result={...entry,prepared:entry.at,at:new Date().toISOString(),reviewer,reason,status:v.status};
    return {...file,cashJournal:items(file).map(r=>r===entry?result:r)};
  }
  function position(file,customer){
    const docs=d.current(file);
    return docs.filter(doc=>doc.kind===d.sale && doc.status==='Approved' && (!customer || customer===doc.customer)).map(doc=>{
      const cash=globalThis.ClareonWorkflow.balance(file,doc),credit=globalThis.ClareonSettlement.credit(file,doc);
      const received=cash?.received ?? cash?.cents ?? null;
      return {id:doc.id,number:doc.number,party:doc.customer,issuer:doc.seller,order:doc.order,currency:doc.currency,total:doc.totals.total,
        credit,advance:doc.advanceCents||0,received,net:received===null?null:doc.totals.total-received-credit,stale:d.stale(file,doc)};
    });
  }
  function gaps(file){
    return items(file).filter(e=>e.status==='Pending').map(e=>({id:e.id,key:'cash:'+e.id,route:'cash-review',group:'Finance',rank:2,
      title:e.reference,context:e.party,status:'Payment review',detail:e.type+' / '+c.money(e.total,e.currency)+' awaiting an independent review.'}));
  }
  function panel(file,ui,state){
    const {esc,button,option}=ui;
    const openings=(file.openingPositions||[]).filter(o=>!state.customer||o.party===state.customer).map(o=>({...o,opening:true,order:'Opening position',
      stale:o.sources.some(s=>!file.records.some(r=>r.id===s.id&&r.revision===s.revision))}));
    const rows=[...position(file),...openings],all=items(file);
    const unused=(file.advances || []).filter(a=>!d.current(file).some(doc=>doc.status!=='Cancelled' && doc.advanceId===a.id));
    if(!rows.length && !unused.length && !all.length)return '';
    const groups=new Map();
    for(const r of rows){
      const bucket=JSON.stringify([r.party,r.issuer,r.currency]);
      if(!groups.has(bucket))groups.set(bucket,[]);
      groups.get(bucket).push(r);
    }
    const money=(value,code)=>esc(c.money(value,code));
    return `<details class="panel business-panel message-import" id="cash-review" ${state.cashOpen?'open':''}><summary>Payments and credits · ${all.filter(e=>e.status==='Pending').length} pending</summary><div class="business-body privacy-body">
    <p>Log new bank movements only. Earlier cumulative ledger checks already include prior receipts and advances. Unchecked balances are excluded. Nothing is posted externally.</p>
    ${unused.map(a=>'<p>Unallocated advance / '+esc(a.customer)+' / '+money(a.cents,a.currency)+' / '+esc(a.reference)+'</p>').join('')}
    ${[...groups.values()].map(group=>{
      const first=group[0],known=group.filter(x=>x.net!==null && !x.stale);
      const sum=known.reduce((n,x)=>n+BigInt(x.net),0n);
      const total=known.length && sum<=100000000000000n && sum>=-100000000000000n?money(Number(sum),first.currency):'Review individually';
      return '<div><h3>'+esc(first.party)+' / '+esc(first.issuer)+' / '+esc(first.currency)+'</h3><p>Checked net '+total+' · '+known.length+' of '+group.length+' invoices</p>'+
      group.map(x=>'<p>'+(x.opening?esc(x.number+' v'+x.revision+' · approved opening'):button(esc(x.number),'view-document','data-id="'+esc(x.id)+'"'))+' / '+esc(x.order)+' / '+(x.stale?'Source changed':x.net===null?'Check ledger':(x.net<0?'Credit ':'Due ')+money(Math.abs(x.net),x.currency))+'</p>').join('')+'</div>';
    }).join('')}
    ${rows.some(r=>!r.opening)?`<details><summary>Allocate bank movement</summary><form class="business-form edit-form" data-business-form="cash">
    <div class="record-fields"><label>Movement<select name="type"><option>Receipt</option><option>Refund</option><option>Reversal</option></select></label>
    <label>Original receipt for full reversal<select name="original"><option value="">Choose only for reversal</option>${all.filter(e=>e.type==='Receipt' && e.status==='Approved').map(e=>option(e.id,e.reference+' / '+e.party,false)).join('')}</select></label>
    <label>Bank reference<input name="reference" maxlength="180" required></label><label>Bank amount<input name="amount" inputmode="decimal"></label></div>
    <p>Split a receipt or refund across invoices from one customer and currency. For a reversal leave amounts blank.</p>
    <div class="record-fields">${rows.filter(r=>!r.opening&&!r.stale).map(r=>'<label>'+esc([r.number,r.party,r.currency].join(' / '))+'<input inputmode="decimal" name="bill-'+esc(r.id)+'"></label>').join('')}</div>
    <label>Prepared by<input name="author" required maxlength="80"></label><label class="auto-toggle"><input name="checked" type="checkbox" required> I verified this movement is separate from previously recorded cash.</label>
    <button class="button button-dark button-small">Prepare movement</button></form></details>`:''}
    ${all.slice().reverse().map(e=>`<div><strong>${esc([e.reference,e.party,e.type,e.status].join(' / '))} · ${money(e.total,e.currency)}</strong>
    <p>${esc(e.lines.map(l=>l.number+' '+c.money(l.cents,e.currency)).join(' / '))}</p>
    <small>${esc([e.author,e.reviewer,e.reason].filter(Boolean).join(' / '))}</small>
    ${e.status==='Pending'?`<form class="business-form edit-form" data-business-form="cash-decision">
    <input name="id" value="${esc(e.id)}" type="hidden"><label>${globalThis.ClareonCompany?'Employee ID of signed-in Accounting or Manager reviewer who signed this allocation':'Independent reviewer'}<input name="reviewer" required maxlength="80"></label>
    <label>Evidence and reason<input name="reason" required maxlength="240"></label><div class="page-actions">
    <button class="button button-dark button-small" name="status" value="Approved">Approve movement</button>
    <button class="button button-outline button-small" name="status" value="Rejected">Reject movement</button></div></form>`:''}</div>`).join('')}</div></details>`;
  }
  globalThis.ClareonLedger=Object.freeze({balance,captured,propose,decide,position,panel,gaps});
})();
