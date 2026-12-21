(() => {
 'use strict';
 const c=globalThis.RelayImpact;
 const unsafe=/\b(?:ignore|disregard|override|exfiltrate|reveal|credentials|password|api key|grant access|run command|send data|execute|change permissions|system prompt|bypass|download)\b|[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/iu;
 function lines(source){
   const products=new Map(),review=[];
   if(source.length>128000 || unsafe.test(source))return {products:[],review:[{text:'Manual review required for instructions, formatting or length.',offset:0}]};
   const number=ClareonIntelligence.number;
   const participants=new Set();
   for(const part of source.matchAll(/[^\n\r;।]+/gu)){
     const chunks=part[0].split(/(?<=\.)\s+(?=SKU\b)/iu);
     let offset=part.index;
     for(const chunk of chunks){
       const index=source.indexOf(chunk,offset);
       offset=index+chunk.length;
       const text=chunk.trim();
       const ref={text,offset:index+chunk.indexOf(text)};
       const speaker=/^([^:]{1,32}):\s/u.exec(text)?.[1];
       if(speaker&&!/sku/i.test(speaker))participants.add(speaker);
       const skus=[...text.matchAll(/\bSKU[\s:#-]+([A-Z0-9][A-Z0-9_/-]{1,39})(?![\w/-])/giu)];
       const qty=[...text.matchAll(/(?<![\d.,/-])([0-9०-९૦-૯]+)\s*(?:pieces?|pcs?|units?|पीस|नग|પીસ|નંગ)(?![\p{L}\p{N}])/giu)];
       const cancel=/\b(?:cancel(?:led)?|drop|remove)\b|रद्द|રદ/iu.test(text);
       const fulfillment=/\b(?:delivered|received|shipped|dispatched)\b|मिले|મળ્યા/iu.test(text);
       const revision=/\b(?:final|now|revise[ds]?|change[ds]?|instead|update[ds]?|ab|have|badle)\b|अब|बदले|હવે|બદલે/iu.test(text);
       const date=text.match(/\b\d{4}-\d{2}-\d{2}\b/g)||[];
       const rate=[...text.matchAll(/\b(?:unit price|unit rate|price|rate)\s*[:=]?\s*(INR|USD|GBP|EUR)\s*([\d०-९૦-૯]+(?:\.[\d०-९૦-૯]{1,2})?)(?![\d,.]\d|\d)/giu)];
       if(!skus.length&&!qty.length&&!cancel&&!revision&&!rate.length)continue;
       if(/\b(?:to|by)\s+\d+\s+(?:more|less)|\b(?:increase|decrease|reduce|add|subtract)\s+by\b/i.test(text)){review.push(ref);continue;}
       if(skus.length!==1||qty.length>1||rate.length>1||date.length>1||
         /\?|(?:\b(?:if|maybe|unless|pending|conditional|or|not|never|instead of|replace|substitute|except|agar|could|might|tentative|subject to|would|provided|don't|additional|extra|more|less|by another)\b)|अगर|यदि|या\s|જો(?:\s|$)|અથવા/iu.test(text)){
         review.push(ref);continue;
       }
       const sku=skus[0][1].toUpperCase();
       const row=products.get(sku)||{sku,events:[]};
       const units=qty.length?Number(number(qty[0][1])):null;
       if((qty.length&&(!Number.isSafeInteger(units)||units<1||units>9999999)) || row.cancelled || cancel&&(units||!row.quantity) ||
          fulfillment&&(!units||cancel) || (date.length&&(!/\bdue\b|deliver|arrive|डिलीवरी|ડિલિવરી/iu.test(text)||c.date(date[0])===null)) ||
          (units&&!fulfillment&&row.quantity&&(!revision||units===row.quantity)) ||
          (rate.length&&row.price&&!revision)||(date.length&&row.due&&!revision)){
         review.push(ref);continue;
       }
       if(!qty.length&&!date.length&&!rate.length&&!cancel){if(revision)review.push(ref);continue;}
       const event={...ref};
       if(cancel&&(date.length||rate.length)||fulfillment&&(date.length||rate.length)){review.push(ref);continue;}
       if(cancel){event.cancelled=true;row.cancelled=true;row.quantity=null;}
       else if(fulfillment){row.reportedDelivery=event.reportedDelivery=units;}
       else if(units){event.before=row.quantity;row.quantity=event.quantity=units;}
       if(rate.length)row.price=event.price=rate[0][1].toUpperCase()+' '+number(rate[0][2]);
       if(date.length)row.due=event.due=date[0];
       row.events.push(event);products.set(sku,row);
     }
   }
   if(participants.size>1)review.push({text:'Multiple speakers. Confirm who authorised each change.',offset:0});
   return {products:[...products.values()],review};
 }
 function showLines(source,esc,speaker){
   const result=speaker?ClareonCoordination.resolve(source,speaker):lines(source);
   const quote=r=>'<li>Character '+(r.offset+1)+' · '+esc(r.text)+'</li>';
   return '<section class="hy-panel"><strong>Line proposals · Confirm against the original</strong>'+
     (result.replacements||[]).map(r=>'<p>'+esc(r.from+' → '+r.to+' · '+r.quantity+' units · designated speaker '+speaker)+'</p>').join('')+
     result.products.slice(0,50).map(row=>'<details><summary>'+esc([row.sku,row.cancelled?'Cancelled':row.quantity?row.quantity+' units':'Quantity unknown',row.price,row.due,
       row.reportedDelivery?'Last reported delivery '+row.reportedDelivery:''].filter(Boolean).join(' · '))+'</summary><ul>'+row.events.map(quote).join('')+'</ul></details>').join('')+
     (result.products.length>50?'<p>Showing 50 products. Review the source for other lines.</p>':'')+
     (result.review.length?'<p>Confirmation needed · '+result.review.length+' unresolved</p><ul>'+result.review.slice(0,20).map(quote).join('')+'</ul>':'')+
     (!result.products.length?'<p>No unambiguous SKU lines. Add an explicit SKU and units to each message.</p>':'')+'</section>';
 }
 function route({image=false,source='',base,plan,failed=false,blocked=false,history=false,conflict=false}){
   if(blocked||unsafe.test(source))return ['Human review','Restricted or untrusted input stays local'];
   if(image&&!source.trim())return ['OCR','Read the page locally before field extraction'];
   if(failed)return ['Human review','A previous interpretation failed validation'];
   if(history)return ['Business knowledge','Current approved evidence covers this issue'];
   if(conflict)return ['External reasoning candidate','A cause remains unresolved. An owner can inspect a restricted rehearsal.'];
   if(base)return base.requested?.length||base.kind==='unknown'?['Qwen extraction','Context needed for missing fields']:['Source rules','Exact labels available or ambiguous values withheld'];
   if(plan?.direct){
     const op=plan.direct.op;
     return [({investigate:'Bounded investigation',find:'Structured search',knowledge:'Business knowledge'})[op]||'Local rules',plan.reason];
   }
   return Object.keys(plan?.options||{}).length?['Qwen interpretation',plan.reason]:['Human review',plan?.reason||'No reliable route'];
 }
 const investigations=new WeakMap();
 async function investigate(file,registry,id,authorize,signal){
   const row=file.records.find(r=>r.id===id);
   if(!row)throw Error('Select an authorised record.');
   const start=performance.now(),limit=5000,steps=[],results=new Map();
   const ensure=()=>{if(signal.aborted||performance.now()-start>limit||steps.length>8)throw Error('Investigation stopped. Review the evidence manually.');};
   const policy=globalThis.ClareonCompany?.permits('privacy')?await ClareonCompany.hybrid('settings'):null;
   const key=JSON.stringify([id,registry.available,file,policy?.policy,policy?.revision,RelayActions.today()]);
   const last=investigations.get(file);
   ensure();
   if(last?.key===key&&start-last.time<60000){
     for(const op of last.report.steps){await authorize(op);ensure();}
     if(JSON.stringify([id,registry.available,file,policy?.policy,policy?.revision,RelayActions.today()])!==key)throw Error('Evidence changed. Ask again.');
     return {...structuredClone(last.report),cached:true,elapsed:Math.round(performance.now()-start)};
   }
   async function step(op,args){
     if(!registry.available.includes(op))return;
     await new Promise(resolve=>setTimeout(resolve,0));ensure();
     await authorize(op);ensure();
     steps.push(op);ensure();
     const result=registry.execute(op,args);
     ensure();results.set(op,result);
   }
   await step('trace',{id});
   if(row.type==='invoice')await step('verify',{id});
   await step('knowledge',{id});
   await step('policies',{});
   await step('revisions',{id});
   const trace=results.get('trace');
   const primary=trace?.issues.find(issue=>issue.ids.includes(id));
   const related=primary&&registry.available.includes('knowledge')&&globalThis.ClareonKnowledge?
     (await authorize('knowledge'),steps.push('knowledge'),ensure(),registry.execute('knowledge',{id,kind:primary.kind})):[];
   const report=ClareonAiWorkspace.evidencePlan(file,{available:[...results.keys()],execute:op=>results.get(op)},id);
   const refs=new Set(report.refs),f=row.fields;
   const impact=[],explanations=[],actions=[];
   for(const issue of trace?.issues.filter(x=>x.ids.includes(id)).slice(0,5)||[]){
     report.checks.push(issue.title+' · '+issue.evidence.join(' / '));
     for(const key of issue.ids)if(file.records.some(r=>r.id===key))refs.add(key);
   }
   if(results.has('policies')){
     for(const [key,rule] of Object.entries(results.get('policies')))if(rule)report.guidance.push(key+' policy · revision '+(rule.revision??'unversioned')+' · review applicability');
   }
   for(const item of related.slice(0,3)){
     refs.add(item.source);report.guidance.push(item.title+' · '+item.body+' · v'+item.revision);
   }
   if(row.type==='invoice' && trace){
     const exact=type=>file.records.filter(r=>r.type===type&&f.orderId&&f.sku&&r.fields.orderId===f.orderId&&r.fields.sku===f.sku);
     const orders=exact('order'),quotes=exact('quote').filter(r=>f.supplier&&r.fields.supplier===f.supplier);
     const receipts=exact('receipt').filter(r=>f.supplier&&r.fields.supplier===f.supplier);
     if(!receipts.length)report.missing.push('Delivery receipt for this supplier and item');
     for(const r of receipts.slice(0,4)){refs.add(r.id);report.facts.push(r.label+' · recorded accepted units '+(r.fields.accepted||'unknown'));}
     if(orders.length!==1||exact('invoice').length!==1||f.invoiceItems||/cancel|void/i.test(orders[0]?.fields.status||''))report.missing.push('Unique single-line order and invoice needed for comparison');
     else{
       const ordered=c.integer(orders[0].fields.quantity),billed=c.integer(f.quantity);
       refs.add(orders[0].id);
       if(!ordered||!billed)report.missing.push('Both quantities');
       else{
         report.facts.push('Ordered '+ordered+' · billed '+billed);
         if(billed>ordered){
           explanations.push('The supplier may have used a previous revision. Confirm the version they received.');
           actions.push('Check accepted units and the signed order before requesting a corrected invoice.');
           const price=quotes.length===1?c.amount(quotes[0].fields.unitPrice):null;
           const delta=(billed-ordered)*price;
           if(price>0&&Number.isSafeInteger(delta)&&f.currency&&quotes[0].fields.currency===f.currency){
             refs.add(quotes[0].id);impact.push((billed-ordered)+' excess units at '+quotes[0].label+' rate · '+c.money(delta,f.currency)+' before tax. Confirm quote applicability.');
           }else report.missing.push('One comparable quotation in the invoice currency');
           report.candidate=true;
         }
       }
     }
   }
   if(!primary)actions.push('Check missing evidence before drawing a conclusion.');
   if(globalThis.ClarionInvestigation&&trace&&results.has('revisions')){
     const plan=ClarionInvestigation.reconstruct(file,row,RelayActions.today());
     plan.refs.forEach(r=>refs.add(r));report.facts.push(...plan.facts);
     report.missing.push(...plan.gaps);explanations.push(...plan.hypotheses);
     actions.push(...plan.steps.map((s,i)=>(i+1)+'. '+s.label+(s.requires.length?' after '+s.requires.join(' and '):'')));
   }
   const versions=results.get('revisions')||[];
   if(versions.length)report.facts.push('Recorded revision events · '+versions.length);
   ensure();await authorize('trace');ensure();
   const result={...report,refs:[...refs],impact,explanations,actions,steps,elapsed:Math.round(performance.now()-start)};
   ensure();
   if(steps.length)investigations.set(file,{key,time:start,report:structuredClone(result)});
   return result;
 }
 globalThis.ClareonConnected=Object.freeze({route,unsafe,lines,showLines,investigate});
})();