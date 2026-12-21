(() => {
 'use strict';
 const c=globalThis.RelayImpact;
 // One-dimensional distance to the third nearest prior log amount.
 // Leave each training point out of its own calibration score.
 function score(past,value){
   if(past.length<20||value<=0)return null;
   const fitted=past.slice(-48).map(x=>Math.log(x));
   const distance=(v,skip)=>fitted.map((x,i)=>i===skip?Infinity:Math.abs(x-v)).sort((a,b)=>a-b)[2];
   const calibration=fitted.map(distance).sort((a,b)=>a-b);
   const limit=Math.max(Math.log(1.18),calibration[Math.floor(0.95*(calibration.length-1))]*1.5);
   const observed=distance(Math.log(value),-1);
   return {flag:observed>limit,distance:observed,limit,count:fitted.length};
 }
 const nearest=Object.freeze({name:'log-distance-3',version:1,score});
 function inspect(records,provider=nearest){
   if(!provider || typeof provider.score!=='function'||!provider.name||!Number.isInteger(provider.version))throw Error('Use a versioned local risk provider.');
   const cohorts=new Map(),observations=[];
   for(const r of records){
     if(r.type!=='invoice')continue;
     const f=r.fields,day=c.date(f.date),total=c.amount(f.total),currency=c.declaredCurrency(f);
     if(!f.supplier||!f.sku||!currency||day===null||!total||total<=0)continue;
     const key=JSON.stringify([f.supplier,f.sku,currency]);
     if(!cohorts.has(key))cohorts.set(key,[]);
     cohorts.get(key).push({r,day,total,currency});
   }
   for(const series of cohorts.values()){
     series.sort((a,b)=>a.day-b.day||(a.r.id<b.r.id?-1:a.r.id>b.r.id?1:0));
     const past=[];
     for(let i=0;i<series.length;){
       let j=i;
       while(j<series.length&&series[j].day===series[i].day)j++;
       for(const item of series.slice(i,j)){
         const sample=past.slice(-48);
         const assessment=sample.length<20?null:provider.score(Object.freeze(sample.map(p=>p.total)),item.total);
         if(assessment && (typeof assessment.flag!=='boolean'||!Number.isFinite(assessment.distance)||!Number.isFinite(assessment.limit)||
            assessment.count!==sample.length||assessment.flag!==(assessment.distance>assessment.limit)))throw Error('Invalid risk result.');

         if(assessment)observations.push({provider:provider.name,version:provider.version,flag:assessment.flag,distance:assessment.distance,limit:assessment.limit,count:assessment.count,
           basis:sample.map(p=>[p.r.id,p.r.revision,p.day,p.total]),revision:item.r.revision,id:item.r.id,label:item.r.label,day:item.day,total:item.total,currency:item.currency,
           refs:past.slice(-48).map(p=>p.r.id)});
       }
       past.push(...series.slice(i,j));i=j;
     }
   }
   return observations.sort((a,b)=>b.day-a.day);
 }
 function patterns(records){
   const signals=[],groups=new Map();
   for(const row of records.filter(r=>r.type==='invoice'&&r.fields.supplier&&c.date(r.fields.date)!==null)){
     const party=row.fields.supplier;
     if(!groups.has(party))groups.set(party,[]);
     groups.get(party).push(row);
   }
   for(const group of groups.values()){
     const sorted=group.sort((a,b)=>c.date(a.fields.date)-c.date(b.fields.date));
     const byItem=new Map();let last,week=[],lastDate;
     for(const r of sorted){
       const f=r.fields,date=c.date(f.date),currency=c.declaredCurrency(f);
       const emit=(reason,rows)=>signals.push({id:r.id,reason,refs:[...new Set(rows.map(x=>x.id))],date});
       if(f.paymentVersion){
         if(last&&c.date(last.fields.date)<date&&last.fields.paymentVersion.trim()!==f.paymentVersion.trim())
           emit('Supplier payment instruction reference changed. Confirm through a trusted channel.',[last,r]);
         last=r;
       }
       if(lastDate!==date){
         week=week.filter(x=>date-c.date(x.fields.date)<604800000);
         if(week.length>=8)emit('At least eight earlier invoices in the last seven days. Review frequency.',[...week.slice(-8),r]);
       }
       week.push(r);lastDate=date;
       if(!currency||!f.sku||f.invoiceItems)continue;
       const key=JSON.stringify([currency,f.sku]);
       if(!byItem.has(key))byItem.set(key,[]);
       const history=byItem.get(key),amount=c.amount(f.subtotal),discount=c.amount(f.discount);
       if(amount>0 && discount!==null && discount>=0 && discount<=amount){
         const prior=history.filter(p=>p.date<date).slice(-12);
         if(prior.length>=3){
           const ratios=prior.map(p=>p.ratio).sort((a,b)=>a-b);
           const median=ratios[Math.floor(ratios.length/2)];
           if(Math.abs(discount/amount-median)>=0.05)
             emit('Discount as a share of subtotal differs by at least five percentage points from the previous median.',[...prior.map(p=>p.row),r]);
         }
         history.push({ratio:discount/amount,row:r,date});
       }
     }
   }
   return signals.sort((a,b)=>b.date-a.date);
 }
 const features=['day','total','priorTotals','currency'];
 const keyOf=r=>JSON.stringify([r.id,r.revision,r.provider,r.version,r.day,r.currency,r.total,r.basis]);
 function snapshot(records,cutoff){
   if(!Number.isSafeInteger(cutoff))throw Error('Choose a valid evaluation cutoff.');
   const eligible=records.filter(r=>r.type==='invoice'&&Number.isInteger(r.revision)&&r.revision>0&&
     c.date(r.fields.date)!==null&&c.date(r.fields.date)<=cutoff&&(!r.updated||Date.parse(r.updated)<=cutoff));
   return inspect(eligible).sort((a,b)=>a.day-b.day||(a.id<b.id?-1:a.id>b.id?1:0));
 }
 function retain(file,values,at=Date.now()){
   const now=new Date(at).toISOString(),reviewer=String(values.reviewer||'').trim();
   const item=snapshot(file.records,at).find(r=>r.id===values.id);
   if(!item||values.consent!=='on'||!reviewer||reviewer.length>80||!['Unusual','Expected'].includes(values.outcome)||
      values.key!==keyOf(item)||![7,30,90].includes(+values.days))throw Error('Review the current source, label, consent and retention period.');
   const previous=(file.riskReviews||[]).filter(r=>Date.parse(r.expires)>at&&r.id!==item.id);
   if(previous.length>=300)throw Error('Review retention before adding more evaluations.');
   const {id,revision,provider,version,day,total,currency,basis}=item;
   const review={id,revision,provider,version,day,total,currency,basis,reviewer,outcome:values.outcome,
     at:now,expires:new Date(at+Number(values.days)*86400000).toISOString(),features:[...features],consent:'Local evaluation only'};
   return {...file,riskReviews:[...previous,review]};
 }
 function report(file,at=Date.now()){
   const observations=new Map(snapshot(file.records,at).map(r=>[keyOf(r),r]));
   const counts={tp:0,fp:0,tn:0,fn:0},seen=new Set(),bins=[{n:0,unusual:0},{n:0,unusual:0},{n:0,unusual:0}];
   for(const r of file.riskReviews||[]){
     const found=observations.get(keyOf(r));
     if(!found||seen.has(r.id)||r.consent!=='Local evaluation only'||JSON.stringify(features)!==JSON.stringify(r.features)||
       !(Date.parse(r.at)<=at&&Date.parse(r.expires)>at)||!['Unusual','Expected'].includes(r.outcome))continue;
     const replay=score(r.basis.map(b=>b[3]),r.total);
     if(!replay||r.basis.some(b=>b[2]>=r.day)||replay.flag!==found.flag)continue;
     seen.add(r.id);
     const positive=r.outcome==='Unusual',ratio=replay.distance/replay.limit;
     const bin=bins[ratio<=0.5?0:ratio<=1?1:2];bin.n++;bin.unusual+=+positive;
     counts[replay.flag?(positive?'tp':'fp'):(positive?'fn':'tn')]++;
   }
   const negatives=counts.tn+counts.fp;
   return {...counts,bins,count:seen.size,falsePositiveRate:negatives?counts.fp/negatives:null};
 }
 function evaluation(file,esc){
   const now=Date.now(),items=snapshot(file.records,now),r=report(file,now);
   if(!items.length&&!file.riskReviews?.length)return '';
   return '<details><summary>Local amount evaluation · '+r.count+' current reviews</summary>'+
     '<p>False positives '+r.fp+' of '+(r.fp+r.tn)+' expected amounts. Missed unusual amounts '+r.fn+' of '+(r.fn+r.tp)+'. Observed unusual by distance relative to threshold (≤½, ≤1, above) · '+r.bins.map(b=>b.unusual+'/'+b.n).join(' · ')+'. These are reviewer labels, not fraud determinations.</p>'+
     items.map(item=>'<details><summary>'+esc(item.label+' v'+item.revision+' · '+c.money(item.total,item.currency))+'</summary>'+
       '<form class="business-form edit-form" data-business-form="risk-review"><input type="hidden" name="id" value="'+esc(item.id)+'"><input type="hidden" name="key" value="'+esc(keyOf(item))+'">'+
       '<label>Review outcome<select name="outcome" required><option value="">Choose</option><option>Expected</option><option>Unusual</option></select></label>'+
       '<label>Reviewed by<input name="reviewer" maxlength="80" required></label><label>Keep for<select name="days"><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option></select></label>'+
       '<label><input type="checkbox" name="consent" required> I have permission to retain this label, reviewer, record references, revisions, dates, amounts and currency for local evaluation only.</label>'+
       '<button class="button button-outline">Save evaluation</button></form></details>').join('')+
       '<button type="button" class="button button-outline" data-business="clear-evaluation">Remove all evaluation labels</button></details>';
 }
 const cache=new WeakMap();
 function panel(file,{esc,recordLink}){
   if(!cache.has(file))cache.set(file,inspect(file.records));
   const rows=cache.get(file),flags=rows.filter(r=>r.flag);
   const alerts=patterns(file.records);
   return '<details class="record-revisions"><summary>Supplier payment and discount checks · '+alerts.length+'</summary>'+
     '<p>Use a non-secret reference for the verified payment instruction version. Never enter bank details. Use explicit zero discounts for comparisons.</p>'+
     alerts.slice(0,20).map(item=>'<p>'+esc(item.reason)+' '+item.refs.map(id=>recordLink(id,file.records.find(r=>r.id===id).label)).join(' ')+'</p>').join('')+'</details>'+
     '<details class="record-revisions"><summary>Invoice amount patterns · '+flags.length+' to review</summary>'+
     '<p>Local nearest-neighbour screening · '+rows.length+' assessed. Each amount needs 20 earlier dated invoices for the same supplier, item and currency. Changes in order size can also explain these signals. Check the underlying records.</p>'+
     flags.slice(0,20).map(r=>'<details><summary>'+esc(r.label+' · '+c.money(r.total,r.currency)+' · unusual compared with '+r.count+' earlier invoices')+'</summary>'+
       recordLink(r.id,r.label)+'<p>Earlier invoices</p>'+r.refs.map(id=>recordLink(id,file.records.find(row=>row.id===id).label)).join(' ')+'</details>').join('')+
     evaluation(file,esc)+'<p>Showing up to 20 recent signals. These observations establish neither an accounting discrepancy nor fraud.</p></details>';
 }
 globalThis.ClareonAnomaly=Object.freeze({score,inspect,patterns,nearest,panel,snapshot,retain,report,keyOf});
})();