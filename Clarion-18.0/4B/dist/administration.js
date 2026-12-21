(()=>{
 'use strict';
 const topics=[
 ['Financial Intelligence','Check invoice and payment links, compare bank references and inspect exposure by currency. Record a review with evidence. Findings never authorise payments. The owner can pause screening and open the synthetic laboratory.'],
 ['Getting started','Open Company sign-in from the tray. A personal workspace is separate and has no employee access controls. Create an owner or sign in. Use Open company records to start.'],
 ['Company registration','One protected company is stored under this Windows account. Add a business name at setup or finish Company profile after signing in. No tax ID or customer list is required. Sign out on shared computers.'],
 ['Employee management','In Employee access create a unique ID and initial passphrase. The employee changes it under Account before signing reviews. Use Employee directory for access details, reassignment and departure. Disable immediately to remove access.'],
 ['Account recovery','Use Account security to generate a single-use code before you need it. Keep it separately. At sign-in expand Recover access. A password change or account deactivation cancels the old code. Never share a recovery code with support.'],
 ['Importing business documents','In Universal import, select a PDF, photo, spreadsheet or text, or paste an order. Compare extracted values with the source. Review missing fields and select the records to save.'],
 ['Universal Inbox','Open Universal import for staged messages and file batches. Check duplicates, attachments and proposed links. Reviewing an incoming source does not book an invoice.'],
 ['Gmail integration','Separate optional connector. A registered desktop client and authorised mailbox are needed. Check the tray for connection, pause and refresh errors. No mailbox is connected by this setup. Use permitted local email exports instead.'],
 ['WhatsApp integration','Import an authorised chat export or supported Business package in Universal import. Check sender and media permissions. The signed test fixture does not connect to a live Business channel.'],
 ['Invoice generation','Open Documents. Confirm seller, series and remaining billable units. Draft the invoice, check tax and request review. A separate Manager signs protected changes before the originating owner confirms.'],
 ['Invoice verification','In Verification compare billed quantity, price, currency, receipts and previous movements. Open the cited sources. Resolve stale evidence and obtain the required review. A discrepancy is a question for review.'],
 ['Supplier comparison','Select the order and compare quotes for correct product, capacity, minimum quantity, cost and lead time. Confirm exclusions, currency and fees before choosing a supplier.'],
 ['Transaction timelines','Open Transactions and select a record. Follow its order, quotation, invoice and receipt links. Check any possible matches manually. A revised record can invalidate earlier decisions.'],
 ['Financial safeguards','Cash requires an independent Accounting or Manager review. Confirm the current amount, currency, supporting invoice and reference. Never substitute a typed name for a required signed-in reviewer.'],
 ['Business policies','Open Records and expand Company operating rules. Preview against existing evidence. Set limits and named reviewers. Submit for approval, then confirm a signed proposal in Company.'],
 ['Local AI','Enable only for authorised files. Qwen3.5-4B runs on demand on the CPU. Original sources control the decision. If unavailable, use guided commands and labelled fields.'],
 ['Hybrid AI','External processing is locked. The two offline adapters demonstrate different review suggestions. No provider credentials, live usage or commercial billing are configured.'],
 ['Privacy Gateway','Strict Local blocks even rehearsals. Inspect the restricted request, exact provider, expiry and excluded fields before approving a rehearsal. Emergency stop cancels outstanding requests.'],
 ['AI Transparency Centre','Open the assistant in Overview. Expand AI Transparency Centre and load activity. Check facts separately from suggestions. Protected history follows the owner retention window.'],
 ['Background automation','While the tray runs, folder monitoring can collect eligible incoming files. Queue extraction needs additional consent. Pause in Company or from the tray. Review interrupted jobs before retrying.'],
 ['Backup and recovery','Download an encrypted company backup with a separate long passphrase. Keep both safely apart and test a preview in an empty destination. A separate Manager must review restoration. Back up original source files separately.'],
 ['Software updates','Remote checks are disabled. Only trust an independently verified publisher fingerprint. Check and stage a local signed package. Quit the tray before using the separate update utility. Preserve the prior release and encrypted backups.'],
 ['Frequently asked questions','Why is a change held? Keep the owner session open. An independent Manager uses a separate session with a changed passphrase to sign. Refresh Company and confirm before expiry. Why are records missing? Check the Windows account, workspace, employee role and filters.'],
 ['Troubleshooting','If a file is missing, check source access, desktop pause and failed jobs. For a model error, verify the model under Health. For a storage error stop editing, preserve the company folder and use recovery guidance. Prepare a reviewed support report without company data.']
 ];
 const htmlEscape=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
 const esc=htmlEscape;
 const hidden=(key,v)=>`<input type="hidden" name="${key}" value="${esc(v)}">`;
 const text=(key,label,v='',max=100,extra='')=>`<label>${label}<input name="${key}" maxlength="${max}" value="${esc(v)}" ${extra}></label>`;
 const select=(key,label,list,choice)=>`<label>${label}<select name="${key}">${list.map(x=>`<option ${x===choice?'selected':''}>${esc(x)}</option>`).join('')}</select></label>`;
 const btn=(label,cmd,ref='')=>`<button type="button" class="button button-small button-outline" data-admin="${cmd}" data-value="${esc(ref)}">${label}</button>`;
 const help=()=>`<label>Search Help Centre<input type="search" data-search="topic" placeholder="Try invoice, import or recovery"></label><div data-results="topic">${topics.map(([title,body])=>`<details data-index="topic"><summary>${title}</summary><p>${body}</p></details>`).join('')}</div><p data-empty="topic" hidden>No matching topic.</p>`;
 const current='<label>Confirm your passphrase<input type="password" required name="current" maxlength="256" autocomplete="current-password"></label>';
 const stamp=t=>{let x=2166136261;for(const c of t)x=Math.imul(x^c.charCodeAt(0),16777619);return (x>>>0).toString(16).padStart(8,'0');};
 const when=t=>t?new Date(t).toLocaleString():'None';
 const signals=(s,seat,d,issues)=>{
   const rows=[];
   const add=(key,label,count,severity,version)=>{if(count)rows.push({key,label,count,severity,stamp:stamp(JSON.stringify([key,count,version]))});};
   const rev=s.workspace;
   add('approval','Approvals to review',s.cash+Number(s.pending),0,rev);
   add('financial','Financial findings to check',Math.max(issues.filter(i=>i.exposure).length,s.watch&&!s.watch.paused&&s.workspace===s.watch.revision?s.watch.count:0),0,rev);
   add('evidence','Evidence gaps',issues.filter(i=>/missing|unmatched|incomplete|receipt/i.test(i.title)).length,2,rev);
   add('task','Pending tasks',s.tasks?.length||new Set(seat?.assigned?.filter(t=>!['Done','Completed'].includes(t.status)).map(t=>t.slot)).size,2,rev);
   const failed=d?.jobs?.filter(j=>j.status==='Failed')||[],stopped=d?.jobs?.filter(j=>['Failed','Interrupted'].includes(j.ai))||[];
   add('import','Failed imports',failed.length,1,failed.map(j=>j.id));
   add('queue','Background jobs needing review',stopped.length+Number(Boolean(d?.error)),1,stopped.map(j=>j.id));
   add('integration','Source connection needs attention',Number(Boolean(s.diagnostics?.integrationError)),1,s.diagnostics?.gmail);
   add('backup','Check backup coverage',Number(Boolean(rev&&s.diagnostics&&s.diagnostics.backup!=='Exported at current record revision')),1,rev);
   add('update','Local release · '+s.updates?.status,Number(['Available','Staged','Installing','Rolling back','Failed and restored'].includes(s.updates?.status)),1,s.updates?.version);
   const security=s.audit?.filter(a=>/Failed sign-in|Recovery denied|Account recovered|trust changed|Revoked sessions|Update rejected|Emergency stop|disable \/|Departure/.test(a))||[];
   add('security','Recent security events',security.length,0,security[0]);
   return rows.filter(r=>r.severity<=({All:2,Important:1,Essential:0})[s.alerts]&&s.dismissed[r.key]!==r.stamp);
 };
 function render(s,auth,seat,desktop,issues,{card,submit}){
   const owner=auth.role==='Owner',self=hidden('name',auth.name),rev=hidden('revision',s.revision);
   const profile=s.profile,diag=s.diagnostics;
   const msg=({Hindi:'कंपनी की जानकारी जाँचें। रिकॉर्ड सहेजने से पहले स्रोत देखें।',Gujarati:'કંપનીની વિગતો તપાસો. રેકોર્ડ સાચવતાં પહેલાં મૂળ દસ્તાવેજ જુઓ.'})[s.language]||'Check company details and compare imported values with the original before saving.';
   let body=`<section class="admin-intro"><p>Company settings · Hybrid ${esc(s.version)}</p><h1>${esc(s.company||'Your protected workspace')}</h1><p>${esc(msg)}</p><nav aria-label="Settings categories" data-admin-nav></nav></section>`;
   if(owner&&profile.Guided){
     const tasks=[['Owner account',true,'Account'],['Company profile',!!s.company,'Company profile'],['Recovery code',Date.parse(s.recovery)>Date.now(),'Account security'],['Review policies',s.signedPolicy,'Financial controls'],['First record',s.workspace>0,'Information sources']];
     const n=tasks.filter(r=>r[1]).length;
     body+=card('Getting started',`<progress max="5" value="${n}"></progress><p>${n} of 5 setup milestones · Complete at your own pace. Saved steps resume after sign-in.</p>
       <div class="page-actions">${tasks.map(([label,done,target])=>btn((done?'✓ ':'')+label,'jump',target)).join('')}${btn('Invite staff locally','jump','Employee access')}${btn('Guide to setup','topic','Getting started')}</div><p>Staff and sources are optional. For a demonstration open Overview → Try a linked example. Example records stay separate. Turn off guidance in Company profile at any time.</p>`);
   }
   const notices=signals(s,seat,desktop,issues);
   body+=card('Notifications',`<div class="admin-alerts">${notices.map(a=>`<div class="team-row"><span>${esc(a.label)} · ${a.count}</span>${btn('Dismiss','dismiss',a.key+'|'+a.stamp)}</div>`).join('')||'<p>No new alerts in this view.</p>'}</div><details><summary>Notification preferences</summary><p>Local only. Essential keeps review and security alerts. Dismissals apply to the current alert state. The underlying task stays open.</p>${submit('admin-alerts','Save notifications',select('level','Show alerts',['All','Important','Essential'],s.alerts))}${btn('Show dismissed alerts','restore-alerts')}</details>`);
   if(owner){
     const form=text('company','Company name',profile.Company,100,'required minlength="2"')+text('industry','Industry (optional)',profile.Industry,80)+select('type','Business type',['Unspecified','Sole proprietor','Partnership','Company','Cooperative','Other'],profile.Type)+select('currency','Default for a new sales threshold',['INR','USD','EUR','GBP'],profile.Currency)+select('language','Setup guidance language',['English','Hindi','Gujarati'],profile.Language)+select('performance','Inference performance',['Balanced','Low CPU'],profile.Performance)+text('support','Support destination (optional)',profile.Support,160,'type="email"')+`<label>Show setup progress<select name="guided"><option value="yes">Yes</option><option value="no" ${profile.Guided?'':'selected'}>No</option></select></label>`;
     body+=card('Company profile',`<p>Preferences apply to new work only. No currency conversion or changes to issued documents. Saving withdraws pending reviews. Low CPU limits new model jobs to two threads. Menus remain in English.</p>${submit('admin-profile','Save company settings',rev+form)}${btn('Discard unsaved changes','reset-profile')}<details><summary>Previous profile settings</summary>${s.changes.map(r=>`<p>${esc([when(r.at),r.actor,r.company,r.type,r.currency,r.language,r.performance].join(' · '))}</p>`).join('')||'No changes yet.'}</details>`);
     body+=card('Financial controls',`<p>Operating policy · ${s.signedPolicy?'Saved':'Review recommended'} · Invoice threshold · ${s.finance?'Saved':'No active rule'}.</p><p>Review limits in Records and invoice approvals in Verification. Manager signatures and independent cash checks still apply.</p><div class="page-actions">${btn('Company operating rules','route','records')}${btn('Invoice approval settings','route','verification')}${btn('Seller and numbering','route','documents')}${btn('How approval works','topic','Financial safeguards')}</div>`);
     body+=card('Information sources',`<p>Incoming · ${desktop.active?'Enabled':'Off'} · Gmail · ${esc(diag.gmail)} · WhatsApp · Local imports and signed fixtures only</p><p>Configure an authorised Gmail connection from the tray. Review sender permissions in Universal import. No live channel is enabled by registration.</p><div class="page-actions">${btn('Universal import and Inbox','route','intake')}${btn('Background controls','jump','Background review')}${btn('Gmail help','topic','Gmail integration')}${btn('WhatsApp help','topic','WhatsApp integration')}</div>`);
     if(s.watch)body+=card('Financial Intelligence',`<p>Payment Watch · ${s.watch.paused?'Paused':desktop.paused||desktop.desktopPaused?'Global pause':s.watch.revision!==s.workspace?'Awaiting scan':'Screened revision '+s.watch.revision} · Last scan ${esc(when(s.watch.at))}</p>
      <p>${s.watch.count} previous screening signals · ${s.watch.buckets} refreshed invoice groups · ${s.watch.ms} ms. Open the workspace for current evidence. No payment is executed.</p>
      ${btn('Open Financial Intelligence','route','financial')}
      <details><summary>Model laboratory and monitoring controls</summary>
      <p>${s.watch.preview?'Synthetic scoring enabled for linked examples':'Rules only'}. Experimental models cannot score company records. Record your validation before enabling the demonstration. Rollback removes the example overlay.</p>
      ${globalThis.ClarionFinance?.lab()||''}
      ${submit('admin-watch','Confirm change',rev+select('mode','Monitoring or model action',[s.watch.paused?'Resume':'Pause',s.watch.preview?'Rollback to rules':'Enable sample scoring'],s.watch.paused?'Resume':'Pause')+text('reason','Review evidence or validation reference','',200,'required minlength="8"')+'<label>Current passphrase<input type="password" name="current" required autocomplete="current-password"></label>')}
      ${s.watch.history.map(h=>'<p>'+esc([h.at,h.by,h.mode,h.version,h.reason].join(' · '))+'</p>').join('')}</details>`);
     body+=card('Health and diagnostics',`<p>Loopback server responding · Local model and worker ${diag.installed?'present':'unavailable'} · External AI locked</p><p>${diag.waiting} waiting · ${diag.failed} failed · ${diag.memoryMiB} MiB launcher memory · ${diag.processorCount} logical processors</p><p>${diag.scanError?'Scan error. Review Background review.':'No current scan error.'} Last verified backup export · ${esc(when(s.lastBackup))}</p>${btn('Check model and prepare diagnostics','diagnostics')} ${btn('AI Transparency Centre','route','history')}<div data-diagnostics aria-live="polite"></div>`);
     body+=card('Storage and retention',`<p class="team-path">${esc(s.storage)}</p><p>Company store and fallback · ${diag.companyMiB} MiB. Drive free · ${diag.freeMiB} MiB. ${esc(diag.backup)}. Check downloads separately.</p><p>To move the company, verify a backup, quit the tray and run Clarion-Hybrid.exe --choose-company-folder. Keep external files and protected backups separately. Export reviewed records through the owner workspace.</p><p>Expiry maintenance applies existing retention rules only. It can invalidate older evidence references. Original incoming files stay on disk.</p>${btn('Review AI retention','jump','Privacy Gateway')} ${btn('Backup and recovery','backup')} ${btn('Clean expired evidence','cleanup')} ${btn('Records and exports','route','records')}`);
     const u=s.updates;
     body+=card('Software updates',`<p>Installed ${esc(s.version)} · Local status · ${esc(u.status)} ${esc(u.kind||'')} ${esc(u.version||'')} · Model package ${esc(u.model||'unavailable')}</p><p>Remote checks disabled. ${profile.SigningPin?'Publisher pinned.':'No trusted publisher.'} Obtain a fingerprint through an independently verified channel. Never use a key supplied solely with a package.</p><details><summary>Trusted publisher</summary>${submit('admin-signing','Confirm trust settings',rev+text('pin','SHA-256 of public key blob · clear to revoke',profile.SigningPin,64)+current)}</details>
       <p>Place the authorised package.zip in this folder after configuring trust.</p><p class="team-path">${esc(u.folder)}</p>${btn('Check local package','check')} ${u.status==='Available'?btn('Stage verified package','stage'):''}
       <p>After staging, save a separate backup and quit the tray. Run Clarion-Update.exe install VERSION in the portable folder. Replace VERSION with the exact four-part target. Use recover after interruption or rollback for the latest installed package. Application and model packages are separate.</p><details><summary>Update history</summary>${(u.history||[]).map(x=>'<p>'+esc(x)+'</p>').join('')||'No local updates.'}</details>`);
   }
   body+=card('Account security',`<p>${esc(auth.name)} · ${esc(auth.role)} · ${s.sessions} live session(s). Sessions expire after 15 minutes idle or eight hours. Recovery code expiry · ${esc(when(s.recovery))}</p><p>Access · ${esc(s.permissions.join(', ')||'Account administration only')}</p>
     ${submit('admin-person','Save display name',rev+self+text('display','Display name (optional)',s.display,80))}
     ${btn('Sign out other sessions','sessions',auth.name)} ${btn('Cancel recovery code','cancel-recovery',auth.name)}
     <details><summary>Create or replace recovery code</summary><p>Store it away from this device. The single-use code expires in one year. Generating another invalidates it. Change an initial employee passphrase first.</p>${submit('admin-recovery','Generate recovery code',self+current)}</details>`);
   if(s.people){
     const active=s.people.filter(p=>!p.disabled&&!['Owner','Reviewer','Administrator'].includes(p.role)).map(p=>p.name);
     const people=s.people.map(p=>{
       const allowed=p.name!==auth.name&&p.role!=='Owner'&&(owner||!['Administrator','Manager','Accounting'].includes(p.role));
       const name=hidden('name',p.name);
       const assigned=s.tasks?.filter(t=>t.assignee.toLowerCase()===p.name)||[];
       const transfer=(t)=>submit(t?'admin-reassign':'admin-depart',t?'Reassign pending task':'Confirm departure',name+hidden('slot',t?t.slot:-1)+hidden('revision',s.workspace)+select('to','Transfer to',['',...active.filter(v=>v!==p.name)],'')+text('reason','Handover reason','',240,'required minlength="3"'));
       return `<details data-index="person"><summary>${esc(p.display||p.name)} · ${esc(p.name)} · ${p.role} · ${p.disabled?'Disabled':p.locked?'Locked':'Active'} · ${p.active} sessions</summary><p>${esc(p.permissions.join(', ')||'Staff account controls only')} · Recovery ${p.recovery?'enrolled':'not set'}</p>
       ${allowed?submit('admin-person','Save employee information',rev+name+text('display','Employee display name',p.display,80))+btn('Revoke employee sessions','sessions',p.name)+btn('Remove recovery code','cancel-recovery',p.name)+(p.locked?submit('admin-unlock','Unlock sign-in',name+current):'')+
         (owner&& !p.disabled&&!['Administrator','Manager','Accounting'].includes(p.role)?`<details><summary>Assist with password recovery</summary><p>Invalidates this employee’s current passphrase and sessions. Hand over the code securely within 15 minutes.</p>${submit('admin-recovery','Issue employee reset code',name+current)}</details>`:'')+
         (owner?`<p>${assigned.length} open assignments. Transfer requires current evidence and a permitted recipient. To stop access immediately, use Disable in Employee access.</p>${assigned.map(t=>'<p>'+esc(t.title||'Task '+(t.slot+1))+'</p>'+transfer(t)).join('')}<details><summary>Departure and handover</summary><p>Transfer all pending assignments and disable access. Previous records and decisions stay in history.</p>${transfer(null)}</details>`:''):''}
         <details><summary>Recent employee activity</summary>${s.audit.filter(x=>x.split(' / ').includes(p.name)).slice(0,12).map(x=>'<p>'+esc(x)+'</p>').join('')||'No recent events.'}</details></details>`;
     }).join('');
     body+=card('Employee directory',`<label>Find an employee<input type="search" data-search="person"></label><div data-results="person">${people}</div><p data-empty="person" hidden>No matching staff.</p>${owner?btn('Assign work in Actions','route','actions'):''}`);
   }
   body+=card('Help Centre',help());
   body+=card('Help and support',`<p>${s.support?'Configured contact · '+esc(s.support):'No support destination configured.'} Prepare a file for your own review. Nothing is sent.</p>
     ${submit('support-preview','Preview support request',select('kind','Request type',['Contact Us','Report a Bug','Request a Feature','General Feedback'],'Contact Us')+text('subject','Subject','',120,'required')+'<label>Describe the issue without names, passwords, documents or financial details<textarea name="details" required maxlength="1600"></textarea></label>')}
     <div data-support aria-live="polite"></div>`);
   body+=card('About Clarion',`<p>Clarion · From Documents to Decisions</p><p>Hybrid ${esc(s.version)} · Windows launcher, local browser workspace and protected company storage. Offline remains a future standalone product. External processing is disabled.</p><p>Qwen3.5-4B Q4_K_M · Apache-2.0. llama.cpp b13171 · MIT. Tesseract.js, Tesseract core and PDF.js · Apache-2.0. See AI-DEPENDENCIES.json, runtime notices and the vendor licence files in the source archive.</p><p>${esc(s.support||'Support destination not configured.')}</p>`);
   return body;
 }
 function download(text,name){
   const a=document.createElement('a');
   a.download=name;a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 function reviewed(panel,output,value,filename){
   const report=document.createElement('pre');report.className='team-path';report.textContent=value;
   const label=document.createElement('label'),ok=document.createElement('input');ok.type='checkbox';
   label.append(ok,' I reviewed this text for sensitive information.');
   const save=document.createElement('button');save.textContent='Save reviewed file';save.type='button';save.className='button button-dark button-small';save.disabled=true;
   ok.onchange=()=>save.disabled=!ok.checked;
   save.onclick=()=>{if(ok.checked)download(value,filename);};
   output.replaceChildren(report,label,save);report.scrollIntoView({block:'nearest'});
 }
 function preview(panel,s,data){
   if(!data.subject.trim()||!data.details.trim()||/\b(password|passphrase|api[_ -]?key|authorization|bearer|secret|access[_ -]?token|recovery code)\b/i.test(data.subject+' '+data.details))throw Error('Remove sensitive terms or credentials and provide a short issue description.');
   const value=['Clarion Hybrid '+s.version,'Destination · '+(s.support||'Not configured'),data.kind,data.subject.trim(),data.details.trim()].join('\n');
   reviewed(panel,panel.querySelector('[data-support]'),value,'Clarion-support.txt');
 }
 function code(panel,r){
   const box=document.createElement('section');box.className='business-notice warn';
   const phrase=document.createElement('code');phrase.textContent=r.code;
   const close=document.createElement('button');close.textContent='Hide code';close.className='button button-small button-outline';
   close.onclick=()=>box.remove();
   box.append('Store this code separately. Shown only once. Expires '+when(r.until)+' ',phrase,' ',close);
   panel.querySelector('.admin-intro').after(box);box.scrollIntoView({block:'center'});
   setTimeout(()=>box.remove(),90000);
 }
 function mount(panel,s,{call,openWorkspace,home,warn}){
   const cards=[...panel.querySelectorAll(':scope > section.business-panel')];
   const get=title=>cards.find(c=>c.querySelector('.panel-heading h2')?.textContent===title);
   const go=target=>{if(target){target.tabIndex=-1;target.focus({preventScroll:true});target.scrollIntoView({block:'start'});}};
   const nav=panel.querySelector('[data-admin-nav]');
   for(const title of ['Getting started','Notifications','Protected workspace']){
     const card=get(title);if(card)nav.parentElement.after(card);
   }
   const names={'Protected workspace':'General','Company profile':'Company','Account security':'Sessions and recovery','Employee access':'Employees and permissions','Local AI for approved testing':'Artificial intelligence','Provider controls':'Hybrid AI provider','Privacy Gateway':'Privacy and disclosure','Protected local extraction queue':'Background AI','Background review':'Background automation','Health and diagnostics':'Performance and health','Portable company recovery':'Backup and recovery','Storage and retention':'Storage and data retention'};
   const label=document.createElement('label');label.textContent='Go to setting';
   const select=document.createElement('select');select.append(new Option('Choose a section',''));
   for(const [index,card] of cards.entries()){
     const title=card.querySelector('h2')?.textContent;
     if(title)select.append(new Option('Open · '+(names[title]||title),String(index)));
   }
   select.onchange=()=>{if(select.value!=='')go(cards[Number(select.value)]);select.value='';};
   label.append(select);nav.append(label);
   const index=document.createElement('nav'),stack=document.createElement('div');
   index.className='admin-index';index.setAttribute('aria-label','Company sections');
   stack.className='setting-stack';
   const topics=[
     ['Your workspace',['Protected workspace','Getting started','Review company records','Independent policy, document and exception review','Independent cash review','Notifications','Company profile','Account','Account security']],
     ['Team and policy',['Employee access','Employee directory','Financial controls','Recent access history','Review evidence']],
     ['Processing',['Financial Intelligence','Local AI for approved testing','Provider controls','Privacy Gateway','Protected local extraction queue','Information sources','Background review']],
     ['System',['Health and diagnostics','Storage and retention','Portable company recovery','Software updates','Help Centre','Help and support','About Clarion']]
   ];
   for(const [title,items] of topics){
     const group=document.createElement('details'),heading=document.createElement('summary');
     heading.textContent=title;group.append(heading);group.open=title==='Your workspace';
     for(const name of items){
       const target=get(name);if(!target)continue;
       const jump=document.createElement('button');jump.type='button';jump.textContent='Go to '+(names[name]||name);
       jump.setAttribute('aria-label',jump.textContent);jump.textContent=(names[name]||name);
       jump.onclick=()=>{index.querySelector('[aria-current]')?.removeAttribute('aria-current');jump.setAttribute('aria-current','location');go(target)};
       group.append(jump);
     }
     if(group.children.length>1)index.append(group);
   }
   const container=document.createElement('div');container.className='settings-layout';
   stack.append(...panel.querySelectorAll(':scope > section.business-panel'));
   container.append(index,stack);nav.parentElement.after(container);
   for(const [title,topic] of [['Employee access','Employee management'],['Financial controls','Financial safeguards'],['Privacy Gateway','Privacy Gateway'],['Background review','Background automation'],['Software updates','Software updates'],['Health and diagnostics','Troubleshooting']]){
     get(title)?.querySelector('.panel-heading')?.insertAdjacentHTML('beforeend',btn('Help with '+title.toLowerCase(),'topic',topic));
   }
   panel.onclick=async event=>{
     const button=event.target.closest('[data-admin]');if(!button)return;
     const op=button.dataset.admin,v=button.dataset.value;
     button.disabled=true;
     try{
       if(op==='jump')return go(get(v));
       if(op==='backup')return go(get('Portable company recovery')||get('Pending company recovery'));
       if(op==='reset-profile')return panel.querySelector('[data-team-form=admin-profile]').reset();
       if(op==='topic'){
         const search=panel.querySelector('[data-search=topic]');search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));
         const match=[...panel.querySelectorAll('[data-index=topic]')].find(d=>d.querySelector('summary').textContent===v);
         if(match){match.open=true;go(match);}return;
       }
       if(op==='route'){
         openWorkspace();location.hash=v==='history'?'overview':v;
         if(v==='history'){
           for(let i=0;i<40;i++){
             await new Promise(resolve=>setTimeout(resolve,80));
             const history=document.querySelector('[data-ai-history]');
             if(history){let el=history.parentElement;while(el){if(el.tagName==='DETAILS')el.open=true;el=el.parentElement;}go(history);history.click();break;}
           }
         }
         return;
       }
       if(op==='diagnostics'){
         const area=panel.querySelector('[data-diagnostics]');area.textContent='Checking the installed model…';
         const data=await call('admin-health');
         return reviewed(panel,area,JSON.stringify(data,null,2),'Clarion-diagnostics.txt');
       }
       if(op==='dismiss'){
         const [key,stamp]=v.split('|');await call('admin-dismiss',{key,stamp});
       }else if(op==='restore-alerts')await call('admin-restore-alerts');
       else if(['sessions','cancel-recovery'].includes(op))await call('admin-'+op,{name:v});
       else if(op==='check'||op==='stage')await call('admin-update',{mode:op});
       else if(op==='cleanup'){
         if(!confirm('Run expiry maintenance now? Unexpired records and original files are preserved.'))return;
         await call('admin-clean',{confirm:'expired'});
       }else return;
       await home('Company updated.');
     }catch(e){warn(e);}finally{button.disabled=false;}
   };
 }
 if(typeof document!=='undefined'){
  document.addEventListener('input',event=>{
   const kind=event.target.dataset.search;if(!['topic','person'].includes(kind))return;
   const query=event.target.value.trim().toLowerCase();let visible=0;
   for(const element of document.querySelectorAll('[data-index="'+kind+'"]')){
     const text=kind==='person'?element.querySelector('summary').textContent:element.textContent;
     element.hidden=!text.toLowerCase().includes(query);if(!element.hidden)visible++;
   }
   document.querySelector('[data-empty="'+kind+'"]').hidden=visible!==0;
  });
  document.addEventListener('click',event=>{
   if(event.target.closest('[data-admin=cancel-setup]')){
     document.querySelector('[data-team-form=setup]')?.reset();
     location.assign('/');
   }
  });
 }
 globalThis.ClareonAdministration={render,help,mount,preview,code};
})();