(() => {
  'use strict';

  const memory = globalThis.RelayMemory;
  const intake = globalThis.RelayIntake;
  const key = 'automation-folder';
  const timing = 30000;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('relay-business') : null;
  const state = { file: null, folder: null, enabled: false, permission: 'prompt', busy: false, operation: null, timer: null, error: '', sample: false };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const fmtDate = value => value ? new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const blank = () => ({ autoSave: false, fingerprints: {}, inbox: [], runs: [], planReviews: [] });
  const config = file => ({ ...blank(), ...file?.automation });
  const badge = (text, style = 'muted') => `<span class="badge ${style}">${escape(text)}</span>`;
  const button = (text, action, { data = '', disabled = false, primary = false } = {}) => `<button type="button" class="button ${primary ? 'button-dark' : 'button-outline'} button-small" data-automation="${action}" ${data} ${disabled ? 'disabled' : ''}>${text}</button>`;
  const fileTypes = '.pdf,.png,.jpg,.jpeg,.webp,.xlsx,.csv,.tsv,.txt';
  let host;
  let started = false;

  function refresh() {
    if (host?.route() !== 'automation') return;
    const drafts = [...document.querySelectorAll('[data-automation-form][data-dirty]')]
      .map(form => form.closest('[data-plan-id]'));
    const focused = drafts.some(card => card.contains(document.activeElement)) ? document.activeElement : null;
    host.refresh();
    const proposals = document.querySelector('[data-automation-proposals]');
    if (!proposals || !drafts.length) return;
    const current = new Map([...proposals.querySelectorAll('[data-plan-id]')].map(card => [card.dataset.planId, card]));
    // Keep the evidence a reviewer saw with their draft. Submission still checks the saved proposal.
    for (const draft of drafts) {
      const card = current.get(draft.dataset.planId);
      if (card) card.replaceWith(draft);
      else proposals.prepend(draft);
    }
    proposals.querySelector('.empty-copy')?.remove();
    focused?.focus({ preventScroll: true });
  }
  function announce(text) { host?.announce(text); }

  function publish(file) {
    state.file = file;
    channel?.postMessage('updated');
    refresh();
  }

  if (channel) channel.onmessage = async event => {
    try {
      if (event.data === 'folder-settings') {
        const saved = await memory.load(key);
        clearTimeout(state.timer);
        state.operation?.abort();
        state.folder = saved.handle ?? null;
        state.enabled = saved.enabled === true;
        state.permission = state.folder ? await globalThis.RelayAutomationFiles.permission(state.folder) : 'prompt';
        schedule();
      }
      state.file = await memory.load('work'); refresh();
    } catch { /* Keep the last usable snapshot. */ }
  };

  async function connect(adapter) {
    host = adapter;
    if (started) return;
    started = true;
    try {
      const [file, saved] = await Promise.all([memory.load('work'), memory.load(key)]);
      state.file = file;
      state.folder = saved.handle ?? null;
      state.enabled = saved.enabled === true;
      if (state.folder) state.permission = await globalThis.RelayAutomationFiles.permission(state.folder);
      refresh();
      if (state.enabled && state.permission === 'granted') schedule(450);
    } catch (error) { state.file ??= memory.blank(); state.error = `Automation could not load its local settings. ${error.message}`; refresh(); }
  }

  function schedule(delay = timing) {
    clearTimeout(state.timer);
    if (state.enabled && state.permission === 'granted' && state.folder) state.timer = setTimeout(() => { void scanFolder(); }, delay);
  }

  async function saveFolder() {
    await memory.write(key, () => ({ handle: state.folder, enabled: state.enabled }));
    channel?.postMessage('folder-settings');
  }

  async function chooseFolder() {
    const selected = await globalThis.RelayAutomationFiles.pickFolder();
    if (!selected) return;
    state.folderPending=0;state.more=false;state.folder = selected;
    state.permission = await globalThis.RelayAutomationFiles.permission(selected);
    state.enabled = state.permission === 'granted';
    await saveFolder();
    refresh();
    if (state.enabled) schedule(100);
  }

  async function toggleWatch() {
    if (state.enabled && state.permission === 'granted') {
      state.enabled = false;
      clearTimeout(state.timer);
      state.operation?.abort();
    } else if (state.folder) {
      state.permission = await globalThis.RelayAutomationFiles.permission(state.folder, true);
      state.enabled = state.permission === 'granted';
    }
    await saveFolder();
    refresh();
    if (state.enabled) schedule(100);
  }

  async function read(file, signal) {
    const inputs = /\.clareon-mail\.json$/i.test(file.name) ? await globalThis.ClareonInbox.mailInputs(file, host.read)
      : /\.xlsx$/i.test(file.name) ? await intake.workbook(file) : [{ name: file.name, ...(await host.read(file)) }];
    return Promise.all(inputs.map(async input => {
      const analysis = input.error ? { error: input.error } : await globalThis.ClareonOperations.run('document', input, { signal });
      return { input, analysis };
    }));
  }

  async function fingerprint(file) {
    if (file.size > 15 * 1024 * 1024) throw new Error('The file exceeds 15 MB. Import a smaller copy.');
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function makeTickets(review) {
    const entries = [];
    review.forEach(document => {
      const analysis = document.analysis;
      const { hash, name, position } = document;
      // Keep structured candidates and reasons. Source documents remain in the chosen folder.
      const input = { name: document.input?.name ?? name, origin: globalThis.ClareonInbox.provenance(document.input ?? {}), sheet: document.input?.sheet, confidence: document.input?.confidence };
      const base = { input, received: new Date().toISOString(), reasons: document.reasons ?? [], name, status: 'Open' };
      if (!analysis?.candidates?.length) {
        entries.push({ ...base, id: `${hash}:${position}:error`, analysis: { error: analysis?.error ?? 'No record fields could be extracted.' } });
        return;
      }
      analysis.candidates.forEach((candidate, index) => {
        entries.push({ ...base, id: `${hash}:${position}:${index}`, reasons: candidate.automationReasons ?? base.reasons,
          analysis: { ...analysis, candidates: [{ ...candidate, included: true }] } });
      });
    });
    return entries;
  }

  async function desktop(expected){
    if(typeof window==='undefined')return 'active';
    const response=await fetch('/intake-state.txt',{cache:'no-store'});
    const value=response.ok?(await response.text()).trim():'';
    if(!/^active(?:-[a-f0-9]{32})?$/.test(value))throw Error('Desktop automation paused or unavailable. Check the Clarion tray menu.');
    if(expected&&expected!==value)throw Error('Desktop automation changed during processing. Retry after review.');
    return value;
  }
  const gates={all:'all intake',folder:'folder imports',batch:'file batches',gmail:'Gmail packages',whatsapp:'WhatsApp imports'};
  const allowedName=(workspace,name)=>!(/\.clareon-mail\.json$/i.test(name)&&config(workspace).switches?.gmail?.paused);
  function controls(file,source,entries){
    const keys=new Set(['all']);
    if(['Folder watch','Manual scan'].includes(source))keys.add('folder');
    if(source==='File batch'||source==='File retry')keys.add('batch');
    for(const {file,prepared} of entries){
      const channel=prepared?.[0]?.input?.message?.channel||'';
      if(/\.clareon-mail\.json$/i.test(file.name)||channel==='Gmail')keys.add('gmail');
      if(channel.startsWith('WhatsApp'))keys.add('whatsapp');
    }
    const switches=config(file).switches||{};
    const scope=keys.has('whatsapp')?file.businessGeneration||0:0;
    for(const e of entries)for(const d of e.prepared||[])ClareonMessages.checkSelection(file,d.input?.message);
    return [...keys].map(key=>{
      const item=switches[key];
      if(item&&item.paused!==false)throw Error('Paused · '+gates[key]+'. Resume before processing this batch.');
      return item?.generation||0;
    }).join('/')+'/'+scope;
  }
  function toggle(file,key,expected){
    if(!Object.hasOwn(gates,key))throw Error('Unknown intake source.');
    const auto=config(file),switches=auto.switches||{},last=switches[key];
    if((last?.generation||0)!==expected)throw Error('Pause settings changed. Refresh first.');
    const paused=!last?.paused;
    const log={id:crypto.randomUUID(),at:new Date().toISOString(),source:(paused?'Paused ':'Resumed ')+gates[key],
      processed:0,saved:0,review:0,files:[],duplicates:0,unchanged:0,errors:0,notes:[]};
    return {...file,automation:{...auto,switches:{...switches,[key]:{paused,generation:expected+1}},runs:[log,...auto.runs].slice(0,80)}};
  }
  const reading=new Set();
  function processing(){
    return {waiting:state.folderPending||0,more:!!state.more,paused:!state.enabled,reading:[...reading].reduce((count,row)=>count+row.left,0)};
  }
  async function run(source,entries,stats,controller){
    const row={left:entries.length};reading.add(row);if(entries.length)refresh();
    try{return await processEntries(source,entries,stats,controller,row)}
    finally{reading.delete(row);if(entries.length)refresh()}
  }
  async function processEntries(source, entries, stats, controller,row) {
    const { signal } = controller;
    const notes = [...(stats.notes ?? [])];
    const batch = new Map();
    const setting=await desktop();
    const before=await memory.load('work');
    const generation=controls(before,source,entries);
    const seen = new Set(Object.keys(config(before).fingerprints));
    let duplicates = stats.duplicates ?? 0;
    let errors = stats.errors ?? 0;
    for (const { file, hash, prepared } of entries) {
      if (signal.aborted) break;
      if (seen.has(hash)) { row.left--;duplicates += 1; continue; }
      seen.add(hash);
      const name = file.name;
      let documents;
      try {
        try { documents = prepared ?? await read(file, signal); }
        catch (error) {
          if (signal.aborted || !['NotReadableError','AbortError','TimeoutError'].includes(error.name)) throw error;
          await new Promise(resolve => setTimeout(resolve, 500));
          signal.throwIfAborted();
          documents = await read(file, signal);
          notes.push(name + ' was read successfully on retry.');
        }
      }
      catch (error) { if (signal.aborted) break; errors += 1; documents = [{ input: { name }, analysis: { error: error.message } }]; }
      row.left--;batch.set(hash, { name, documents: documents.map((document, position) => ({ ...document, hash, name, position })) });
    }
    if (!entries.length && !notes.length && source !== 'Manual scan') return;
    if (source === 'Folder watch' && (!state.enabled || signal.aborted)) return;
    let log;
    await desktop(setting);
    const latest = await memory.write('work', current => {
      if(generation!==controls(current,source,entries))throw Error('Intake settings changed during processing. Retry the batch.');
      let auto = config(current);
      const pending = signal.aborted ? [] : [...batch].filter(([hash]) => !auto.fingerprints[hash]);
      let plan = { save: [], review: [], unchanged: 0 };
      let next = current;
      if (pending.length) {
        const key=m=>m?.channel==='Gmail'&&m.digest?JSON.stringify([m.account||'',m.sender,m.digest]):null;
        const attachments=new Set([...current.records.map(r=>key(r.origin)),...current.events.map(e=>key(e.record?.origin)),
          ...auto.inbox.map(t=>key(t.input?.origin))].filter(Boolean));
        const inspected = pending.flatMap(([, value]) => value.documents).filter(doc=>{
          const m=doc.input?.message;
          if(m?.channel!=='Gmail'||!m.digest)return true;
          if(doc.analysis?.error)return true;
          if(attachments.has(key(m))){duplicates++;return false;}
          attachments.add(key(m));return true;
        });
        ({ plan,next } = globalThis.ClareonWorkflow.route(current,inspected,auto.autoSave));
        auto = config(next);
      }
      const tickets = makeTickets(plan.review);
      if(next.businessSelection){
        const stamps=tickets.map(t=>t.input?.origin).filter(m=>m?.channel==='WhatsApp Business').map(m=>m.timestamp);
        if(stamps.length)next={...next,businessSelection:{...next.businessSelection,checkpoint:[...stamps,next.businessSelection.checkpoint||''].sort().at(-1)}};
      }
      if (auto.inbox.filter(item => item.status === 'Open').length + tickets.length > 1200) throw new Error('The automation review inbox is full. Review entries before processing more files.');
      const at = new Date().toISOString();
      auto.fingerprints = { ...auto.fingerprints, ...Object.fromEntries(pending.map(([hash, value]) => [hash, { name: value.name, at }])) };
      log = { id: crypto.randomUUID(), at, source, processed: pending.length, saved: plan.save.length, review: tickets.length, files: pending.map(([, value]) => value.name),
        duplicates: duplicates + (signal.aborted ? 0 : batch.size - pending.length), unchanged: plan.unchanged, errors, notes: notes.slice(0, 8), stopped: signal.aborted };
      return { ...next, automation: { ...auto, inbox: [...auto.inbox, ...tickets], runs: [log, ...auto.runs].slice(0, 80) } };
    });
    publish(latest);
    if ((source!=='Folder watch'&&(log.processed || notes.length))||log.review||log.errors) announce(`Automation finished. ${log.saved} saved, ${log.review} queued for review.`);
  }

  function queueDrafts(file,documents,desktopJob) {
    const auto = config(file);
    for(const doc of documents)if(doc.input?.message)ClareonMessages.checkSelection(file,doc.input.message);
    const review = documents.map((doc,position)=>({
      input:doc.input, name:[doc.input.name,doc.input.sheet].filter(Boolean).join(' / '),
      hash:desktopJob||crypto.randomUUID(), position, reasons:['Manual draft. Check the source before saving.'],
      analysis:{...doc.analysis,candidates:doc.analysis.candidates.filter(item=>item.included)}
    })).filter(doc=>doc.analysis.candidates.length);
    const tickets = makeTickets(review);
    if (!tickets.length) throw new Error('Include a manual record to keep for later.');
    if (auto.inbox.filter(item=>item.status==='Open').length+tickets.length>1200)
      throw new Error('Inbox capacity exceeded. Review pending entries first.');
    return {...file,automation:{...auto,inbox:[...auto.inbox,...tickets]}};
  }

  async function processMessages(documents, allowRoutine=false) {
    const entries = documents.map(document=>({file:{ name:document.input.name }, hash:document.input.message.fingerprint, prepared:[{...document,allowRoutine}]}));
    const execute = () => run('Selected messages',entries,{},new AbortController());
    if (navigator.locks?.request) await navigator.locks.request('relay-offline-automation',execute);
    else await execute();
    return memory.load('work');
  }

  async function locked(work) {
    if (navigator.locks?.request) return navigator.locks.request('relay-offline-automation', { ifAvailable: true }, lock => lock && work());
    return work();
  }

  async function scanFolder(manual = false) {
    if (state.busy || !state.folder || (!manual && !state.enabled)) { schedule(); return; }
    state.error = '';
    if (manual) state.permission = await globalThis.RelayAutomationFiles.permission(state.folder, true);
    if (state.permission !== 'granted') { refresh(); return; }
    const controller = new AbortController();
    state.operation = controller;
    state.busy = true;
    let nextDelay = timing;
    refresh();
    try {
      await locked(async () => {
        state.file = await memory.load('work');
        await desktop();
        controls(state.file,'Folder watch',[]);
        const result = await globalThis.RelayAutomationFiles.scan(state.folder, { accept:name=>allowedName(state.file,name), seen: new Set(Object.keys(config(state.file).fingerprints)), signal: controller.signal });
        state.folderPending=result.pending;state.more=result.more;
        state.checked = new Date().toISOString();
        if (result.more && result.files.length) nextDelay = 1200;
        const errorKey = item => [item.name, item.message, item.lastModified, item.size].join('|');
        const failures = new Set(result.errors.map(errorKey));
        const currentErrors = manual ? result.errors : result.errors.filter(item => !state.folderErrors?.has(errorKey(item)));
        if (result.more) state.folderErrors = new Set([...(state.folderErrors ?? []), ...failures]);
        else state.folderErrors = failures;
        const notes = currentErrors.map(item => `${item.name}: ${item.message}`);
        if (manual && result.pending) notes.push(`${result.pending} file(s) are still being written or read again for stability.`);
        await run(manual ? 'Manual scan' : 'Folder watch', result.files, { duplicates: result.duplicates, errors: currentErrors.length, notes }, controller);
      });
    } catch (error) {
      if (!controller.signal.aborted) {
        state.error = error.message;
        state.permission = await globalThis.RelayAutomationFiles.permission(state.folder);
      }
    } finally { state.busy = false; state.operation = null; refresh(); schedule(nextDelay); }
  }

  async function retrySource(id,file) {
    if (!file || state.busy) return;
    const controller = new AbortController();
    state.operation = controller;
    state.busy = true;
    state.error = '';
    refresh();
    try {
      const check=current=>controls(current,'File retry',[{file}]);
      const setting=await desktop();
      const generation=check(await memory.load('work'));
      const hash = await fingerprint(file);
      if (id!==hash+':0:error') throw new Error('Choose the original file. Process changed content as a new batch.');
      const documents = await read(file,controller.signal);
      controller.signal.throwIfAborted();
      if (!documents.length || documents.some(doc=>!doc.analysis.candidates?.length))
        throw new Error('The source still needs attention. Check the original or import corrected content separately.');
      await desktop(setting);
      const latest = await memory.write('work',current=>{
        controller.signal.throwIfAborted();
        const auto = config(current);
        if(check(current)!==generation)throw Error('Intake settings changed. Retry again.');
        const related = auto.inbox.filter(item=>item.id.startsWith(hash+':'));
        if (related.length!==1 || related[0].id!==id || related[0].status!=='Open' ||
            !related[0].analysis.error || related[0].name!==file.name)
          throw new Error('Check the original filename and whether the failure is still open.');
        const entries = documents.map((doc,position)=>({...doc,position,hash,name:file.name}));
        const {plan} = globalThis.ClareonWorkflow.route(current,entries,false);
        const tickets = makeTickets(plan.review);
        if (!tickets.length || plan.save.length || tickets.some(item=>item.analysis.error))
          throw new Error('No reviewable records. Check the original source.');
        const resolved = resolve(current,[id],'Retried').automation;
        if (resolved.inbox.filter(item=>item.status==='Open').length+tickets.length>1200)
          throw new Error('Review pending entries to free inbox space.');
        const log = {id:crypto.randomUUID(),at:new Date().toISOString(),source:'File retry',processed:1,
          saved:0,review:tickets.length,files:[file.name],duplicates:0,unchanged:plan.unchanged,errors:0,notes:[]};
        return {...current,automation:{...resolved,inbox:[...resolved.inbox,...tickets],runs:[log,...auto.runs].slice(0,80)}};
      });
      publish(latest);
      announce('Source recovered for review.');
    } catch (error) {
      if (!controller.signal.aborted) state.error = error.message;
    } finally { state.busy=false; state.operation=null; refresh(); schedule(); }
  }

  async function processBatch(files) {
    if (!files.length || state.busy) return;
    const controller = new AbortController();
    state.operation = controller;
    state.error = '';
    state.busy = true;
    refresh();
    try {
      const entries = [];
      const notes = [];
      const workspace=await memory.load('work');
      controls(workspace,'File batch',[]);
      const active=files.filter(file=>allowedName(workspace,file.name));
      if(active.length!==files.length)notes.push('Gmail packages paused. Select them again after resuming.');
      for (const file of active.slice(0, 12)) {
        if (controller.signal.aborted) break;
        try { entries.push({ file, hash: await fingerprint(file) }); }
        catch (error) { notes.push(`${file.name}: ${error.message}`); }
      }
      if (active.length > 12) notes.push('Only the first 12 files were processed. Select the remaining files for another batch.');
      const execute = () => run('File batch', entries, { notes, errors: notes.length }, controller);
      if (navigator.locks?.request) await navigator.locks.request('relay-offline-automation', execute);
      else await execute();
    } catch (error) { state.error = error.message; }
    finally { state.busy = false; state.operation = null; refresh(); schedule(); }
  }

  function resolve(file, ids, status) {
    if (!ids.length) return file;
    const auto = config(file);
    const selected = new Set(ids);
    for (const id of selected) if (!auto.inbox.some(item => item.id === id && item.status === 'Open')) throw new Error('An automation item was already resolved. Reopen the inbox before continuing.');
    const at = new Date().toISOString();
    return { ...file, automation: { ...auto, inbox: auto.inbox.map(item => selected.has(item.id) ? { id: item.id, name: item.name, received: item.received, status, resolved: at } : item) } };
  }

  async function update(apply, reviewForm) {
    try {
      const latest = await memory.write('work', apply);
      reviewForm?.removeAttribute('data-dirty');
      publish(latest);
    } catch (error) {
      if (reviewForm?.isConnected) {
        reviewForm.querySelector('.save-error')?.remove();
        reviewForm.insertAdjacentHTML('beforeend', `<div class="business-notice warn save-error"><p role="alert">${escape(error.message)}</p>
          ${button('Review latest proposal', 'reload-plan')} ${button('Discard draft', 'discard-plan')}</div>`);
      } else { state.error = error.message; refresh(); }
    }
  }

  function recommendations(file) { return globalThis.RelayAutomationPlans.build(file); }
  function planSignature(plan) { return JSON.stringify(plan); }
  function planReview(plan, reviews) { return reviews.find(item => item.id === plan.id && item.signature === planSignature(plan)); }

  function render() {
    if (!state.file) return '<p role="status">Loading local automation settings…</p>';
    const file = state.file;
    const auto = config(file);
    const inbox = globalThis.ClareonWorkflow.liveTickets(file,auto.inbox.filter(item => item.status === 'Open'));
    const plans = recommendations(state.sample ? memory.example() : file);
    const active = state.folder && state.enabled && state.permission === 'granted';
    const watch = active ? 'Watching' : state.enabled && state.folder ? 'Permission needed' : state.folder ? 'Paused' : 'No folder selected';
    return `<div class="business-view automation-view" aria-busy="${state.busy}">
      <div class="business-head"><div><h1>Automation</h1><p>Collect records, rerun checks, and prepare decisions for review.</p></div><div class="page-actions"><a class="button button-outline button-small" href="#impact">Open Business impact</a></div></div>
      ${state.folderPending||state.more?'<p>Waiting for processing · '+(state.folderPending||0)+' unstable files'+(state.more?' · additional batch pending':'')+' · '+(active?'Watching for stable copies':'Checks suspended')+'</p>':''}
      ${state.error ? `<p class="business-notice warn" role="status">${escape(state.error)}</p>` : ''}
      ${state.busy ? `<div class="business-notice" role="status">Processing local files… ${button('Cancel batch','cancel')}</div>` : ''}
      <section class="panel business-panel"><div class="business-body"><h2>Intake controls</h2><p>The Clarion tray menu pauses desktop automation across browser intake, protected folder jobs and scheduled Gmail checks. Resuming preserves individual pauses.</p>
        <p>Applies to local automation, including retries. Pause mailbox retrieval separately in the Windows tray. Manual review stays available.</p>
        <div class="page-actions">${Object.entries(gates).map(([key,label])=>{
          const setting=auto.switches?.[key];
          return button((setting?.paused?'Resume ':'Pause ')+label,'switch',{data:'data-key="'+key+'" data-generation="'+escape(setting?.generation||0)+'"'});
        }).join('')}</div></div></section>
      <div class="stats business-stats"><div class="stat"><div><strong>${inbox.length}</strong><span>Imports awaiting review</span></div></div><div class="stat"><div><strong>${plans.counts.issues}</strong><span>Open follow-ups${state.sample ? ' in example' : ''}</span></div></div><div class="stat"><div><strong>${plans.counts.supplier}</strong><span>Proposed plans${state.sample ? ' in example' : ''}</span></div></div></div>
      <div class="business-columns"><section class="panel business-panel"><div class="panel-heading"><h2>Intake folder</h2>${badge(watch, active ? 'green' : 'muted')}</div><div class="business-body auto-controls"><strong>${escape(state.folder?.name || 'Connect a folder for incoming files')}</strong><p>For Gmail, connect an account from the Windows tray and select its dedicated local folder here. Mail retrieval requires internet access.</p><p>Clarion reads the selected folder while this tab is open. Existing supported files are included.</p><div class="page-actions">${button(state.folder ? 'Change folder' : 'Choose folder', 'folder', { disabled: state.busy || !globalThis.RelayAutomationFiles.supported, primary: !state.folder })}${state.folder ? button(active ? 'Pause watch' : 'Resume watch', 'watch') + button('Scan now', 'scan', { disabled: state.busy }) : ''}</div><small>${state.checked ? `Last checked ${escape(fmtDate(state.checked))}` : 'Checks approximately every 30 seconds when watching.'}</small>${globalThis.RelayAutomationFiles.supported ? '' : '<p>Folder watching is available in supported desktop browsers including Chrome and Edge. File batches work here.</p>'}</div></section>
      <section class="panel business-panel"><div class="panel-heading"><h2>Import policy</h2></div><div class="business-body auto-controls"><label class="auto-toggle"><input type="checkbox" id="automation-auto-save" ${auto.autoSave ? 'checked' : ''}> Save clear new routine records automatically</label><p>Financial documents, specifications, revisions, and uncertain records go to review. Clarion prepares actions for you to approve.</p><label class="button button-outline button-small upload">Process a file batch<input type="file" id="automation-files" multiple accept="${fileTypes}" aria-label="Process a file batch" ${state.busy ? 'disabled' : ''}></label></div></section></div>
      <section class="panel business-panel"><div class="panel-heading"><h2>Intake review queue</h2>${badge(`${inbox.length} open`, inbox.length ? 'amber' : 'muted')}</div><div class="business-body">${inbox.length ? `<div class="auto-list">${inbox.slice(0, 25).map(item => ticketCard(item)).join('')}</div>${inbox.length > 25 ? '<p class="muted-copy">The first 25 open entries are shown. More appear as you review them.</p>' : ''}` : '<p class="empty-copy">New items that need your attention will appear here.</p>'}</div></section>
      <section class="panel business-panel"><div class="panel-heading"><h2>Proposed actions</h2>${button(state.sample ? 'Show working records' : 'Try an example', 'sample')}</div><div class="business-body auto-proposals">${state.sample ? '<p class="business-notice">Example records are shown here for demonstration.</p>' : ''}
      ${plans.issues.length ? `<div><h3>Follow-ups from open findings</h3><ul class="plain-list">${plans.issues.slice(0, 6).map(item => `<li><strong>${escape(item.title)}</strong> ${badge(item.priority || item.certainty)}<br>${escape(item.action)}</li>`).join('')}</ul>${state.sample ? '' : '<a class="business-link" href="#impact">Review findings in Business impact</a>'}</div>` : ''}
      <div class="auto-list" data-automation-proposals>${plans.recommendations.length ? plans.recommendations.map(plan => planCard(plan, planReview(plan, auto.planReviews))).join('') : '<p class="empty-copy">Add orders, quotes, and specifications. Clarion will prepare plans when enough evidence is available.</p>'}</div>
      ${!state.sample && auto.planReviews.length ? `<details class="record-revisions"><summary>Plan decision history</summary><ul class="plain-list">${auto.planReviews.slice(0, 12).map(review => `<li><strong>${escape(review.title)}</strong> · ${escape(review.status)} by ${escape(review.author)} · ${escape(fmtDate(review.at))}<br>${escape(review.note)}</li>`).join('')}</ul></details>` : ''}</div></section>
      <section class="panel business-panel"><div class="panel-heading"><h2>Recent runs</h2></div><div class="business-body">${auto.runs.length ? `<div class="table-wrap"><table><thead><tr><th>Time</th><th>Source</th><th>Saved</th><th>Review</th><th>Already known</th><th>Errors</th></tr></thead><tbody>${auto.runs.slice(0, 12).map(runRow).join('')}</tbody></table></div>` : '<p class="empty-copy">No runs recorded yet.</p>'}</div></section></div>`;
  }

  function runRow(log) {
    const details = [...(log.files ?? []), ...(log.notes ?? [])];
    return `<tr><td>${escape(fmtDate(log.at))}</td><td>${escape(log.source)}${log.stopped ? ' · stopped' : ''}${details.length ? `<details><summary>Files and notes</summary><ul class="plain-list">${details.map(note => `<li>${escape(note)}</li>`).join('')}</ul></details>` : ''}</td><td>${log.saved}</td><td>${log.review}</td><td>${log.duplicates + log.unchanged}</td><td>${log.errors}</td></tr>`;
  }

  function ticketCard(item) {
    const example = item.analysis.candidates?.[0]?.record;
    const retry = item.analysis.error && /^[a-f0-9]{64}:0:error$/.test(item.id) &&
      config(state.file).inbox.filter(other=>other.id.startsWith(item.id.split(':')[0]+':')).length===1;
    const reference = example?.label ?? (example?.type ? globalThis.RelayImpact.types[example.type].name : 'Unreadable input');
    const data = `data-id="${escape(item.id)}"`;
    return `<article class="auto-queue-row"><div><h3>${escape(reference)}</h3><p>${escape([item.input.name, item.input.sheet].filter(Boolean).join(' · '))}</p><p>${escape(item.analysis.error || item.reasons.join(' '))}</p></div><div class="page-actions">${retry ? `<label class="button button-outline button-small upload">Retry original file<input type="file" data-retry-source="${escape(item.id)}" aria-label="Retry original file"></label>` : ''}${example ? button('Review import', 'review', { data }) : '<a class="button button-outline button-small" href="#intake">Open import</a>'}${button('Dismiss', 'dismiss', { data })}</div></article>`;
  }

  function planCard(plan, review) {
    const note = review ? `<p class="review-record"><strong>${escape(review.status)} by ${escape(review.author)}</strong><br>${escape(review.note)}</p>` : '';
    return `<details class="issue auto-plan" data-plan-id="${escape(plan.id)}" ${state.openPlan === plan.id ? 'open' : ''}><summary><span><strong>${escape(plan.title)}</strong><small>${escape(plan.summary)}</small></span>${badge(review?.status ?? 'Review required', review?.status === 'Approved' ? 'green' : 'muted')}<span class="issue-caret" aria-hidden="true">›</span></summary><div class="issue-detail"><ul class="plain-list">${plan.reasons.map(reason => `<li>${escape(reason)}</li>`).join('')}</ul>${note}
      ${state.sample || review ? '' : `<form class="business-form decision-form" data-automation-form="plan-review" data-id="${escape(plan.id)}" data-evidence="${escape(planSignature(plan))}"><label>Decision<select name="status"><option>Approved</option><option>Declined</option></select></label><label>Reviewer<input name="author" maxlength="80" required></label><label>Decision note<input name="note" maxlength="400" required></label><button class="button button-dark button-small">Record decision</button></form>`}</div></details>`;
  }

  async function click(element) {
    const action = element.dataset.automation;
    state.error = '';
    try {
      switch (action) {
        case 'switch':
          await update(file=>toggle(file,element.dataset.key,Number(element.dataset.generation)));
          break;
        case 'cancel': state.operation?.abort(); break;
        case 'folder': await chooseFolder(); break;
        case 'watch': await toggleWatch(); break;
        case 'scan': await scanFolder(true); break;
        case 'sample': state.sample = !state.sample; host.refresh(); break;
        case 'discard-plan': element.closest('[data-automation-form]')?.removeAttribute('data-dirty'); refresh(); break;
        case 'reload-plan': {
          const card = element.closest('[data-plan-id]');
          const draft = card?.querySelector('[data-automation-form]');
          if (!draft) break;
          const values = new FormData(draft);
          state.file = await memory.load('work');
          if (!card.isConnected) break;
          const plan = recommendations(state.file).recommendations.find(item => item.id === card.dataset.planId);
          if (!plan) {
            const error = draft.querySelector('[role="alert"]');
            if (error) error.textContent = 'This proposal is no longer in the current queue. The draft is available here for reference.';
            break;
          }
          state.openPlan = plan.id;
          card.insertAdjacentHTML('afterend', planCard(plan, planReview(plan, config(state.file).planReviews)));
          const updated = card.nextElementSibling;
          card.remove();
          const form = updated.querySelector('[data-automation-form]');
          if (form) {
            for (const key of ['status', 'author', 'note']) form.elements[key].value = String(values.get(key) ?? '');
            form.setAttribute('data-dirty', '');
          }
          updated.querySelector('summary')?.focus();
          break;
        }
        case 'review': {
          const item = config(state.file).inbox.find(item => item.id === element.dataset.id && item.status === 'Open');
          if (item) host.review(item);
          break;
        }
        case 'dismiss': await update(file => resolve(file, [element.dataset.id], 'Dismissed')); break;
      }
    } catch (error) { state.error = error.message; refresh(); }
  }

  function change(target) {
    if (target.dataset.retrySource) { void retrySource(target.dataset.retrySource,target.files[0]); return true; }
    if (target.id === 'automation-files') { void processBatch(Array.from(target.files)); return true; }
    if (target.id === 'automation-auto-save') {
      const setting = target.checked;
      void update(file => ({ ...file, automation: { ...config(file), autoSave: setting } }));
      return true;
    }
    return false;
  }

  async function submit(form) {
    const values = Object.fromEntries(new FormData(form));
    if (!values.author?.trim() || !values.note?.trim() || !['Approved', 'Declined'].includes(values.status)) return;
    const id = form.dataset.id;
    const signature = form.dataset.evidence;
    state.openPlan = id;
    state.error = '';
    await update(file => {
      const auto = config(file);
      const current = recommendations(file).recommendations.find(item => item.id === id);
      if (!current || planSignature(current) !== signature) throw new Error('The proposal changed. Review the latest plan before recording a decision.');
      if (planReview(current, auto.planReviews)) throw new Error('A reviewer already recorded a decision for this proposal.');
      const decision = { id, title: current.title, signature, status: values.status, author: values.author.trim(), note: values.note.trim(), at: new Date().toISOString() };
      return { ...file, automation: { ...auto, planReviews: [decision, ...auto.planReviews] } };
    }, form);
  }

  globalThis.RelayAutomation = Object.freeze({ processing, connect, render, click, change, submit, resolve, queueDrafts, processMessages });
})();
