(() => {
 'use strict';
 const c=globalThis.RelayImpact;
 const norm=v=>String(v??'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
 const ref=r=>({id:r.id,revision:r.revision});
 const today=()=>RelayActions.today();
 const num=v=>Number.isSafeInteger(Number(v))?Number(v):null;
 function evidence(file){
   return (file.sourceEvidence||[]).filter(row=>row.expires>=today());
 }
 function capture(file,staged,days){
   if(!days)return file;
   if(![7,30,90].includes(Number(days)))throw Error('Select a supported retention period.');
   const sources=evidence(file), index=RelayMemory.indexRecords(file);
   const expires=new Date(c.date(today())+Number(days)*86400000).toISOString().slice(0,10);
   for(const doc of staged){
     const text=doc.input.text||'';
     if(!text)continue;
     if(text.length>65000||/password|secret key|access.token|authorization:\s*bearer|api[ _-]?key/i.test(text))
       throw Error('This source is too large or may contain credentials. Leave source retention off.');
     const records=doc.analysis.candidates?.filter(x=>x.included&&!x.missing.length)
       .map(x=>index.get(x.record.identity??x.record.id)).filter(Boolean).map(ref)||[];
     if(!records.length)continue;
     const origin=doc.input.origin||ClareonInbox.provenance(doc.input);
     if(!sources.some(x=>x.name===doc.input.name&&x.text===text&&JSON.stringify(x.records)===JSON.stringify(records)))
       sources.push({name:doc.input.name,text,origin,records,at:new Date().toISOString(),expires});
   }
   if(sources.reduce((n,x)=>n+x.text.length,0)>2000000)throw Error('Retained text limit reached. Review older sources or disable retention.');
   return {...file,sourceEvidence:sources};
 }
 function resume(file,staged){
   const auto=file.automation;
   const updated=new Map(staged.filter(d=>d.automationId).map(doc=>[doc.automationId,doc]));
   if(!auto||!updated.size)throw Error('Open a queued review first.');
   const inbox=auto.inbox.map(t=>{
     const d=updated.get(t.id);if(!d)return t;
     if(t.status!=='Open'||(t.editVersion||0)!==d.editVersion)throw Error('A newer review exists. Reopen this source.');
     updated.delete(t.id);
     return {...t,analysis:structuredClone(d.analysis),editVersion:d.editVersion+1,edited:new Date().toISOString()};
   });
   if(updated.size)throw Error('A review expired.');
   return {...file,automation:{...auto,inbox}};
 }
 function assertFresh(file,staged){
   for(const doc of staged.filter(d=>d.automationId)){
     const item=file.automation?.inbox.find(t=>t.id===doc.automationId&&t.status==='Open');
     if(!item||(item.editVersion||0)!==doc.editVersion)throw Error('Review changed in another session. Reopen the current ticket.');
   }
 }
 function inspect(file,record,index=RelayMemory.indexRecords(file)){
   const current=index.get(record.identity??record.id);
   const delta=current&&RelayRevisions.compare(current,record);
   const f=record.fields;
   const related=file.records.filter(r=>{
     const other=r.fields;
     if(r.id===current?.id)return false;
     if(f.supplier&&other.supplier&&f.supplier!==other.supplier)return false;
     if(f.customer&&other.customer&&f.customer!==other.customer)return false;
     return (f.orderId&&f.orderId===other.orderId&&f.sku&&f.sku===other.sku)||
       (f.invoiceId&&f.invoiceId===other.invoiceId&&f.supplier&&f.supplier===other.supplier);
   });
   const checks=c.missing(record.type,f).map(k=>'Missing '+(c.fieldLabels[k]||k));
   if(record.type==='invoice'){
     const totals=['subtotal','tax','total'].map(k=>c.amount(f[k]));
     if(totals.some(v=>v===null)||!c.declaredCurrency(f))checks.push('Incomplete totals or currency');
     else if(totals[0]+totals[1]!==totals[2])checks.push('Subtotal and tax disagree with total');
     if(!related.some(r=>r.type==='order'))checks.push('Confirm order reference');
   }
   if(record.type==='payment'&&!related.some(r=>r.type==='invoice'))checks.push('Confirm invoice reference');
   const duplicate=!!current&&!delta.changes.length;
   return {duplicate,related,checks,summary:(duplicate?'Duplicate values':current?'Revision detected':'New reference')+' · '+related.length+' exact links · '+(checks.join(' / ')||'Required fields checked')};
 }
 function acknowledge(file,v){
   const item=ClareonDocuments.current(file).find(d=>d.id===v.id);
   if(!item||item.kind!==ClareonDocuments.purchase||item.status!=='Approved'||item.revision!==num(v.revision)||ClareonDocuments.stale(file,item)||
     v.supplier!==item.seller||!v.reference?.trim()||!v.author?.trim()||v.reference.length>180||v.author.length>80||
     file.acknowledgements?.some(a=>a.id===item.id&&a.revision===item.revision||norm(a.reference)===norm(v.reference)&&a.supplier===v.supplier))
     throw Error('Verify the current supplier, revision and unique reply reference.');
   return {...file,acknowledgements:[...(file.acknowledgements||[]),{...ref(item),supplier:item.seller,reference:v.reference.trim(),author:v.author.trim(),at:new Date().toISOString()}]};
 }
 function missingReply(file,item){
   return file.replyChecks?.findLast(a=>a.id===item.id&&a.revision===item.revision&&a.supplier===item.seller&&a.policy===(file.operatingRules?.revision||0));
 }
 function checkReply(file,v){
   const item=ClareonDocuments.current(file).find(d=>d.id===v.id);
   if(!item||item.kind!==ClareonDocuments.purchase||item.status!=='Approved'||item.revision!==num(v.revision)||
      ClareonDocuments.stale(file,item)||num(v.policy)!==(file.operatingRules?.revision||0)||
      v.supplier!==item.seller || !v.author?.trim()||v.author.length>80||!v.reference?.trim()||v.reference.length>180||
      file.acknowledgements?.some(a=>a.id===item.id&&a.revision===item.revision)||missingReply(file,item))
      throw Error('Check the current order, supplier, policy and search evidence.');
   return {...file,replyChecks:[...(file.replyChecks||[]),{...ref(item),supplier:item.seller,policy:num(v.policy),
     author:v.author.trim(),reference:v.reference.trim(),at:new Date().toISOString()}]};
 }
 function ackPanel(file,item,esc){
   if(item.kind!==ClareonDocuments.purchase||item.status!=='Approved')return '';
   const entry=file.acknowledgements?.find(a=>a.id===item.id&&a.revision===item.revision);
   if(entry)return '<p>Supplier acknowledged · '+esc(entry.reference)+' / '+esc(entry.author)+'</p>';
   const check=missingReply(file,item);
   const rule=file.operatingRules;
   const required=rule?.acknowledge&&(!rule.reviewStart||rule.reviewStart<=today())&&(!rule.reviewEnd||rule.reviewEnd>=today());
   const evidence=check?'<p>'+esc(['Confirmed missing',check.at,check.reference,check.author].join(' · '))+'</p>':
      '<details><summary>Confirm missing reply after checking sources</summary><form class="business-form edit-form" data-business-form="check-reply">'+
      ['id','revision'].map(k=>'<input type="hidden" name="'+k+'" value="'+esc(item[k])+'">').join('')+
      '<input type="hidden" name="policy" value="'+esc(rule?.revision||0)+'">'+
      '<label>Confirm supplier name<input name="supplier" required></label><label>Sources checked and date range<input name="reference" required maxlength="180"></label>'+
      '<label>Checked by<input name="author" required maxlength="80"></label><button class="button button-small button-outline">Record missing reply</button></form></details>';
   return '<p>'+(required?'Required by operating rules':'Optional under current operating rules')+' · No supplier reply on file.</p>'+evidence+'<details><summary>Record supplier acknowledgement</summary><form class="business-form edit-form" data-business-form="acknowledge">'+
     ['id','revision'].map(k=>'<input type="hidden" name="'+k+'" value="'+esc(item[k])+'">').join('')+
     '<label>Confirm supplier name<input name="supplier" required></label><label>Verified reply reference<input name="reference" required maxlength="180"></label>'+
     '<label>Checked by<input name="author" required maxlength="80"></label><button class="button button-small button-dark">Save acknowledgement</button></form></details>';
 }
 function changes(file){
   const rows=[];
   const add=(before,after,keys,entity,ids,at)=>{
     if(!before)return;
     for(const [k,label] of Object.entries(keys)){
       let a=before[k],b=after[k];
       if(k==='discount'||k==='freight'||k==='charges'){
         const left=c.amount(a||'0'),right=c.amount(b||'0');
         if(left===null||right===null){if(norm(a)===norm(b))continue;}
         else if(left===right)continue;
       }else if(norm(a)===norm(b))continue;
       rows.push({entity,label,before:a??'',after:b??'',ids,at});
     }
   };
   const archive=new Map();
   for(const e of file.events||[]){
     if(!e.record)continue;
     const before=archive.get(e.id);
     archive.set(e.id,e.record);
     if(!before)continue;
     for(const diff of RelayRevisions.compare(before,e.record).changes)
       rows.push({entity:e.record.label+' v'+e.record.revision,label:diff.message,before:'v'+before.revision,after:'v'+e.record.revision,ids:[e.id],at:e.at});
   }
   const tasks=Object.values(file.actions||{});
   for(const t of tasks){
     const steps=t.history||[];
     for(let i=1;i<steps.length;i++)add(steps[i-1],steps[i],{status:'Task status',assignee:'Task handoff',due:'Task due date'},
       t.issue?.title||'Assigned action',t.issue?.ids||[],steps[i].at);
   }
   const prev=new Map();
   for(const entry of [...(file.directory?.history||[]),...(file.directory?.entries||[])]){
     const before=prev.get(entry.id);prev.set(entry.id,entry);
     if(!before)continue;
     const ids=file.records.filter(r=>entry.type==='Customer'?r.fields.customer===entry.name:r.fields.supplier===entry.name).map(r=>r.id);
     add(before,entry,{address:'Billing address',shipping:'Delivery address',terms:'Payment terms'},entry.name,ids,entry.at);
   }
   const docs=new Map();
   for(const doc of file.documents||[]){
     const old=docs.get(doc.id)||docs.get(doc.replaces);
     docs.set(doc.id,doc);
     if(!old||!doc.lines)continue;
     const ids=doc.sources.map(r=>r.id);
     add(old,doc,{status:'Document decision',terms:'Payment terms',freight:'Freight',charges:'Additional charges',buyerAddress:'Customer address',shipping:'Delivery address',paymentDue:'Payment due date'},doc.number,ids,doc.at);
     for(const l of old.lines||[]){
       if(!doc.lines.some(n=>n.id===l.id) && c.amount(l.discount||'0')>0)
         rows.push({entity:doc.number+' / '+l.sku,label:'Discounted line removed',before:l.discount,after:'Line removed',ids:[l.id],at:doc.at});
     }
     for(const l of doc.lines)add((old.lines||[]).find(x=>x.id===l.id),l,{discount:'Line discount'},doc.number+' / '+l.sku,[l.id],doc.at);
   }
   const versions=file.operatingHistory||[];
   versions.forEach((p,i)=>add(versions[i-1],p,{manager:'Manager',substitute:'Delegate',limit:'Approval limit in minor units',currency:'Currency',
     billingEvidence:'Invoice prerequisites',outgoing:'Correspondence approval',adjustments:'Adjustment approval',quality:'Quality approval',trade:'Trade review',supplierReview:'Supplier approval',authorised:'Approved suppliers',blocked:'Blocked suppliers',acknowledge:'Supplier confirmation',maxPurchase:'Purchase quantity limit',units:'Order review threshold',priceLock:'Customer price lock',reviewStart:'Effective from',reviewEnd:'End date'},'Operating policy v'+p.revision,[],p.at));
   const invoices=new Map();
   for(const p of file.invoicePolicyHistory||[]){
     add(invoices.get(p.currency),p,{cents:'Approval limit in minor units',manager:'Reviewer',effective:'Effective date'},p.currency+' invoice policy',[],p.at);
     invoices.set(p.currency,p);
   }
   for(const row of rows){
     const policy=!row.ids.length&&row.entity.includes('policy');
     row.tasks=tasks.filter(t=>t.issue?.ids.some(id=>row.ids.includes(id))||policy&&t.status!=='Done')
       .map(t=>[t.issue?.title,t.assignee,t.status,t.due].filter(Boolean).join(' / '));
   }
   return rows.sort((a,b)=>String(b.at).localeCompare(a.at));
 }
 function changePanel(file,{esc,recordLink,button}){
   if(!file)return '';
   const rows=changes(file);if(!rows.length)return '';
   const docs=ClareonDocuments.current(file);
   return '<details class="record-revisions"><summary>Commercial changes · '+rows.length+'</summary>'+rows.slice(0,25).map(r=>{
     const affected=docs.filter(d=>d.status!=='Cancelled'&&d.sources.some(s=>r.ids.includes(s.id)));
     return '<p>'+esc([r.entity,r.label,String(r.before||'None')+' → '+String(r.after||'None')].join(' · '))+' '+
       (r.tasks.length?esc('Affected actions · '+r.tasks.join(' · '))+' ':'')+
       r.ids.slice(0,5).map(id=>recordLink(id,file.records.find(r=>r.id===id)?.label||'Source')).join(' ')+
       affected.slice(0,5).map(d=>button(esc(d.number+' / '+d.status),'view-document','data-id="'+esc(d.id)+'"')).join(' ')+'</p>';
   }).join('')+'<p>Showing the latest 25 changes. Policy revisions govern subsequent decisions.</p></details>';
 }
 const searchConcepts=[
   [/(?:purchase order|buy order|procurement order)/g,' purchaseorder '],
   [/(?:shipping address|delivery address|deliver to|ship to)/g,' shippingaddress '],
   [/(?:sales invoice|customer invoice|customer bill)/g,' salesinvoice '],
   [/(?:supplier quote|vendor quotation|supplier quotation|vendor offer)/g,' supplierquote '],
   [/(?:proof of delivery|delivery receipt|delivery acknowledgement)/g,' deliveryproof '],
   [/(?:outstanding balance|amount due|unpaid balance)/g,' outstandingbalance '],
   [/(?:bank transfer|bank payment|bank remittance)/g,' bankpayment ']
 ];
 function conceptTerms(text){
   let normalized=norm(text).replace(/[^\p{L}\p{N}]/gu,' ').replace(/\s+/g,' ');
   for(const [aliases,concept] of searchConcepts){
     normalized=normalized.replace(new RegExp('\\b(?:'+aliases.source+')\\b','g'),concept);
   }
   return normalized.trim().split(/\s+/);
 }
 function semanticQuery(text){
   const terms=conceptTerms(text);
   if(!terms.some(term=>searchConcepts.some(([,concept])=>concept.trim()===term)))return null;
   return [...new Set(terms)];
 }
 function semanticMatch(terms,evidence){
   if(!terms)return false;
   const known=new Set(conceptTerms(evidence));
   return terms.every(term=>known.has(term));
 }
 function rank(items,provider,query){
   const allowed=items.map((r,i)=>({i,text:r.text}));
   const order=provider(Object.freeze(allowed.map(Object.freeze)),query);
   if(!Array.isArray(order)||order.length!==items.length||new Set(order).size!==items.length||
     order.some(i=>!Number.isInteger(i)||i<0||i>=items.length))throw Error('Invalid evidence ranking.');
   return order.map(i=>items[i]);
 }
 function delivery(file,r){
   if(!r.fields.orderId||!r.fields.sku)return [];
   return ClareonDocuments.current(file).filter(d=>d.status==='Approved'&&d.kind==='Purchase order'&&
     d.lines.some(l=>l.id===r.id)&&!ClareonDocuments.stale(file,d));
 }
 function prefill(file,item){
   const facts={};
   const put=(key,label,value,origin,conflict=false)=>facts[key]={key,label,value,origin,state:conflict?'Conflicting':!String(value??'').trim()?'Missing':origin?'Automatically populated':'Requires review'};
   const buyer=ClareonDirectory.lookup(file,'Customer',item.customer);
   const party=buyer?'Directory · '+buyer.name+' v'+buyer.revision:'';
   const source=item.quoteSource?'Approved quotation '+item.quoteSource.number+' v'+item.quoteSource.revision:'';
   const root=file.records.find(r=>r.id===item.root);
   const defaults=file.documentSettings?.revision?'Company defaults v'+file.documentSettings.revision:'Saved seller';
   put('customer','Customer',item.customer,source||'Order '+item.order+' v'+root?.revision);
   put('buyerAddress','Billing address',item.buyerAddress,source||party);
   put('shipping','Delivery address',item.shipping,source||party);
   put('sellerTax','Seller tax ID',item.sellerTax,source||defaults);
   const terms=[...new Set(item.lines.map(l=>file.records.find(r=>r.id===l.id)?.fields.paymentTerms).filter(Boolean))];
   const termsConflict=terms.length>1||terms.length&&buyer?.terms&&norm(buyer.terms)!==norm(terms[0]);
   put('terms','Terms',item.terms,source||[...terms.map(v=>'Order '+item.order+' · '+v), buyer?.terms&&party+' · '+buyer.terms].filter(Boolean).join(' / ')||defaults,!!termsConflict);
   put('buyerTax','Customer tax ID',item.buyerTax,source||party);
   item.lines.forEach((l,i)=>{
     const row=file.records.find(r=>r.id===l.id),basis=row?.label+' v'+row?.revision;
     const po=row?delivery(file,row).map(d=>d.number):[];
     put('quantity'+i,'Units '+l.sku,l.quantity,basis+' · remaining allocation'+(po.length?' · PO '+po.join(', '):''));
     const product=ClareonDirectory.lookup(file,'Product',l.sku);
     const spec=file.records.find(s=>s.type==='spec'&&s.approved&&s.fields.sku===l.sku&&s.fields.title);
     const rates=ClareonDocuments.current(file).filter(d=>d.kind===ClareonDocuments.sale&&d.status==='Approved'&&
       d.lines.some(x=>x.id===l.id&&x.rate===l.rate)&&!ClareonDocuments.stale(file,d));
     put('price'+i,'Price '+l.sku,l.price,source||basis);
     put('description'+i,'Description '+l.sku,l.description,source|| (row?.fields.title?basis:spec?spec.label+' v'+spec.revision:product?'Directory · '+product.name+' v'+product.revision:basis));
     put('rate'+i,'Tax '+l.sku,l.rate,source||rates.map(d=>d.number+' v'+d.revision).join(', '));
   });
   return facts;
 }
 function provenance(item,esc){
   if(!item.fieldOrigins)return '';
   return '<details class="record-revisions"><summary>Field sources and review</summary>'+Object.values(item.fieldOrigins).map(r=>
     '<p>'+esc(r.label+' · '+r.state+' · '+(r.origin||'Manual entry'))+'</p>').join('')+'</details>';
 }
 function decision(item,result,confirmed){
   if(!item.fieldOrigins)return result;
   const fieldOrigins={};
   for(const [key,r] of Object.entries(item.fieldOrigins)){
     const m=key.match(/^(quantity|price|description|rate)(\d+)$/);
     const value=m?result.lines[Number(m[2])]?.[m[1]]:result[key];
     const edited=String(value??'')!==String(r.value??'');
     fieldOrigins[key]={...r,value,state:!value?'Missing':edited?'Manually entered':confirmed?'Confirmed':r.state};
   }
   return {...result,fieldOrigins};
 }
 globalThis.ClareonMaster=Object.freeze({semanticQuery,semanticMatch,inspect,capture,evidence,resume,assertFresh,acknowledge,ackPanel,checkReply,missingReply,changes,changePanel,rank,prefill,provenance,decision});
})();