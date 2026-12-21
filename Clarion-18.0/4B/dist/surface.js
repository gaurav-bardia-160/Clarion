(()=>{
'use strict';
const $=s=>document.querySelector(s), all=(s,el=document)=>Array.from(el.querySelectorAll(s));
const paths={
 spark:'M3 4h18v13H10l-5 4v-4H3zM7 9h10M7 12h6',
 inbox:'M3 13 6 4h12l3 9v6H3v-6h5l2 3h4l2-3h5',work:'M4 6h16v14H4zM9 6V3h6v3M4 11h16m-9 0v2h2v-2',
 bell:'M4 17h16l-2-3V9a6 6 0 1 0-12 0v5ZM10 20q2 3 4 0',arrow:'M5 12h14m-6-6 6 6-6 6',
 collapse:'M3 4h18v16H3zM9 4v16m8-11-3 3 3 3',finance:'M3 8h18L12 3zM3 20h18M6 11v6m6-6v6m6-6v6',
 records:'M3 5h7l2 2h9v12H3zM3 10h18', cart:'M2 4h3l3 11h10l3-8H6m4 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0m9 0a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
 gear:'M3 6h4m4 0h10M3 18h10m4 0h4M3 12h11m4 0h3M7 4h4v4H7zM14 10h4v4h-4zM13 16h4v4h-4z',
 auto:'M13 2 4 14h7l-1 8 10-12h-8z',today:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2',
 add:'M12 5v14M5 12h14',user:'M5 20v-1a7 5 0 0 1 14 0v1M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 overview:'M3 4h7v9H3zM14 4h7v5h-7zM14 13h7v7h-7zM3 17h7v3H3z'
};
let native,question='',selection='',alertRows=[],workspace='';
const ico=k=>paths[k]?`<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true"><path d="${paths[k]}"/></svg>`:native(k);
const context=()=>globalThis.ClareonCompany?.context();
const get=k=>{try{return localStorage.getItem('clareon.nav.'+k)}catch{return null}};
function save(k,v){try{localStorage.setItem('clareon.nav.'+k,v)}catch{}}
function navigation(id,icon,tools){
 native=icon;
 const menu=$('#navigation'),company=context();
 const names={...RelayBusiness.views,overview:'Overview',intake:'Inbox',automation:'Automation',case:'Case workspace',privacy:'Privacy review','sample-case':'Sample case',...Object.fromEntries(tools.map(x=>[x.id,x.title]))};
 const link=(key,glyph,label=names[key])=>`<a href="#${key}" title="${label}" class="nav-link${id===key?' is-active':''}" ${id===key?'aria-current="page"':''}>${glyph?ico(glyph):''}<span>${label}</span></a>`;
 let crumb='Workspace';
 const group=(title,glyph,keys)=>{
  const active=keys.includes(id);
  if(active)crumb=title;
  return `<details class="nav-set" ${active||get('open')===title?'open':''}><summary title="${title}" aria-label="${title} pages" class="nav-link ${active?'in-group':''}">${ico(glyph)}<span>${title}</span>${ico('chevron')}</summary><div>${keys.map(k=>link(k)).join('')}</div></details>`;
 };
 menu.innerHTML=link('overview','overview')+link('assistant','spark')+link('intake','inbox')+
 '<p class="nav-label">Business</p>'+group('Operations','packaging',['desk','commitments','planning','orders','invoice'])+
 group('Procurement','cart',['suppliers','quotes','compatibility','listing','packaging'])+
 group('Finance','finance',['financial','verification','impact','duplicate'])+group('Records','records',['records','documents','transactions'])+
 group('My work','work',['my-work','actions','handover','guides'])+link('automation','auto')+
 '<p class="nav-label">Workspace</p>'+link('case','file')+group('Settings','gear',['privacy'])+
 (id==='sample-case'?link(id,'play'):'');
 const settings=menu.querySelector('.nav-set:last-of-type div');
 settings.insertAdjacentHTML('afterbegin',company?'<button class="nav-link" data-team="home"><span>Company settings</span></button>':'<a class="nav-link" href="/?company"><span>Company sign-in</span></a>');
 $('.crumb-root').textContent=crumb;
 document.body.classList.toggle('rail',get('rail')==='1');
 menu.onclick=e=>{
  const summary=e.target.closest('summary');if(!summary)return;
  const parent=summary.parentElement;
  if(document.body.classList.contains('rail')&&innerWidth>735){toggleRail(false);parent.open=false;}
  for(const el of all('.nav-set',menu))if(el!==parent)el.open=false;
  save('open',parent.open?'':summary.textContent);
 };
 if(!$('#rail-toggle')){
  $('.sidebar-header').insertAdjacentHTML('beforeend','<button id="rail-toggle" class="icon-button" title="Toggle sidebar" aria-label="Toggle sidebar">'+ico('collapse')+'</button>');
  $('#rail-toggle').onclick=()=>toggleRail(!document.body.classList.contains('rail'));
  $('.topbar-actions').insertAdjacentHTML('afterbegin',`<a href="#assistant" class="ai-short" title="Open AI Assistant" aria-label="Open AI Assistant"><span></span></a>`);
  $('.offline-label').insertAdjacentHTML('beforebegin',`<button class="icon-button" id="alerts-open" title="Review notifications" aria-label="Review notifications">${ico('bell')}</button>`);
  if(!company)$('.topbar-actions').insertAdjacentHTML('beforeend',`<a href="/?company" class="account-entry" title="Company sign-in" aria-label="Company account">${ico('user')}</a>`);
  document.body.insertAdjacentHTML('beforeend','<dialog id="alerts" class="finder" aria-labelledby="alert-label"><div class="finder-heading"><h2 id="alert-label">Review notifications</h2><form method="dialog"><button class="icon-button" aria-label="Close notifications">'+ico('close')+'</button></form></div><div class="alerts-body"></div></dialog>');
  $('#alerts-open').onclick=()=>{
   const dlg=$('#alerts');
   $('.alerts-body').innerHTML=(alertRows.length?alertRows.join(''):'<p>Open Overview to check current priorities.</p>')+(context()&&!RelayBusiness.example()?'<button class="button button-outline" data-team="home">Company alerts and preferences</button>':'');
   dlg.onclick=e=>{if(e.target.closest('a,[data-team]'))dlg.close()};dlg.showModal();
  };
 }
 $('#rail-toggle').setAttribute('aria-expanded',String(get('rail')!=='1'));
}
function toggleRail(value){
 document.body.classList.toggle('rail',value);save('rail',value?'1':'0');
 $('#rail-toggle').setAttribute('aria-expanded',String(!value));
}
function enhance(root,id,example){
 if(id==='financial'&&root.querySelector('.watch'))RelayBusiness.mountFinance(root);
 const ctx=context();
 workspace=example?'Example workspace':ctx?.name||'Personal workspace';
 $('.sidebar-foot strong').textContent=workspace;
 $('.sidebar-foot small').textContent=example?'Synthetic records':ctx?ctx.user+' · Protected':'On this device';
 $('.ai-short span').textContent=ctx?.health?.localAI&&ctx.health.installed&&!example?'Qwen enabled':'Local rules';
 document.body.classList.toggle('example-view',example);
 if(example)$('#breadcrumb').textContent='Example · '+$('#breadcrumb').textContent;
 if(id==='overview'&&RelayBusiness.demonstrating()){
  $('.sidebar-foot strong').textContent='Meridian Works';$('.sidebar-foot small').textContent='Demonstration only';
  $('#breadcrumb').textContent='Offline demo';
  alertRows=['<p>Close the demo to review workspace notifications.</p>'];
  $('#alerts-open').classList.remove('has-alerts');
 }
 if(id!=='overview'&&id!=='assistant'){
  const prompt=({verification:'Verify this invoice',planning:'Compare suppliers',transactions:'Trace this order',actions:'What needs attention?',documents:'Prepare a sales invoice',impact:'Find missing evidence',commitments:'Show open commitments',records:'Find records containing '})[id];
  if(prompt){
   const bar=root.querySelector('.business-head .page-actions');
   if(bar){
    const a=document.createElement('a');a.href='#assistant';a.className='button button-outline button-small ask-context';a.innerHTML=ico('spark')+'Ask Clarion';
    a.onclick=()=>{question=prompt;selection=root.querySelector('#verification-invoice,#plan-order,#transaction-source')?.value||'';};bar.append(a);
   }
  }
 }
 if(id==='assistant'){
  const field=root.querySelector('[name=question]');
  if(field&&question){field.value=question;question='';const select=field.form.elements.selection;if(selection&&[...select.options].some(o=>o.value===selection))select.value=selection;selection='';field.focus({preventScroll:true});}
 }
 for(const table of all('.table-wrap table',root))tableTools(table);
}
function tableTools(table){
 const body=table.tBodies[0],head=table.tHead;
 if(!body||body.rows.length<2||!head||table.closest('form,.print-document')||table.querySelector('tbody input,tbody select,tbody textarea,th[colspan],td[rowspan],td[colspan]'))return;
 const rows=[...body.rows];
 const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
 [...head.rows[0].cells].forEach((cell,i)=>{
  if(cell.children.length||!cell.textContent.trim())return;
  const control=document.createElement('button');control.type='button';control.className='sort-field';
  control.textContent=cell.textContent;control.title='Sort by '+control.textContent;cell.replaceChildren(control);
  control.onclick=()=>{
   const up=cell.getAttribute('aria-sort')!=='ascending';
   all('th',head).forEach(h=>h.removeAttribute('aria-sort'));cell.setAttribute('aria-sort',up?'ascending':'descending');
   const val=r=>r.cells[i]?.textContent.trim()||'';
   const compare=(a,b)=>{
    const x=a.replace(/,/g,''),y=b.replace(/,/g,'');
    if(/^-?\d+(\.\d+)?$/.test(x)&&/^-?\d+(\.\d+)?$/.test(y))return +x-+y;
    return collator.compare(a,b);
   };
   body.append(...rows.slice().sort((a,b)=>compare(val(a),val(b))*(up?1:-1)));
  };
 });
 if(rows.length<6||table.classList.contains('record-table'))return;
 const input=document.createElement('input');input.type='search';input.className='row-filter';input.placeholder='Filter displayed rows';input.setAttribute('aria-label',input.placeholder);
 input.oninput=()=>{for(const r of rows)r.hidden=!r.textContent.toLowerCase().includes(input.value.trim().toLowerCase())};
 table.closest('.table-wrap').before(input);
}
function suggestions(){
 return '<div class="suggestions">'+['What needs attention?','Find missing evidence','Compare suppliers'].map(q=>`<button type="button" data-prompt="${q}">${q}</button>`).join('')+'</div>';
}
function overview(file,ui,state,rows,date,attention,ai,guided,brief,changes){
 const {esc,recordLink,button,badge}=ui,example=state.mode==='example',ctx=!example&&context(),health=ctx?.health;
 const records=file.records,important=rows.filter(r=>r.urgent),finance=rows.filter(r=>r.group==='Finance');
 const tasks=Object.values(file.actions||{}).filter(t=>t?.assignee&&t.status!=='Done');
 const drafts=ClareonDocuments.current(file).filter(d=>d.status==='Draft');
 const pending=file.automation?.inbox?.filter(r=>r.status==='Open')||[];
 const upcoming=RelayCommitments.build(file,date).filter(x=>!['Fulfilled','Cancelled','Superseded'].includes(x.status)).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
 const recent=file.events.slice(-30).reverse().filter(e=>e.record&&records.some(r=>r.id===e.id)).slice(0,4);
 const title=new Date(date+'T12:00:00').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
 const link=(to,label,meta,kind)=>`<a href="#${to}" class="quick">${ico(kind)}<span><strong>${esc(label)}</strong><small>${esc(meta)}</small></span>${ico('chevron')}</a>`;
 const stats=(to,label,n,kind,desc)=>`<a class="indicator" href="#${to}"><span>${ico(kind)}${label}</span><b>${n.toLocaleString()}</b><small>${desc}</small></a>`;
 const list=(name,body)=>`<section class="panel side-card"><h2>${name}</h2>${body}</section>`;
 const invalid=state.error?.startsWith('Local records are unavailable');
 const summary=records.length&&!invalid?`<div class="indicators">${stats('impact','Open decisions',rows.length,'check',important.length+' high priority') }${stats('verification','Finance reviews',finance.length,'finance','Check invoice evidence')}${stats('actions','Assigned tasks',tasks.length,'work',tasks.filter(t=>t.due&&t.due<date).length+' past due')}${stats('documents','Draft documents',drafts.length,'file','Awaiting review')}</div>`:'';
 const start=`<section class="panel launch"><div class="panel-heading"><h2>Start with your records</h2></div>
 ${link('intake','Import an order or invoice','Choose a document or paste a message','upload')}
 ${link('records','Set up your business records','Add contacts and review company rules','records')}
 ${link('documents','Prepare a document','Configure seller details and numbering','invoice')}</section>`;
 const flow=`<section class="panel side-card"><h2>Today</h2><p>${records.length?esc(important.length?important.length+' priority review'+(important.length===1?'':'s')+' across '+rows.length+' decisions.':'No priority reviews flagged.'):'Your first import will start the daily briefing.'}</p>${brief}${changes}</section>`;
 const deadlines=upcoming.slice(0,3).map(x=>link('commitments',x.summary,[x.due,x.status].filter(Boolean).join(' · '),'today')).join('');
 const financial=finance.filter(r=>r.exposure&&Number.isSafeInteger(r.exposure.cents)&&r.exposure.currency).slice(0,3);
 const amounts=financial.length?list('Amounts to check',financial.map(r=>link('impact',RelayImpact.money(r.exposure.cents,r.exposure.currency),r.title,'alert')).join('')+'<small>Findings may overlap. Review each source.</small>'):'';
 const history=recent.map(e=>`<div class="event">${ico('history')}<div>${recordLink(e.id,e.record.label||e.record.type)}<small>${esc(e.record.type)} · ${esc(new Date(e.at).toLocaleDateString('en-GB'))}</small></div></div>`).join('');
 const source=`<div class="source-status"><span>${ico('inbox')} Import queue</span><a href="#intake">${pending.length?pending.length+' pending':'View inbox'}</a></div>
 <div class="source-status"><span>${ico('auto')} Background</span><a href="#automation">${health?(health.paused?'Paused':health.watch?'Folder enabled':'Deadlines only'):'Manage'}</a></div>
 ${health?`<div class="source-status"><span>${ico('orders')} Gmail</span>${esc(health.gmail)}</div><p>At last company refresh · ${health.waiting} waiting · ${health.failed} failed</p>`:''}`;
 const controls=example?badge('Example workspace','blue')+button('Reset demonstration','reset-example')+button('Return to working records','mode'):button('Try a linked example','mode');
 alertRows=rows.slice(0,8).map(r=>link(({Finance:'verification',Team:'my-work',Intake:'intake'})[r.group]||'impact',r.title,r.status,'alert'));
 if(!alertRows.length)alertRows=['<p>'+(invalid?'Workspace unavailable.':'No open decisions in the current view.')+'</p>'];
 $('#alerts-open').classList.toggle('has-alerts',Boolean(important.length));
 return `<div class="overview-shell"><div class="overview-header"><div><h1>Operations overview</h1><p>${esc(title)} <span>·</span> ${esc(example?'Example workspace':ctx?.name||'Personal workspace')}</p></div>
 <div class="page-actions">${button('Run offline demo','show-start')}<a class="button button-dark" href="#intake">${ico('add')} Import business data</a></div></div>
 <section class="ask-strip"><form id="ask-start"><label for="ask-input">Ask Clarion</label><input id="ask-input" name="ask" maxlength="500" placeholder="Ask about a supplier, invoice or order…" autocomplete="off"><button aria-label="Open question in assistant">${ico('arrow')}</button></form>${suggestions()}</section>
 ${summary}<div class="overview-grid"><div class="primary-stack">${!records.length&&!invalid?start:''}${attention}
 <div class="workspace-extras">${!example?ai:''}${guided}</div>
 ${records.length?list('Recent activity',history||'<p>Saved record changes will appear here.</p>'):''}
 </div><div class="secondary-stack">${!invalid?flow:''}${amounts}
 ${ctx?list('Pending approvals','<button class="text-button" data-team="home">Review in Company · '+ctx.approvals+' at last refresh</button>'):''}
 ${records.length?list('Commitments',deadlines||'<p>No open commitments recorded.</p>'):''}
 ${list('Information sources',source)}
 ${list(example?'Demonstration':'Explore Clarion','<div class="sample-actions">'+controls+'</div><p>Examples stay separate from your records.</p>')}</div></div></div>`;
}
function assistant(file,ui,state,ai,guided){
 const protectedAI=state.mode==='work'&&ai;
 const status=protectedAI?(context()?.health?.localAI&&context().health.installed?'Qwen3.5-4B enabled on demand':'Local inference off or unavailable'):'Local business rules only';
 const form=protectedAI?ai.replace('<details ','<details open ').replace('<summary>Clarion AI Assistant</summary>','<summary>Question and supporting evidence</summary>'):`<form id="rules-ask" class="business-form edit-form"><label>Business question<textarea name="question" maxlength="500" required rows="3"></textarea></label><label>Supporting record<select name="selection"><option value="">Choose if needed</option>${file.records.map(r=>ui.option(r.id,r.label,false)).join('')}</select></label><button class="button button-dark">Suggest an operation</button><div role="status"></div></form>`;
 return ui.headline('AI Assistant','Check the evidence and confirm what to run.')+`<div class="overview-grid"><section class="panel assistant-page"><h2>Ask Clarion</h2>${suggestions()}${form}${guided}${!globalThis.ClareonCompany&&state.mode==='work'?'<details class="activity-log"><summary>AI Transparency Centre · Personal activity</summary><p>Last seven days · up to 100 decisions on this browser. No question or record text.</p>'+ClareonCoordination.personal().map(r=>'<p>'+ui.esc([new Date(r.at).toLocaleString(),r.task,r.route,r.status,r.ms+' ms'].join(' · '))+'</p>').join('')+'<button type="button" class="button button-small" data-clear-activity>Clear personal activity</button></details>':''}</section><section class="panel side-card"><h2>Processing</h2><p>${status}</p><p>Clear requests use local rules. Live cloud is unavailable. Provider simulations run on this device.</p>
 ${protectedAI?'<button data-team="home" class="text-button">Manage AI and privacy</button>':(state.mode==='work'?'<a class="business-link" href="/?company">Sign in for protected AI</a>':'<p>Switch back to your protected workspace to use Qwen.</p>')}<hr><a href="#intake" class="business-link">Inspect a document →</a></section></div>`;
}
function askLocal(form){
 const output=form.querySelector('[role=status]'),{question,selection}=Object.fromEntries(new FormData(form));
 const ai=ClareonAiWorkspace,allowed=['find','decisions','missing','commitments','compare','investigate','verify','trace','policies','revisions'];
 const plan=ai.planRoute(question,ai.choices(null,allowed,selection),selection);
 output.replaceChildren();output.textContent=plan.reason+'. ';
 if(!plan.direct)return;
 const {op,args}=plan.direct;
 const routes={decisions:'impact',missing:'impact',commitments:'commitments',compare:'planning',investigate:'impact',verify:'verification',trace:'transactions',policies:'records',revisions:'transactions'};
 if(op==='find'){
  const hits=RelayBusiness.findRecords(args.query).slice(0,10);
  if(!hits.length)output.textContent+='No matching records.';
  for(const hit of hits){
   const b=document.createElement('button');b.type='button';b.className='quick';b.textContent=hit.title+' · '+hit.details;
   b.onclick=()=>RelayBusiness.click({dataset:{business:'search-result',finderKind:hit.kind||'record',finderRecord:hit.id}});output.append(b);
  }
 }else{
  const next=document.createElement('a');next.href='#'+routes[op];next.className='business-link';next.textContent=plan.options[op].use+' →';
  if(selection&&['verify','trace','revisions'].includes(op))next.onclick=e=>{e.preventDefault();RelayBusiness.click({dataset:{business:op==='verify'?'open-verification':'trace',recordId:selection}})};
  output.append(next);
 }
}
document.addEventListener('click',e=>{
 if(e.target.closest('[data-clear-activity]')&&!globalThis.ClareonCompany){
  localStorage.removeItem('clarion.activity.v1');e.target.closest('details').replaceChildren('Personal activity cleared.');
 }
});
document.addEventListener('submit',e=>{
 if(e.target.id==='ask-start'){e.preventDefault();question=e.target.elements.ask.value;location.hash='assistant';}
 if(e.target.id==='rules-ask'){
   e.preventDefault();const t=performance.now();askLocal(e.target);
   ClareonCoordination.telemetry('Assistant','Business rules',e.target.querySelector('.business-link,.quick')?'Suggested':'Needs review',t);
 }
});
document.addEventListener('click',e=>{
 const q=e.target.closest('[data-prompt]');if(!q)return;
 const field=$('#ask-input')||$('#main [name=question]');
 if(field){field.value=q.dataset.prompt;field.focus();field.dispatchEvent(new Event('input',{bubbles:true}));}
});
function compare(file,order,graph,ui){
 const {esc,recordLink,badge}=ui,core=RelayImpact;
 const linked=new Set(graph.links.filter(l=>l.confidence==='Matched'&&(l.a===order.id||l.b===order.id)).flatMap(l=>[l.a,l.b]));
 const quotes=file.records.filter(r=>r.type==='quote'&&linked.has(r.id));
 if(!quotes.length)return '';
 const baseline=graph.specsBySku.get(core.ref(order.fields.sku));
 const day=RelayActions.today();
 const rows=quotes.map(q=>{
  const f=q.fields,held=core.supplierHold(file,f.supplier);
  const report=RelaySourcing.solve(order,[q],baseline,{start:day}),offer=report.offers[0];
  const blocked=held?['Supplier on hold']:offer?.blocked||report.problems;
  const partial=offer&&offer.available<report.quantity;
  const status=blocked.length?'Restricted':partial?'Partial supply':'Covers quantity';
  const details=[...blocked,...(offer?.caveats||[]),...(offer?.matched.length?['Matches '+offer.matched.join(', ')]:[])];
  const unit=offer?.unit!=null&&offer.currency?new Intl.NumberFormat('en-IN',{style:'currency',currency:offer.currency,minimumFractionDigits:2}).format(offer.unit/100):[f.currency,f.unitPrice].filter(Boolean).join(' ');
  return `<tr><td><strong>${esc(f.supplier||'Unspecified')}</strong><br>${recordLink(q.id,q.label)}</td><td>${esc(unit||'Unconfirmed')}</td><td>${esc(f.available||'Unknown')}<br><small>Min. ${esc(f.minQuantity||'1')}</small></td><td>${esc(offer?.eta||'Unconfirmed')}</td><td>${badge(status,blocked.length?'amber':partial?'blue':'green')}<small>${esc(details.join(' · '))}</small></td></tr>`;
 }).join('');
 return `<section class="panel business-panel quote-board"><div class="panel-heading"><h2>Quote coverage</h2>${baseline?recordLink(baseline.id,'Product specification'):'Specification unconfirmed'}</div><div class="business-body"><p>${esc(order.fields.quantity||'Unconfirmed')} units · Due ${esc(order.fields.due||'date unavailable')} · Placement ${day}</p><div class="table-wrap"><table><thead><tr><th>Supplier</th><th>Unit price</th><th>Available</th><th>Arrival</th><th>Coverage and checks</th></tr></thead><tbody>${rows}</tbody></table></div>${ClarionInvestigation.scenarios(file,order,quotes,baseline,day,ui)}</div></section>`;
}
function differences(report,graph,{esc,recordLink}){
 const checks=report.orders.flatMap(o=>(graph.receivingByOrder.get(o.id)||[]).filter(r=>r.invoiceIds.includes(report.invoice.id)&&r.unmatched!==null&&Number.isSafeInteger(r.accepted)&&Number.isSafeInteger(r.billed)).map(r=>({o,r})));
 if(!checks.length)return '';
 return `<div class="reconcile">${checks.map(({o,r})=>`<div class="reconcile-line"><div>${recordLink(o.id,o.label)}<small>Supplier totals on order line</small></div><div>Accepted<strong>${r.accepted.toLocaleString()}</strong></div><div>Billed<strong>${r.billed.toLocaleString()}</strong></div><div class="${r.billed>r.accepted?'variance':''}">${r.billed>r.accepted?'Excess billed':r.billed===r.accepted?'Difference':'Unbilled units'}<strong>${Math.abs(r.billed-r.accepted).toLocaleString()}</strong></div></div>`).join('')}</div>`;
}
globalThis.ClareonSurface={compare,differences,navigation,enhance,overview,assistant,clear(){question='';selection='';alertRows=[];$('#alerts-open')?.classList.remove('has-alerts')}};
})();
