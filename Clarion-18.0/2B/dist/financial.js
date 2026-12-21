(()=>{
'use strict';
const c=RelayImpact,day=86400000,canon=v=>String(v??'').normalize('NFKC').trim().toLowerCase();
const norm=v=>canon(v).replace(/[^\p{L}\p{N}]/gu,''),key=(...xs)=>JSON.stringify(xs);
const model={"features": ["above_invoice", "unusual_amount", "recent_count", "matching_amount", "reference_reused", "near_invoice_match", "same_day_count"], "means": [0.02431986936366028, 0.24110549554723346, 1.1565923798215618, 0.11166666666666666, 0.09966666666666667, 0.072, 0.1284844509775354], "scales": [0.14621846160164503, 0.39473576737292404, 0.615923092265014, 0.31495590520297, 0.29955504038861075, 0.2584879107424562, 0.3441707275492226], "weights": [1.5087941651590948, 0.9032626548092503, 0.17074327103589887, 0.781309751446282, 0.17478403326277195, -0.8542273608512276, 0.28081907992219923], "bias": -0.7451432875563252, "version": "synthetic-logistic-v1", "threshold": 0.79},experiment={"feature_version": "payment-evidence-v2", "algorithms": {"statistical": {"validation": {"cases": 800, "positives": 64, "tp": 0, "fp": 0, "fn": 64, "tn": 736, "precision": 0, "recall": 0.0, "f1": 0.0, "false_alerts_per_1000": 0.0, "average_precision": 0.15961165102682426}, "test": {"cases": 1200, "positives": 67, "tp": 0, "fp": 0, "fn": 67, "tn": 1133, "precision": 0, "recall": 0.0, "f1": 0.0, "false_alerts_per_1000": 0.0, "average_precision": 0.11868015573611407, "fpr": 0.0, "fnr": 1.0, "alerts": 0}, "combined_validation": {"cases": 800, "positives": 64, "tp": 44, "fp": 77, "fn": 20, "tn": 659, "precision": 0.36363636363636365, "recall": 0.6875, "f1": 0.4756756756756757, "false_alerts_per_1000": 96.25, "average_precision": 0.31818436134695877}, "combined_test": {"cases": 1200, "positives": 67, "tp": 36, "fp": 206, "fn": 31, "tn": 927, "precision": 0.1487603305785124, "recall": 0.5373134328358209, "f1": 0.23300970873786409, "false_alerts_per_1000": 171.66666666666666, "average_precision": 0.13671370464009044}, "threshold": 1.01, "combined_threshold": 1.01, "combined_improved_on_validation": false, "fit_seconds": 0.0155, "prediction_seconds_per_1000": 0.006}, "isolation_forest": {"validation": {"cases": 800, "positives": 64, "tp": 17, "fp": 16, "fn": 47, "tn": 720, "precision": 0.5151515151515151, "recall": 0.265625, "f1": 0.35051546391752575, "false_alerts_per_1000": 20.0, "average_precision": 0.2658656922879329}, "test": {"cases": 1200, "positives": 67, "tp": 14, "fp": 34, "fn": 53, "tn": 1099, "precision": 0.2916666666666667, "recall": 0.208955223880597, "f1": 0.24347826086956523, "false_alerts_per_1000": 28.333333333333332, "average_precision": 0.19974140010275526, "fpr": 0.03000882612533098, "fnr": 0.7910447761194029, "alerts": 48}, "combined_validation": {"cases": 800, "positives": 64, "tp": 44, "fp": 77, "fn": 20, "tn": 659, "precision": 0.36363636363636365, "recall": 0.6875, "f1": 0.4756756756756757, "false_alerts_per_1000": 96.25, "average_precision": 0.3138153571801598}, "combined_test": {"cases": 1200, "positives": 67, "tp": 36, "fp": 206, "fn": 31, "tn": 927, "precision": 0.1487603305785124, "recall": 0.5373134328358209, "f1": 0.23300970873786409, "false_alerts_per_1000": 171.66666666666666, "average_precision": 0.1299775626327933}, "threshold": 0.5985029102292881, "combined_threshold": 1.01, "combined_improved_on_validation": false, "fit_seconds": 0.0539, "prediction_seconds_per_1000": 0.1886}, "local_outlier_factor": {"validation": {"cases": 800, "positives": 64, "tp": 27, "fp": 19, "fn": 37, "tn": 717, "precision": 0.5869565217391305, "recall": 0.421875, "f1": 0.4909090909090909, "false_alerts_per_1000": 23.75, "average_precision": 0.317691959573565}, "test": {"cases": 1200, "positives": 67, "tp": 26, "fp": 19, "fn": 41, "tn": 1114, "precision": 0.5777777777777777, "recall": 0.3880597014925373, "f1": 0.4642857142857143, "false_alerts_per_1000": 15.833333333333334, "average_precision": 0.2992838862665202, "fpr": 0.01676963812886143, "fnr": 0.6119402985074627, "alerts": 45}, "combined_validation": {"cases": 800, "positives": 64, "tp": 44, "fp": 77, "fn": 20, "tn": 659, "precision": 0.36363636363636365, "recall": 0.6875, "f1": 0.4756756756756757, "false_alerts_per_1000": 96.25, "average_precision": 0.32641117223125216}, "combined_test": {"cases": 1200, "positives": 67, "tp": 36, "fp": 206, "fn": 31, "tn": 927, "precision": 0.1487603305785124, "recall": 0.5373134328358209, "f1": 0.23300970873786409, "false_alerts_per_1000": 171.66666666666666, "average_precision": 0.13833890078782834}, "threshold": 0.6348045384859009, "combined_threshold": 1.01, "combined_improved_on_validation": false, "fit_seconds": 0.1592, "prediction_seconds_per_1000": 0.4893}, "random_forest": {"validation": {"cases": 800, "positives": 64, "tp": 39, "fp": 4, "fn": 25, "tn": 732, "precision": 0.9069767441860465, "recall": 0.609375, "f1": 0.7289719626168224, "false_alerts_per_1000": 5.0, "average_precision": 0.7624088631745581}, "test": {"cases": 1200, "positives": 67, "tp": 38, "fp": 96, "fn": 29, "tn": 1037, "precision": 0.2835820895522388, "recall": 0.5671641791044776, "f1": 0.3781094527363184, "false_alerts_per_1000": 80.0, "average_precision": 0.5830093455340721, "fpr": 0.08473080317740513, "fnr": 0.43283582089552236, "alerts": 134}, "combined_validation": {"cases": 800, "positives": 64, "tp": 44, "fp": 77, "fn": 20, "tn": 659, "precision": 0.36363636363636365, "recall": 0.6875, "f1": 0.4756756756756757, "false_alerts_per_1000": 96.25, "average_precision": 0.3460726324570387}, "combined_test": {"cases": 1200, "positives": 67, "tp": 36, "fp": 206, "fn": 31, "tn": 927, "precision": 0.1487603305785124, "recall": 0.5373134328358209, "f1": 0.23300970873786409, "false_alerts_per_1000": 171.66666666666666, "average_precision": 0.16046324347744734}, "threshold": 0.30254080342335476, "combined_threshold": 1.01, "combined_improved_on_validation": false, "fit_seconds": 0.6069, "prediction_seconds_per_1000": 0.0806}, "extra_trees": {"validation": {"cases": 800, "positives": 64, "tp": 40, "fp": 5, "fn": 24, "tn": 731, "precision": 0.8888888888888888, "recall": 0.625, "f1": 0.7339449541284404, "false_alerts_per_1000": 6.25, "average_precision": 0.7524798300090584}, "test": {"cases": 1200, "positives": 67, "tp": 38, "fp": 102, "fn": 29, "tn": 1031, "precision": 0.2714285714285714, "recall": 0.5671641791044776, "f1": 0.3671497584541063, "false_alerts_per_1000": 85.0, "average_precision": 0.41035892877169794, "fpr": 0.09002647837599294, "fnr": 0.43283582089552236, "alerts": 140}, "combined_validation": {"cases": 800, "positives": 64, "tp": 44, "fp": 77, "fn": 20, "tn": 659, "precision": 0.36363636363636365, "recall": 0.6875, "f1": 0.4756756756756757, "false_alerts_per_1000": 96.25, "average_precision": 0.3491942646210924}, "combined_test": {"cases": 1200, "positives": 67, "tp": 36, "fp": 206, "fn": 31, "tn": 927, "precision": 0.1487603305785124, "recall": 0.5373134328358209, "f1": 0.23300970873786409, "false_alerts_per_1000": 171.66666666666666, "average_precision": 0.1583456555659436}, "threshold": 0.19260899053977074, "combined_threshold": 1.01, "combined_improved_on_validation": false, "fit_seconds": 0.1538, "prediction_seconds_per_1000": 0.0678}, "gradient_boosting": {"validation": {"cases": 800, "positives": 64, "tp": 13, "fp": 0, "fn": 51, "tn": 736, "precision": 1.0, "recall": 0.203125, "f1": 0.33766233766233766, "false_alerts_per_1000": 0.0, "average_precision": 0.4223500695099729}, "test": {"cases": 1200, "positives": 67, "tp": 12, "fp": 99, "fn": 55, "tn": 1034, "precision": 0.10810810810810811, "recall": 0.1791044776119403, "f1": 0.1348314606741573, "false_alerts_per_1000": 82.5, "average_precision": 0.13849202934168658, "fpr": 0.08737864077669903, "fnr": 0.8208955223880597, "alerts": 111}, "combined_validation": {"cases": 800, "positives": 64, "tp": 44, "fp": 77, "fn": 20, "tn": 659, "precision": 0.36363636363636365, "recall": 0.6875, "f1": 0.4756756756756757, "false_alerts_per_1000": 96.25, "average_precision": 0.32230249601572936}, "combined_test": {"cases": 1200, "positives": 67, "tp": 36, "fp": 206, "fn": 31, "tn": 927, "precision": 0.1487603305785124, "recall": 0.5373134328358209, "f1": 0.23300970873786409, "false_alerts_per_1000": 171.66666666666666, "average_precision": 0.15571386136796825}, "threshold": 0.42534760055376614, "combined_threshold": 1.01, "combined_improved_on_validation": false, "fit_seconds": 0.7699, "prediction_seconds_per_1000": 0.0141}}};
function by(rows,fn){
 const m=new Map();
 for(const row of rows){const k=fn(row);if(!m.has(k))m.set(k,[]);m.get(k).push(row)}
 return m;
}
const settled=r=>['paid','settled','completed','cleared'].includes(canon(r.fields.status));
const money=(n,cur)=>Number.isSafeInteger(n)&&['USD','INR','EUR','GBP'].includes(cur)?c.money(n,cur):'Unconfirmed';
const sum=xs=>xs.reduce((n,x)=>Number.isSafeInteger(n+x)&&n!==null?n+x:null,0);
// Port of Payment Watch risk.py. Freeze history at day start and order ties by ID.
function signals(rows){
 const results=[];
 for(const batch of by(rows,r=>key(r.party,r.direction,r.currency)).values()){
  const history=[],days=[],refs=new Set(),same=new Map(),paid=new Map();
  for(const [at,items] of by(batch.sort((a,b)=>a.at-b.at||a.id-b.id),r=>r.at)){
   while(days.length&&at-days[0]>7*day)days.shift();
   const sorted=history.slice().sort((a,b)=>a-b),n=sorted.length;
   const baseline=n>=5?(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2:0;
   for(const p of items){
    const due=(paid.get(p.bill)||0)+p.value;
    const match=[key('number',p.value,norm(p.number)),key('reference',p.value,p.ref)];
    const v=[Math.min(4,Math.max(0,(due-p.total)/p.total)),baseline?Math.min(4,Math.log1p(Math.max(0,p.value/baseline-1))):0,Math.log1p(days.length),+history.includes(p.value),+refs.has(p.ref),+match.some(k=>at-same.get(k)<=3*day),Math.log1p(items.length-1)];
    const linear=model.weights.reduce((a,w,i)=>a+w*(v[i]-model.means[i])/model.scales[i],model.bias);
    results.push({p,vector:v,score:1/(1+Math.exp(-Math.max(-50,Math.min(50,linear))))});
    refs.add(p.ref);paid.set(p.bill,due);for(const k of match)same.set(k,at);
   }
   history.push(...items.map(p=>p.value));history.splice(0,Math.max(0,history.length-50));days.push(...items.map(()=>at));
  }
 }
 return results;
}
function exposure(items){
 // Related hypotheses share a connected component. Report its largest signal in each currency.
 const roots=new Map();
 const root=x=>{let p=x;while(roots.has(p)&&roots.get(p)!==p)p=roots.get(p);roots.set(x,p);return p};
 for(const r of items)for(const id of r.ids)roots.set(root(id),root(r.ids[0]));
 const totals=new Map();
 for(const component of by(items,r=>root(r.ids[0]||r.id)).values()){
  for(const [cur,group] of by(component.filter(r=>r.amount?.cents>0&&r.amount?.currency),r=>r.amount.currency)){
   totals.set(cur,sum([totals.get(cur)??0,Math.max(...group.map(r=>r.amount.cents))]));
  }
 }
 return [...totals].map(([cur,n])=>money(n,cur));
}
function investigate(file,today,preview=false){
 const rows=file.records.filter(r=>!r.restricted),bills=rows.filter(r=>r.type==='invoice'),pay=rows.filter(r=>r.type==='payment');
 const issues=[],index=new Map(rows.map(x=>[x.id,x])),journal=file.cashJournal||[],accounts=[],ledger=[],modelRows=[];
 const history=Array.isArray(file.financialReviews)?file.financialReviews.filter(r=>r&&typeof r.id===`string`):[];
 function add(kind,title,ids,reasons,action,amount=null,origin='Rules'){
  const id=key(kind,ids),signature=key(title,ids.map(i=>[i,index.get(i)?.revision]),reasons,amount);
  if(issues.some(x=>x.id===id&&x.signature===signature))return;
  const latest=history.findLast(h=>h?.id===id);
  issues.push({id,kind,title,ids,reasons,action,amount,signature,origin,latest:latest?.signature===signature?latest:null,changed:!!latest&&latest.signature!==signature});
 }
 const graph=c.assess(rows,file.events||[],file.decisions||{},file.reviewHistory||[]);
 for(const i of graph.issues)if(i.ids.some(id=>['invoice','payment'].includes(index.get(id)?.type)))
  add(i.kind,i.title,i.ids,i.evidence,i.action,i.exposure);
 for(const row of [...c.reconciliation(journal).issues,...c.allocationWarnings(file)])
  add('allocation','Check allocation',['journal:'+row.reference],[row.reason,row.reference],'Reconcile the bank reference and approved document revision.');
 for(const row of journal){
  if(row.status==='Pending')add('approval','Movement awaiting review',['journal:'+row.reference],[row.reference,row.party,row.type],'Obtain independent sign-off. Check source and allocations.',{currency:row.currency,cents:row.total});
  if(row.status==='Approved')ledger.push({ref:row.reference,currency:row.currency,cents:row.type==='Receipt'?row.total:-row.total});
 }
 for(const x of ClareonAnomaly.patterns(rows))add('pattern','Unusual invoice pattern',x.refs,[x.reason],'Check earlier invoices. Seasonal demand or new terms may explain the change.',null,'Statistical check');
 const identity=f=>key(canon(f.supplier),canon(f.invoiceId));
 const groups=by(bills,r=>identity(r.fields)),payments=by(pay.filter(settled),r=>identity(r.fields));
 for(const g of by(bills.filter(b=>norm(b.fields.invoiceId)&&canon(b.fields.supplier)),r=>key(canon(r.fields.supplier),norm(r.fields.invoiceId))).values()){
  if(g.length>1)add('identity','Similar invoice numbers',g.map(r=>r.id),g.map(r=>r.label+' · '+r.fields.supplier),'Inspect originals for punctuation changes, credit notes or reissues.');
 }
 for(const g of by(pay.filter(r=>norm(r.fields.paymentId)?.length>=4),r=>norm(r.fields.paymentId)).values()){
  if(g.length>1)add('relationship','Shared transfer reference',g.map(r=>r.id),g.map(r=>[r.fields.supplier,r.fields.invoiceId,r.fields.paymentId].join(' → ')),'Check bank batch details. Shared references can be legitimate.');
 }
 for(const p of pay.filter(settled)){
  const f=p.fields,cur=c.declaredCurrency(f),value=c.amount(f.amount);
  if(cur&&value>0&&f.paymentId)ledger.push({ref:f.paymentId,currency:cur,cents:-value});
  const set=groups.get(identity(f));
  if(preview&&cur&&value>0&&set?.length===1&&f.paymentId&&c.date(f.date)!==null&&c.declaredCurrency(set[0].fields)===cur&&c.amount(set[0].fields.total)>0){
   modelRows.push({id:modelRows.length,source:p.id,number:f.invoiceId,bill:set[0].id,total:c.amount(set[0].fields.total),value,ref:f.paymentId,at:c.date(f.date),party:canon(f.supplier),direction:'outgoing',currency:cur});
  }
 }
 if(preview)for(const r of signals(modelRows))if(r.score>=model.threshold)add('sample-model','Example score above review threshold',[r.p.source,r.p.bill],['Score '+r.score.toFixed(3)+' · threshold '+model.threshold,'Above invoice ratio '+r.vector[0].toFixed(2)+' · repeated reference '+(r.vector[4]?'yes':'no')],'Inspect transfers manually. Synthetic model only.',null,model.version);
 for(const b of bills){
  const f=b.fields,cur=c.declaredCurrency(f),total=c.amount(f.total),set=payments.get(identity(f))||[];
  const terms=/^(?:net\s*)?(\d{1,3})(?:\s*days?)?$/i.exec((f.paymentTerms||'').trim());
  if(!cur||!(total>0)||groups.get(identity(f)).length!==1||!f.supplier||/cancel|void|credit/i.test(f.status||'')||set.some(p=>c.declaredCurrency(p.fields)!==cur||!(c.amount(p.fields.amount)>0)))continue;
  const paid=sum(set.map(p=>c.amount(p.fields.amount)));if(paid===null)continue;
  const due=terms&&c.date(f.date)!==null?c.date(f.date)+Number(terms[1])*day:null;
  const open=Math.max(0,total-paid);
  accounts.push({party:f.supplier,side:'Supplier',ref:b.label,id:b.id,due,open,cur,paid,settlements:set.length});
  if(open&&due!==null&&due<c.date(today))add('overdue','Supplier balance past terms',[b.id,...set.map(p=>p.id)],[f.supplier+' · '+f.paymentTerms,'Due '+new Date(due).toISOString().slice(0,10)],'Verify credits and transfers with no supplier name.',{cents:open,currency:cur});
 }
 const docs=ClareonDocuments.current(file);
 for(const p of ClareonLedger.position(file)){
  const d=docs.find(x=>x.id===p.id);
  if(p.stale||!d)continue;
  const net=p.net,due=c.date(d.paymentDue);
  if(!Number.isSafeInteger(net))continue;
  accounts.push({party:p.party,side:'Customer',ref:p.number,id:p.id,due,cur:p.currency,open:Math.max(0,net),paid:p.received??p.advance,settlements:journal.filter(j=>j.status==='Approved'&&j.lines?.some(l=>l.id===p.id)).length});
  if(net>0&&due!==null&&due<c.date(today))add('collection','Customer balance past due',['sale:'+p.id],[p.party,p.number,d.paymentDue],'Check bank receipts, credits and disputes before preparing a reminder.',{cents:net,currency:p.currency});
 }
 const statement=file.watchStatement||[];
 if(statement.length){
  const rows=statement.map(s=>[s.reference,s.currency,s.signed].join(',')).join('\n');
  const checks=reconcile(ledger,rows);
  for(const [i,result] of checks.entries()){
   const s=statement[i];
   if(result.endsWith(' · Exact match'))continue;
   const refs=pay.filter(p=>canon(p.fields.paymentId)===canon(s.reference)).map(p=>p.id);
   add('statement','Bank entry needs reconciliation',['bank:'+canon(s.reference),...refs],[result,s.currency+' '+s.signed,'Statement line '+(i+1)],'Check direction, bank advice, split payments and posted allocations. No movement will be created.');
  }
 }
 const active=issues.filter(i=>!['False positive','Resolved'].includes(i.latest?.status));
 return {issues,active,exposure:exposure(active),accounts,ledger,history,index};
}
function parseStatement(text){
 const entries=text.trim().split(/\r?\n/).map(s=>s.split(/[\t,]/).map(x=>x.trim()));
 if(!text.trim()||entries.length>250||entries.some(([r,cur,v,...more])=>!r||r.length>100||/[\x00-\x1f]/.test(r)||more.length||!['USD','EUR','INR','GBP'].includes(cur)||!/^[-]?\d{1,12}(\.\d{1,2})?$/.test(v)||!c.amount(v)))throw Error('Use 1–250 rows of reference, currency and signed amount. Omit headings and thousands separators.');
 return entries.map(([reference,currency,signed])=>({reference,currency,signed}));
}
function reconcile(ledger,text){
 const entries=parseStatement(text).map(s=>[s.reference,s.currency,s.signed]);
 const counts=by(entries,x=>canon(x[0])),book=by(ledger,r=>canon(r.ref));
 return entries.map(([r,cur,v])=>{
  const list=book.get(canon(r))||[],match=list[0];
  return r+' · '+(counts.get(canon(r)).length>1||list.length>1?'Ambiguous reference':!match?'Missing ledger entry':match.currency!==cur?'Currency differs':match.cents===c.amount(v)?'Exact match':'Difference '+money(c.amount(v)-match.cents,cur));
 });
}
function review(file,v,who,preview=false){
 const report=investigate(file,RelayActions.today(),preview),row=report.issues.find(r=>r.id===v.id&&r.signature===v.signature);
 if(!row||String(report.history.length)!==v.revision||!['Investigating','False positive','Verified discrepancy','Resolved'].includes(v.status)||!who?.trim()||who.length>80||v.note?.trim().length<5||!v.note||v.note.length>500||report.history.length>=1000)throw Error('Refresh the finding, check the evidence and supply a review note.');
 return {...file,financialReviews:[...report.history,{id:row.id,title:row.title,signature:row.signature,at:new Date().toISOString(),author:who.trim(),status:v.status,note:v.note.trim()}]};
}
function lab(){
 const r=experiment;
 const results=Object.entries(r.algorithms).map(([k,x])=>{const m=x.test;return '<tr>'+[k.replaceAll('_',' '),x.threshold.toFixed(3),m.tp,m.fp,m.fn,m.precision.toFixed(3),m.recall.toFixed(3),m.f1.toFixed(3),m.average_precision?.toFixed(3)??'—'].map(s=>'<td>'+s+'</td>').join('')+'</tr>'}).join('');
 return '<p>Payment Watch · '+r.feature_version+' · synthetic data only. 1,800 training, 800 validation and 1,200 held-out cases. No experimental model qualifies for deployment.</p><div class="table-wrap"><table><thead><tr>'+['Algorithm','Cutoff','Hits','False alerts','Misses','Precision','Recall','F1','AP'].map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+results+'</tbody></table></div><p>Separate example model · '+model.version+' · threshold '+model.threshold+'. Scores are review cues, never findings of fraud. Use the supplied offline evaluation script to regenerate the cohorts.</p>';
}
function render(file,ui,state){
 const {esc,headline,recordLink,option}=ui,ctx=globalThis.ClareonCompany?.context(),example=state.mode==='example';
 const today=RelayActions.today(),r=investigate(file,today,example&&ctx?.watch?.preview);
 const now=c.date(today),window=now+30*day;
 const parties=by(r.accounts,x=>key(x.side,x.party,x.cur));
 const forecast=[...by(r.accounts.filter(a=>a.due!==null&&a.due>=now&&a.due<=window),a=>a.cur).entries()].map(([cur,g])=>'<p>Net due · '+esc(money(sum(g.map(x=>x.side==='Supplier'?-x.open:x.open)),cur))+'</p>').join('');
 const accountRows=[...parties.values()].map(g=>{
  const a=g[0],overdue=g.filter(x=>x.due!==null&&x.due<now&&x.open>0);
  return '<tr>'+[esc(a.party),a.side,g.length,g.filter(x=>!x.open).length,overdue.length,esc(money(sum(g.map(x=>x.open)),a.cur)),esc(money(sum(g.filter(x=>x.due>=now&&x.due<=window).map(x=>x.open)),a.cur))].map(v=>'<td>'+v+'</td>').join('')+'</tr>';
 }).join('');
 const queue=r.issues.map(i=>{
  const status=i.latest?.status||(i.changed?'Reopened':'Open');
  const link=id=>r.index.has(id)?recordLink(id,r.index.get(id).label):esc(id);
  return `<details class="issue" data-finding data-closed="${['Resolved','False positive'].includes(status)}"><summary><strong>${esc(i.title)}</strong><span>${esc(i.amount?money(i.amount.cents,i.amount.currency):'Unquantified')}</span><span>${esc(status)}</span></summary>
  <div class="issue-detail"><p>${esc(i.origin)} · ${i.ids.map(link).join(' ↔ ')}</p>
  <ul>${i.reasons.map(x=>'<li>'+esc(x)+'</li>').join('')}</ul><p>${esc(i.action)}</p>
  ${i.latest?'<p>'+esc(i.latest.author+' · '+i.latest.at+' · '+i.latest.note)+'</p>':''}
  <form class="business-form edit-form" data-business-form="financial-review">
   <input type="hidden" name="id" value="${esc(i.id)}"><input type="hidden" name="signature" value="${esc(i.signature)}"><input type="hidden" name="revision" value="${r.history.length}">
   <label>Review outcome<select name="status">${['Investigating','Verified discrepancy','False positive','Resolved'].map(s=>option(s,s,false)).join('')}</select></label>
   ${ctx||example?'':'<label>Reviewer<input name="author" maxlength="80" required></label>'}
   <label>Evidence checked<input name="note" minlength="5" maxlength="500" required></label>
   <button class="button button-dark button-small">Record review</button></form></div></details>`;
 }).join('');
 const edges=r.accounts.map(a=>'<li>'+esc(a.party)+' → '+(r.index.has(a.id)?recordLink(a.id,a.ref):esc(a.ref))+' → '+a.settlements+' linked movements · '+esc(money(a.paid,a.cur))+' recorded · '+(a.due===null?'Due date missing':new Date(a.due).toISOString().slice(0,10))+'</li>').join('');
 return headline('Financial Intelligence','Payment Watch · Review signals against the ledger before acting.')+`
 <div class="page-actions"><a class="business-link" href="#verification">Verify invoices</a><a class="business-link" href="#transactions">Trace records</a><a class="business-link" href="#intake">Import records</a><button class="button button-small button-outline" data-watch-report>Print review report</button></div>
 <section class="panel business-panel watch"><div class="panel-heading"><h2>Investigation queue · ${r.active.length} open</h2><strong>${esc(r.exposure.join(' · ')||'No quantified exposure')}</strong></div>
 <div class="business-body"><p>Largest open estimate per connected group and currency. Related findings may overlap. Neither confirmed loss nor a payment instruction.</p>
 ${ctx&&!example?'<p>'+esc(ctx.watch?.paused?'Background monitor paused':ctx.watch?.at?'Last company scan · '+ctx.watch.at+' · revision '+ctx.watch.revision:'Background scan pending')+' · Manual view uses current records.</p>':''}
 ${queue?'<div class="watch-filters"><label>Find evidence<input type="search" data-watch-search></label><label>Review queue<select data-watch-filter><option>Open</option><option>All</option><option>Closed</option></select></label><span role="status" data-watch-count></span></div>':'<p>No financial findings in these records. Import an invoice and its payment references to start.</p>'}
 <div class="issue-list">${queue}</div></div></section>
 <section class="panel business-panel"><div class="panel-heading"><h2>Collections and cash flow</h2></div><div class="business-body"><p>30-day schedule from approved sales and supplier terms. Excludes unknown dates, disputed currencies and past dues from the forecast. Verify unmatched bank items separately.</p>
 ${forecast}${accountRows?'<div class="table-wrap"><table><thead><tr>'+['Party','Role','Invoices','Settled','Overdue','Outstanding','Due in 30 days'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+accountRows+'</tbody></table></div>':'<p>No eligible balances with confirmed currency.</p>'}
 <details class="risk-context"><summary>Financial relationships · ${r.accounts.length} invoices</summary><ul>${edges}</ul></details></div></section>
 <section class="panel business-panel"><div class="panel-heading"><h2>Bank reconciliation</h2></div><div class="business-body"><p>Paste reference, currency and signed amount. Use negative amounts for outgoing payments. Compare without saving, or explicitly retain one batch in this workspace for future checks. Stored rows may appear in backups. No transfers or ledger entries are created.</p>
 <form class="business-form" data-watch-bank data-business-form="watch-statement"><label>Statement rows<textarea name="rows" required rows="3" maxlength="32000" placeholder="BANK-84,INR,-12154.00"></textarea></label><button class="button button-small button-outline" type="button" data-compare>Compare statement</button><button class="button button-small button-dark" value="save" name="mode">Save for monitoring</button>${file.watchStatement?.length?`<button formnovalidate name="mode" value="clear" class="button button-outline">Forget saved batch (${file.watchStatement.length})</button>`:""}<pre role="status"></pre></form></div></section>
 <details class="risk-context"><summary>Review history · ${r.history.length}</summary><p>Advisory notes only. A review never changes an invoice approval or trains a model.</p>${r.history.slice().reverse().map(h=>'<p>'+esc([h.at,h.author,h.title,h.status,h.note].join(' · '))+'</p>').join('')}</details>`;
}
function mount(root,file){
 const search=root.querySelector('[data-watch-search]'),filter=root.querySelector('[data-watch-filter]');
 function apply(){
  let n=0;
  for(const item of root.querySelectorAll('[data-finding]')){
   item.hidden=(filter.value!=='All'&&(filter.value==='Closed')!==(item.dataset.closed==='true'))||!canon(item.textContent).includes(canon(search.value));
   if(!item.hidden)n++;
  }
  root.querySelector('[data-watch-count]').textContent=n+' matching';
 }
 if(search){filter.onchange=search.oninput=apply;apply()}
 const bank=root.querySelector('[data-watch-bank]');
 if(bank)bank.querySelector('[data-compare]').onclick=e=>{
  e.preventDefault();e.stopPropagation();
  const out=bank.querySelector('pre');
  try{out.textContent=reconcile(investigate(file,RelayActions.today()).ledger,bank.querySelector('textarea').value).join('\n')}catch(err){out.textContent=err.message}
 };
 const print=root.querySelector('[data-watch-report]');if(print)print.onclick=()=>window.print();
}
globalThis.ClarionFinance=Object.freeze({investigate,signals,exposure,review,render,lab,mount,reconcile,parseStatement});
})();
