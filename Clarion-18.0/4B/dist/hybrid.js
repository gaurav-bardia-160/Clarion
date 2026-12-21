(() => {
 'use strict';
 const api=(op,data)=>ClareonCompany.hybrid(op,data);
 const el=(tag,text,cls)=>{
   const node=document.createElement(tag);
   if(text!=null)node.textContent=text;
   if(cls)node.className=cls;
   return node;
 };
 function action(label,parent,handler,primary=false){
   const b=el('button',label,'button button-small '+(primary?'button-dark':'button-outline'));
   b.type='button';
   b.addEventListener('click',async()=>{
     b.disabled=true;
     try{await handler(b);}catch(error){
       const notice=el('p',error.message,'business-notice warn');
       notice.role='alert';parent.append(notice);
     }finally{b.disabled=false;}
   });
   parent.append(b);return b;
 }
 async function history(out,archive){
   out.classList.add('hy-panel');
   const report=archive?await api('archive',{file:archive}):await api('history');
   const entries=[...report.items,...report.local].sort((a,b)=>b.at.localeCompare(a.at));
   const bar=el('div',null,'hy-bar');
   const search=el('input');search.type='search';search.placeholder='Find a task, employee or case';search.setAttribute('aria-label','Search AI history');
   const filter=el('select');filter.setAttribute('aria-label','Activity type');
   const category=row=>row.routing?'Local Qwen':row.status;
   for(const name of new Set(['All activity',...entries.map(category)]))filter.add(new Option(name,name));
   bar.append(search,filter);
   const rows=el('div',null,'hy-history');
   function draw(){
     rows.replaceChildren();
     const chosen=entries.filter(r=>(filter.value==='All activity'||category(r)===filter.value)&&JSON.stringify(r).toLowerCase().includes(search.value.trim().toLowerCase()));
     if(!chosen.length)rows.append(el('p','No matching activity.'));
     for(const r of chosen){
       const item=el('details');
       item.append(el('summary',[r.task,r.status,r.routing?'Local Qwen':'No transmission',new Date(r.at).toLocaleString()].join(' · ')));
       const list=el('dl');
       for(const [key,value] of Object.entries(r)){
         if(['task','status'].includes(key))continue;
         const title=({id:'Task ID',body:'Exact restricted request',case:'Local case',response:'Simulated answer',reason:'Decision basis',tokens:'Output tokens',inputTokens:'Input tokens',duration:'Duration (ms)',user:'Employee',costINR:'Cost (INR)'})[key]||key;
         list.append(el('dt',title),el('dd',String(value)));
       }
       item.append(list);
       if(!archive&&r.id)action('Delete entry',item,async()=>{
         if(!confirm('Delete this protected entry? Separate snapshots and previous backups are unaffected.'))return;
         await api('delete',{id:r.id});await history(out);
       });
       rows.append(item);
     }
   }
   search.oninput=filter.onchange=draw;
   out.replaceChildren(el('p',archive?'Read-only protected snapshot':'Integrity checked · '+report.usage.Attempts+' simulations · 0 transmissions · ₹0 spent','hy-badge'),bar,rows);
   draw();
   if(!archive){
     const controls=el('div',null,'hy-bar');out.append(controls);
     action('Export audit commitment',controls,async()=>{
       const {body,commitment}=await api('witness');
       const a=document.createElement('a');a.download='clareon-'+commitment+'.json';
       a.href=URL.createObjectURL(new Blob([body],{type:'application/json'}));a.click();
       setTimeout(()=>URL.revokeObjectURL(a.href),10000);
       out.append(el('p','Verify separately with your auditor. SHA-256 '+commitment,'team-path'));
     });
     action('Save protected snapshot',controls,async()=>{
       const {location}=await api('export');
       out.append(el('p','Encrypted for this Windows user and company. Keep separately and manage retention manually. '+location));
     });
     action('Inspect snapshot',controls,async()=>{
       const name=prompt('Enter the history-… .bin filename in this company folder.');
       if(name)await history(out,name.trim());
     });
     action('Emergency cloud stop',controls,async()=>{await api('stop');out.append(el('p','Stop active. Pending approvals cancelled.'));});
   }
 }
 function offer(container,record,run,expected){
   const panel=el('section',null,'hy-panel');
   panel.append(el('strong','Privacy Gateway'),el('p','Offline simulation only · No provider connected','hy-badge'));
   container.append(panel);
   const body=el('div');panel.append(body);
   action('Inspect restricted request',panel,async()=>{
     const {revision}=await api('settings');
     const preview=await api('prepare',{record,revision:String(expected??revision)});
     const proof={id:preview.id,digest:preview.digest};
     body.replaceChildren(el('p',preview.reason),el('p','Local evidence · '+preview.evidence+' · '+preview.units+' excess units · '+preview.estimate),
       el('p','Excluded · identities, original references, dates, amounts, quantities, source text and metadata.'),
       el('strong','Exact rehearsal request'),el('p',preview.provider+' / '+preview.model+' / '+preview.destination),
       el('pre',preview.body),el('p','Approval expires '+new Date(preview.expires).toLocaleTimeString()));
     const steps=el('div',null,'hy-bar');body.append(steps);
     const screen=!preview.preapproved&&JSON.parse(preview.payload).issue==='quantity-conflict'&&action('Minimise with local Qwen',steps,async b=>{
       approve.disabled=true;
       try{
         const next=await run('screen',proof.id);
         if(!steps.isConnected)return;
         if(!next?.digest){steps.replaceChildren(el('p','Review manually. Inspect a fresh request to retry.'));return;}
         proof.digest=next.digest;body.querySelector('pre').textContent=next.body;
         steps.before(el('p','Qwen identified commercial information. The native template now hides the issue category too. Review the changed request.'));
         b.remove();approve.disabled=false;
       }catch(e){steps.replaceChildren(el('p',e.message+' Prepare a fresh request.'));}
     });
     const approve=action(preview.preapproved?'Confirm preapproved example':'Approve this rehearsal',steps,async b=>{
       if(!preview.preapproved)await api('approve',proof);b.remove();if(screen)screen.remove();
       action('Run offline simulation',steps,async()=>{
         const response=await api('simulate',proof);
         steps.replaceChildren();
         body.append(el('strong','Simulated response · No data transmitted'),el('pre',response.item.response),
           el('p',response.item.validation),el('p','Verified locally · '+response.item.recommendation));
         const controls=el('div',null,'hy-bar');body.append(controls);
         const result=el('div');body.append(result);
         action('Interpret with local Qwen',controls,async b=>{
           const answer=await run('context',proof.id);
           if(answer){b.remove();result.prepend(el('p','Qwen suggestion for review · '+answer.guidance));}
         },true);
         action('View protected history',controls,()=>history(result));
       },true);
     },true);
     action('Discard request',steps,async()=>{await api('cancel');body.replaceChildren(el('p','Request withdrawn.'));});
   });
 }
 globalThis.ClareonHybrid=Object.freeze({offer,history});
})();