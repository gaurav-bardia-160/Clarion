(() => {
  'use strict';
  const core=globalThis.RelayImpact,docs=globalThis.ClareonDocuments;
  const ref=({id,revision})=>({id,revision});
  const current=(file,id)=>docs.current(file).find(row=>row.id===id);
  const stamp=()=>new Date().toISOString();
  function compose(file,mode,id,party) {
    const order=file.records.find(r=>r.type==='order' && r.id===id);
    const doc=current(file,id);
    const format=(heading,body,recipient,root,number,sources,extra={})=>({
      kind:'Correspondence',intent:mode,root,number,sources,subject:heading+' / '+number,recipient,
      text:['Dear '+recipient+',',...body,'Thank you.'].join('\n\n'),...extra
    });
    if (mode==='approval' || mode==='credit') {
      const internal=mode==='approval';
      if (!doc?.totals || docs.stale(file,doc) || (internal?doc.status!=='Draft':doc.status!=='Approved' || doc.kind!=='Debit note'))
        throw new Error('Choose a current priced draft for approval or an approved debit note for a credit request.');
      const amount=core.money(doc.totals.total,doc.currency);
      const body=internal?['Please review '+doc.kind+' '+doc.number+' for order '+doc.order+'.',
        'Revision '+doc.revision+' / '+amount+'. Please verify supporting records and record your decision in Clarion.',
        'This request does not authorise release or payment.']:
        ['Please issue a credit note for the documented return '+doc.returnReference+' against '+doc.baseNumber+'.',
          doc.lines[0].quantity+' units / '+doc.lines[0].sku+' / '+amount+'. Please quote '+doc.number+' in your response.'];
      const recipient=internal?(globalThis.ClareonWorkflow.requiresManager(file.operatingRules,doc,doc.totals.total)?file.operatingRules.manager:'Document reviewer'):doc.seller;
      return format(internal?'Internal approval request':'Credit note request',body,recipient,doc.root,doc.number,doc.sources,
        {dependency:ref(doc),policyVersion:internal?file.operatingRules?.revision || 0:undefined,internal});
    }
    if(['ack','renew','package'].includes(mode)){
      const row=file.records.find(r=>r.id===id);
      if(!row)throw Error('Choose a current record.');
      const f=row.fields;
      if(mode==='ack'&&row.type==='receipt'&&f.supplier&&core.integer(f.accepted)!==null){
        return format('Delivery acknowledgement',['We recorded '+f.accepted+' accepted units of '+f.sku+' against '+f.orderId+' under receipt '+f.receiptId+'.',
          f.rejected?'Units marked rejected: '+f.rejected+'. Please confirm the return arrangements.':'Please confirm your delivery reference.'],f.supplier,id,row.label,[ref(row)],{contactParty:f.supplier});
      }
      if(mode==='renew'&&row.type==='quote'&&f.supplier&&core.date(f.validThrough)!==null&&core.date(f.validThrough)<core.date(RelayActions.today()))
        return format('Quotation renewal request',['Quotation '+row.label+' for '+f.sku+' expired on '+f.validThrough+'. Please confirm the new price, freight, stock, lead time and validity.'],f.supplier,id,row.label,[ref(row)],{contactParty:f.supplier});
      if(mode==='package'&&row.type==='packaging'&&f.sku){
        const orders=file.records.filter(o=>o.type==='order'&&o.fields.sku===f.sku&&RelaySourcing.active(o));
        const names=new Set(orders.map(o=>o.fields.customer));
        if(names.size!==1||!orders[0]?.fields.customer)throw Error('Choose the recipient manually. This item has no unique current customer.');
        return format('Packaging approval request',['Please check packaging proof '+row.label+' revision '+row.revision+' for '+f.sku+'. Confirm the printed requirements or list corrections.'],orders[0].fields.customer,id,row.label,[ref(row),...orders.map(ref)],{contactParty:orders[0].fields.customer});
      }
      throw Error('Check the saved reference, recipient and document status.');
    }
    if (mode==='report') {
      const issue=core.assess(file.records,file.events,file.decisions,file.reviewHistory).issues.find(row=>row.id===id);
      if (!issue) throw new Error('Reopen the current finding.');
      const records=issue.ids.map(key=>file.records.find(r=>r.id===key)).filter(Boolean);
      const body=[issue.title+' / '+issue.certainty,...issue.evidence,issue.exposure?issue.exposure.label+' / '+core.money(issue.exposure.cents,issue.exposure.currency):'',issue.action].filter(Boolean);
      return format('Internal discrepancy report',body,'Operations reviewer',records[0].id,records[0].label,records.map(ref),
        {issueId:id,evidence:issue.signature,internal:true});
    }
    if (!order || !globalThis.RelaySourcing.active(order)) throw new Error('Choose an active order line.');
    const f=order.fields;
    if (mode==='rfq') {
      const vendor=file.directory?.entries.find(v=>v.id===party && v.type==='Supplier');
      if (!vendor || !f.sku || !core.integer(f.quantity)) throw new Error('Select a directory supplier and an order with an item code and quantity.');
      const hold=core.supplierHold(file,vendor.name);
      if (hold) throw new Error(hold);
      return format('Quotation request',['Please quote for '+f.quantity+' units of '+f.sku+'.'+(f.due?' Required by '+f.due+'.':''),
        'Please include currency, unit price, freight, stock, minimum quantity, delivery date and quote validity.'],
        vendor.name,id,order.label,[ref(order)],{contact:vendor.email,contactParty:vendor.name,directoryRefs:[ref(vendor)]});
    }
    if (mode!=='revision' || !f.customer) throw new Error('Choose a revised customer order.');
    const prior=file.events.findLast(event=>event.id===order.id && event.record?.revision===order.revision-1)?.record;
    if (!prior || prior.fields.customer!==f.customer) throw new Error('The earlier order must belong to the same customer.');
    const lines=['quantity','sku','due','title'].filter(key=>prior.fields[key]!==f[key]).map(key=>
      core.fieldLabels[key]+' / '+(prior.fields[key] || 'unspecified')+' to '+(f[key] || 'unspecified'));
    if (!lines.length) throw new Error('No change to quantity, item, description or due date in this revision.');
    return format('Revised order confirmation',['Please confirm these changes to '+order.label+'.',...lines],
      f.customer,id,order.label,[ref(order)],{confirmation:true});
  }
  function outdated(file,item) {
    if (item.intent==='rfq' && core.supplierHold(file,item.recipient)) return true;
    if (item.internal && item.policyVersion!==undefined && (file.operatingRules?.revision || 0)!==item.policyVersion) return true;
    if (!item.dependency) return false;
    const doc=current(file,item.dependency.id);
    return !doc?.totals || doc.id===item.id || doc.revision!==item.dependency.revision || Boolean(doc.dependency) || docs.stale(file,doc);
  }
  function record(file,v) {
    const doc=current(file,v.id), log=file.correspondenceLog || [];
    const author=String(v.author || '').trim(),reference=String(v.reference || '').trim();
    if (!doc || doc.status!=='Approved' || doc.kind!=='Correspondence' || doc.internal || docs.stale(file,doc) ||
        Number(v.revision)!==doc.revision || Number(v.count)!==log.length || !author || author.length>80 || !reference || reference.length>180)
      throw new Error('Review the current approved message, evidence and reviewer.');
    const last=log.findLast(row=>row.id===doc.id && row.revision===doc.revision);
    const reply=!!last;
    if(log.some(e=>e.id===v.id&&e.reference.trim().toLowerCase()===reference.toLowerCase()))throw Error('This reference is already recorded.');
    if (last && !reply || !reply && (core.date(v.due)===null || core.date(v.due)<core.date(globalThis.RelayActions.today())))
      throw new Error('Check the follow-up date and previous reply.');
    const entry={...ref(doc),author,reference,at:stamp(),status:reply?'Reply recorded':'Sent',due:reply?'':v.due};
    return {...file,correspondenceLog:[...log,entry]};
  }
  function pending(file,date) {
    const rows=[];
    const latest=new Map((file.correspondenceLog || []).map(e=>[e.id,e]));
    for (const event of latest.values()) {
      const doc=current(file,event.id);
      if (!doc || doc.revision!==event.revision || event.status!=='Sent' || core.date(event.due)>core.date(date) || docs.stale(file,doc)) continue;
      rows.push({id:doc.id,key:'reply:'+doc.id,title:doc.subject,route:'view-document',group:'Team',rank:2,status:'Check for a reply',
        context:doc.recipient,due:event.due,detail:'No response is recorded. Check external correspondence before following up.'});
    }
    return rows;
  }
  function panel(file,ui) {
    const {button,option,esc}=ui;
    const vendors=(file.directory?.entries || []).filter(d=>d.type==='Supplier');
    const orders=file.records.filter(r=>r.type==='order' && globalThis.RelaySourcing.active(r));
    const history=docs.current(file).filter(d=>d.kind==='Correspondence').reverse();
    return `<details class="panel business-panel message-import"><summary>Communication centre · ${history.length} messages</summary>
      <div class="business-body"><p>Local drafts only. Review the recipient and evidence before copying. Record references after communicating separately.</p>
      ${vendors.length && orders.length?`<form class="business-form edit-form" data-business-form="rfq">
      <label>Requested item<select name="order">${orders.map(o=>option(o.id,o.label+' / '+o.fields.sku,false)).join('')}</select></label>
      <label>Directory supplier<select name="vendor">${vendors.map(v=>option(v.id,v.name,false)).join('')}</select></label>
      <button class="button button-outline button-small">Prepare quotation request</button></form>`:'<p>Add an active order and a directory supplier to request a quotation.</p>'}
      ${history.map(d=>'<p>'+button(esc(d.subject),'view-document','data-id="'+esc(d.id)+'"')+' / '+esc(d.recipient)+' / '+esc(d.status)+' / '+esc(file.correspondenceLog?.findLast(row=>row.id===d.id && row.revision===d.revision)?.status || 'No external evidence')+'</p>').join('')}</div></details>`;
  }
  function tools(file,item,ui) {
    const {button,esc}=ui, tag='data-id="'+esc(item.id)+'"';
    if (item.totals && item.status==='Draft') return button('Request internal approval','write-approval',tag);
    if (item.kind==='Debit note' && item.status==='Approved') return button('Request supplier credit','write-credit',tag);
    if (item.kind!=='Correspondence' || item.status!=='Approved' || item.internal) return '';
    const history=(file.correspondenceLog || []).filter(row=>row.id===item.id && row.revision===item.revision);
    return `<details><summary>External correspondence evidence</summary>
      ${history.map(row=>'<p>'+esc([row.status,row.author,row.reference,row.due].filter(Boolean).join(' / '))+'</p>').join('')}
      ${history.length<100?`<form class="business-form edit-form" data-business-form="message-log">
      <p>Record only evidence already checked outside Clarion. This does not send anything or clear a finding.</p>
      <input type="hidden" name="id" value="${esc(item.id)}"><input type="hidden" name="revision" value="${item.revision}">
      <input type="hidden" name="count" value="${file.correspondenceLog?.length || 0}">
      <label>Message reference<input name="reference" required maxlength="180"></label>
      <label>Checked by<input name="author" required maxlength="80"></label>
      ${history.length?'':'<label>Follow-up date<input name="due" type="date" required></label>'}
      <button class="button button-outline button-small">${history.length?'Record reply':'Record sent evidence'}</button></form>`:''}</details>`;
  }
  // Trusted local extension only. No provider is registered by default.
  function wording(file,mode,id,{language,tone},suggest) {
    if(!['ack','renew','package'].includes(mode)||!['en','hi','mr','gu','ta'].includes(language)||
       !['formal','concise','friendly'].includes(tone)||typeof suggest!=='function')throw Error('Unsupported wording request.');
    const draft=compose(file,mode,id);
    const refs=JSON.stringify(draft.sources);
    if(draft.sources.some(s=>file.records.find(r=>r.id===s.id)?.restricted))throw Error('Restricted source.');
    const mask=/[\p{L}\d._/-]*\d[\p{L}\d._/-]*/gu;
    const marks=s=>JSON.stringify((s.match(mask)||[]).sort());
    const input=Object.freeze({version:1,language,tone,recipient:draft.recipient,body:draft.text});
    const result=suggest(input);
    const currentDraft=compose(file,mode,id);
    if(JSON.stringify(currentDraft.sources)!==refs||currentDraft.text!==draft.text||
       !result||result.version!==1||Object.keys(result).sort().join()!=='body,version'||
       typeof result.body!=='string'||result.body.length>4000||!result.body.trim()||
       /[<>\u0000-\u0008\u202a-\u202e]/.test(result.body)||!result.body.includes(draft.recipient)||
       marks(result.body)!==marks(draft.text))throw Error('Review the source and try again.');
    return {original:draft.text,suggestion:result.body,sources:draft.sources,reviewRequired:true};
  }
  // An unsent local proposal only. This module has no provider client or send action.
  function draftProposal(file,selection,grant){
    const doc=current(file,selection.id);
    if(!doc||doc.kind!=='Correspondence'||doc.internal||doc.status!=='Approved'||docs.stale(file,doc)||
      doc.revision!==selection.revision||selection.confirm!==true||!doc.contact||doc.contact!==selection.contact||
      !/^[^\s@<>;,]+@[^\s@<>;,]+$/.test(doc.contact)||/[\r\n]/.test(doc.subject)||
      grant?.scope!=='draft-only'||!grant.account||grant.account!==selection.account||
      !Number.isFinite(grant.expires)||grant.expires<=Date.now()||grant.revoked!==false||
      file.correspondenceLog?.some(row=>row.id===doc.id&&row.revision===doc.revision))throw Error('Check unsent correspondence, permission, revision and recipient.');
    return Object.freeze({key:JSON.stringify([grant.account,doc.id,doc.revision]),to:doc.contact,subject:doc.subject,body:doc.text,status:'Unsent'});
  }
  globalThis.ClareonLetters=Object.freeze({draftProposal,wording,compose,outdated,record,pending,panel,tools});
})();
