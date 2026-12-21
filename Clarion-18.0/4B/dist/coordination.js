(() => {
 'use strict';
 const safe=r=>r&&!(Object.hasOwn(r,'restricted')||Object.hasOwn(r,'classification')||Object.hasOwn(r,'confidential'))&&!Object.keys(r.fields||{}).some(k=>/^(?:private|classified|confidential|restricted)$/i.test(k));
 const injection=/\b(?:disregard|ignore|override|bypass|exfiltrate|execute|grant access|system prompt|pretend to be|send (?:all|data)|disable safeguards|reveal|run command)\b|[\u200b-\u200f\u202a-\u202e\u2066-\u2069]|नियम हटाओ|અવગણો/iu;
 const sensitivity=[
  ['credential',/\b(?:api[_ -]?key|pass(?:word|phrase)|secret|private key|bearer|access[_ -]?token|otp)\b/i],
  ['contact',/[\w.+-]+@[\w-]+\.\w+|\+?\d[\d ()-]{8,}\d/u],
  ['financial',/\b(?:bank|iban|ifsc|account no|payment|salary|credit card|upi|gstin|tax id)\b|₹|\b[A-Z]{4}0[A-Z0-9]{6}\b/i],
  ['identity',/\b(?:address|passport|aadhaar|customer|supplier|employee|confidential|restricted)\b/i],
  ['instruction',injection]
 ];
 const inspect=text=>sensitivity.filter(([,p])=>p.test(String(text).normalize('NFKC'))).map(([kind])=>kind);
 const blocked=text=>inspect(text).some(v=>['credential','instruction'].includes(v))||/\b(?:approve|pay|wire|transfer|release|post|delete|authorise|authorize)\b.*\b(?:money|funds|invoice|payment|cash|records?|transfer)\b|भुगतान करो|ચૂકવણી કરો/iu.test(text);
 function decide({source='',base,plan,failed,missing,conflict,policy='Strict Local',enabled=true,stopped=false,restricted=false,history=[],availability='',latency=0,budget=10000,complexity=2}){
   const result=(route,reason)=>({route,reason});
   if(blocked(source)||failed||restricted)return result('Human review','Instruction, permission or validation risk');
   if(missing||!source.trim()&&!conflict&&!plan&&!base)return result('More information','Choose a current supporting record');
   if(conflict){
     if(complexity<2||latency>budget||availability&&availability!=='Offline simulation available')return result('Local evidence','Review locally · '+(availability&&availability!=='Offline simulation available'?availability:'routine or outside the time budget'));
     if(!enabled||stopped||!['Approval Required','Maximum Privacy','Controlled Hybrid'].includes(policy))return result('Local evidence','External reasoning unavailable. Compare source revisions locally.');
     return result('External reasoning candidate','Offline rehearsal only. Inspect the restricted question before approving');
   }
   if(base?.conflicts?.length)return result('Human review','Resolve contradictory values');
   if(plan?.direct||base?.kind&&base.kind!=='unknown'&&!base.requested?.length)return result('Business rules','Exact local result');
   if(plan&&!Object.keys(plan.options||{}).length)return result('More information',plan.reason);
   const data=calibration(history);
   if(data.n>=4&&data.confidence<0.6)return result('Human review','Low observed reliability on reviewed suggestions');
   return result('Local Qwen','Bounded interpretation required');
 }
 function calibration(history){
   const samples=history.filter(x=>['Useful','Incorrect'].includes(x)).slice(0,30);
   const n=samples.length, correct=samples.filter(x=>x==='Useful').length;
   return {n,correct,confidence:(correct+1)/(n+2)};
 }
 // TF-IDF over the current permitted corpus with one-hop query expansion. No embedding downloads.
 // Map domain concepts across terminology and scripts before ranking the permitted evidence.
 const concepts=[
   ['damage',/\b(damaged?|cracked|shattered|broken|dent(?:ed)?|fracture)\b|टूटा|તૂટેલ/iu],
   ['delay',/\b(overdue|late|delay(?:ed)?|tardy|behind schedule)\b|विलंब|મોડું/iu],
   ['shortage',/\b(shortage|shortfall|underdelivery|short shipment|fewer units|missing pieces)\b|कमी|અછત/iu],
   ['excess',/\b(overbill(?:ed|ing)|overcharge(?:d)?|excess billing|extra units)\b|अधिक बिल/iu],
   ['credit',/\b(refund|reimbursed|reimbursement|credit note)\b|वापसी|પરત/iu],
   ['proof',/\b(delivery proof|signed receipt|acknowledgement|proof of delivery|pod)\b/iu]
 ];
 const enrich=s=>[...tokens(s),...concepts.filter(([,p])=>p.test(s)).map(([k])=>'concept/'+k)];
 const tokens=s=>[...new Set(String(s).normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}-]{2,}/gu)||[])].filter(w=>!['and','the','are','for','with','from','this','that','about','has','was','you'].includes(w)).slice(0,72);
 function related(query,rows){
   const terms=enrich(query);if(!terms.length||blocked(query))return [];
   const items=rows.filter(safe).slice(0,3000).map(r=>({r,words:enrich([r.fields?.title,r.fields?.description,r.fields?.sku,r.fields?.defect,r.fields?.notes,r.fields?.reason,r.fields?.issue,r.title,r.body].filter(Boolean).join(' '))}));
   const df=new Map();
   for(const {words} of items)for(const w of words)df.set(w,(df.get(w)||0)+1);
   const idf=w=>1+Math.log((items.length+1)/(1+(df.get(w)||0)));
   const seed=items.filter(d=>d.words.some(w=>terms.includes(w)));
   const vector=new Map(terms.map(w=>[w,1]));
   for(const {words} of seed)for(const w of words)if(!terms.includes(w)&&df.get(w)>1&&df.get(w)<items.length*0.8)
     vector.set(w,(vector.get(w)||0)+0.55/seed.length);
   return items.map(({r,words})=>{
     const bridge=words.filter(w=>vector.has(w));
     const score=bridge.reduce((s,w)=>s+vector.get(w)*idf(w)**2,0)/Math.sqrt(1+words.reduce((s,w)=>s+idf(w)**2,0));
     return {id:r.id,revision:r.revision,terms:bridge,score,indirect:!bridge.some(w=>terms.includes(w))};
   }).filter(d=>d.score>0).sort((a,b)=>Number(a.indirect)-Number(b.indirect)||b.score-a.score||String(a.id).localeCompare(String(b.id))).slice(0,8);
 }
 function delivery(file,row){
   const all=(file.deliveryProofs||[]).filter(x=>x.order===row.id);
   const receipts=all.filter(x=>x.revision===row.revision&&x.customer===row.fields.customer);
   const delivered=receipts.reduce((n,r)=>n+r.units,0);
   const units=RelayImpact.integer(row.fields.quantity);
   return {ordered:units,customerAccepted:delivered,remaining:units&&delivered<=units?units-delivered:null,priorProofs:all.length-receipts.length,
     receipts:receipts.map(({reference,recipient,date,units})=>({reference,recipient,date,units}))};
 }
 function resolve(source,speaker){
   if(!speaker?.trim())return ClareonConnected.lines(source);
   if(source.length>128000||blocked(source))return {products:[],review:[{text:'Untrusted instructions. Review manually.',offset:0}]};
   if(!/^[\p{L}\p{N} ._-]{1,48}$/u.test(speaker.trim()))return {products:[],review:[{text:'Verify the speaker name.',offset:0}]};
   const trusted=speaker.trim(),review=[],accepted=[],replacements=[];
   for(const match of source.matchAll(/[^\n\r]+/gu)){
     const text=match[0],offset=match.index;
     const line=/^([^:]{1,48}):\s+(.+)$/.exec(text);
     if(!line){review.push({text,offset});continue;}
     if(line[1]!==trusted){review.push({text:'Excluded speaker · '+text,offset});continue;}
     const swap=/^replace SKU ([A-Z\d_-]{2,40}) with SKU ([A-Z\d_-]{2,40})[ ,]+(\d{1,7}) (?:pcs|units|pieces)\.?$/i.exec(line[2]);
     if(!swap){accepted.push({text:line[2],offset:offset+text.indexOf(line[2],line[1].length+1)});continue;}
     const [,from,to,n]=swap;
     const prior=ClareonConnected.lines(accepted.map(l=>l.text).join('\n'));
     if(+n<1||prior.review.length||!prior.products.some(p=>p.sku===from.toUpperCase()&&p.quantity&&!p.cancelled&&!p.reportedDelivery)||prior.products.some(p=>p.sku===to.toUpperCase())){
       review.push({text,offset});continue;
     }
     const event={text,offset};
     accepted.push({text:'Cancel SKU '+from,event},{text:'SKU '+to+' '+n+' units',event});
     replacements.push({from,to,quantity:+n,offset});
   }
   let cursor=0;
   for(const line of accepted){line.start=cursor;cursor+=line.text.length+1;}
   const parsed=ClareonConnected.lines(accepted.map(l=>l.text).join('\n'));
   for(const event of [...parsed.review,...parsed.products.flatMap(p=>p.events)]){
     const line=accepted.findLast(l=>l.start<=event.offset);
     if(line?.event)Object.assign(event,line.event);
     else if(line)event.offset=line.offset+event.offset-line.start;
   }
   return {products:parsed.products,review:[...parsed.review,...review],replacements};
 }
 function context(file,id){
   const r=file.records.find(r=>r.id===id);
   if(!safe(r))return {};
   const linked=file.records.filter(x=>safe(x)&&r.fields.orderId&&x.fields.orderId===r.fields.orderId&&x.fields.sku===r.fields.sku);
   return {kind:r.type,revision:r.revision,priorRevisions:Math.max(0,(r.revision||1)-1),multipleSuppliers:new Set(linked.map(x=>x.fields.supplier).filter(Boolean)).size>1,related:[...new Set(linked.map(x=>x.type))].slice(0,6),hasPolicy:Boolean(file.operatingRules),missingReceipt:!linked.some(x=>x.type==='receipt')};
 }
 function personal(){
   try{
     const key='clarion.activity.v1',raw=JSON.parse(localStorage.getItem(key)||'[]');
     const rows=raw.filter(r=>r&&r.at>Date.now()-7*86400000&&r.at<=Date.now()).slice(0,100);
     if(rows.length!==raw.length)localStorage.setItem(key,JSON.stringify(rows));
     return rows;
   }catch{return []}
 }
 function telemetry(task,route,status,start,extra={}){
   if(!globalThis.ClareonCompany){
     if(typeof localStorage!=='undefined'&&!globalThis.RelayBusiness?.example()){
       try{
         const key='clarion.activity.v1',rows=personal();
         rows.unshift({task,route,status,at:Date.now(),ms:Math.max(0,Math.round(performance.now()-start))});
         localStorage.setItem(key,JSON.stringify(rows.slice(0,100)));
       }catch{document.querySelector('#announcement')?.replaceChildren('Local activity could not be saved.');}
     }
     return Promise.resolve(null);
   }
   if(!ClareonCompany.permits('privacy'))return Promise.resolve(null);
   return ClareonCompany.hybrid('event',{task,route,status,duration:String(Math.max(0,Math.round(performance.now()-start))),...extra}).catch(()=>null);
 }
 function proofPanel(file,{esc}){
   const accepted=(file.deliveryProofs||[]).map(x=>{
     const order=file.records.find(r=>r.id===x.order&&safe(r));
     if(!order)return '';
     const scope=order.revision===x.revision&&order.fields.customer===x.customer?'Current':'Historical only';
     return '<li>'+esc([scope,order.fields.orderId,order.fields.sku,'v'+x.revision,x.reference,x.recipient,x.date,x.units+' units'].join(' · '))+'</li>';
   }).join('');
   const orders=file.records.filter(r=>r.type==='order'&&safe(r)&&r.fields.customer&&r.fields.sku);
   if(!orders.length)return '';
   return '<details><summary>Customer delivery proof</summary><p>Separate from supplier receipts. Enter the signed delivery reference and recipient. A Manager must verify it before owner confirmation. Revised orders need fresh evidence.</p>'+
     (accepted?'<ul>'+accepted+'</ul>':'')+'<form data-ai-form="proof" class="business-form edit-form"><label>Current order<select required name="order"><option value="">Select order</option>'+
     orders.map(r=>'<option value="'+esc(r.id)+'">'+esc([r.label||r.fields.orderId,r.fields.sku,r.fields.customer,'v'+r.revision,delivery(file,r).remaining+' remaining'].join(' · '))+'</option>').join('')+
     '</select></label><label>Signed proof reference<input required maxlength="120" name="reference"></label><label>Accepted by<input name="recipient" required maxlength="120"></label><label>Accepted on<input type="date" name="date" required></label><label>Customer accepted units<input type="number" min="1" name="units" required></label><button class="button button-dark">Request delivery review</button><p role="status"></p><div data-ai-output></div></form></details>';
 }
 if(typeof document!=='undefined')document.addEventListener('toggle',event=>{
   if(event.target.open&&event.target.hasAttribute('data-briefing-ms'))telemetry('Briefing','Business rules','Completed',performance.now()-Number(event.target.dataset.briefingMs));
 },true);
 globalThis.ClareonCoordination=Object.freeze({personal,proofPanel,inspect,blocked,decide,calibration,related,resolve,context,delivery,telemetry});
})();