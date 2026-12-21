(() => {
  'use strict';
  if (location.search!=='?company') return;
  const shell=document.querySelector('.layout');
  const panel=document.createElement('div');
  panel.className='team-panel';
  document.body.append(panel);
  shell.hidden=true;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const button=(text,id,primary=false,ref='')=>`<button type="button" data-team="${id}" data-ref="${esc(ref)}" class="button button-small ${primary?'button-dark':'button-outline'}">${esc(text)}</button>`;
  const card=(title,html)=>`<section class="panel business-panel"><div class="panel-heading"><h2>${esc(title)}</h2></div><div class="business-body">${html}</div></section>`;
  const submit=(op,text,fields)=>`<form class="business-form edit-form" data-team-form="${op}">${fields}<button class="button button-small button-dark">${text}</button></form>`;
  const name='<label>Employee ID<input required name="name" autocomplete="username" maxlength="48"></label>';
  const pass=(change=false)=>`<label>${change?'New passphrase · 14 characters minimum':'Passphrase'}<input type="password" name="password" required minlength="14" maxlength="256" autocomplete="${change?'new':'current'}-password"></label>`;
  const revisions=new WeakMap();
  let auth,boot,started=false,seat,deadline=0,desktop,settings;
  function inboxPanel(){
    if(!desktop||!auth?.permissions.includes('*'))return '';
    const pending=desktop.jobs.filter(j=>j.status==='Ready for review');
    return card('Company inbox · '+pending.length+' desktop sources',
      '<p>'+desktop.jobs.filter(j=>j.status==='Duplicate').length+' duplicates · '+desktop.jobs.filter(j=>j.status==='Failed').length+
      ' failed · '+(desktop.desktopPaused||desktop.paused||desktop.folderPaused?'Desktop collection paused':'Manual review available')+'</p>'+
      button('Refresh desktop sources','refresh-jobs')+
      pending.map(j=>'<p>'+esc(j.name)+' '+button('Queue for review','queue-job',false,j.id)+' '+button('Open manually','read',false,j.id)+'</p>').join(''));
  }
  const expire=()=>{auth=null;document.body.replaceChildren();location.replace('/?company');};
  async function call(op,values={},path='/company') {
    const response=await fetch(path,{method:'POST',credentials:'omit',cache:'no-store',headers:{
      'Content-Type':'application/json','X-Clareon':'1','X-Session':auth?.token || ''},body:JSON.stringify({...values,op})});
    if (!response.ok) throw new Error('Use the Windows executable to open the local company.');
    const result=await response.json();
    if (result.expired) {expire();throw new Error(result.error);}
    if (result.error) throw new Error(result.error);
    if (op!=='alive') deadline=Date.now()+15*60*1000;
    return result;
  }
  setInterval(()=>{if(auth){if(Date.now()>deadline)expire();else call('alive').catch(expire);}},15000);
  addEventListener('pageshow',event=>{if(event.persisted)expire();});
  addEventListener('visibilitychange',()=>{if(auth && !document.hidden && Date.now()>deadline)expire();});
  const warn=error=>{const el=panel.querySelector('[role=alert]');if(el){el.textContent=error.message;el.hidden=false;el.scrollIntoView({block:'nearest'});}};
  function page(body,notice='') {
    shell.hidden=true;panel.hidden=false;
    panel.innerHTML=`<header class="team-head"><div><strong>Clarion</strong><p>From Documents to Decisions</p></div>
      ${auth?'<div class="page-actions">'+esc(auth.name)+' / '+esc(auth.role)+button('Refresh','refresh')+button('Sign out','logout')+'</div>':'<a class="business-link" href="/">Personal workspace</a>'}</header>
      <div class="business-notice warn" role="alert" hidden></div>${notice?'<p class="business-notice">'+esc(notice)+'</p>':''}${body}`;
  }
  async function welcome(notice) {
    page('<p>Checking local company…</p>');
    const {setup}=await call('status');
    page('<div class="team-login">'+card(setup?'Create a company owner':'Company sign-in',
      '<p class="muted-copy">'+(setup?'Create a protected company for this Windows account. Finish setup and recovery after sign-in. Personal records stay separate and unprotected.':'Use the employee ID assigned by your company. Inactive sessions expire after 15 minutes.')+'</p>'+
      submit(setup?'setup':'login',setup?'Create owner':'Sign in',(setup?'<label>Company name (optional now)<input name="company" minlength="2" maxlength="100"></label>':'')+name+pass(setup))+
      (setup?'<button class="button button-small button-outline" type="button" data-admin="cancel-setup">Cancel setup</button><p>Only saved steps are retained. No example data is added.</p>':
      '<details><summary>Recover access</summary><p>Use your single-use recovery code. Recovery ends existing sessions. No code? Ask your owner about recovery options.</p>'+submit('recover','Reset passphrase','<label>Account ID<input required name="name" maxlength="48"></label><label>Recovery code<input type="password" required name="code" maxlength="100" autocomplete="off"></label>'+pass(true).replace('name="password"','name="newSecret"'))+'</details>')+
      '<details><summary>Getting started and help</summary>'+ClareonAdministration.help()+'</details>')+'</div>',notice);
  }
  const roleList=chosen=>'<label>Role<select name="role">'+['Administrator','Manager','Accounting','Procurement','Operations','Reviewer']
    .filter(role=>auth.role==='Owner'||!['Administrator','Accounting','Manager'].includes(role)).map(role=>'<option '+(role===chosen?'selected':'')+'>'+role+'</option>').join('')+'</select></label>';
  function vaultPanel(v,owner){
    const phrase='<label>Separate backup passphrase<input name="secret" type="password" autocomplete="new-password" minlength="16" maxlength="256" required></label>';
    const help='<p>Recovery requires a fresh company and a separate Manager with a changed password. Compare the fingerprint before signing. Records return for review. Previous staff, approvals, financial history, policies and jobs remain read-only. New logins and approvals are required.</p>';
    if(v.pending){
      const digest='<input type="hidden" name="digest" value="'+esc(v.digest)+'">';
      return card('Pending company recovery',help+'<p>Expires '+esc(new Date(v.expires).toLocaleString())+'</p><p>'+Object.entries(JSON.parse(v.summary)).map(([k,n])=>esc(k+' '+n)).join(' · ')+'</p><p class="team-path">'+esc(v.digest)+'</p>'+
        (v.signed?(owner?submit('vault-apply','Restore and sign out',digest):'Signed. Stay signed in until the owner restores.'):owner?'Waiting for Manager review.':submit('vault-sign','Sign recovery fingerprint',digest))+
        submit('vault-reject','Discard recovery',digest));
    }
    if(!owner)return '';
    return card('Portable company recovery',help+'<p>Use a unique passphrase of at least 16 characters. Keep the encrypted download separately. Includes saved company content up to 22 MB before encryption. External folders and linked files must be backed up separately.</p>'+
      (v.empty?submit('vault-stage','Preview company recovery',phrase+'<label>Encrypted company file<input name="archive" type="file" required accept=".clareon-company"></label>'):
      submit('vault-export','Download encrypted company',phrase+'<label>Repeat backup passphrase<input type="password" name="repeat" autocomplete="new-password" required></label><input type="hidden" name="revision" value="'+v.revision+'">'))+
      (v.history?button('Inspect recovered history','vault-history'):''));
  }
  function archiveView(history){
    const recovered=JSON.parse(history.Data),warnings=RelayImpact.allocationWarnings(recovered);
    const review=RelayImpact.reconciliation(recovered.cashJournal||[]);
    const sections=new Map();
    let level=1;
    while(history){
      const {Data,RecoveryHistory,...rest}=history;
      for(const [title,content] of [['Workspace',JSON.parse(Data)],['Company',rest]]){
        for(const [name,value] of Object.entries(content))if(value!=null)
          sections.set(level+' / '+title+' / '+name,Array.isArray(value)?value:[value]);
      }
      history=RecoveryHistory?JSON.parse(RecoveryHistory):null;level++;
    }
    page(card('Recovered company history',button('Back to Company','home')+
      '<h3>Historical movement check</h3><p>Latest archive only. Gross amounts by currency, previous status and type. Flagged rows are excluded. Check original evidence before re-entry. No money is posted.</p>'+
      review.groups.map(g=>'<p>'+esc(g)+'</p>').join('')+
      '<p>Entries requiring investigation · '+review.issues.length+'</p>'+
      (review.issues.length?'<details><summary>Inspect excluded movements</summary>'+review.issues.map(row=>'<p>'+esc(row.id)+' / '+esc(row.reference)+' / '+esc(row.reason)+'</p>').join('')+'</details>':'')+
      '<details><summary>Source and allocation warnings · '+warnings.length+'</summary><p>Gross figures above include arithmetically valid entries even where source evidence needs review.</p>'+warnings.map(w=>'<p>'+esc(w.reference)+' / '+esc(w.reason)+'</p>').join('')+'</details>'+
      '<p>Historical evidence only. Entries have no current authority. Attachments are stored as original encoded content.</p><label>Collection<select id="vault-group">'+
      [...sections].map(([key,items])=>'<option value="'+esc(key)+'">'+esc(key+' ('+items.length+')')+'</option>').join('')+
      '</select></label><label>Find in collection<input id="vault-query" type="search"></label><p role="status" id="vault-count"></p><div id="vault-rows"></div><button type="button" class="button button-small" id="vault-more">Show more</button>'));
    const el=id=>panel.querySelector('#vault-'+id);
    let max=20;
    const draw=()=>{
      const term=el('query').value.trim().toLowerCase();
      const items=sections.get(el('group').value).filter(row=>!term||JSON.stringify(row).toLowerCase().includes(term));
      el('count').textContent=items.length+' historical entries';
      el('rows').replaceChildren();el('more').hidden=items.length<=max;
      for(const [i,row] of items.slice(0,max).entries()){
        const details=document.createElement('details'),title=document.createElement('summary');
        title.textContent=(i+1)+' · '+String(row?.label||row?.number||row?.name||row?.Name||row?.id||'Inspect evidence').slice(0,130);
        const body=document.createElement('pre');body.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;max-height:24rem;overflow:auto';
        details.append(title,body);
        details.ontoggle=()=>{body.textContent=details.open?JSON.stringify(row,null,2):''};
        el('rows').append(details);
      }
    };
    el('group').onchange=el('query').oninput=()=>{max=20;draw()};
    el('more').onclick=()=>{max+=20;draw()};draw();
  }
  async function home(notice) {
    const owner=auth.role==='Owner',admin=owner || auth.role==='Administrator';
    const a=await call('activation-view');
    let html='';
    settings=a.held?null:await call('admin-view');
    if(a.report)html+=card('Recovery completion report','<details><summary>Review activation and quarantined items</summary><pre class="team-path">'+esc(JSON.stringify(JSON.parse(a.report),null,2))+'</pre></details>');
    if(a.held){
      const hidden='<input type="hidden" name="digest" value="'+esc(a.digest)+'">';
      html+=card('Operational recovery review','<p>Read-only until independent approval. Inspect history, reconcile movements against source invoices and list outstanding exceptions in your review. Old approvals, policies, employee credentials and cash stay inactive. Recreate required accounts below. Each employee must change their initial passphrase. Re-enter policies for new approval after reopening.</p>'+
        (owner?button('Inspect recovered history','vault-history'):'')+
        (a.summary?'<pre class="team-path">'+esc(JSON.stringify(JSON.parse(a.summary),null,2))+'</pre>':'<p>Change your passphrase or ask the owner to complete review.</p>')+
        (!a.ready?'<p>Check active roles, changed passphrases and a separate Manager.</p>':
         (a.digest?'<p class="team-path">'+esc(a.note)+' · '+esc(a.digest)+'</p>'+(a.signed?(owner?submit('activation-apply','Reopen for review and sign out',hidden):'Stay signed in until the owner reopens.'):owner?'Waiting for Manager approval. Refresh after signing.':submit('activation-sign',JSON.parse(a.note).openingPositions?.length?'Approve opening balances and reopening':'Approve review-only reopening',hidden)):'')+
         (owner?submit('activation-request',a.digest?'Replace review request':'Request operational review','<input type="hidden" name="basis" value="'+esc(a.basis)+'"><input type="hidden" name="previous" value="'+esc(a.digest)+'"><label>Reconciliation evidence reference<input name="note" required minlength="12" maxlength="300"></label><label>Retained attachments<select name="jobs"><option value="hold">Keep archived</option><option value="review">Queue unique binary files for manual review</option></select></label><label>Financial reconciliation<select name="finance"><option value="hold">Keep all movements in history</option><option value="record">Record movements with verified invoice evidence</option>'+(JSON.parse(a.summary).eligibleOpeningPositions.length?'<option value="opening">Activate all checked opening positions after Manager approval</option>':'')+'</select></label><label><input type="checkbox" name="confirm" value="reviewed" required> I reviewed staff, policies, financial exceptions and inactive approvals.</label>'):'')
        ));
    }
    if(owner&&!a.held){
      const jobs=desktop=await call('jobs');
      const ai=await call('ai-setting');
      html+=card('Local AI for approved testing','<p>'+ (ai.enabled?'Enabled':'Disabled')+
        ' for this company. Enable only for synthetic or explicitly authorised test records.</p>'+
        submit('ai-setting',ai.enabled?'Disable local AI':'Enable local AI','<input type="hidden" name="enabled" value="'+(ai.enabled?'no':'yes')+'">'));
      const privacy=await call('hybrid-settings');
      html+=card('Privacy Gateway','<p>External AI disabled · ₹0 spent · '+(privacy.stopped?'Emergency stop active':esc(privacy.mode))+'</p>'+
        '<p class="muted-copy">Strict Local blocks even rehearsals. Maximum Privacy hides the type of conflict. Other modes share only a temporary alias and conflict category with a local simulator. All company cases require exact owner approval.</p>'+
        submit('hybrid-policy',privacy.stopped?'Release stop and save policy':'Save privacy policy',
        '<input type="hidden" name="policy" value="'+privacy.policy+'"><label>Disclosure mode<select name="mode">'+['Strict Local','Maximum Privacy','Approval Required','Controlled Hybrid'].map(x=>'<option '+(x===privacy.mode?'selected':'')+'>'+x+'</option>').join('')+'</select></label>'+
        '<label>History retention<select name="retention">'+[1,7,30,90].map(n=>'<option value="'+n+'" '+(n===privacy.retention?'selected':'')+'>'+n+' days</option>').join('')+'</select></label>')+
        button('Emergency cloud stop','hybrid-stop')+'<p class="muted-copy">Cancels pending approvals. Any information already sent could be impossible to recall. Saving a shorter retention period removes older activity. Separate snapshots remain.</p>');
      const caps=privacy.usage;
      const hidden=(key,v)=>'<input type="hidden" name="'+key+'" value="'+esc(v)+'">';
      const pick=(key,label,list,selected)=>'<label>'+label+'<select name="'+key+'">'+list.map(([id,name])=>'<option value="'+id+'" '+(id===selected?'selected':'')+'>'+name+'</option>').join('')+'</select></label>';
      html+=card('Protected local extraction queue',
        '<p>Optional, including while signed out. Only enable for authorised test files. Reads eligible short TXT files in Incoming, including pending jobs. Twelve attempts per UTC day, three per source, one worker, two minutes per attempt. Never saves a record or sends text. Refresh for status.</p>'+
        submit('hybrid-queue',privacy.queue?'Disable queued extraction':'Enable queued extraction',hidden('generation',privacy.generation)+hidden('enabled',privacy.queue?'no':'yes'))+
        jobs.jobs.filter(j=>j.plain).map(j=>'<p>'+esc(j.name)+' · '+esc(j.ai||(privacy.queue?'Waiting':'Off'))+'</p>'+
         (j.suggestion?'<p>Unverified Qwen suggestion · compare against the original</p><pre class="team-path">'+esc(j.suggestion)+'</pre>':'')+
         (['Interrupted','Cancelled','Expired','Failed','Stale'].includes(j.ai)?button('Retry local extraction','hybrid-retry',false,j.id):button('Cancel or clear suggestion','hybrid-discard',false,j.id))).join(''));
      html+=card('Provider controls','<p>Live cloud is locked. Gemini is unavailable. No credentials or authorised endpoint. '+esc(privacy.availability)+' · Used '+caps.Today+' today and '+caps.Monthly+' this month. Reserved '+caps.Reserved+' estimated units today, including outstanding reservations. No cloud charges. Retry manually with fresh approval after a failed check.</p>'+
        submit('hybrid-provider','Apply rehearsal settings',hidden('providerPolicy',privacy.policy)+
          pick('profile','Offline adapter and model',[['offline-fixture','Order review · simulated-v1'],['evidence-fixture','Delivery review · receipt-v1']],privacy.profile)+
          pick('enabled','Offline simulation',[['yes','Enabled'],['no','Revoke']],privacy.enabled?'yes':'no')+
          pick('sample','Preapprove built-in synthetic example only',[['no','Ask each time'],['yes','Only in Controlled Hybrid']],privacy.sample?'yes':'no')+
          [['day','Requests per day',caps.MaxDay,1,50],['month','Requests per month',caps.MaxMonth,1,500],['tokens','Daily reserved tokens',caps.MaxTokens,560,50000]].map(([k,n,v,a,b])=>'<label>'+n+'<input required type="number" name="'+k+'" value="'+v+'" min="'+a+'" max="'+b+'"></label>').join('')));
      html+=card('Protected workspace',button('Open company records','workspace',true)+
        '<p class="muted-copy">To migrate, restore an encrypted personal backup into this empty company using Business records. Backups containing completed movements need a second signed-in reviewer. Keep both sessions open until restoration finishes. The original stays in its browser profile. Keep employees away from the original profile and files.</p>');
      html+=card('Background review',`<p>${jobs.paused?'Paused':jobs.active?'Folder and deadline checks enabled':'Deadline checks only'} · Last check ${esc(jobs.last || 'pending')}</p>
        <p class="muted-copy">While the Windows tray runs, UTF-8 TXT, CSV and TSV files up to 128 KB in the dedicated folder are collected for review. PDF, XLSX, PNG and JPEG files up to 2 MB are queued securely for extraction when opened. Original files stay on disk. Keep the folder private. No automatic approval.</p>
        <p class="team-path">${esc(jobs.inbox)}</p><div class="page-actions">${!jobs.active?button('Enable incoming folder','watch'):''}
        ${jobs.paused?button('Resume checks','resume'):button('Pause checks','pause')}${jobs.active&&!jobs.paused?button('Check now','scan'):''}</div>
        ${jobs.active?'<p>Incoming folder · '+(jobs.desktopPaused?'Paused in the tray':jobs.folderPaused?'Paused':jobs.paused?'Paused globally':'Watching')+'</p>'+button(jobs.folderPaused?'Resume incoming folder':'Pause incoming folder',jobs.folderPaused?'resume-folder':'pause-folder'):''}
        ${jobs.error?'<p class="business-notice warn">'+esc(jobs.error)+'</p>':''}
        <details><summary>Daily processing reports</summary><p>Counts at the latest successful scan on each of the last seven active days. Review items before acting.</p>
        ${jobs.reports.map(r=>'<p>'+esc(r.date)+' · Workspace revision '+esc(r.revision)+' · Alerts '+esc(r.alerts)+' · Awaiting review '+esc(r.waiting)+' · Retrying '+esc(r.retry)+' · Failed '+esc(r.failed)+' · Reviewed '+esc(r.reviewed)+'</p>').join('')||'<p>Waiting for the first scan with saved records.</p>'}</details>
        ${jobs.alerts.map(a=>'<p>'+esc(a)+'</p>').join('')}
        ${jobs.jobs.map(j=>'<div class="team-row"><span>'+esc(j.name)+' / '+esc(j.kind||'Intake')+' / '+esc(j.status)+(j.priority==='High'?' · Priority':'')+' · Attempts '+esc(j.attempt)+'</span><div class="page-actions">'+
          (j.status==='Ready for review'?button('Open in import','read',false,j.id)+button('Mark reviewed','reviewed',false,j.id):j.status==='Failed'?button('Retry','retry',false,j.id):'')+
          (!['Reviewed','Cancelled','Expired','Duplicate'].includes(j.status)?button(j.priority==='High'?'Normal priority':'Prioritise review',j.priority==='High'?'normal':'prioritise',false,j.id)+button('Cancel job','cancel',false,j.id):'')+'</div></div>').join('')}`);
    }
    if(!a.held&&(owner||auth.role==='Manager')){
      const review=owner|| (await call('cash-list')).personal ? await call('govern-view'):null;
      if(review)html+=vaultPanel(await call('vault-view'),owner);
      if(review?.pending){
        const digest='<input type="hidden" name="digest" value="'+esc(review.digest)+'">';
        html+=card('Independent policy, document and exception review','<p>Applies only after the owner confirms. Expires '+esc(new Date(review.expires).toLocaleString())+'</p>'+
          '<pre class="team-path">'+esc(JSON.stringify(JSON.parse(review.summary),null,2))+'</pre><p class="team-path">'+esc(review.digest)+'</p>'+
          (review.signed?'<p>Signed by '+esc(review.signed)+'</p>'+(owner?submit('govern-apply','Confirm protected change',digest):''):owner?'<p>Waiting for Manager sign-off</p>':submit('govern-sign','Sign exact proposal',digest))+
          submit('govern-reject','Discard proposal',digest));
      }
    }
    if(admin&&(!a.held||owner)){
      const {people,audit}=await call('people');
      html+=card('Employee access','<p class="muted-copy">Owners control the register and approvals. Administrators manage staff. Other roles receive limited record views. Only reviewers cannot submit observations. Give each employee a unique initial passphrase to change at sign-in.</p>'+
        people.map(p=>'<div class="team-row"><span>'+esc(p.name)+' / '+esc(p.role)+(p.disabled?' / Disabled':'')+'</span>'+
        (p.role==='Owner' || !owner && ['Administrator','Accounting','Manager'].includes(p.role)?'':submit('role','Change role','<input type="hidden" name="name" value="'+esc(p.name)+'">'+roleList(p.role))+button(p.disabled?'Enable':'Disable',p.disabled?'enable':'disable',false,p.name))+'</div>').join('')+
        '<details><summary>Add employee</summary>'+submit('create','Create account',name+roleList('Reviewer')+pass(true))+'</details>')+
        card('Recent access history',audit.map(row=>'<p>'+esc(row)+'</p>').join(''));
    }
    if(!a.held&&['Accounting','Manager'].includes(auth.role)){
      const review=await call('cash-list');
      const restore=await call('restore-list');
      if(restore.items.length)html+=card('Review cash history migration',
        '<p>Check every historical allocation against the backup and compare this fingerprint with the owner. Stay signed in until restoration finishes.</p><p class="team-path">'+esc(restore.digest)+'</p>'+
        restore.items.map(e=>'<p>'+esc([e.type,e.reference,e.status,e.currency,e.amount].join(' · '))+'<br>'+esc(e.lines.map(l=>l.number+' / '+l.amount).join(', '))+'</p>').join('')+
        submit('restore-sign','Accept historical allocations','<input type="hidden" name="digest" value="'+esc(restore.digest)+'">'));
      html+=card('Independent cash review',review.personal?'<p>Check the movement and allocations against your evidence. A signature expires in 10 minutes, at sign-out or on workspace changes. Stay signed in while the owner confirms with your employee ID.</p>'+
        (review.items.map(m=>'<div class="team-row"><span>'+esc([m.type,m.reference,m.amount,m.currency,'Prepared by '+m.author].join(' · '))+'<br>'+esc(m.lines.map(l=>l.invoice+' / '+l.amount).join(', '))+'</span>'+
          submit('cash-sign','Sign reviewed allocation','<input type="hidden" name="id" value="'+esc(m.id)+'"><input type="hidden" name="revision" value="'+review.revision+'">')+'</div>').join('')||'<p>No pending movements.</p>'):'<p>Change your initial passphrase in Account before reviewing a movement.</p>');
    }
    if(!a.held&&auth.role!=='Administrator'){
      seat=await call('view',{action:'find'});
      if(!owner)html+=card('Review company records',`<p>Limited ${esc(auth.role)} view · snapshot ${seat.revision}. Check with the owner before relying on incomplete figures.</p>
        <p class="muted-copy">Ask for missing receipts or search by a record reference. This seat uses only the fields permitted for your role.</p>
        <p>${seat.firstVisit?'First review of these records':'Records and assigned issues changed since your previous session'} · ${seat.sinceVisit.length}</p>
        ${!seat.firstVisit&&seat.sinceVisit.length?'<details><summary>Review session changes</summary>'+seat.records.filter(r=>seat.sinceVisit.includes(r.id)).map(r=>'<p>'+esc(r.label+' / '+r.id)+' · '+esc(seat.assigned.filter(t=>t.row===r.id).map(t=>t.status+' '+t.due).join(', ')||'Check current record and assignment')+'</p>').join('')+'</details>':''}
        <p>New or changed since you marked a review point · ${seat.changed.length}. This point updates only when you choose to save it.</p>
        ${seat.assigned.filter((t,i,a)=>a.findIndex(r=>r.slot===t.slot)===i).map(taskPanel).join('')}
        ${button('Save review point','bookmark')}
        ${submit('find','Find records','<label>Search<input name="query" maxlength="128"></label>')}<div id="matches"></div>`);
      html+=card('Review evidence',seat.notes.map(row=>'<p>Snapshot '+esc(row.version)+' / row '+esc(row.row)+' / '+esc(row.author)+' / '+esc(row.at)+' · '+esc(row.note)+'</p>').join('') || '<p>No observations recorded.</p>');
    }
    html+=card('Account', '<details><summary>Change passphrase</summary>'+submit('password','Save and sign out','<label>Current passphrase<input type="password" name="current" required autocomplete="current-password"></label>'+pass(true))+'</details>');
    if(settings){
      let issues=[];
      if(owner&&settings.workspace){
        try{const saved=await call('load');if(saved.workspace){const f=JSON.parse(saved.workspace);issues=RelayImpact.assess(f.records,f.events||[],f.decisions||{},f.reviewHistory||[]).issues;}}catch{/* Record controls remain available for manual review. */}
      }
      const controls=ClareonAdministration.render(settings,auth,seat,desktop,issues,{card,submit});
      const shell=document.createElement('div');shell.innerHTML=controls;
      const intro=shell.querySelector('.admin-intro').outerHTML;
      html=intro+html+controls.slice(controls.indexOf('</section>')+10);
    }
    page(html,notice);
    if(settings)ClareonAdministration.mount(panel,settings,{call,openWorkspace,home,warn});
    if(!admin)matches('');
  }
  function taskPanel(t){
    const rows=seat.records.filter(row=>t.related.includes(row.id));
    const fields=rows.map(r=>'<p>'+esc(r.label+' · v'+r.revision+' · '+Object.entries(r.fields).map(([k,v])=>k+' '+v).join(' / '))+'</p>').join('');
    const progress=t.status==='In progress';
    const priority=!t.ready?'Blocked':t.status==='Done'?'Completed':t.due&&t.due<RelayActions.today()?'Overdue':t.due===RelayActions.today()?'Due today':'Open';
    return '<details class="assignment"><summary>Assigned · '+esc([t.row,t.status,t.due].filter(Boolean).join(' / '))+' <span class="badge '+(priority==='Open'||priority==='Completed'?'green':'amber')+'">'+priority+'</span></summary>'+
      fields+t.documents.map(d=>'<p>'+esc(d)+'</p>').join('')+
      (Number.isFinite(t.progressSeconds)?'<p>Recorded time in progress · '+Math.floor(t.progressSeconds/60)+' min '+(t.progressSeconds%60)+' s · completed intervals only</p>':'')+
      '<p>Prior steps · '+esc(t.priorSteps.join(' → ')||'No history')+'</p>'+
      (!t.ready?'<p>Blocked. Ask the owner to check changed evidence or restricted records and renew this assignment.</p>':
      t.status==='Done'||auth.role==='Reviewer'?'':'<p>Check the evidence above. Record missing evidence as a blocker. Completion only closes this task.</p>'+
      submit('task-step','Save task progress','<input type="hidden" name="slot" value="'+t.slot+'"><input type="hidden" name="revision" value="'+seat.revision+'">'+
      '<label>Next step<select name="status"><option>In progress</option><option>Waiting</option>'+(progress?'<option>Done</option>':'')+'</select></label>'+
      '<label>Evidence or blocker<input name="note" required minlength="3" maxlength="400"></label>'))+'</details>';
  }
  function matches(query) {
    const scoped={...RelayMemory.blank(),records:seat.records};
    const service=ClareonServices.workspace(scoped,ClareonOperations.edition,auth.permissions);
    const gaps=/\b(?:incomplete deliveries|missing receipts|partial deliveries|orders without receipts)\b/i.test(query);
    let rows;
    if(gaps){
      rows=service.execute('find',{type:'order'}).filter(r=>r.fields.orderId&&r.fields.sku&&!/cancel|void/i.test(r.fields.status||'')&&
        ClareonWorkflow.receiving(scoped,r).remaining>0);
    }else rows=service.execute('find',{query:query.replace(/^(?:find|show|search for)(?: records)?(?: for)?\s+/i,'')});
    panel.querySelector('#matches').innerHTML=(gaps?'<p>Orders with fewer recorded goods receipts than ordered units. Confirm customer delivery separately.</p>':'')+'<p>'+rows.length+' records · first 80 shown</p>'+rows.slice(0,80).map(row=>
      '<details><summary>'+esc(row.id)+' / '+esc(row.type)+' / '+esc(row.label)+(seat.changed.includes(row.id)?' · New or changed':'')+'</summary><p>'+esc(Object.entries(row.fields).map(([k,v])=>(RelayImpact.fieldLabels[k]||k)+' '+v).join(' · '))+'</p>'+
      (auth.role==='Reviewer'?'':submit('observe','Submit evidence','<input type="hidden" name="row" value="'+esc(row.id.slice(4))+'"><label>Observation for owner and manager<input name="note" maxlength="400" required></label>'))+'</details>').join('');
  }
  function openWorkspace(){
    if(auth.role!=='Owner')throw new Error('Owner access required.');
    shell.hidden=false;panel.hidden=true;
    if(!started){
      started=true;boot();
      const actions=document.querySelector('.topbar-actions');
      actions.querySelector('.offline-label').outerHTML=button('Company','home')+button('Lock','logout');
      document.querySelector('.sidebar-foot strong').textContent='Company / '+auth.name;
    }
  }
  async function action(op,data) {
    if(op==='vault-stage'){
      if(!data.archive?.size||data.archive.size>22000000)throw Error('Select a company file up to 22 MB.');
      const bytes=new Uint8Array(await data.archive.arrayBuffer());
      const chunks=[];
      for(let i=0;i<bytes.length;i+=16384)chunks.push(String.fromCharCode(...bytes.subarray(i,i+16384)));
      data.archive=btoa(chunks.join(''));
    }
    if(op==='vault-export'){
      if(data.repeat!==data.secret)throw Error('Passphrases differ.');
      const {archive}=await call(op,{secret:data.secret,revision:data.revision});
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(archive),c=>c.charCodeAt(0))],{type:'application/octet-stream'}));
      link.download='Clarion-'+new Date().toISOString().slice(0,10)+'.clareon-company';
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      return home('Encrypted company verified. Check your download.');
    }
    if(op==='vault-history')return archiveView(JSON.parse((await call(op)).history));
    if(op==='workspace')return openWorkspace();
    if(op==='refresh'||op==='home')return home();
    if(op==='recover'){data.password=data.newSecret;delete data.newSecret;await call(op,data);return welcome('Passphrase changed. Sign in and generate a new recovery code.');}
    if(op==='setup'){if(!data.company)delete data.company;await call(op,data);return welcome('Owner created. Sign in to continue.');}
    if(op==='login'){auth=await call(op,data);return home();}
    if(op==='find'){seat=await call('view',{action:'find'});return matches(data.query);}
    if(op==='hybrid-discard'||op==='hybrid-retry')data={id:data.id};
    if(op==='hybrid-provider'){data.policy=data.providerPolicy;delete data.providerPolicy;data.model=data.profile==='evidence-fixture'?'receipt-v1':'simulated-v1';}
    if(op==='password')data.name=auth.name;
    if(op==='bookmark')data={action:'find',revision:seat.revision};
    if(op==='observe')data.revision=seat.revision;
    if(op==='queue-job'||op==='refresh-jobs'){
      if(op==='queue-job'){
        const job=await call('read',{id:data.id});
        await RelayBusiness.queueDesktop(data.id,job);
      }
      desktop=await call('jobs');
      await RelayBusiness.reloadInbox();
      return;
    }
    if(op==='support-preview')return ClareonAdministration.preview(panel,settings,data);
    if(op==='admin-depart'&&!confirm('Transfer pending work and disable this account?'))return;
    if(op==='admin-recovery'&&data.name!==auth.name&&!confirm('Replace this employee’s passphrase with a 15-minute recovery code?'))return;
    const result=await call(op,data);
    if(op==='admin-recovery'){
      await home('Single-use recovery code issued.');
      return ClareonAdministration.code(panel,result);
    }
    if(op==='vault-apply'||op==='activation-apply')return expire();
    if(op==='govern-apply'){await call('logout');return expire();}
    if(op==='logout'||op==='password')return expire();
    if(op==='read'){openWorkspace();
      if(result.binary){
        const extension=result.name.split('.').at(-1).toLowerCase();
        const type={pdf:'application/pdf',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png'}[extension];
        RelayBusiness.fromTool([]);
        await RelayBusiness.files([new File([Uint8Array.from(atob(result.binary),c=>c.charCodeAt(0))],result.name,{type})]);
        return;
      }
      RelayBusiness.fromTool([{name:result.name,text:result.text}]);return;}
    return home(op==='cash-sign'?'Signed for owner confirmation. Stay signed in.':op==='observe'?'Observation recorded.':'Company updated.');
  }
  let busy=false;
  async function run(op,data){
    if(busy)return;
    busy=true;
    try{await action(op,data);}catch(e){if(panel.hidden){shell.hidden=true;panel.hidden=false;}warn(e);}finally{busy=false;}
  }
  document.addEventListener('click',event=>{
    const target=event.target.closest('[data-team]');
    if(!target)return;
    event.preventDefault();
    run(target.dataset.team,{name:target.dataset.ref,id:target.dataset.ref});
  });
  panel.addEventListener('submit',event=>{
    event.preventDefault();
    const form=event.target;
    const input=Object.fromEntries(new FormData(form));
    form.querySelectorAll('input[type=password]').forEach(f=>f.value='');
    run(form.dataset.teamForm,input);
  });
  globalThis.ClareonCompany=Object.freeze({
    inboxPanel,
    context(){return auth?.role==='Owner'&&settings?{name:settings.company||'Company',user:auth.name,health:settings.diagnostics,watch:settings.watch,approvals:settings.cash+Number(settings.pending)}:null;},
    currency(){return settings?.profile?.Currency||'INR';},
    start(fn){boot=fn;welcome().catch(warn);},
    stageRestore(workspace){return call('restore-stage',{workspace:JSON.stringify(workspace)});},
    async exportCheck(file,format){
      if(!auth?.permissions.includes('*'))throw Error('Only the company owner can export.');
      const revision=format==='tool'?(await call('load')).revision:revisions.get(file);
      if(revision===undefined)throw Error('Reload protected records before exporting.');
      await call('export-check',{format,revision:String(revision)});
    },
    async check(file,action){
      const revision=revisions.get(file);
      if(revision===undefined || !auth?.permissions.includes('*'))throw Error('Open the current protected records first.');
      await call('check-step',{action,revision:String(revision)});
      return revision;
    },
    hybrid(op,values){return call('hybrid-'+op,values);},
    ai(op,values){return call(op,values,'/local-ai');},
    permits(key){return Boolean(auth && (auth.permissions.includes('*')||auth.permissions.includes(key)));},
    async transaction(key,apply,desktopJob){
      if(key!=='work') {
        if(apply)throw new Error('Use the company incoming folder for protected intake.');
        return {};
      }
      const {workspace,revision}=await call('load');
      const file=workspace?JSON.parse(workspace):RelayMemory.blank();
      revisions.set(file,revision);
      if(!apply)return file;
      const next=apply(file);
      const saved=await call('save',{revision,workspace:JSON.stringify(next),desktopJob});
      revisions.set(next,saved.revision);
      return next;
    }
  });
})();
