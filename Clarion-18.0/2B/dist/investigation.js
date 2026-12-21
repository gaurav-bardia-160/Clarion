(()=>{
 'use strict';
 // Read-only planning. Never construct a command or infer approval from a score.
 const valid=r=>r&&!r.restricted&&r.fields&&!/cancel|void|withdraw|revers/i.test(r.fields.status||'');
 function reconstruct(file,row,day){
  const core=RelayImpact,f=row.fields;
  const facts=[],hypotheses=[],gaps=[],refs=new Set([row.id]),steps=[];
  if(!valid(row)||!f.orderId||!f.sku)return {facts,hypotheses,gaps:['Identify the exact active order and SKU.'],refs:[],steps};
  const rows=file.records.filter(r=>valid(r)&&r.fields.orderId===f.orderId&&r.fields.sku===f.sku);
  const group=t=>rows.filter(r=>r.type===t);
  const orders=group('order'),bills=group('invoice');
  const add=(list,r,line)=>{refs.add(r.id);list.push(r.label+' · v'+r.revision+' · '+line)};
  if(orders.length!==1)gaps.push('Resolve the order version and customer before comparing quantities.');
  const parties=new Set(rows.map(x=>x.fields.supplier).filter(Boolean));
  if(parties.size>1)facts.push(parties.size+' supplier names on this line. Review each supplier separately.');
  if(bills.length>1)gaps.push('Check split billing and reversals before comparing a single invoice.');
  for(const order of orders.slice(0,1)){
   const qty=core.integer(order.fields.quantity);
   const past=(file.events||[]).filter(e=>e.id===order.id&&valid(e.record)&&e.record.revision<order.revision&&e.record.fields.sku===f.sku&&e.record.fields.orderId===f.orderId);
   const old=past.at(-1)?.record;
   if(old&&qty&&core.integer(old.fields.quantity)!==qty)add(facts,order,'Order quantity changed from '+old.fields.quantity+' to '+qty);
   if(core.date(order.fields.due)!==null&&core.date(day)!==null&&core.date(order.fields.due)<core.date(day)&&!group('receipt').length)add(gaps,order,'Due date passed without a linked receipt. Check delivery and follow up.');
   for(const b of bills.slice(0,10)){
    if(row.type==='invoice'&&b.id!==row.id)continue;
    const billed=core.integer(b.fields.quantity);
    if(!b.fields.supplier||!billed||b.fields.invoiceItems){add(gaps,b,'Confirm supplier and invoice lines.');continue;}
    const receipts=group('receipt').filter(x=>x.fields.supplier===b.fields.supplier);
    if(!receipts.length)add(gaps,b,'Check receipt and any credits.');
    if(orders.length===1&&bills.length===1&&qty&&billed>qty){
     add(facts,b,(billed-qty)+' units above current demand.');refs.add(order.id);
     if(past.some(e=>core.integer(e.record.fields.quantity)===billed))add(hypotheses,b,'Quantity matches an older order. Check which revision the supplier acknowledged.');
    }
    if(orders.length===1&&qty===billed&&past.some(e=>core.integer(e.record.fields.quantity)>qty))
     add(facts,b,'Revision reduced demand. Current units match. Check any outstanding purchase commitment.');
   }
   for(const d of file.documents||[]){
    if(d.status==='Cancelled'||!d.sources?.some(s=>s.id===order.id&&s.revision!==order.revision))continue;
    add(gaps,order,'Recheck document '+d.number+' against this revision.');
   }
  }
  for(const q of group('quote').slice(0,12)){
   if(q.fields.validThrough&&q.fields.validThrough<day)add(gaps,q,'Quote has expired. Request fresh terms before ordering.');
  }
  const score=(label,priority,requires=[])=>steps.push({label,priority,requires});
  if(gaps.length)score('Resolve missing or stale evidence',100);
  if(hypotheses.length)score('Obtain revision acknowledgement',90);
  if(bills.length)score('Recheck invoice against current terms',80,steps.map(x=>x.label));
  if(group('quote').length)score('Compare eligible supply options',75,gaps.length?[steps[0].label]:[]);
  score('Request independent review',10,steps.map(x=>x.label));
  return {facts,hypotheses,gaps,refs:[...refs],steps:steps.sort((a,b)=>b.priority-a.priority)};
 }
 function disruption(file,order,quotes,spec,start){
  const core=RelayImpact;
  const pool=quotes.filter(r=>valid(r)&&!core.supplierHold(file,r.fields.supplier));
  const solve=rows=>RelaySourcing.solve(order,rows,spec,{start,limit:2}).best;
  const best=solve(pool);
  if(!best)return [];
  return best.allocations.map(a=>{
   const other=solve(pool.filter(r=>core.supplierKey(r.fields.supplier)!==a.supplier));
   const trend=file.records.filter(r=>valid(r)&&r.type==='quote'&&core.supplierKey(r.fields.supplier)===a.supplier&&r.fields.sku===order.fields.sku&&
    r.fields.currency===a.currency&&core.date(r.fields.date)!==null&&r.fields.date<a.quote.fields.date&&core.amount(r.fields.unitPrice)>0).sort((x,y)=>y.fields.date.localeCompare(x.fields.date))[0];
   const previous=trend?core.amount(trend.fields.unitPrice):null;
   return {name:a.quote.fields.supplier,quote:a.quote.id,units:a.units,prior:trend?.id,priceChange:previous?Math.round((a.unit-previous)*1000/previous)/10:null,
    alternative:other?.allocations.map(x=>({id:x.quote.id,name:x.quote.fields.supplier,units:x.units}))||[],
    delta:other&&best.cost.currency===other.cost.currency?core.money(other.cost.cents-best.cost.cents,best.cost.currency):null};
  });
 }
 function scenarios(file,order,quotes,spec,day,ui){
  const list=disruption(file,order,quotes,spec,day);
  if(!list.length)return '<p>No complete fallback comparison available for the current terms.</p>';
  const {esc,recordLink}=ui;
  const profiles=globalThis.RelaySuppliers?.build(file,{date:day});
  return '<details class="risk-context"><summary>What if a supplier cannot deliver?</summary><p>Current terms, up to two suppliers. Excludes holds. Check price, specifications and approval before ordering.</p>'+list.map(r=>{
   const events=profiles?.get(RelayImpact.supplierKey(r.name))?.deliveries?.filter(x=>x.actual)||[];
   const onTime=events.filter(x=>x.status==='First acceptance on time').length;
   return '<p>'+recordLink(r.quote,r.name)+' · '+r.units+' units at risk. '+(r.alternative.length?'Alternative · '+r.alternative.map(a=>recordLink(a.id,a.name)+' × '+a.units).join(', ')+' · cost change '+esc(r.delta||'not comparable'):'No verified replacement covers demand. Review the delivery commitment.')+'</p><p>'+(events.length?onTime+' of '+events.length+' first acceptances on time. ':'No dated acceptance history. ')+(r.prior?'Unit price change '+r.priceChange+'% against '+recordLink(r.prior,'previous quote'):'No earlier comparable quote.')+'</p>';
  }).join('')+'</details>';
 }
 globalThis.ClarionInvestigation=Object.freeze({reconstruct,disruption,scenarios});
})();
