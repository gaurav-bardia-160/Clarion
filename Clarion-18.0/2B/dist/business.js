(() => {
  'use strict';
  const core = globalThis.RelayImpact;
  const intake = globalThis.RelayIntake;
  const memory = globalThis.RelayMemory;
  const actions = globalThis.RelayActions;
  const sourcing = globalThis.RelaySourcing;
  const handover = globalThis.RelayHandover;
  const shiftBoard = globalThis.RelayShiftBoard;
  const guides = globalThis.RelayProblemGuides;
  const firewall = globalThis.RelayFirewall;
  const verification = globalThis.RelayVerification;
  const commitments = globalThis.RelayCommitments;
  const services = globalThis.ClareonServices;
  const commands = file => services.workspace(file, globalThis.ClareonOperations.edition, services.actions);
  const docs = globalThis.ClareonDocuments;
  const documentView = globalThis.ClareonDocumentView;
  const transactions = globalThis.ClareonTransactions;
  const views = { financial:'Financial Intelligence', assistant:'AI Assistant', documents: 'Documents', transactions: 'Transaction history', privacy: 'Privacy review', 'my-work': 'My work', desk: 'Order desk', impact: 'Business impact', actions: 'Action queue', handover: 'Shift handover', guides: 'Problem guides',
    intake: 'Universal import', records: 'Business records', planning: 'Scenario planning', verification: 'Invoice verification',
    commitments: 'Commitments', suppliers: 'Supplier evidence' };
  const state = { mode: 'work', data: null, sample: null, staged: [], error: '', busy: false, notice: '', selected: '', typeFilter: '', query: '', issueFilter: 'Open', actionFilter: 'Active' };
  const personPreference = 'relay-work-person-v1';
  function savedPerson() {
    try { if(globalThis.ClareonCompany)return ''; return (localStorage.getItem(personPreference) ?? '').slice(0, 80); } catch { return ''; }
  }
  state.workPerson = savedPerson();
  state.attentionFilter = 'All';
  state.attentionLimit = 6;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('relay-business') : null;
  let host;
  let loading;
  let attentionCache;
  let searchCache;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const button = (label, action, data = '', primary = false) => `<button type="button" class="button ${primary ? 'button-dark' : 'button-outline'} button-small" data-business="${action}" ${data}>${label}</button>`;
  const option = (value, label, selected) => `<option value="${esc(value)}" ${selected ? 'selected' : ''}>${esc(label)}</option>`;
  const typeOptions = selected => Object.entries(core.types).map(([id, type]) => option(id, type.name, selected === id)).join('');
  const badge = (text, color = 'muted') => `<span class="badge ${color}">${esc(text)}</span>`;
  const info = (text, kind = '') => `<p class="business-notice ${kind}" role="status">${esc(text)}</p>`;
  const data = () => (state.mode === 'example' ? state.sample : state.data) ?? memory.blank();
  const impact = file => core.assess(file.records, file.events, file.decisions, file.reviewHistory);
  const byId = (file, id) => file.records.find(record => record.id === id);
  const summary = record => record?.label || 'Unlabelled record';
  const statusColor = status => ({ Documented: 'amber', Projected: 'blue', Possible: 'muted', Confirmed: 'green', Dismissed: 'muted', 'Action approved': 'green' })[status] ?? 'muted';
  const recordLink = (id, text) => `<a href="#records" class="business-link" data-business="record" data-record-id="${esc(id)}">${esc(text)}</a>`;
  const headline = (title, desc) => `<div class="business-head"><div><h1>${title}</h1><p>${desc}</p></div><div class="page-actions">${state.mode === 'example' ? `${badge('Example workspace', 'blue')} ${button('Reset demonstration','reset-example')} ${button('Return to working records', 'mode')}` : button('Try a linked example', 'mode')}</div></div>`;
  const ui = { esc, option, badge, button, headline, recordLink };
  const guideButton = issue => guides.topicFor(issue.kind) ? button('Open problem guide', 'open-guide', `data-kind="${esc(issue.kind)}"`) : '';

  function refresh() { if (host && (views[host.route()] || host.route() === 'overview')) host.refresh(); }
  function announce(text) { host.announce(text); }
  function loaded() {
    if (state.data || loading) return;
    loading = memory.load('work').then(file => { state.data = file; }, error => { state.error = `Local records are unavailable. ${error.message}`; state.data = memory.blank(); })
      .finally(() => { loading = null; refresh(); host?.searchUpdated?.(); });
  }
  if (channel) channel.onmessage = async () => {
    try {
      state.data = await memory.load('work');
      if (host?.route() === 'intake' && !state.staged.length && !state.busy && !document.querySelector('.business-form[data-dirty], .message-import[open], .intake-paste:focus-within, [data-queue-query]:focus, [data-queue-channel]:focus, [data-inbox-filter]:focus, .issue[open]')) refresh();
      if (host?.route() !== 'intake' && !state.busy && !state.editing && !document.querySelector('.business-form[data-dirty]')) refresh();
      host?.searchUpdated?.();
    } catch { /* The current view remains usable. */ }
  };

  async function commit(transform, success) {
    if (state.busy) return;
    const mode = state.mode;
    const origin = document.querySelector('.business-view');
    state.error = ''; state.notice = ''; state.busy = true;
    origin?.setAttribute('aria-busy', 'true');
    origin?.querySelector('.save-error')?.remove();
    let keepDraft = false;
    try {
      let before;
      const apply = file => { before = file; return transform(file); };
      if (mode === 'example') state.sample = apply(state.sample);
      else { state.data = await memory.write('work', apply); channel?.postMessage('updated'); }
      await success?.(before, mode === 'example' ? state.sample : state.data);
      if (state.notice) announce(state.notice);
    } catch (error) {
      state.error = error.message;
      if (error.name === 'StaleImportError' && mode === 'work') {
        try { state.data = await memory.load('work'); } catch { /* The original save error is still displayed. */ }
      }
      keepDraft = Boolean(origin?.isConnected && origin.querySelector('.business-form[data-dirty]'));
      if (keepDraft) {
        const reload = error.name === 'StaleRecordError' ? button('Reload saved record', 'reload-record') : '';
        origin.insertAdjacentHTML('afterbegin', `<div class="business-notice warn save-error"><p role="alert">${esc(error.message)}</p>${reload}</div>`);
        origin.querySelector('.save-error').scrollIntoView({ block: 'nearest' });
      } else announce(error.message);
    } finally {
      state.busy = false;
      origin?.setAttribute('aria-busy', 'false');
      if (!keepDraft) refresh();
    }
  }

  function editFields(kind, fields, index = '', locked = false) {
    return core.types[kind].fields.map(key => {
      const name = index === '' ? key : `${index}:${key}`;
      const id = `biz-${name}`;
      const compulsory = core.types[kind].required.includes(key);
      if (key === 'invoiceItems') return `<label class="record-field invoice-lines-editor" for="${id}"><span>Invoice lines</span>
        <textarea id="${id}" name="${esc(name)}" maxlength="24000" rows="4" aria-describedby="${id}-hint" ${locked ? 'disabled' : ''}>${esc(fields[key])}</textarea>
        <small id="${id}-hint">One line per row using pipes. Enter line number | purchase order | SKU | quantity | line subtotal before tax | quote number | freight included in line subtotal. Quote number and freight can be blank.</small></label>`;
      return `<label class="record-field" for="${id}"><span>${core.fieldLabels[key]}${compulsory ? ' *' : ''}</span><input id="${id}" name="${esc(name)}" value="${esc(fields[key])}" maxlength="500" ${locked ? 'disabled' : ''}></label>`;
    }).join('');
  }

  function changeNotice(file) {
    const effect = state.effect;
    if (!effect) return '';
    return `<section class="panel business-panel"><div class="panel-heading"><h2>Latest change impact</h2>${button('Dismiss', 'dismiss-effect')}</div><div class="business-body change-impact"><p><strong>${effect.affected.length}</strong> linked records · <strong>${effect.raised.length}</strong> new or changed findings · <strong>${effect.cleared.length}</strong> cleared</p>
      ${effect.affected.length ? `<ul class="plain-list">${effect.affected.slice(0, 8).map(record => `<li>${recordLink(record.id, `${core.types[record.type].name} · ${summary(record)}`)}</li>`).join('')}</ul>` : ''}
      ${effect.raised.length ? `<ul class="plain-list">${effect.raised.slice(0, 6).map(issue => `<li>${esc(issue.title)}${issue.exposure ? ` · ${esc(core.money(issue.exposure.cents, issue.exposure.currency))} ${esc(issue.exposure.label.toLowerCase())}` : ''}</li>`).join('')}</ul>` : ''}
      ${effect.cleared.length ? `<p>Cleared after the change: ${effect.cleared.map(issue => esc(issue.title)).join(' · ')}</p>` : ''}</div></section>`;
  }

  function impactPage(file) {
    const result = impact(file);
    const open = result.issues.filter(item => !item.decision);
    const list = result.issues.filter(item => state.issueFilter === 'All' || (state.issueFilter === 'Open' ? !item.decision : item.decision));
    const recorded = new Map();
    for (const issue of open.filter(item => item.kind === 'paid-excess')) recorded.set(issue.exposure.currency, (recorded.get(issue.exposure.currency) ?? 0) + issue.exposure.cents);
    const sum = [...recorded].filter(([, value]) => Number.isSafeInteger(value)).map(([currency, value]) => core.money(value, currency)).join(' · ');
    return `${headline('Business impact', 'Review problems across orders, suppliers, payments, and product records.')}
      <div class="stats business-stats" aria-label="Workspace totals">${[[open.length, 'Open findings'], [result.links.length, 'Record links'], [sum || '—', 'Recorded excess payments under review']].map(([value, label]) => `<div class="stat"><div><strong>${esc(value)}</strong><span>${label}</span></div></div>`).join('')}</div>
      ${changeNotice(file)}
      ${ClareonResolution.history(file,ui,result.issues)}
      <section class="panel business-panel"><div class="panel-heading"><h2>Resolution workspace</h2><div><a class="button button-outline button-small" href="#actions">Action queue</a>${result.issues.length ? button('Export findings', 'report') : ''}<a class="button button-dark button-small" href="#intake">Import records</a></div></div>
      <div class="business-body"><div class="issue-toolbar"><div class="filters" role="group" aria-label="Filter findings">${['Open', 'Reviewed', 'All'].map(value => `<button type="button" class="filter ${state.issueFilter === value ? 'active' : ''}" aria-pressed="${state.issueFilter === value}" data-business="issue-filter" data-value="${value}">${value}</button>`).join('')}</div><p>Estimates are listed per finding. Related amounts can overlap.</p></div>
      ${list.length ? `<div class="issue-list">${list.map(item => issueCard(item, file)).join('')}</div>` : `<div class="business-empty"><h3>${file.records.length ? 'No findings match this view' : 'Start with a document or spreadsheet'}</h3><p>${file.records.length ? 'Import more records or check a different review status.' : 'Import orders, invoices, quotes, or product records. Clarion will propose links and show their consequences for review.'}</p></div>`}</div></section>`;
  }

  function issueCard(issue, file) {
    return `<details class="issue" ${state.openIssue === issue.id ? 'open' : ''} data-issue="${esc(issue.id)}"><summary><span><strong>${esc(issue.title)}</strong>${issue.exposure ? `<small>${esc(issue.exposure.label)} · ${esc(core.money(issue.exposure.cents, issue.exposure.currency))}</small>` : ''}</span>${badge(issue.decision?.status || issue.certainty, statusColor(issue.decision?.status || issue.certainty))}<span class="issue-caret" aria-hidden="true">›</span></summary><div class="issue-detail">
      <h3>Evidence</h3><ul class="plain-list">${issue.evidence.map(item => `<li>${esc(item)}</li>`).join('')}</ul><div class="linked-records">${issue.ids.map(id => recordLink(id, summary(byId(file, id)))).join('')}</div>
      <h3>Recommended action</h3><p>${esc(issue.action)}</p>
      ${ClareonKnowledge.related(file,issue,ui)}${ClareonResolution.form(file,issue,ui)}
      <div class="shift-scope">${button('Track this action', 'open-action', `data-issue-id="${esc(issue.id)}"`)}${guideButton(issue)}${button('Prepare correction request', 'letter-new', `data-issue-id="${esc(issue.id)}"`)}</div>
      ${issue.decision ? `<p class="review-record"><strong>${esc(issue.decision.status)} by ${esc(issue.decision.author)}</strong><br>${esc(issue.decision.note)}</p>` : ''}
      <form class="business-form decision-form" data-business-form="decision" data-id="${esc(issue.id)}" data-evidence="${esc(issue.signature)}" data-reviewed-at="${esc(issue.decision?.at)}"><label>Decision<select name="status">${issue.decision ? option('Reopened', 'Reopen review', true) : ['Confirmed', 'Action approved', 'Dismissed'].map(value => option(value, value, false)).join('')}</select></label><label>Reviewer<input name="author" maxlength="80" required></label><label>Decision note<input name="note" maxlength="500" required></label><button class="button button-dark button-small">Save decision</button></form></div></details>`;
  }

  function actionRows(file) {
    return actions.build(file, { includeId: state.openAction }).filter(row => !state.actionOrder || row.orderIds.includes(state.actionOrder));
  }

  function visibleActions(rows) {
    return rows.filter(row => (!state.actionOwner || row.task?.assignee === state.actionOwner) &&
      (state.actionFilter === 'All' || (state.actionFilter === 'Overdue' ? row.overdue : state.actionFilter === 'Done' ? row.done : !row.done)));
  }

  function actionStatus(row) {
    return row.changed ? 'Evidence changed' : row.task?.status ?? 'Unassigned';
  }

  function actionPage(file) {
    const rows = actionRows(file);
    const visible = visibleActions(rows);
    const owners = [...new Set(rows.map(row => row.task?.assignee).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const order = byId(file, state.actionOrder);
    const totals = [[rows.filter(row => !row.done).length, 'Active'], [rows.filter(row => row.overdue).length, 'Overdue'], [rows.filter(row => !row.task?.assignee && !row.done).length, 'Unassigned']];
    return `${headline('Action queue', 'Assign follow-up work and track progress against the latest business findings.')}
      <div class="stats business-stats action-stats" aria-label="Action totals">${totals.map(([value, name]) => `<div class="stat"><div><strong>${value}</strong><span>${name}</span></div></div>`).join('')}</div>
      <section class="panel business-panel"><div class="panel-heading"><h2>${order ? esc([order.label, order.fields.sku].filter(Boolean).join(' · ')) : 'Follow-up actions'}</h2><div>${order ? button('Show all orders', 'all-actions') : ''}${visible.length ? button('Export actions', 'export-actions') : ''}</div></div>
      <div class="business-body"><div class="issue-toolbar"><div class="filters" role="group" aria-label="Filter actions">${['Active', 'Overdue', 'Done', 'All'].map(value => `<button type="button" class="filter ${state.actionFilter === value ? 'active' : ''}" aria-pressed="${state.actionFilter === value}" data-business="action-filter" data-value="${value}">${value}</button>`).join('')}</div>
      ${owners.length ? `<div class="business-form action-owner"><label>Assignee filter<select id="action-owner">${option('', 'Everyone', !state.actionOwner)}${owners.map(owner => option(owner, owner, state.actionOwner === owner)).join('')}</select></label></div>` : ''}</div>
      ${visible.length ? `<div class="issue-list">${visible.map(row => actionCard(file, row)).join('')}</div>` : `<div class="business-empty"><h3>No actions in this view</h3><p>${rows.length ? 'Change the filters to see other actions.' : 'Open business findings appear here automatically.'}</p></div>`}</div></section>`;
  }

  function actionCard(file, row) {
    const { issue, task } = row;
    const status = actionStatus(row);
    const nextStatus = row.changed && task?.status === 'Done' ? 'To do' : task?.status || 'To do';
    const due = task ? task.due : row.suggestedDue;
    const color = row.changed || row.overdue ? 'amber' : row.done ? 'green' : row.priority === 'Urgent' ? 'amber' : 'blue';
    const sourceStatus = row.cleared ? 'Cleared after a record change' : issue.decision?.status || issue.certainty;
    const links = [...new Set([...row.orderIds, ...issue.ids])].filter(id => byId(file, id)).map(id => recordLink(id, summary(byId(file, id))));
    const audit = (task?.history ?? []).slice().reverse().map(entry => {
      const when = new Date(entry.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
      return `<li><strong>${esc(entry.status)}</strong> · ${esc(entry.assignee || 'Unassigned')} · ${esc(when)}${entry.due ? ` · Due ${esc(entry.due)}` : ''}${entry.note ? `<p>${esc(entry.note)}</p>` : ''}</li>`;
    });
    const dueLabel = row.overdue ? 'Overdue since' : task ? 'Due' : 'Suggested due';
    return `<details class="issue" data-action-row="${esc(row.id)}" ${state.openAction === row.id ? 'open' : ''}><summary><span><strong>${esc(issue.title)}</strong><small>${esc([row.priority, task?.assignee, due && `${dueLabel} ${due}`, row.cleared && 'Source cleared'].filter(Boolean).join(' · '))}</small></span>${badge(status, color)}<span class="issue-caret" aria-hidden="true">›</span></summary>
      <div class="issue-detail"><p><strong>${esc(sourceStatus)}</strong> · ${esc(row.reason)}</p>${row.changed ? info('The evidence changed after this action was saved. Review it and record an update.', 'warn') : ''}
      ${issue.exposure ? `<p>${esc(issue.exposure.label)} · <strong>${esc(core.money(issue.exposure.cents, issue.exposure.currency))}</strong></p>` : ''}
      <ul class="plain-list">${issue.evidence.map(value => `<li>${esc(value)}</li>`).join('')}</ul><div class="linked-records">${links.join('')}</div>
      <h3>Recommended action</h3><p>${esc(issue.action)}</p>
      <div class="shift-scope">${row.cleared ? '' : button('Open finding', 'desk-issue', `data-issue-id="${esc(issue.id)}" data-reviewed="${Boolean(issue.decision)}"`)}
      ${!row.cleared && !row.done ? button('Add to handover', 'open-handover', `data-issue-id="${esc(issue.id)}"`) : ''}${guideButton(issue)}</div>
      <form class="business-form edit-form action-form" data-business-form="action" data-id="${esc(row.id)}" data-revision="${task?.revision ?? 0}" data-evidence="${esc(row.evidence)}" data-changed="${row.changed}">
        <div class="record-fields"><label>Assignee<input name="assignee" maxlength="80" value="${esc(task?.assignee)}"></label>
        <label>Follow-up due date<input name="due" type="date" value="${esc(due)}"></label>
        <label>Action status<select name="status" data-action-status>${actions.statuses.map(value => option(value, value, value === nextStatus)).join('')}</select></label>
        <label>Update note<input name="note" maxlength="500" ${row.changed || nextStatus === 'Done' ? 'required' : ''}></label></div>
        <button class="button button-dark button-small">Save action</button></form>
      ${audit.length ? `<details class="record-revisions"><summary>Action history</summary><ul class="plain-list">${audit.join('')}</ul></details>` : ''}</div></details>`;
  }

  function uniqueImports(rows) {
    const byKey = new Map();
    for (const row of rows) {
      const key = row.identity ?? row.id;
      const prior = byKey.get(key);
      if (prior && [...new Set([...Object.keys(prior.fields),...Object.keys(row.fields)])]
          .some(field=>prior.fields[field]!==row.fields[field]))
        throw new Error(`Conflicting values were extracted for ${row.label}. Exclude one copy or edit the records before saving.`);
      byKey.set(key,row);
    }
    return byKey;
  }

  function previewChanges(staged) {
    const file = data();
    const valid = staged.flatMap(doc => doc.analysis?.candidates ?? []).filter(item => item.included && !item.missing.length).map(item => item.record);
    if (!valid.length) return null;
    try {
      const trial = memory.save(file,[...uniqueImports(valid).values()]);
      const assessment = core.assess(trial.records,trial.events,trial.decisions,trial.reviewHistory);
      const index = memory.indexRecords(trial);
      const checks = new Map();
      for (const row of valid) if (['invoice','payment'].includes(row.type)) {
        const saved = index.get(row.identity ?? row.id);
        checks.set(row,globalThis.ClareonWorkflow.verify(trial,saved,assessment));
      }
      return {...memory.effect(file,trial,[],assessment),checks};
    } catch (error) { return {error:error.message}; }
  }

  function setupProposal(){
    const file=data();
    if(state.mode!=='work'||file.records.length||!state.staged.length)return '';
    const rows=state.staged.flatMap(doc=>doc.analysis?.candidates||[]).filter(c=>c.included);
    const accepted=rows.filter(c=>!c.missing.length).map(c=>c.record);
    let summary;
    try{
      const items=[...uniqueImports(accepted).values()];
      const preview=memory.save(file,items);
      const checks=core.assess(preview.records,preview.events,preview.decisions,preview.reviewHistory);
      const types=[...new Set(items.map(r=>r.type))];
      summary=types.map(t=>esc(t)+' × '+items.filter(r=>r.type===t).length).join(' · ')+
        '<p>'+checks.links.length+' possible links · '+checks.issues.length+' checks · '+(rows.length-accepted.length)+' incomplete · '+(accepted.length-items.length)+' repeated rows</p>'+
        checks.issues.slice(0,10).map(v=>'<p>'+esc(v.title)+'</p>').join('');
    }catch(e){summary='<p role="alert">'+esc(e.message)+'</p>';}
    const sources=state.staged.map(doc=>{
      const table=doc.automationId?null:intake.columns(doc.original??doc.input);
      const map=table?table.headers.map((h,i)=>h+' → '+((doc.mapped||table.keys)[i]||'Ignored')).join(' · '):'';
      return '<li>'+esc([doc.input.name,doc.analysis?.kind,map,doc.analysis?.error].filter(Boolean).join(' / '))+'</li>';
    }).join('');
    return '<section class="panel business-panel"><div class="business-body"><h2>Proposed workspace</h2><p>Preview only. Review the mappings and exceptions below. Save reviewed records to confirm. Policy changes require a separate decision.</p><ul>'+
      sources+'</ul>'+summary+'<p>Operating policy revision '+(file.operatingRules?.revision||0)+
      ' · Preview changes here or keep the current policy.</p>'+ClareonWorkflow.panel(file,ui).replace('data-business-form="operating-rules"','data-business-form="operating-rules" data-setup="yes"')
      .replace('Test against saved history','Preview against proposed records')
      .replace('Activate operating rules','Confirm policy for approval')+
      button('Cancel workspace preview','clear-inbox')+'</div></section>';
  }
  function intakePage() {
    const existing = memory.indexRecords(data());
    state.importSnapshot = existing;
    state.importVersion = data().version;
    const review = previewChanges(state.staged);
    const ready = state.staged.flatMap(doc => doc.analysis?.candidates ?? []).filter(item => item.included && !item.missing.length).length;
    return `${headline('Universal import', 'Add business records from PDFs, images, spreadsheets, or pasted text.')}
      ${!data().records.length&&state.mode==='work'?'<section class="panel business-panel"><div class="business-body"><h2>Start with one record</h2><details><summary>Import and setup guide</summary><ol><li>Choose one file below or paste an order with its order number. No directory is required.</li><li>Review the proposed type, fields and links. Clear any unwanted rows.</li><li>Confirm the selected records. Review exceptions on Overview before approving documents.</li></ol><p>Optional steps include importing contacts and products, then adding company details in Documents. Sample records stay separate.</p><details><summary>Device and company setup</summary><p>Windows 10 and 11 are targets. Use a current Chrome or Edge browser. This edition includes the CPU runtime and Qwen model. Allow space for the 1.48 GB application, company files and backups. No dedicated GPU is required. 8 GB is the minimum design target and 16 GB is recommended. Physical 8 GB qualification is pending.</p><p>Before importing company records, review access in Company and set approval thresholds in Records under Company operating rules. Local AI is optional.</p><a href="#records">Review company rules</a></details><a href="#documents">Set up document details</a></details></div></section>':''}
      <section class="panel business-panel"><div class="panel-heading"><h2>Import files or text</h2></div><div class="business-body intake-inputs"><label class="intake-drop" id="intake-drop"><strong>Drop or choose files</strong><span>PDF, PNG, JPG, WebP, XLSX, CSV, TSV, or TXT</span><input type="file" id="intake-files" multiple aria-label="Choose business files" accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.csv,.tsv,.txt" ${state.busy ? 'disabled' : ''}></label><form class="business-form intake-paste" data-business-form="paste"><label>Paste text<textarea name="text" rows="5" maxlength="1300000" placeholder="Paste an order, invoice, table, or notes…" required></textarea></label><button class="button button-outline button-small" ${state.busy ? 'disabled' : ''}>Analyse text</button></form></div></section>
      ${state.mode==='work'?globalThis.ClareonCompany?.inboxPanel?.()||'':''}
      ${globalThis.ClareonInbox.render(data(), ui, state.staged, state.inboxFilter, state.inboxPage,inboxProgress(),state.inboxSearch,state.inboxChannel)}
      ${state.mode==='work'?ClareonMessages.settingsPanel(data(),esc):''}
      ${globalThis.ClareonMessages.panel(state.mode === 'work',data().businessSelection,esc)}
      <details class="panel business-panel message-import"><summary>Review a voice note</summary>
      <form class="business-form edit-form business-body" data-business-form="voice">
      <label>Audio file<input type="file" required accept=".mp3,.wav,.ogg,.m4a,.opus,.webm" data-voice-file></label>
      <audio controls hidden preload="metadata"></audio>
      <label>Conversation or source reference<input required maxlength="120" name="reference"></label>
      <div class="record-fields"><label>Conversation ID (optional)<input name="thread" maxlength="120"></label><label>Speaker (optional)<input name="sender" maxlength="120"></label></div>
      <label>Manual transcript<textarea rows="5" name="transcript" required maxlength="12000"></textarea></label>
      <p role="status">Speech recognition is not configured. Choose a local file for manual transcription.</p>
      <p>Saved records include the source filename, reference and any conversation details above. The audio stays on your device.</p>
      <label class="auto-toggle"><input type="checkbox" required name="verified"> I checked this transcript against the recording</label>
      <p role="alert"></p><button class="button button-outline button-small">Review transcript</button></form></details>
      ${setupProposal()}
      ${state.staged.length ? `<section class="panel business-panel"><div class="panel-heading"><h2>Review extracted records</h2>${button('Clear inbox', 'clear-inbox')}</div><div class="business-body"><p class="muted-copy">Confirm the record type and key fields. Missing required fields stay in this inbox. Saving a specification creates a draft for separate approval.</p>
        ${state.staged.map((doc, index) => stagedDocument(doc, index, existing,review?.checks)).join('')}
        ${review?.error ? info(review.error,"warn") : review ? `<div class="import-impact"><strong>Projected impact of this import</strong><span>${review.affected.length} linked records · ${review.raised.length} new or changed findings · ${review.cleared.length} cleared</span>${review.raised.length ? `<ul class="plain-list">${review.raised.slice(0, 4).map(issue => `<li>${esc(issue.title)}</li>`).join('')}</ul>` : ''}</div>` : ''}
        ${state.mode==='work' && state.staged.some(doc=>!doc.automationId && doc.analysis.candidates?.some(item=>item.included)) ?
          '<p class="muted-copy">Keep included manual rows in the local inbox, including incomplete rows. Original files and excluded rows are left out.</p>' + button('Keep manual drafts for later','queue-drafts') : ''}
        ${state.staged.some(d=>d.automationId)?button('Keep review edits','keep-review'):''}
        ${state.mode==='work'&&state.staged.some(d=>d.input.text)?'<label>Keep selected source text with saved revisions<select data-retain-text><option value="">Off</option><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option></select></label><p>Only retain authorised text. Personal workspace storage is unprotected. Expired text is hidden and pruned at the next write. Backups remain separate.</p>':''}
        <button type="button" class="button button-dark" data-business="confirm-import" ${ready && !review?.error && !state.busy ? '' : 'disabled'}>Save ${ready} reviewed record${ready === 1 ? '' : 's'}</button></div></section>` : ''}`;
  }

  function mappingForm(doc, index) {
    if (doc.automationId) return '';
    const table = intake.columns(doc.original ?? doc.input);
    if (!table) return '';
    const saved = intake.preset(data(),table);
    const kind = (doc.mapped ? doc.analysis.kind : saved?.kind) || doc.analysis.kind || 'order';
    const keys = doc.mapped ?? saved?.keys ?? table.keys;
    const choices = [...new Set([...core.types[kind].fields, ...(kind === 'invoice' ? core.invoiceLineKeys : [])])];
    return `<details class="record-revisions"><summary>Map spreadsheet columns${saved ? ' (saved layout available)' : ''}</summary>
      <form class="business-form edit-form" data-business-form="mapping" data-index="${index}" data-preset="${esc(saved?.id ?? '')}">
      ${saved ? '<p>Same headings in the same order. Preview to apply these choices to this sheet.</p>' : ''}
      <label>Import as<select name="kind" data-map-kind>${typeOptions(kind)}</select></label>
      <div class="record-fields">${table.headers.map((title,i)=>`<label>${esc(title)}<select name="column" data-suggestion="${esc(keys[i])}">${option('','Ignore',!keys[i])}${choices.map(key=>option(key,core.fieldLabels[key],keys[i]===key)).join('')}</select></label>`).join('')}</div>
      <p class="muted-copy">Mapping re-reads this sheet and replaces its unsaved field edits. Check the preview before saving.</p><p role="alert"></p>
      <button class="button button-outline button-small">Preview mapping</button>
      <button class="button button-outline button-small" name="method" value="remember">Preview and remember layout</button>
      ${saved ? '<button class="button button-outline button-small" name="method" value="forget">Forget layout</button>' : ''}</form></details>`;
  }

  function stagedDocument(doc, index, existing,checks) {
    const result = doc.analysis;
    const title = [doc.input.name, doc.input.sheet].filter(Boolean).join(' · ');
    const localAI=globalThis.ClareonAiWorkspace.extractPanel(doc,index);
    if (result.error) return `<div class="stage-document"><strong>${esc(title)}</strong>${info(result.error, 'warn')}${mappingForm(doc,index)}${localAI}</div>`;
    return `<div class="stage-document"><div class="stage-heading"><div><strong>${esc(title)}</strong><p>${esc(result.classification.certainty)}${result.classification.clues.length ? ` · Matched fields: ${esc(result.classification.clues.map(key => core.fieldLabels[key]).join(', '))}` : ''}</p></div><label>Record type<select data-intake-type="${index}">${typeOptions(result.kind)}</select></label></div>
      ${mappingForm(doc,index)}${localAI}
      ${doc.input.message ? `<details class="record-revisions"><summary>Original message</summary><p class="source-message">${esc(doc.input.text)}</p></details>` : ''}
      ${doc.automationId ? `<p class="muted-copy">Automation review · ${esc(doc.reasons.join(' '))}</p>` : ''}
      ${result.notes.map(note => `<p class="muted-copy">${esc(note)}</p>`).join('')}${result.classification.certainty === 'Review classification' && !doc.input.forced ? `<p class="muted-copy">Also consider ${result.classification.alternatives.map(kind => esc(core.types[kind].name.toLowerCase())).join(' or ')}. Confirm the type and fields before including this import.</p>` : ''}
      ${result.candidates.map((item, row) => {
        const suggestion = globalThis.ClareonWorkflow.matchInvoice(data(),item.record);
        const saved = existing.get(item.record.identity ?? item.record.id);
        const { changes, formats } = saved ? globalThis.RelayRevisions.compare(saved, item.record) : { changes: [], formats: [] };
        const status = item.missing.length ? `Missing ${item.missing.map(key => core.fieldLabels[key]).join(', ')}`
          : !item.included ? 'Excluded' : changes.length ? 'Updates saved record' : formats.length ? 'Equivalent formats' : saved ? 'Already saved' : 'Ready for review';
        const color = item.missing.length || changes.length ? 'amber' : item.included && !saved ? 'green' : 'muted';
        const list = entries => `<ul class="plain-list">${entries.map(entry => `<li>${esc(entry.message)}</li>`).join('')}</ul>`;
        return `<details class="stage-row" ${state.openStage === `${index}-${row}` ? 'open' : ''}><summary>${esc(item.record.label || `Record ${row + 1}`)} ${badge(status, color)}</summary>
        ${checks?.get(item.record)?.length ? `<div class="import-impact"><strong>Selected records preview</strong><ul class="plain-list">${checks.get(item.record).map(note=>`<li>${esc(note)}</li>`).join('')}</ul></div>` : ''}
        ${suggestion ? button('Use approved ' + esc(Object.values(suggestion).join(' · ')), 'match-fields', `data-doc="${index}" data-row="${row}"`) : ''}
        ${changes.length ? `<div class="import-impact"><strong>Field changes if saved</strong>${list(changes)}</div>` : ''}
        ${formats.length ? `<details class="record-revisions"><summary>Equivalent values (${formats.length})</summary>${list(formats)}</details>` : ''}
        <form class="business-form edit-form" data-business-form="stage-edit" data-doc="${index}" data-row="${row}"><div class="record-fields">${editFields(result.kind, item.record.fields, `${index}-${row}`)}</div>
        <div class="page-actions"><button class="button button-outline button-small">Apply field edits</button>${button(item.included ? 'Exclude record' : 'Include record', 'toggle-row', `data-doc="${index}" data-row="${row}"`)}</div></form></details>`;
      }).join('') || '<p>No business rows were found.</p>'}</div>`;
  }

  function recordsPage(file) {
    const result = impact(file);
    const selected = byId(file, state.selected);
    const filtered = commands(file).execute('find', { ...state.recordFilters, type: state.typeFilter, query: state.query });
    const knownSuppliers = new Set(file.records.map(record => core.supplierKey(record.fields.supplier)).filter(Boolean));
    const confirmed = file.reviewHistory.filter(item => item.status === 'Confirmed');
    const uniqueReviews = [...new Map(confirmed.map(item => [item.id, item])).values()];
    const repeats = new Map();
    for (const item of uniqueReviews) {
      const key = `${item.kind}:${core.supplierKey(item.supplier)}`;
      const entry = repeats.get(key) ?? { title: item.title, supplier: item.supplier, count: 0 };
      entry.count += 1; repeats.set(key, entry);
    }
    return `${headline('Business records', 'Keep source references, approved specifications, transactions, and review decisions together.')}
      ${globalThis.ClareonDirectory.panel(file,ui)}
      ${globalThis.ClareonWorkflow.panel(file,ui)}
      ${state.mode === 'work' ? globalThis.ClareonRecovery.panel() : ''}
      ${changeNotice(file)}<div class="business-columns"><section class="panel business-panel"><div class="panel-heading"><h2>Record register</h2><div>${button('Add record', 'new-record')}<a class="button button-dark button-small" href="#intake">Import</a></div></div>
      <div class="business-body"><form class="business-form record-search" data-business-form="record-search"><label>Record type<select name="type">${option('', 'All records', !state.typeFilter)}${typeOptions(state.typeFilter)}</select></label><label>Search records<input name="query" maxlength="500" value="${esc(state.query)}" placeholder="Supplier, SKU, or reference"></label><button class="button button-outline button-small">Filter</button>
      <details class="record-filters" ${Object.values(state.recordFilters ?? {}).some(Boolean) ? 'open' : ''}><summary>More filters</summary><div class="record-fields">
      ${['customer','supplier','date','status','source'].map(key => `<label>Filter by ${esc(core.fieldLabels[key] || 'Source')}<input name="${key}" type="${key === 'date' ? 'date' : 'text'}" maxlength="160" value="${esc(state.recordFilters?.[key])}"></label>`).join('')}</div></details></form>
      ${filtered.length ? `<div class="table-wrap"><table class="record-table"><thead><tr><th>Reference</th><th>Type</th><th>Source</th></tr></thead><tbody>${filtered.slice(0, 100).map(record => `<tr><td>${recordLink(record.id, summary(record))}</td><td>${esc(core.types[record.type].name)}</td><td>${esc(record.source)}</td></tr>`).join('')}</tbody></table></div>${filtered.length > 100 ? '<p class="muted-copy">Showing 100 records. Narrow the search to find another record.</p>' : ''}` : '<p class="empty-copy">No records match this view.</p>'}</div></section>
      <section class="panel business-panel"><div class="panel-heading"><h2>Business memory</h2></div><div class="business-body memory-summary"><dl><div><dt>Approved specification baselines</dt><dd>${result.specsBySku.size}</dd></div><div><dt>Suppliers in transaction history</dt><dd>${knownSuppliers.size}</dd></div><div><dt>Recorded review decisions</dt><dd>${file.reviewHistory.length}</dd></div></dl>
        <h3>Recurring confirmed findings</h3>${[...repeats.values()].some(item => item.count > 1) ? `<ul class="plain-list">${[...repeats.values()].filter(item => item.count > 1).sort((a, b) => b.count - a.count).slice(0, 6).map(item => `<li><strong>${esc(item.title)}</strong><br>${esc(item.supplier || 'Across product or order records')} · ${item.count} distinct reviewed occurrences</li>`).join('')}</ul>` : '<p class="muted-copy">Repeated issues appear after reviewers confirm distinct occurrences.</p>'}
        ${file.reviewHistory.length ? `<h3>Latest decisions</h3><ul class="plain-list">${file.reviewHistory.slice(-4).reverse().map(item => `<li>${esc(item.status)} · ${esc(item.title)}<br><small>${esc(item.author)} · ${esc(item.note)}</small></li>`).join('')}</ul>` : ''}</div></section></div>
      ${state.editing || selected ? recordDetail(file, selected, result) : ''}`;
  }

  function recordDetail(file, record, result) {
    const kind = record?.type ?? state.newType ?? 'order';
    const related = record ? result.links.filter(item => item.a === record.id || item.b === record.id) : [];
    const history = record ? file.events.filter(item => item.id === record.id).slice(-8).reverse() : [];
    const checked = record && kind !== 'receipt' && (!['invoice', 'payment', 'quote'].includes(kind) || core.currencyOf(record.fields) === 'INR');
    const supplier = core.supplierKey(record?.fields.supplier);
    const transactions = supplier ? file.records.filter(item => core.supplierKey(item.fields.supplier) === supplier) : [];
    return `<section class="panel business-panel" id="business-record-detail" tabindex="-1"><div class="panel-heading"><h2>${record ? `${esc(core.types[kind].name)} · ${esc(summary(record))}` : 'New business record'}</h2><div>${record ? button('Trace transaction', 'trace', `data-record-id="${esc(record.id)}"`) : ''}${record?.type === 'order' ? button('Open in order desk', 'open-desk', `data-record-id="${esc(record.id)}"`) : ''}${record?.type === 'invoice' ? button('Verify invoice', 'open-verification', `data-record-id="${esc(record.id)}"`) : ''}${checked ? button('Open tool', 'run-legacy', `data-record-id="${esc(record.id)}"`) : ''}${record && !state.editing ? button('Edit record', 'edit-record') : ''}${button('Close', 'close-record')}</div></div><div class="business-body">
      ${state.editing ? `<form class="business-form edit-form" data-business-form="record-edit" data-record-id="${esc(record?.id)}" data-record-revision="${esc(record?.revision)}" data-record-kind="${esc(kind)}">
        ${record ? '' : `<div class="business-field"><label for="new-record-type">Record type</label><select id="new-record-type">${typeOptions(kind)}</select></div>`}<div class="record-fields">${editFields(kind, record?.fields ?? {})}</div><button class="button button-dark button-small">Save and check impact</button></form>` : `<dl class="field-readout">${Object.entries(record.fields).map(([key, value]) => `<div><dt>${esc(core.fieldLabels[key])}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`}
      ${record?.type==='packaging' && !state.editing ? ClareonQuality.panel(file,record,ui):''}
      ${record?.type === 'spec' ? (record.approved ? `<p>${badge('Approved baseline', 'green')}</p>` : `<form class="business-form decision-form" data-business-form="approve-spec" data-record-id="${esc(record.id)}" data-record-revision="${esc(record.revision)}"><p class="muted-copy">Approve this revision to use it as the comparison baseline. Existing approvals remain active until then.</p><label>Reviewer<input name="author" maxlength="80" required></label><label>Approval note<input name="note" maxlength="500" required></label><button class="button button-outline button-small">Approve specification</button></form>`) : ''}
      ${record?.origin ? `<details class="record-revisions"><summary>Source evidence</summary><ul class="plain-list">${Object.entries(record.origin).map(([key,value]) => `<li>${esc(key)} · ${esc(value)}</li>`).join('')}</ul></details>` : ''}
      ${record?.type === 'quote' && !state.editing ? verification.quotePanel(file, record, ui) : ''}
      ${transactions.length ? `<h3 class="record-subheading">Supplier history</h3><p class="muted-copy">${transactions.filter(item => item.type === 'quote').length} quotes · ${transactions.filter(item => item.type === 'invoice').length} invoices · ${transactions.filter(item => item.type === 'payment').length} payment records</p>
        ${button('Review supplier evidence', 'open-supplier', `data-supplier="${esc(supplier)}"`)}` : ''}
      ${related.length ? `<h3 class="record-subheading">Related records</h3><ul class="plain-list">${related.slice(0, 20).map(link => { const id = link.a === record.id ? link.b : link.a; return `<li>${recordLink(id, summary(byId(file, id)))} · ${esc(link.basis)} ${badge(link.confidence, link.confidence === 'Matched' ? 'green' : 'blue')}</li>`; }).join('')}</ul>` : ''}
      ${history.length ? `<details class="record-revisions"><summary>Revision history</summary><ul class="plain-list">${history.map(event => `<li><strong>${esc(event.type)}</strong> · ${esc(new Date(event.at).toLocaleString())}${event.changed?.length ? ` · ${esc(event.changed.slice(0, 8).map(key => `${core.fieldLabels[key]}: ${event.record.fields[key] || 'cleared'}`).join(' · '))}` : ''}${event.note ? `<br>${esc(event.author)} · ${esc(event.note)}` : ''}</li>`).join('')}</ul></details>` : ''}</div></section>`;
  }

  function deskPage(file) {
    const entries = globalThis.RelayOrderDesk.build(file);
    const chosen = entries.find(entry => entry.order.id === state.deskOrder) ?? entries[0];
    const head = headline('Order desk', 'Track quoted, received, and billed quantities alongside payment and product checks.');
    if (!chosen) return `${head}<section class="panel business-panel"><div class="panel-heading"><h2>No customer orders saved</h2><a href="#intake" class="button button-dark button-small">Import orders</a></div></section>`;
    const { order, stages, findings, ledger, sharedInvoices } = chosen;
    const visibleStatus = status => badge(status, status === 'Review needed' ? 'amber' : status === 'Awaiting records' ? 'blue' : status === 'Closed' ? 'muted' : 'green');
    return `${head}<section class="panel business-panel"><div class="panel-heading"><h2>Order line</h2><div class="desk-actions">${button('Confirm order by message','letter-new',`data-record-id="${esc(order.id)}"`)}${button('Draft customer quotation','offer-new',`data-record-id="${esc(order.id)}"`)}${button('Draft sales invoice','sale-new',`data-record-id="${esc(order.id)}"`)}${button('Trace transaction','trace',`data-record-id="${esc(order.id)}"`)}${button('Plan suppliers', 'desk-planning', `data-record-id="${esc(order.id)}"`)}${button('Order actions', 'open-action', `data-record-id="${esc(order.id)}"`)}${button('Start handover', 'open-handover', `data-order-id="${esc(order.id)}"`)}${button('Export order brief', 'desk-export', `data-record-id="${esc(order.id)}"`)}</div></div>
      <div class="business-body desk-summary"><div class="business-form"><label>Selected order line<select id="desk-order">${entries.map(entry => option(entry.order.id, `${summary(entry.order)} · ${entry.order.fields.sku || 'SKU not entered'} · ${entry.status}`, entry.order.id === order.id)).join('')}</select></label></div>
      <div><strong>${esc(order.fields.customer || 'Customer not entered')}</strong><p>${esc(order.fields.quantity || 'Unknown')} units · Needed by ${esc(order.fields.due || 'date not entered')}</p></div>${visibleStatus(chosen.status)}</div></section>
      ${receivingPanel(file, chosen)}
      ${sharedInvoices.length ? `<section class="panel business-panel"><div class="panel-heading"><h2>Invoices covering multiple order lines</h2></div><div class="business-body">
      <p class="muted-copy">Verify each document to see its line amounts, total, and payments.</p><div class="linked-records">
      ${sharedInvoices.map(record => button(esc(record.label), 'open-verification', `data-record-id="${esc(record.id)}"`)).join('')}</div></div></section>` : ''}
      <div class="business-columns desk-stages">${stages.map(stage => `<section class="panel business-panel"><div class="panel-heading"><h2>${esc(stage.title)}</h2>${visibleStatus(stage.status)}</div><div class="business-body">
        ${stage.collected.length ? `<ul class="plain-list desk-links">${stage.collected.map(record => `<li>${esc(core.types[record.type].name)} ${recordLink(record.id, summary(record))}</li>`).join('')}</ul>` : '<p class="muted-copy">No matched records yet.</p>'}
        ${stage.gaps.length ? `<p class="muted-copy">Waiting for ${esc(stage.gaps.join(', ').toLowerCase())}.</p>` : ''}${stage.issues.length ? `<p class="muted-copy">${stage.issues.length} open finding${stage.issues.length===1?'':'s'}.</p>` : ''}</div></section>`).join('')}</div>
      ${ledger.length ? `<section class="panel business-panel"><div class="panel-heading"><h2>Invoice and settlement totals</h2></div><div class="business-body"><div class="table-wrap"><table><thead><tr><th>Currency</th><th>Invoiced</th><th>Settled payments</th><th>Open balance</th><th>Excess paid</th></tr></thead><tbody>${ledger.map(entry => `<tr><td>${entry.currency}</td>${['invoiced','paid','open','excess'].map(key => `<td>${esc(core.money(entry[key], entry.currency))}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="muted-copy">Uses linked invoices and settled payments in the same currency. Open and excess amounts are calculated per invoice.</p></div></section>` : ''}
      <section class="panel business-panel"><div class="panel-heading"><h2>Open findings for this order</h2></div><div class="business-body">${findings.length ? `<div class="auto-list">${findings.map(issue => `<article class="auto-queue-row"><div><h3>${esc(issue.title)}</h3><p>${esc(issue.evidence[0])}</p></div>${button('Open finding', 'desk-issue', `data-issue-id="${esc(issue.id)}"`)}</article>`).join('')}</div>` : '<p class="muted-copy">No open findings among the linked records.</p>'}</div></section>`;
  }

  function receivingPanel(file, entry) {
    const { order, receiving, receipts } = entry;
    const suppliers = [...new Set([...receipts, ...entry.stages.flatMap(stage => stage.collected)].map(record => record.fields.supplier).filter(Boolean))];
    const defaults = globalThis.ClareonWorkflow.receiving(file,order);
    const draft = { supplier:defaults.supplier, receiver:state.workPerson, ...(state.receiptDraft?.order === order.id ? state.receiptDraft : {}) };
    const reference = order.fields.orderId && order.fields.sku;
    return `<section class="panel business-panel" id="goods-receiving"><div class="panel-heading"><h2>Goods receiving</h2><div>${reference ? button('Record delivery', 'receipt-form', `data-order-id="${esc(order.id)}"`) : button('Complete order details', 'record', `data-record-id="${esc(order.id)}"`)}</div></div>
      <div class="business-body">${receiving.length ? `<div class="table-wrap"><table><thead><tr><th>Supplier</th><th>Accepted</th><th>Rejected</th><th>Billed</th><th>Billing above receipts</th><th>Check</th></tr></thead>
        <tbody>${receiving.map(row => `<tr><td>${esc(row.supplier)}</td>${['accepted', 'rejected', 'billed', 'unmatched'].map(key => `<td>${esc(row[key] ?? 'Unknown')}</td>`).join('')}<td>${esc(row.status)}</td></tr>`).join('')}</tbody></table></div>
        <div class="linked-records">${receipts.map(record => recordLink(record.id, summary(record))).join('')}</div>` : '<p class="muted-copy">Record a delivery to compare accepted units with supplier invoices for this order line.</p>'}
      ${reference && state.receiptOrder === order.id ? `<form class="business-form edit-form delivery-form" data-business-form="record-delivery" data-order-id="${esc(order.id)}" data-revision="${order.revision}">
        ${state.receiptInvoice ? `<p class="muted-copy">Delivery evidence for invoice ${esc(summary(byId(file, state.receiptInvoice)))}. Enter the accepted and rejected counts from the receipt.</p>` : ''}
        ${defaults.remaining !== null ? `<p>${defaults.remaining} units remaining across this order line. Enter only inspected units.</p>` : ''}
        <div class="record-fields"><label>Delivery reference<input name="receiptId" required maxlength="100" value="${esc(draft.receiptId)}"></label>
        <label>Delivery supplier<input name="supplier" list="receiving-suppliers" required maxlength="160" value="${esc(draft.supplier)}"></label>
        <label>Accepted units<input name="accepted" type="number" min="0" step="1" required value="${esc(draft.accepted)}"></label>
        <label>Rejected units<input name="rejected" type="number" min="0" step="1" value="${esc(draft.rejected ?? '0')}"></label>
        <label>Delivery date<input name="date" type="date" required value="${esc(draft.date || actions.today())}"></label>
        <label>Received by<input name="receiver" maxlength="80" value="${esc(draft.receiver)}"></label></div>
        <datalist id="receiving-suppliers">${suppliers.map(name => `<option value="${esc(name)}"></option>`).join('')}</datalist>
        <div class="page-actions"><button class="button button-dark button-small">Save goods receipt</button>${button('Cancel', 'receipt-cancel')}</div></form>` : ''}</div></section>`;
  }

  function quotesFor(file, order) {
    if (!order) return [];
    const ids = new Set(impact(file).links.filter(link => link.confidence === 'Matched' && (link.a === order.id || link.b === order.id)).map(link => link.a === order.id ? link.b : link.a));
    return file.records.filter(item => item.type === 'quote' && ids.has(item.id) && !core.supplierHold(file,item.fields.supplier));
  }

  function planningPage(file) {
    const orders = file.records.filter(record => record.type === 'order');
    const chosen = orders.find(record => record.id === state.planOrder) ?? orders[0];
    const quotes = quotesFor(file, chosen);
    const head = headline('Scenario planning', 'Compare supplier quotes or find a split that can cover the order.');
    if (!chosen) return `${head}<section class="panel business-panel"><div class="panel-heading"><h2>No customer orders saved</h2><a href="#intake" class="button button-dark button-small">Import orders</a></div></section>`;
    return `${head}<section class="panel business-panel"><div class="business-body desk-summary"><div class="business-form business-field"><label for="plan-order">Order line</label><select id="plan-order">${orders.map(record => option(record.id, [summary(record), record.fields.sku].filter(Boolean).join(' · '), record.id === chosen.id)).join('')}</select></div><div><strong>${esc(chosen.fields.customer || 'Customer not entered')}</strong><p>${esc(chosen.fields.quantity || 'Unknown')} units · Needed by ${esc(chosen.fields.due || 'date not entered')}</p></div></div></section>
      <div class="page-actions">${[...new Map(quotes.map(q=>[core.supplierKey(q.fields.supplier),q.fields.supplier])).entries()].map(([key,name])=>button('History / '+esc(name),'open-supplier','data-supplier="'+esc(key)+'"')).join('')}</div>
      ${ClareonSurface.compare(file,chosen,impact(file),ui)}
      ${allocationPanel(file, chosen, quotes)}
      <section class="panel business-panel"><div class="panel-heading"><h2>Supplier comparison</h2></div><div class="business-body"><form class="business-form edit-form" data-business-form="scenario">
      <input type="hidden" name="order" value="${esc(chosen.id)}"><div class="record-fields"><label>Units needed<input name="quantity" type="number" min="1" step="1" value="${esc(state.planQuantity ?? chosen.fields.quantity)}" required></label><label>Order placement date<input name="start" type="date" value="${esc(state.planDate || actions.today())}" required></label>
      <label>Current quote<select name="quote">${quotes.map((record, i) => option(record.id, `${summary(record)} · ${record.fields.supplier}`, state.planQuote ? state.planQuote === record.id : i === 0)).join('')}</select></label>
      <label>Alternative quote<select name="alternative">${quotes.map((record, i) => option(record.id, `${summary(record)} · ${record.fields.supplier}`, state.planAlternative ? state.planAlternative === record.id : i === 1)).join('')}</select></label></div>
      <p class="muted-copy">Uses the saved prices and fees. Business-day estimates exclude weekends and use no holiday calendar.</p><button class="button button-dark button-small" ${quotes.length >= 2 ? '' : 'disabled'}>Compare scenarios</button>${quotes.length < 2 ? '<p class="muted-copy">Add two supplier quotes with the same purchase order and SKU.</p>' : ''}</form>
      ${state.scenario?.version === file.version ? scenarioReport(state.scenario) : state.scenario ? '<p class="muted-copy">Records changed. Run the comparison again for current totals.</p>' : ''}</div></section>`;
  }

  function allocationPanel(file, order, quotes) {
    const input = state.allocationInput ?? {};
    const included = input.ids ? new Set(input.ids) : null;
    const output = state.allocation;
    return `<section class="panel business-panel"><div class="panel-heading"><h2>Supplier allocation</h2>${output?.version === file.version && output.result.best ? button('Export allocation', 'export-allocation') : ''}</div><div class="business-body">
      ${quotes.length ? `<form class="business-form edit-form" data-business-form="allocation"><input type="hidden" name="order" value="${esc(order.id)}">
        <div class="record-fields allocation-fields"><label>Units to allocate<input name="quantity" type="number" min="1" step="1" value="${esc(input.quantity ?? order.fields.quantity)}" required></label>
        <label>Placement date<input name="start" type="date" value="${esc(input.start ?? actions.today())}" required></label>
        <div class="business-field"><label for="allocation-limit">Maximum suppliers</label><select id="allocation-limit" name="limit">${[1, 2, 3].map(n => option(n, n, n === (input.limit ?? 2))).join('')}</select></div></div>
        <details class="allocation-quotes" ${quotes.length > sourcing.maxQuotes ? 'open' : ''}><summary>Choose quotes (${quotes.length})</summary>${quotes.length > 1 ? `<div class="allocation-selection">${button('Select all', 'allocation-select', 'data-value="all"')}${button('Clear selection', 'allocation-select')}</div>` : ''}<div class="allocation-checks">${quotes.map(record => `<label><input type="checkbox" name="quotes" value="${esc(record.id)}" ${!included || included.has(record.id) ? 'checked' : ''}><span>${esc(record.fields.supplier)} · ${esc(summary(record))}</span></label>`).join('')}</div></details>
        <p class="muted-copy">Ranks plans by approved specification coverage, then delivered cost. Each supplier contributes one quote.</p>
        <button class="button button-dark button-small">Find allocation</button></form>` : '<p class="muted-copy">Save a supplier quote with the order reference and SKU to build a plan.</p>'}
      ${output?.version === file.version ? allocationReport(output) : output ? '<p class="muted-copy">Records changed. Run the allocation again for current totals.</p>' : ''}</div></section>`;
  }

  function allocationReport(output) {
    const { result, disruption } = output;
    const { best, single, saving, contribution } = result;
    const used = new Set(best?.allocations.map(row => row.quote.id) ?? []);
    const checks = result.offers.filter(offer => !used.has(offer.quote.id) && (offer.blocked.length || offer.available < result.quantity));
    const money = cents => core.money(cents, best.cost.currency);
    return `<div class="scenario-output allocation-output" aria-live="polite">
      ${best ? `<strong>${esc(money(best.cost.cents))} estimated delivered · ${result.quantity} units · ${best.allocations.length} supplier${best.allocations.length === 1 ? '' : 's'}</strong>
        ${saving > 0 ? `<p>${esc(money(saving))} less than the best single-supplier plan.</p>` : ''}
        ${single && best.allocations.length > 1 ? `<p>Best single-supplier estimate · ${esc(single.allocations[0].quote.fields.supplier)} · ${esc(money(single.cost.cents))}</p>` : ''}
        ${!single && best.allocations.length > 1 ? '<p>The selected quotes can cover the order together.</p>' : ''}
        <div class="table-wrap"><table><thead><tr><th>Quote</th><th>Units</th><th>Unit price</th><th>Freight</th><th>Delivered cost</th><th>Estimated arrival</th></tr></thead><tbody>${best.allocations.map(row => `<tr>
          <td>${recordLink(row.quote.id, `${row.quote.fields.supplier} · ${summary(row.quote)}`)}${row.caveats.length ? `<small>${esc(row.caveats.join(' · '))}</small>` : ''}</td><td>${row.units}</td><td>${esc(money(row.unit))}</td><td>${esc(money(row.fees))}</td><td>${esc(money(row.cost))}</td><td>${esc(row.eta)}</td></tr>`).join('')}</tbody></table></div>
        ${contribution ? `<p>Estimated contribution · ${esc(money(contribution.cents))}</p>` : ''}
        <p class="muted-copy">${!result.hasBaseline ? 'Confirm technical compatibility against an approved specification. ' : ''}Confirm stock and delivery before ordering. Estimates use listed costs and exclude holidays.</p>
        <form class="business-form record-search action-form" data-business-form="allocation-disruption">
          <div class="business-field"><label for="disruption-supplier">If a supplier becomes unavailable</label><select id="disruption-supplier" name="supplier">
          ${best.allocations.map(row => option(row.supplier, row.quote.fields.supplier, row.supplier === disruption?.supplier)).join('')}</select></div>
          <button class="button button-outline button-small">Test supplier disruption</button></form>${disruption ? disruptionReport(best, disruption) : ''}`
        : `<strong>No allocation calculated</strong><ul class="plain-list">${result.problems.map(problem => `<li>${esc(problem)}</li>`).join('')}</ul>`}
      ${checks.length ? `<details class="record-revisions"><summary>Quote checks (${checks.length})</summary><ul class="plain-list">${checks.slice(0, 24).map(offer => `<li>${recordLink(offer.quote.id, `${offer.quote.fields.supplier} · ${summary(offer.quote)}`)} · ${esc(offer.blocked.join(' · ') || `Can supply ${offer.available} of ${result.quantity} units on its own`)}</li>`).join('')}</ul>${checks.length > 24 ? '<p>Review a smaller quote selection to see the remaining checks.</p>' : ''}</details>` : ''}</div>`;
  }

  function disruptionReport(baseline, disruption) {
    const alternative = disruption.result.best;
    const money = value => core.money(value.cents, value.currency);
    const comparable = alternative?.cost.currency === baseline.cost.currency;
    const difference = comparable ? alternative.cost.cents - baseline.cost.cents : null;
    return `<div class="receipt-checks"><h3>Hypothetical · ${esc(disruption.name)} unavailable</h3>
      ${alternative ? `<p>Alternative delivered estimate · <strong>${esc(money(alternative.cost))}</strong>${difference !== null ? ` · ${esc(money({ cents: Math.abs(difference), currency: baseline.cost.currency }))} ${difference > 0 ? 'higher' : difference < 0 ? 'lower' : 'difference'}` : ''}</p>
        <ul class="plain-list">${alternative.allocations.map(row => `<li>${recordLink(row.quote.id, row.quote.fields.supplier)} · ${row.units} units · estimated ${esc(row.eta)}</li>`).join('')}</ul>`
        : `<p>No remaining selected plan covers the full order on time under the recorded terms.</p><ul class="plain-list">${disruption.result.problems.map(problem => `<li>${esc(problem)}</li>`).join('')}</ul>`}</div>`;
  }

  function scenarioReport(report) {
    const { result, first, second } = report;
    const present = value => value ? core.money(value.cents, value.currency) : 'Not comparable';
    const days = value => value === null ? 'Unknown' : value > 0 ? `${value} day(s) late` : 'Within due date';
    return `<div class="scenario-output"><strong>${result.difference ? `${esc(present({ ...result.difference, cents: Math.abs(result.difference.cents) }))} ${result.difference.cents > 0 ? 'more for the alternative' : result.difference.cents < 0 ? 'less for the alternative' : 'difference'}` : 'Cost difference unavailable'}</strong>${result.orderValue ? `<p>Order value for these units · ${esc(present(result.orderValue))}</p>` : ''}<div class="table-wrap"><table><thead><tr><th>Quote</th><th>Delivered cost</th><th>Shortfall</th><th>Lead time outcome</th><th>Estimated contribution</th></tr></thead><tbody>${[[first, result.first, result.quote], [second, result.second, result.alternative]].map(([record, cost, plan], index) => `<tr><td>${esc(record.fields.supplier)}</td><td>${esc(present(cost))}</td><td>${plan.shortage === null ? 'Unknown' : plan.shortage}</td><td>${days(plan.daysLate)}</td><td>${esc(present(result.contribution[index]))}</td></tr>`).join('')}</tbody></table></div><p class="muted-copy">Contribution uses order value less quoted delivered cost, before other costs and taxes.</p></div>`;
  }

  function render(view) {
    loaded();
    if (state.mode === 'work' && !state.data) return '<p role="status">Loading local business records…</p>';
    const file = data();
    const content = { financial:()=>ClarionFinance.render(file,ui,state), assistant:()=>ClareonSurface.assistant(file,ui,state,globalThis.ClareonAiWorkspace.section(file,ui),guided(file)), documents: () => documentView.render(file, ui, state), transactions: () => transactions.render(file, ui, state), privacy: () => globalThis.ClareonOperations.render(file, ui, state), 'my-work': () => globalThis.RelayMyWork.render(file, ui, state), desk: deskPage, impact: impactPage, actions: actionPage, intake: intakePage, records: recordsPage, planning: planningPage,
      handover: () => shiftBoard.render(file, ui, state), guides: () => guides.render(file, ui, state),
      verification: () => verification.render(file, ui, state), commitments: () => commitments.render(file, ui, state),
      suppliers: () => globalThis.RelaySuppliers.render(file, ui, state) }[view](file);
    return `<div class="business-view" aria-busy="${state.busy}">${state.error ? info(state.error, 'warn') : ''}${state.notice ? info(state.notice) : ''}${state.busy ? info('Processing local records…') : ''}${content}</div>`;
  }

  function guided(file) {
    if (!file || !state.guideCommands) return button('Guided commands','commands-open');
    const command=state.commandResult?.file===file?state.commandResult:null;
    const select=items=>'<select required name="id">'+items.map(row=>option(row.id,[row.label || row.number,row.fields?.sku,row.fields?.supplier || row.customer].filter(Boolean).join(' / '),false)).join('')+'</select>';
    const group=(label,rows,methods,fields='')=>rows.length?`<form class="business-form edit-form" data-business-form="command"><label>${label}${select(rows)}</label>
      ${fields}<div class="page-actions">${Object.entries(methods).map(([method,title])=>'<button class="button button-outline button-small" name="method" value="'+method+'">'+title+'</button>').join('')}</div></form>`:'';
    const records=type=>file.records.filter(r=>r.type===type);
    const cases=actions.build(file).filter(r=>!r.done && !r.cleared && !r.changed).map(row=>({id:row.id,label:row.issue.title+' / '+row.issue.ids.map(id=>byId(file,id)?.label).filter(Boolean).join(', ')}));
    return `<div class="business-body"><h3>Guided commands</h3>${button('Close commands','commands-close')}
      <p>Local previews use the current workspace. Select a source and review any proposed change.</p>
      ${command?'<div class="import-impact" role="status"><p class="letter-text">'+esc(command.text)+'</p>'+(command.preview?button('Confirm assignment','commands-assign'):'')+(command.id?button('Trace transaction','trace','data-record-id="'+esc(command.id)+'"'):'')+'</div>':''}
      <div class="business-columns">
      ${group('Order to review',records('order'),{position:'Check remaining units',compare:'Compare suppliers',invoice:'Prepare invoice',quotation:'Prepare quotation'})}
      ${group('Supplier invoice',records('invoice'),{verify:'Check invoice',simulate:'Simulate order change',correspondence:'Request evidence'},'<label>Proposed units for simulation<input name="quantity" inputmode="numeric"></label>')}
      ${group('Approved sales invoice',docs.current(file).filter(doc=>doc.kind===docs.sale && doc.status==='Approved'),{payments:'Review receipts',statement:'Draft statement'})}
      ${group('Open finding',cases,{assignment:'Preview assignment'},'<label>New assignee<input name="assignee" required maxlength="80"></label>')}
      <form class="business-form edit-form" data-business-form="command"><button class="button button-outline button-small" name="method" value="policies">Review policy settings</button></form>
      </div></div>`;
  }
  function runCommand(file,values) {
    const {id,method}=values;
    const result=commands(file).execute(method,method==='policies'?{}:method==='assignment'?{id,assignee:values.assignee}:method==='simulate'?{id,quantity:values.quantity}:{id});
    if (['invoice','quotation','correspondence','statement'].includes(method)) {
      state.documentDraft=docs.wording(file,result); host.navigate('documents'); return;
    }
    const money=n=>n===null?'Ledger check needed':core.money(n,result.currency);
    const messages={
      position:()=>[result.ordered ?? 'Unknown','ordered /',result.billed,'billed /',result.billable ?? 'Unknown','billable /',result.available ?? 'Unknown','available to order'].join(' '),
      verify:()=>[result.state,...result.checks.filter(c=>c.state!=='Verified').map(c=>c.name)].join(' / '),
      simulate:()=>result.from+' to '+result.quantity+' units / '+result.current+' to '+result.state+' / '+result.newIssues.length+' new or changed findings',
      assignment:()=>result.title+' / '+(result.previous || 'Unassigned')+' to '+result.assignee,
      payments:()=>result.number+' / Receipts '+money(result.received)+' / Credits '+money(result.credit)+' / Net due '+money(result.outstanding),
      policies:()=>['Operating rules '+(result.operating?'revision '+result.operating.revision:'defaults'),result.operating?.manager?'Manager '+result.operating.manager:'',
        result.invoice?'Invoice threshold '+core.money(result.invoice.cents,result.invoice.currency)+' from '+result.invoice.effective:'Default invoice checks'].filter(Boolean).join(' / '),
      compare:()=>result.offers.length+' offers evaluated. Check stock, fees and delivery in supplier planning.'
    };
    state.commandResult={file,text:messages[method](),id:['verify','simulate','position','compare'].includes(method)?id:null,preview:method==='assignment'?result:null};
    if (method==='compare') {state.planOrder=id;host.navigate('planning');} else refresh();
  }
  function renderOverview() {
    loaded();
    if (state.show) return globalThis.ClareonShowcase.panel(ui,state);
    const filter = state.attentionFilter;
    const file = state.mode === 'example' ? state.sample : state.data;
    const date = actions.today();
    if (file && (attentionCache?.file !== file || attentionCache?.date !== date)) {
      attentionCache = { file, date, result: globalThis.RelayAttention.build(file, { date }) };
    }
    const { cases:rows, sections } = attentionCache?.file === file && file ? attentionCache.result : { cases: [], sections: [] };
    const focus=state.decisionFocus || '';
    const scoped=rows.filter(row=>!focus || (focus==='mine'
      ? row.owners.some(owner=>owner.trim().toLowerCase()===state.workPerson.trim().toLowerCase()) : row[focus]));
    const selected = scoped.filter(row => filter === 'All' || row.group === filter);
    const labels = { record:'Review record', 'cash-review':'Review movement', trace:'Review order', 'note-new':'Prepare note', 'letter-new':'Draft confirmation', 'view-document':'Review document', 'open-verification': 'Verify invoice', 'open-action': 'Open action', 'open-commitment': 'Review commitment',
      'open-brief': 'Read handover', 'open-supplier': 'View supplier evidence' };
    const evidence = row => {
      if (!row.issues.length && !row.root) return '';
      const links = [...new Set(row.issues.flatMap(issue=>issue.ids))];
      const ref = 'data-record-id="'+esc(row.root)+'"';
      return `<details class="decision-detail"><summary>Evidence and actions${row.issues.length ? ' ('+row.issues.length+')' : ''}</summary>
        <div class="linked-records">${links.map(id=>recordLink(id,summary(byId(file,id)))).join('')}</div>
        ${row.issues.map(issue=>{
          const attrs='data-issue-id="'+esc(issue.id)+'"';
          return `<div class="decision-finding"><strong>${esc(issue.title)}</strong>
            <p>${esc([issue.decision?.status || issue.certainty,issue.task?.assignee || 'Unassigned',issue.task?.due,issue.task?.status==='Done'?'Task closed, finding still present':issue.task?.status].filter(Boolean).join(' / '))}</p>
            <ul class="plain-list">${issue.evidence.map(line=>'<li>'+esc(line)+'</li>').join('')}</ul>
            <p>${esc(issue.action)}</p>${ClareonKnowledge.related(file,issue,ui)}
            <p class="muted-copy">Resolution · ${esc(ClareonResolution.current(file,issue.id,issue).stage)}</p><div class="page-actions">
            ${button('Review evidence','desk-issue',attrs+' data-reviewed="'+Boolean(issue.decision)+'"')}
            ${button(issue.task?'Update follow-up':'Assign follow-up','open-action',attrs)}
            ${button('Draft correction','letter-new',attrs)}${button('Internal report','write-report','data-id="'+esc(issue.id)+'"')}${guideButton(issue)}</div></div>`;
        }).join('')}
        ${row.related.filter(item=>!item.issue).map(item=>'<p>'+esc(item.status+' / '+item.detail)+'</p>').join('')}
        <div class="page-actions">${button('Trace transaction','trace',ref)}
        ${byId(file,row.root)?.type==='invoice' && row.route!=='open-verification' ? button('Verify invoice','open-verification',ref) : ''}</div>
      </details>`;
    };
    const renderRow = row => {
      const key = { record:'record-id', 'cash-review':'id', trace:'record-id', 'note-new':'id', 'letter-new':'record-id', 'view-document':'id', 'open-verification': 'record-id', 'open-action': 'issue-id', 'open-commitment': 'commitment-id', 'open-brief': 'brief-id',
        'open-supplier': 'supplier' }[row.route];
      const tone = row.rank <= 1 ? 'amber' : row.rank <= 2 ? 'blue' : 'muted';
      return `<li class="attention-row" data-attention-row="${esc(row.key)}"><div class="attention-main"><div class="attention-meta">${badge(row.status, tone)}
        ${row.context ? `<span>${esc(row.context)}</span>` : ''}</div><h3>${esc(row.title)}</h3><p>${esc(row.detail)}</p>
        ${row.exposure ? `<small>${esc(row.exposure.label)} · ${esc(core.money(row.exposure.cents, row.exposure.currency))}</small>` : ''}${evidence(row)}</div>
        <div class="row-actions">${row.route === 'automation' ? '<a class="button button-outline button-small" href="#automation">Review imports</a>'
          : row.key.startsWith('short:') ? button('Record delivery','receive-short','data-id="' + esc(row.id) + '"') :
            button(labels[row.route], row.route, `data-${key}="${esc(row.id)}"`)}
        ${row.route==='open-commitment' && row.canWrite ? button('Draft follow-up','promiseLetter','data-id="'+esc(row.id)+'"') : ''}
        ${row.status==='Payment follow-up' ? button('Prepare payment reminder','remind','data-id="'+esc(row.id)+'"') : ''}
        ${row.follow ? button('Follow up','delivery-follow','data-id="' + esc(row.follow) + '"') : ''}
        </div></li>`;
    };
    if(!file)return '<p class="business-notice" role="status">Reading your workspace…</p>';
    return ClareonSurface.overview(file,ui,state,rows,date,`<section class="panel attention-panel" aria-labelledby="attention-title"><div class="panel-heading"><h2 id="attention-title">Needs attention</h2>
      <a class="business-link" href="#impact">All findings →</a></div>
      <div class="attention-body">${state.error ? info(state.error, 'warn') : ''}
      ${rows.length ? `<div class="decision-focus"><label>Focus on <select id="decision-focus">
        ${option('','All decisions ('+rows.length+')',!focus)}
        ${option('urgent','Top priorities',focus==='urgent')}
        ${option('unassigned','Findings needing an owner',focus==='unassigned')}
        ${option('unresolved','Closed tasks with live findings',focus==='unresolved')}
        ${state.workPerson?option('mine','Assigned to '+state.workPerson,focus==='mine'):''}
        </select></label><small>Related findings share one review. Amounts may overlap.</small></div>` : ''}
      ${state.data || state.mode === 'example' ? `${rows.length ? `<div class="filters attention-tabs" role="group" aria-label="Filter work priorities">
        ${sections.map(section => `<button class="filter ${section === filter ? 'active' : ''}" type="button" data-business="attention-filter"
          data-value="${esc(section)}" aria-pressed="${section === filter}">${esc(section)}
          <span>${section === 'All' ? scoped.length : scoped.filter(row => row.group === section).length}</span></button>`).join('')}</div>` : ''}
        ${selected.length ? `<ul class="attention-list">${selected.slice(0, state.attentionLimit).map(renderRow).join('')}</ul>`
          : '<p class="attention-empty">Nothing needs attention in this view.</p>'}
        ${selected.length > state.attentionLimit ? `<div class="attention-more">${button('Show more priorities', 'attention-more')}</div>` : ''}`
        : '<p class="attention-empty" role="status">Loading local work priorities…</p>'}</div></section>`,
      globalThis.ClareonAiWorkspace.section(file,ui),guided(file),globalThis.ClareonBriefing.render(file,ui,state,date),ClareonMaster.changePanel(file,ui));
  }

  function findRecords(query,ranker) {
    loaded();
    const searchable = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{Letter}\p{Mark}\p{Number}]+/gu, ' ').trim();
    const scope=query.trim().match(/^(record|document|commitment|guide|finding|task|revision|knowledge|email|message|source):\s*/i);
    const kind=scope?.[1].toLowerCase();
    const input = searchable(scope ? query.trim().slice(scope[0].length) : query);
    if (!scope && input.length < 2) return [];
    const file = state.mode === 'example' ? state.sample : state.data;
    if (!file) return [];
    const date=RelayActions.today();
    if (searchCache?.file !== file || searchCache.date!==date) {
      const channelScope=origin=>{
        const channel=String(origin?.channel||'').toLowerCase();
        if(['gmail','email','e-mail','outlook'].includes(channel))return 'email';
        return channel.includes('whatsapp')||['sms','message','chat'].includes(channel)?'message':'';
      };
      const index = file.records.map(record => {
        const f = record.fields;
        const lines = record.type === 'invoice' && f.invoiceItems ? core.invoiceDetails(record).rows : [];
        const references = [record.label, f.invoiceId, f.orderId, f.sku, f.quoteId, f.receiptId, f.paymentId,
          ...lines.flatMap(({ fields }) => [fields.orderId, fields.sku, fields.quoteId])].filter(Boolean);
        const compact = value => searchable(value).replaceAll(' ', '');
        const aliases=['Customer','Supplier'].flatMap(type=>f[type.toLowerCase()]?ClareonDirectory.aliasesFor(file,type,f[type.toLowerCase()]).flatMap(a=>[a.alias,a.canonical]):[]);
        const description = [core.types[record.type]?.name, f.supplier || f.customer, f.sku].filter(Boolean).join(' · ');
        return { channelScope:channelScope(record.origin), id: record.id, title: summary(record), details: description, direct: compact(record.label),
          refs: [...new Set(references.map(compact))], text: searchable([description,...aliases, f.title, record.source, ...Object.values(record.origin ?? {}), f.status, f.date, f.due, ...references].filter(Boolean).join(' ')),
          updated: record.updated || '' };
      });
      function add(kind,id,title,details,terms,updated) {
        const direct=searchable(title).replaceAll(' ','');
        index.push({kind,id,title,details,direct,refs:[direct],text:searchable([title,details,...terms].join(' ')),updated:updated || ''});
      }
      const current=new Map(file.records.map(row=>[row.id,row.revision]));
      for(const event of file.events) if(event.record && event.record.revision<current.get(event.id))
        add('revision',event.id,event.record.label+' v'+event.record.revision,'Historical record / '+event.record.source,Object.values(event.record.fields),event.at);
      for(const source of ClareonMaster.evidence(file))for(const r of source.records){
        if(!current.has(r.id))continue;
        add('record',r.id,source.name,(source.origin?.channel||'Supporting document')+' / revision '+r.revision,[source.text,...Object.values(source.origin||{})],source.at);
        Object.assign(index.at(-1),{support:true,channelScope:channelScope(source.origin)});
      }
      for(const decision of [...file.reviewHistory,...(file.resolutions||[])])if(decision.ids?.[0])
        add('record',decision.ids[0],decision.title||'Decision',decision.stage||decision.status,[decision.note,decision.author],decision.at);
      for(const entry of file.cashJournal||[])for(const line of entry.lines)
        add('document',line.id,entry.reference,entry.type+' / '+entry.status,[entry.amount,entry.currency,line.number],entry.at);
      for(const entry of file.directory?.entries||[]){
        const related=file.records.find(r=>entry.type==='Product'?r.fields.sku===entry.sku:entry.name===r.fields[entry.type.toLowerCase()]);
        if(related)add('record',related.id,entry.name,entry.type+' / Directory',[entry.email,entry.sku,entry.terms,entry.address,entry.shipping],entry.at);
      }
      for(const row of file.knowledge || []) if(ClareonKnowledge.status(file,row)==='Approved')
        add('knowledge',row.id,row.title,row.kind+' / '+row.value,[row.body,row.proof,row.reviewer],row.at);
      for (const doc of docs.current(file)) add('document',doc.id,doc.subject || doc.number,
        [doc.kind,doc.status,doc.kind===docs.purchase?doc.seller:doc.customer || doc.recipient].filter(Boolean).join(' / '),
        [doc.number,doc.order,doc.quoteNumber,doc.text,doc.terms,doc.shipping,...(doc.lines ?? []).map(line=>line.sku)],doc.at);
      for (const item of commitments.build(file)) add('commitment',item.id,item.summary,
        ['Commitment',item.supplier,item.orderId,item.status].filter(Boolean).join(' / '),[item.due,item.kind],item.at);
      for (const [key,guide] of Object.entries(file.problemGuides ?? {}))
        add('guide',key,guide.title,'Company guide / '+guide.author,[...guide.steps,guide.escalate],guide.updatedAt);
      const graph=impact(file);
      const refs=new Map(file.records.map(record=>[record.id,record.label]));
      for (const issue of graph.issues) add('finding',issue.id,issue.title,
        [issue.decision?.status || issue.certainty,...issue.ids.map(id=>refs.get(id)).slice(0,3)].join(' / '),
        [...issue.evidence,issue.supplier],issue.decision?.at);
      for (const [id,task] of Object.entries(file.actions ?? {})) if (task.issue)
        add('task',id,task.issue.title,['Task',task.status,task.assignee,task.due].filter(Boolean).join(' / '),
          [task.note,...task.issue.ids.map(key=>refs.get(key))],task.at);
      searchCache = { file, index, date };
    }
    const words = input.split(' '), compact = input.replaceAll(' ', '');
    const matches = [];
    const concepts=ClareonMaster.semanticQuery(input);
    const inScope=row=>!kind || (kind==='source'?row.support:['email','message'].includes(kind)?row.channelScope===kind:(row.kind||'record')===kind);
    for (const row of searchCache.index) {
      if (!inScope(row)) continue;
      const score = !input ? 1 : row.direct === compact ? 4 : row.refs.includes(compact) ? 3 : row.refs.some(ref => ref.startsWith(compact)) ? 2
        : words.every(word => row.text.includes(word)) ? 1 : 0;
      if (score) matches.push({ ...row, score });
      else if(ClareonMaster.semanticMatch(concepts,row.text)){
        matches.push({...row,score:0.75,details:'Related business term / '+row.details});
      }
      else if (/^\p{L}{5,40}$/u.test(input) && row.text.split(' ').some(token=>{
        if (!/^\p{L}+$/u.test(token) || token.length!==input.length) return false;
        let differences=0;
        for(let i=0;i<input.length;i++) if(token[i]!==input[i] && ++differences>1) return false;
        return differences===1;
      })) matches.push({...row,score:0.5,details:'Possible spelling match / '+row.details});
    }
    if(ranker){
      const pool=searchCache.index.filter(inScope);
      const exact=matches.filter(r=>r.score>=3).sort((a,b)=>b.score-a.score);
      const ranked=ClareonMaster.rank(pool,ranker,input);
      return [...exact,...ranked.filter(r=>!exact.some(e=>r.id===e.id&&r.kind===e.kind))].slice(0,8);
    }
    return matches.sort((a, b) => b.score - a.score || b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title)).slice(0, 8);
  }
  function stage(input, forced) {
    const analysis = intake.inspect(input, forced);
    const selected = analysis.classification?.certainty !== 'Review classification' || Boolean(forced);
    analysis.candidates?.forEach(item => {
      item.included = selected;
      if (input.message) item.record.origin = globalThis.ClareonInbox.provenance(input);
    });
    return { input, analysis };
  }
  function fromTool(inputs) {
    state.staged.push(...inputs.map(input => stage(input, input.forced)));
    host.navigate('intake');
  }
  function reviewAutomation(ticket, navigate = true) {
    if (state.mode === 'example' && state.staged.length) throw new Error('Save or clear the example import before opening a working record.');
    if (state.mode === 'example') { state.mode = 'work'; state.effect = null; state.selected = ''; }
    const index = state.staged.findIndex(doc => doc.automationId === ticket.id);
    if (index < 0) {
      const analysis = structuredClone(ticket.analysis);
      if (ticket.input.origin) for (const candidate of analysis.candidates ?? []) candidate.record.origin = ticket.input.origin;
      state.staged.push({ input: ticket.input, analysis, automationId: ticket.id, editVersion:ticket.editVersion||0, reasons: globalThis.ClareonWorkflow.intakeReasons(ticket) });
      state.openStage = `${state.staged.length - 1}-0`;
    } else state.openStage = `${index}-0`;
    if (navigate) host.navigate('intake');
  }
  function inboxProgress(){
    return { ...(!state.sample||state.mode==='work'?globalThis.RelayAutomation?.processing?.():{}),manual:state.manualPending||0 };
  }
  async function reloadInbox(){
    applyPendingImportEdits();
    state.data=await memory.load('work');
    refresh();
  }
  async function queueDesktop(id,job){
    if(state.busy||state.mode!=='work')throw Error('Open the working inbox before adding desktop jobs.');
    const file=job.binary?new File([Uint8Array.from(atob(job.binary),c=>c.charCodeAt(0))],job.name):null;
    const inputs=!file?[{name:job.name,text:job.text}]:/\.xlsx$/i.test(job.name)?await intake.workbook(file):[{name:job.name,...await host.read(file)}];
    const docs=inputs.map(input=>{
      const doc=stage({...input,message:{channel:'Company folder',reference:id}});
      if(!doc.analysis.candidates?.length)throw Error('Use manual review to check the source and map unreadable rows.');
      for(const c of doc.analysis.candidates)c.included=true;
      return doc;
    });
    await ClareonCompany.transaction('work',current=>RelayAutomation.queueDrafts(current,docs,id),id);
    channel?.postMessage('updated');
  }
  async function files(list) {
    if (!list.length || state.busy) return;
    applyPendingImportEdits();
    state.manualPending=Math.min(list.length,12);state.error = ''; state.notice = ''; state.busy = true; refresh();
    for (const file of Array.from(list).slice(0, 12)) {
      try {
        const inputs = /\.xlsx$/i.test(file.name) ? await intake.workbook(file) : [{ name: file.name, ...(await host.read(file)) }];
        state.staged.push(...inputs.map(input => stage(input)));
      } catch (error) { state.staged.push({ input: { name: file.name }, analysis: { error: error.message } }); }
    }
    state.manualPending=0;
    if (list.length > 12) state.notice = 'The first 12 files were read. Add the remaining files in another batch.';
    state.busy = false; refresh();
  }

  function focusDetail() { document.getElementById('business-record-detail')?.focus(); }
  function focusCard(attribute, id, page) {
    setTimeout(() => {
      if (host.route() !== page) return;
      const card = [...document.querySelectorAll(`[data-${attribute}]`)].find(node => node.getAttribute(`data-${attribute}`) === id);
      card?.querySelector('summary')?.focus({ preventScroll: true });
      card?.scrollIntoView({ block: 'start' });
    }, 60);
  }

  function requireRecordVersion(file, id, revision) {
    const record = byId(file, id);
    if (record && (record.revision ?? 0) === Number(revision)) return;
    const error = new Error('A newer version was saved while this form was open. Your draft is still here. Reload the saved record before applying your edits.');
    error.name = 'StaleRecordError';
    throw error;
  }

  async function reloadRecord() {
    try { if (state.mode === 'work') state.data = await memory.load('work'); }
    catch (error) { announce(error.message); return; }
    state.error = '';
    refresh();
    focusDetail();
  }

  function applyStagedEdits(form, include = false) {
    const { doc, row } = form.dataset;
    const result = state.staged[doc].analysis;
    const item = result.candidates[row];
    const fields = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key.split(':')[1], value]));
    item.record = { ...core.makeRecord(result.kind, fields, item.record.source), origin: item.record.origin ?? result.origin };
    item.missing = core.missing(result.kind, fields);
    if (include) item.included = true;
    state.openStage = `${doc}-${row}`;
  }

  function applyPendingImportEdits(except) {
    const forms = [...document.querySelectorAll('form[data-business-form="stage-edit"][data-dirty]')]
      .filter(form => form !== except);
    forms.forEach(form => applyStagedEdits(form));
    return forms.length > 0;
  }

  function input(target) {
    if(target.matches('[data-queue-query]')){
      const pos=target.selectionStart;
      state.inboxSearch=target.value;state.inboxPage=1;
      target.closest('section').outerHTML=ClareonInbox.render(data(),ui,state.staged,state.inboxFilter,1,inboxProgress(),state.inboxSearch,state.inboxChannel);
      const next=document.querySelector('[data-queue-query]');next?.focus({preventScroll:true});next?.setSelectionRange(pos,pos);return;
    }
    if (target.form?.dataset.businessForm==='operating-rules'){delete target.form.dataset.preview;target.form.querySelector('[data-policy-results]').textContent='';}
    if (target.form?.dataset.businessForm === 'backup') globalThis.ClareonRecovery.reset(target.form);
    if (target.form?.dataset.businessForm === 'document') documentView.updateTotal(target.form, state.documentDraft);
    const form = target.closest('form[data-business-form="stage-edit"]');
    if (!form) return;
    const save = document.querySelector('[data-business="confirm-import"]');
    const candidate = state.staged[form.dataset.doc]?.analysis.candidates?.[form.dataset.row];
    if (save?.disabled && candidate?.included && !state.busy) {
      save.textContent = 'Review edited fields';
      save.disabled = false;
    }
  }

  function beginDocument(kind, id, issueId, previous) {
    try {
      const operation = kind===docs.sale ? 'invoice' : kind===docs.quotation ? 'quotation' : kind===docs.purchase ? 'purchase' : kind==='convert' ? 'convert' : 'correspondence';
      const draft = previous && kind===docs.sale ? docs.prepare(data(),id,previous.id)
        : previous && kind===docs.purchase ? docs.buy(data(),id,previous.id) : commands(data()).execute(operation, { id, issueId });
      if (previous) Object.assign(draft, { id: previous.id, revision: previous.revision, number: previous.number });
      state.documentDraft = docs.wording(data(),draft);
      state.error = ''; state.notice = '';
      host.navigate('documents');
    } catch (error) { state.error = error.message; refresh(); }
  }

  async function useDocument(element, action) {
    try {
      const mode = state.mode;
      const file = mode === 'example' ? state.sample : await memory.load('work');
      if (state.mode !== mode || !element.isConnected) return;
      const item = docs.current(file).find(row => row.id === element.dataset.id);
      if (!item || item.revision !== Number(element.dataset.revision)) throw new Error('This document changed. Reopen the latest revision.');
      if (mode === 'work') state.data = file;
      if (action === 'document-edit') {
        if (docs.stale(file,item) && item.promiseId) {
          state.documentDraft={...docs.wording(file,docs.commitmentLetter(file,item.promiseId)),id:item.id,revision:item.revision};
          refresh(); return;
        }
        if (docs.stale(file,item) && item.saleId) {
          const fresh=item.kind==='Payment statement'?docs.statement(file,item.saleId):globalThis.ClareonWorkflow.reminder(file,item.saleId);
          state.documentDraft={...docs.wording(file,fresh),id:item.id,revision:item.revision};
          refresh(); return;
        }
        if (docs.stale(file,item) && item.delivery) throw new Error('Prepare a new message from the current invoice or quotation.');
        if (docs.stale(file, item)) beginDocument(item.kind, item.root, item.issueId, item);
        else { state.documentDraft = structuredClone(item); refresh(); }
        return;
      }
      if (item.status !== 'Approved' || docs.stale(file, item)) throw new Error('Review the current evidence before exporting.');
      if(globalThis.ClareonCompany && action!=='document-export'){
        await ClareonCompany.exportCheck(file,action);
        if(!element.isConnected||state.mode!==mode)return;
      }
      if (action === 'document-export') host.export(item.returnId ? item.kind==='Credit note'?'credit-note.csv':'debit-note.csv' : item.internal?'internal-review.csv':item.kind===docs.quotation ? 'customer-quotation.csv' : item.kind===docs.purchase ? 'purchase-order.csv' : item.lines ? 'sales-invoice.csv' : 'correspondence.csv', docs.rows(item),file);
      if (action === 'document-copy') { await navigator.clipboard.writeText(item.text); announce('Message copied.'); }
      if (action === 'document-print') window.print();
    } catch (error) { state.error = error.message; refresh(); }
  }

  function click(element) {
    const action = element.dataset.business;
    if ((state.busy || state.commitmentBusy) && ['mode', 'confirm-import', 'clear-inbox', 'toggle-row'].includes(action)) return;
    const file = data();
    switch (action) {
      case 'clear-evaluation':
        if(confirm('Remove all local evaluation snapshots and labels? Downloaded copies are separate.'))
          commit(current=>({...current,riskReviews:[]}),()=>{state.notice='Evaluation labels removed.';});
        break;
      case 'write-ack': case 'write-renew': case 'write-package': case 'write-credit': case 'write-approval': case 'write-report': case 'write-revision':
        try {
          state.documentDraft=docs.wording(file,globalThis.ClareonLetters.compose(file,action.slice(6),element.dataset.id));
          state.error=''; state.notice=''; host.navigate('documents');
        } catch(error) {state.error=error.message;refresh();}
        break;
      case 'knowledge-new':
        Object.assign(state,{knowledgeEdit:'',knowledgeSource:element.dataset.source,knowledgeIssue:element.dataset.id});
        host.navigate('guides');break;
      case 'knowledge-edit': state.knowledgeEdit=element.dataset.id;refresh();break;
      case 'commands-open': case 'commands-close':
        state.guideCommands=action==='commands-open'; state.commandResult=null; refresh(); break;
      case 'commands-assign': {
        const result=state.commandResult;
        if (result?.preview && result.file===file)
          commit(current=>services.workspace(current,globalThis.ClareonOperations.edition,['assignment','assign']).commitAssignment(result.preview,'Confirm assignment'),
            ()=>{state.commandResult=null;state.guideCommands=false;state.notice='Assignment saved.';});
        break;
      }
      case 'show-start': {
        const run={loading:true};
        state.show=run; refresh();
        globalThis.ClareonShowcase.scenario().then(result=>{
          if (state.show===run) {state.show={data:result,index:0}; refresh();}
        }).catch(error=>{if (state.show===run) {state.show={error:error.message}; refresh();}});
        break;
      }
      case 'show-review': {
        const r=state.show?.data;
        if(r&&!r.reviewed&&state.show.index===4){
          const next=RelayFirewall.reviewInvoice(r.reviewCopy,r.bad.id,{author:'Sample reviewer',note:'Correction matches the revised order and receipt.',signature:r.after.signature,status:'Approved'});
          r.reviewed=next.invoiceReviews.at(-1);refresh();
        }
        break;
      }
      case 'show-stop': state.show=null; refresh(); break;
      case 'show-back': case 'show-next':
        if (state.show?.data) state.show.index=Math.max(0,Math.min(5,state.show.index+(action==='show-next'?1:-1)));
        refresh(); break;
      case 'search-result': {
        const id=element.dataset.finderRecord;
        const action=element.dataset.finderKind;
        if(action==='revision'){state.transaction=id;state.timelineScope='';host.navigate('transactions');break;}
        if(action==='knowledge'){state.knowledgeFocus=id;host.navigate('guides');break;}
        if (action==='guide') {
          Object.assign(state,{guideTopic:id,guideQuery:'',error:'',notice:''});
          host.navigate('guides'); break;
        }
        const business={document:'view-document',task:'open-action',finding:'desk-issue',commitment:'open-commitment',record:'record'}[action];
        if (business) click({dataset:{business,id,issueId:id,recordId:id,commitmentId:id,reviewed:String(Boolean(file.decisions?.[id]))}});
        break;
      }
      case 'brief-mode': state.briefMode=element.dataset.mode;state.openBriefing=true;refresh();break;
      case 'brief-scope': state.briefMine = !state.briefMine; state.openBriefing = true; refresh(); break;
      case 'cash-review': state.cashOpen=true;state.documentDraft=null;host.navigate('documents');break;
      case 'view-document': state.cashOpen=false;state.documentDraft = null; state.documentId = element.dataset.id; host.navigate('documents'); break;
      case 'restore-backup': {
        const incoming = globalThis.ClareonRecovery.preview(element.form);
        if (state.mode !== 'work' || !incoming) break;
        commit(current => globalThis.ClareonRecovery.restore(current, incoming), () => { state.notice = 'Workspace restored. Review automation settings before resuming.'; });
        break;
      }
      case 'inbox-finance': {
        if (state.mode!=='work') break;
        const tickets = globalThis.ClareonWorkflow.liveTickets(file,file.automation.inbox.filter(row=>
          row.status==='Open' && !state.staged.some(doc=>doc.automationId===row.id)));
        const key = tickets.find(row=>row.id===element.dataset.id)?.financeGroup;
        const group = key ? tickets.filter(row=>row.financeGroup===key) : [];
        if (group.length<2 || group.length>50) {
          state.error = 'Check the current matches and inspect individual records for groups over 50.';
        } else {
          applyPendingImportEdits();
          group.forEach(row=>reviewAutomation(row,false));
          state.notice = 'Linked invoice and payments added for review. Check all included records before saving.';
        }
        refresh();
        break;
      }
      case 'inbox-group': {
        if (state.mode !== 'work') break;
        const known = new Set(state.staged.map(doc=>doc.automationId));
        const rows = file.automation.inbox.filter(row=>row.status==='Open' && !row.analysis.error && !known.has(row.id) &&
          row.id.split(':')[0]===element.dataset.group);
        applyPendingImportEdits();
        rows.slice(0,50).forEach(row=>reviewAutomation(row,false));
        state.notice = rows.length>50 ? 'First 50 added. Save this batch to continue.' : 'Review the related entries before saving.';
        refresh();
        break;
      }
      case 'inbox-review': {
        const ticket = file.automation?.inbox.find(item => item.status === 'Open' && item.id === element.dataset.id);
        if (!ticket || state.mode !== 'work') { state.error = 'This item is no longer pending.'; refresh(); break; }
        applyPendingImportEdits();
        reviewAutomation(ticket);
        break;
      }
      case 'trace': state.timelineScope=''; state.transaction = element.dataset.recordId; host.navigate('transactions'); break;
      case 'inspect-record': state.privacyRecord = element.dataset.recordId; host.navigate('privacy'); break;
      case 'doc-replace': {
        const old=docs.current(file).find(row=>row.id===element.dataset.id && row.status==='Cancelled');
        if (old) {
          state.documentDraft=null;
          beginDocument(old.kind,old.root);
          if (state.documentDraft) { Object.assign(state.documentDraft,{replaces:old.id,replacedNumber:old.number}); refresh(); }
        }
        break;
      }
      case 'purchase-new': beginDocument(docs.purchase,element.dataset.recordId); break;
      case 'offer-new': beginDocument(docs.quotation,element.dataset.recordId); break;
      case 'convert-offer': beginDocument('convert',element.dataset.id); break;
      case 'sale-new': beginDocument(docs.sale, element.dataset.recordId); break;
      case 'note-new': case 'promiseLetter': case 'statement':
        try {
          state.documentDraft=docs.wording(file,commands(file).execute(action==='note-new'?'adjustment':action,{id:element.dataset.id}));
          state.error=''; state.notice=''; host.navigate('documents');
        } catch(error) { state.error=error.message; refresh(); }
        break;
      case 'delivery-follow': case 'remind':
        try {
          state.documentDraft = docs.wording(file,action==='remind' ? globalThis.ClareonWorkflow.reminder(file,element.dataset.id) : globalThis.ClareonWorkflow.followUp(file,element.dataset.id));
          host.navigate('documents');
        } catch (error) { state.error=error.message; refresh(); }
        break;
      case 'letter-new': beginDocument('Correspondence', element.dataset.recordId, element.dataset.issueId); break;
      case 'reuse-buyer': {
        const draft = documentView.read(state.documentDraft, Object.fromEntries(new FormData(element.form)));
        try { state.documentDraft = docs.reuseBuyer(file,draft,element.dataset.id); }
        catch (error) { state.documentDraft = draft; state.error = error.message; }
        refresh(); break;
      }
      case 'document-close': state.documentDraft = null; refresh(); break;
      case 'document-print': case 'document-edit': case 'document-export': case 'document-copy':
        void useDocument(element, action); break;
      case 'reset-example':
        if(state.mode!=='example'||state.staged.length)break;
        if(!confirm('Reset this demonstration only? Working records stay unchanged.'))break;
        state.sample=memory.example({team:true});state.mode='work';
        // Reuse the workspace switch to clear drafts and selection state.
      case 'mode':
        ClareonSurface.clear();
        if (state.staged.length) { state.error = 'Save or clear the current import before switching workspaces.'; refresh(); return; }
        state.mode = state.mode === 'work' ? 'example' : 'work'; state.sample ??= memory.example({ team: true });
        Object.assign(state, { inboxSearch:'',inboxChannel:'',inboxFilter:'',inboxPage:1,recordFilters: {}, decisionFocus:'', timelineScope:'', transaction: '', documentDraft: null, documentId: '', privacyRecord: null, selected: '', editing: false, effect: null, openIssue: '', issueFilter: 'Open', error: '', notice: '', scenario: null,
          deskOrder: null, planOrder: null, planQuantity: null, planQuote: null, planAlternative: null, planDate: null, allocationInput: null, allocation: null,
          actionOrder: '', actionOwner: '', openAction: '', actionFilter: 'Active', handoverDraft: null, handoverOrder: '', handoverIssue: '',
          handoverOpen: '', guideTopic: '', guideQuery: '', receiptDraft: null, receiptOrder: '', receiptInvoice: '', workPerson: state.mode === 'example' ? 'Mira Shah' : savedPerson(),
          workFilter: 'My assignments', verificationId: state.mode === 'example' ? state.sample.records.find(item => item.label === 'IND-831')?.id : '',
          verificationPolicyOpen: false, commitmentSource: null, commitmentProposals: null,
          commitmentDraft: null, commitmentOpen: '', supplierProfile: '', attentionFilter: 'All', attentionLimit: 6 }); refresh(); break;
      case 'attention-filter': {
        const value = element.dataset.value;
        state.attentionFilter = value; state.attentionLimit = 6; refresh();
        [...document.querySelectorAll('[data-business="attention-filter"]')].find(button => button.dataset.value === value)?.focus({ preventScroll: true });
        break;
      }
      case 'attention-more': {
        const index = state.attentionLimit;
        state.attentionLimit += 6; refresh();
        document.querySelectorAll('.attention-row')[index]?.querySelector('button, a')?.focus();
        break;
      }
      case 'open-commitment':
        state.commitmentOpen = element.dataset.commitmentId; state.notice = ''; state.error = ''; host.navigate('commitments');
        focusCard('commitment', state.commitmentOpen, 'commitments'); break;
      case 'record': state.selected = element.dataset.recordId; state.editing = false; state.notice = ''; host.navigate('records'); setTimeout(focusDetail, 80); break;
      case 'reload-record': void reloadRecord(); break;
      case 'open-desk': state.deskOrder = element.dataset.recordId; host.navigate('desk'); break;
      case 'open-verification': state.verificationId = element.dataset.recordId; state.notice = ''; state.error = ''; host.navigate('verification'); break;
      case 'open-supplier': state.supplierProfile = element.dataset.supplier; state.notice = ''; state.error = ''; host.navigate('suppliers'); break;
      case 'sample-receipt':
        if (state.mode !== 'example' || byId(file, state.verificationId)?.label !== 'IND-831') break;
        commit(current => {
          const invoice = byId(current, state.verificationId);
          const receipt = core.makeRecord('receipt', { ...invoice.fields, receiptId: 'GR-222', accepted: '2', rejected: '0', receiver: 'Mira Shah' }, 'Example follow-up receipt');
          return memory.save(current, [receipt]);
        }, () => { state.notice = 'Two newly accepted units were added to the sample. The approval checkpoint has been recalculated.'; });
        break;
      case 'commitment-pick': state.commitmentDraft = state.commitmentProposals?.[Number(element.dataset.index)] ?? null; refresh(); break;
      case 'desk-planning': Object.assign(state, { planOrder: element.dataset.recordId, planQuantity: null, planQuote: null, planAlternative: null,
        scenario: null, allocationInput: null, allocation: null }); host.navigate('planning'); break;
      case 'desk-issue': {
        state.openIssue = element.dataset.issueId;
        state.issueFilter = element.dataset.reviewed === 'true' ? 'Reviewed' : 'Open';
        host.navigate('impact');
        focusCard('issue', state.openIssue, 'impact');
        break;
      }
      case 'open-action': {
        Object.assign(state, { openAction: element.dataset.issueId ?? '', actionOrder: element.dataset.recordId ?? '',
          actionFilter: element.dataset.issueId ? 'All' : 'Active', actionOwner: '', notice: '', error: '' });
        host.navigate('actions');
        if (state.openAction) focusCard('action-row', state.openAction, 'actions');
        break;
      }
      case 'action-filter': state.actionFilter = element.dataset.value; refresh(); break;
      case 'work-filter': state.workFilter = element.dataset.value; refresh(); break;
      case 'open-brief': state.handoverOpen = element.dataset.briefId; state.notice = ''; host.navigate('handover');
        focusCard('handover', state.handoverOpen, 'handover'); break;
      case 'receive-short':
        state.deskOrder=state.receiptOrder=element.dataset.id;
        state.receiptDraft=null; state.receiptInvoice=''; host.navigate('desk');
        setTimeout(()=>document.querySelector('.delivery-form input')?.focus(),80); break;
      case 'receipt-form':
        state.receiptOrder = element.dataset.orderId; state.receiptInvoice = ''; refresh(); document.querySelector('.delivery-form input')?.focus(); break;
      case 'receipt-from-invoice': {
        const { orderId, invoiceId } = element.dataset;
        const invoice = byId(file, invoiceId);
        if (invoice?.type !== 'invoice' || byId(file, orderId)?.type !== 'order') break;
        Object.assign(state, { deskOrder: orderId, receiptOrder: orderId, receiptInvoice: invoiceId, notice: '', error: '',
          receiptDraft: { order: orderId, supplier: invoice.fields.supplier } });
        host.navigate('desk');
        requestAnimationFrame(() => {
          if (host.route() === 'desk' && !document.activeElement?.closest('form')) document.querySelector('.delivery-form input')?.focus();
        });
        break;
      }
      case 'receipt-cancel': {
        const invoiceId = state.receiptInvoice;
        Object.assign(state, { receiptOrder: '', receiptDraft: null, receiptInvoice: '' });
        if (invoiceId) { state.verificationId = invoiceId; host.navigate('verification'); }
        else refresh();
        break;
      }
      case 'open-handover': {
        const issue = element.dataset.issueId ?? '';
        const issueIds = [...new Set([...(state.handoverDraft?.issueIds ?? []), issue].filter(Boolean))];
        Object.assign(state, { handoverDraft: { ...state.handoverDraft, issueIds }, handoverIssue: issue,
          handoverOrder: element.dataset.orderId ?? '', notice: '', error: '' });
        host.navigate('handover');
        break;
      }
      case 'handover-all': {
        state.handoverDraft = shiftBoard.draftFrom(element.closest('form'));
        state.handoverOrder = '';
        refresh();
        break;
      }
      case 'handover-export': {
        const brief = handover.build(file).briefs.find(item => item.id === element.dataset.briefId);
        if (brief) host.export('shift-handover.csv', shiftBoard.exportRows(brief, file),file);
        break;
      }
      case 'open-guide':
        Object.assign(state, { guideTopic: guides.topicFor(element.dataset.kind), guideQuery: '', notice: '', error: '' });
        host.navigate('guides');
        break;
      case 'all-actions': Object.assign(state, { actionOrder: '', actionOwner: '', openAction: '' }); refresh(); break;
      case 'export-actions': {
        const rows = visibleActions(actionRows(file));
        host.export('action-queue.csv', [['Finding', 'Priority', 'Action status', 'Assignee', 'Due', 'Order lines', 'Source status', 'Currency', 'Exposure amount', 'Recommended action', 'Latest note'],
          ...rows.map(row => [row.issue.title, row.priority, actionStatus(row), row.task?.assignee ?? '', row.task?.due ?? '', row.orderIds.map(id => summary(byId(file, id))).join(' | '),
            row.cleared ? 'Cleared' : row.issue.decision?.status || row.issue.certainty, row.issue.exposure?.currency ?? '',
            row.issue.exposure ? row.issue.exposure.cents / 100 : '', row.issue.action, row.task?.note ?? ''])],file);
        break;
      }
      case 'export-allocation': {
        const output = state.allocation;
        if (output?.version !== file.version || !output.result.best) break;
        const { cost, allocations } = output.result.best;
        const order = byId(file, output.orderId);
        const heading = ['Order', 'SKU', 'Placement date', 'Supplier', 'Quote', 'Units', 'Currency', 'Unit price', 'Freight', 'Delivered cost', 'Estimated arrival', 'Confirm before ordering'];
        host.export('supplier-allocation.csv', [heading, ...allocations.map(offer => [order.label, order.fields.sku, output.start,
          offer.quote.fields.supplier, summary(offer.quote), offer.units, cost.currency, offer.unit / 100, offer.fees / 100, offer.cost / 100, offer.eta, offer.caveats.join(' | ')])],file);
        break;
      }
      case 'allocation-select': {
        for (const input of element.closest('form').querySelectorAll('input[name="quotes"]')) input.checked = element.dataset.value === 'all';
        break;
      }
      case 'desk-export': {
        const entry = globalThis.RelayOrderDesk.build(file).find(item => item.order.id === element.dataset.recordId);
        if (!entry) break;
        const heading = ['Order', 'SKU', 'Section', 'Status', 'Details'];
        const row = (section, status, details) => [entry.order.label, entry.order.fields.sku ?? '', section, status, details];
        const stages = entry.stages.map(stage => row(stage.title, stage.status, [stage.collected.map(summary).join(', '), stage.gaps.length ? `Waiting for ${stage.gaps.join(', ')}` : ''].filter(Boolean).join(' · ')));
        const findings = entry.findings.map(issue => row(issue.title, issue.certainty, `${issue.evidence.join(' | ')} · ${issue.action}`));
        const totals = entry.ledger.map(total => row('Invoice and settlement totals', total.currency, ['invoiced', 'paid', 'open', 'excess'].map(key => `${key}: ${core.money(total[key], total.currency)}`).join(' · ')));
        const deliveries = entry.receiving.map(summary => row('Goods receiving', summary.status,
          `${summary.supplier} · Accepted ${summary.accepted ?? 'unknown'} · Rejected ${summary.rejected ?? 'unknown'} · Billed ${summary.billed ?? 'unknown'} · Billing above receipts ${summary.unmatched ?? 'unknown'}`));
        host.export('order-brief.csv', [heading, row('Order desk', entry.status, entry.order.fields.customer || ''), ...stages, ...totals, ...deliveries, ...findings],file);
        break;
      }
      case 'issue-filter': state.issueFilter = element.dataset.value; refresh(); break;
      case 'report': {
        const fields = ['Finding', 'Evidence status', 'Exposure type', 'Currency', 'Amount', 'Evidence', 'Recommended action', 'Case decision', 'Reviewer', 'Note'];
        host.export('business-findings.csv', [fields, ...impact(file).issues.map(item => [item.title, item.certainty, item.exposure?.label ?? '', item.exposure?.currency ?? '', item.exposure ? item.exposure.cents / 100 : '', item.evidence.join(' | '), item.action, item.decision?.status ?? '', item.decision?.author ?? '', item.decision?.note ?? ''])],file);
        break;
      }
      case 'dismiss-effect': state.effect = null; refresh(); break;
      case 'clear-inbox': state.staged = []; state.error = ''; state.notice = ''; refresh(); break;
      case 'match-fields': {
        applyPendingImportEdits();
        const {doc,row} = element.dataset;
        const item = state.staged[doc].analysis.candidates[row];
        const suggestion = globalThis.ClareonWorkflow.matchInvoice(file,item.record);
        if (suggestion) {
          const record = item.record;
          item.record = { ...core.makeRecord(record.type,{...record.fields,...suggestion},record.source),origin:record.origin };
          item.missing = core.missing(record.type,item.record.fields);
          state.notice = 'References filled from the approved quotation. Check against the original before saving.';
        }
        state.openStage = doc+'-'+row; refresh(); break;
      }
      case 'toggle-row': {
        applyPendingImportEdits();
        const { doc, row } = element.dataset;
        const item = state.staged[doc].analysis.candidates[row];
        item.included = !item.included; state.openStage = `${doc}-${row}`; refresh(); break;
      }
      case 'keep-review': {
        applyPendingImportEdits();
        commit(current=>ClareonMaster.resume(current,state.staged),()=>{
          state.staged=state.staged.filter(d=>!d.automationId);state.openStage='';state.notice='Review edits kept. No records posted.';
        });break;
      }
      case 'queue-drafts': {
        if (state.mode!=='work' || state.busy) break;
        applyPendingImportEdits();
        const docs = state.staged.filter(doc=>!doc.automationId && doc.analysis.candidates?.some(item=>item.included));
        commit(current=>globalThis.RelayAutomation.queueDrafts(current,docs),()=>{
          for (const doc of docs) doc.analysis.candidates = doc.analysis.candidates.filter(item=>!item.included);
          state.staged = state.staged.filter(doc=>!docs.includes(doc) || doc.analysis.candidates.length);
          state.inboxFilter = '';
          state.openStage = '';
          state.notice = 'Manual drafts kept in the business inbox. No business records saved.';
        });
        break;
      }
      case 'confirm-import': {
        if (applyPendingImportEdits()) {
          state.error = ''; state.notice = 'Your edits are now in the preview. Check the updated fields before saving.';
          refresh(); announce(state.notice); document.querySelector('[data-business="confirm-import"]')?.focus({ preventScroll: true });
          break;
        }
        const rows = state.staged.flatMap(doc => doc.analysis?.candidates ?? []).filter(item => item.included && !item.missing.length).map(item => item.record);
        if (!rows.length) return;
        let duplicateRows;
        try { duplicateRows = uniqueImports(rows); }
        catch (error) { state.error = error.message; refresh(); return; }
        const reviewed = state.staged.filter(doc => doc.automationId && doc.analysis.candidates?.some(item => item.included && !item.missing.length)).map(doc => doc.automationId);
        const retention=document.querySelector('[data-retain-text]')?.value;
        const snapshot = state.importSnapshot, version = state.importVersion;
        commit(current => {
          const existing = memory.indexRecords(current);
          for (const record of duplicateRows.values()) {
            const key = record.identity ?? record.id;
            const earlier = snapshot?.get(key), latest = existing.get(key);
            if (version !== current.version || latest?.id !== earlier?.id || latest?.revision !== earlier?.revision) {
              const error = new Error(`The register changed. Review the updated import preview before saving ${record.label}.`);
              error.name = 'StaleImportError';
              throw error;
            }
          }
          state.staged.forEach(d=>ClareonMessages.checkSelection(current,d.input.message||d.input.origin));
          ClareonMaster.assertFresh(current,state.staged);
          const saved=memory.save(current,[...duplicateRows.values()]);
          const archived=ClareonMaster.capture(saved,state.staged,retention);
          return globalThis.RelayAutomation.resolve(archived,reviewed,'Saved');
        }, (before, after) => {
          state.effect = memory.effect(before, after, []);
          state.notice = before.version === after.version ? 'These records were already saved. No revisions were added.' : `${duplicateRows.size} reviewed record(s) processed.`;
          for (const doc of state.staged) if (doc.analysis?.candidates) doc.analysis.candidates = doc.analysis.candidates.filter(item => !item.included || item.missing.length);
          state.staged = state.staged.filter(doc => doc.analysis.error || doc.analysis.candidates.length);
          if (!state.staged.length && host.route() === 'intake') host.navigate('impact');
        });
        break;
      }
      case 'new-record': state.selected = ''; state.editing = true; state.newType = 'order'; refresh(); focusDetail(); break;
      case 'edit-record': state.editing = true; refresh(); focusDetail(); break;
      case 'close-record': state.selected = ''; state.editing = false; refresh(); break;
      case 'run-legacy': { const record = byId(file, element.dataset.recordId); if (record) host.legacy(record, file); break; }
    }
  }

  function onChange(target) {
    if (target.form?.dataset.businessForm==='directory' && ['kind','sheet'].includes(target.name)) {
      globalThis.ClareonDirectory.reset(target.form); return true;
    }
    if (target.form?.dataset.businessForm === 'ledger') {
      const form = target.form;
      form.querySelector('[data-ledger-result]').replaceChildren();
      form.querySelector('[role=status]').textContent = '';
      if (target.hasAttribute('data-ledger')) void globalThis.ClareonAccounting.read(target,ui);
      return true;
    }
    if (target.id==='decision-focus') {
      state.decisionFocus=target.value; state.attentionLimit=6; state.attentionFilter='All';
      refresh(); document.getElementById('decision-focus')?.focus(); return true;
    }
    if (target.id==='timeline-scope') { state.timelineScope=target.value; refresh(); document.getElementById('timeline-scope')?.focus(); return true; }
    if (target.id === 'transaction-source') { state.timelineScope=''; state.transaction = target.value; refresh(); return true; }
    if (target.id === 'document-picker') { state.documentId = target.value; refresh(); return true; }
    if (target.hasAttribute('data-queue-channel')||target.hasAttribute('data-inbox-filter')||target.hasAttribute('data-inbox-page')) {
      const holder = target.closest('section');
      const paging=target.hasAttribute('data-inbox-page');
      state.inboxPage=paging?Number(target.value):1;
      const bySource=target.hasAttribute('data-queue-channel');if(bySource)state.inboxChannel=target.value;else if(!paging)state.inboxFilter = target.value;
      const updated = globalThis.ClareonInbox.render(data(),ui,state.staged,state.inboxFilter,state.inboxPage,inboxProgress(),state.inboxSearch,state.inboxChannel);
      holder.outerHTML = updated;
      document.querySelector(bySource?'[data-queue-channel]':paging?'[data-inbox-page]':'[data-inbox-filter]')?.focus();
      return true;
    }
    if (target.hasAttribute('data-privacy-record')) {
      state.privacyRecord = target.value;
      state.notice = ''; state.error = ''; refresh(); return true;
    }
    if (target.hasAttribute('data-map-kind')) {
      const kind = target.value;
      const keys = [...new Set([...core.types[kind].fields, ...(kind === 'invoice' ? core.invoiceLineKeys : [])])];
      for (const select of target.form.querySelectorAll('[name="column"]')) {
        const suggested = select.value || select.dataset.suggestion;
        select.innerHTML = option('','Ignore',!keys.includes(suggested)) + keys.map(key=>option(key,core.fieldLabels[key],key===suggested)).join('');
      }
      return true;
    }
    if (target.hasAttribute('data-voice-file')) {
      const form = target.form, file = target.files[0], audio = form.querySelector('audio');
      const notice = form.querySelector('[role="alert"]');
      audio.removeAttribute('src'); audio.hidden = true;
      form.elements.transcript.value = '';
      form.elements.verified.checked=false;
      for(const key of ['reference','sender','thread'])form.elements[key].value='';
      const status=form.querySelector('[role=status]');
      status.textContent='Waiting for a recording. Speech recognition is not configured.';
      notice.textContent = '';
      if (!file) return true;
      if (!ClareonVoice.check(file)) {
        target.value = ''; notice.textContent = 'Choose a supported audio file up to 15 MB.'; return true;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (!form.isConnected || target.files[0] !== file) return;
        status.textContent='Ready for manual transcription. Speech recognition is not configured.';
        audio.src = reader.result;
        audio.hidden = false;
      };
      reader.onerror = () => { notice.textContent = 'The audio file could not be read.'; };
      audio.onerror = () => { notice.textContent = 'Playback unavailable. Verify the source before transcribing.'; };
      reader.readAsDataURL(file);
      return true;
    }
    if (target.hasAttribute('data-message-file')) {
      const form = target.form;
      const file = target.files[0];
      if (!file) return true;
      const alert = form.querySelector('[role="alert"]');
      const area = form.elements.conversation;
      area.value = '';
      alert.textContent = '';
      if (/\.zip$/i.test(file.name)) form.elements.channel.value = 'WhatsApp export';
      globalThis.ClareonMessages.readExport(file).then(text => {
        if (target.files[0] === file) area.value = text;
      }).catch(error => { if (target.files[0] === file) alert.textContent = error.message; });
      return true;
    }
    if (target.id === 'intake-files') { void files(Array.from(target.files)); return true; }
    if (target.dataset.intakeType !== undefined) {
      const index = Number(target.dataset.intakeType);
      const doc = state.staged[index];
      applyPendingImportEdits();
      if (doc.automationId) {
        const kind = target.value;
        doc.analysis.kind = kind;
        doc.analysis.candidates = doc.analysis.candidates.map(item => ({ ...item, record: { ...core.makeRecord(kind, item.record.fields, item.record.source), origin: item.record.origin }, missing: core.missing(kind, item.record.fields) }));
      } else state.staged[index] = stage(doc.input, target.value);
      refresh(); return true;
    }
    if (target.id === 'new-record-type') { state.newType = target.value; refresh(); return true; }
    if (target.id === 'desk-order') {
      Object.assign(state, { deskOrder: target.value, receiptOrder: '', receiptDraft: null, receiptInvoice: '' });
      refresh(); return true;
    }
    if (target.id === 'verification-invoice') { state.verificationId = target.value; state.notice = ''; state.error = ''; refresh(); return true; }
    if (target.id === 'supplier-profile') { state.supplierProfile = target.value; refresh(); return true; }
    if (target.id === 'action-owner') { state.actionOwner = target.value; refresh(); return true; }
    if (target.dataset.actionStatus !== undefined) {
      target.form.elements.note.required = target.value === 'Done' || target.form.dataset.changed === 'true';
      return true;
    }
    if (target.id === 'plan-order') {
      Object.assign(state, { planOrder: target.value, planQuantity: null, planQuote: null, planAlternative: null, scenario: null,
        allocationInput: null, allocation: null }); refresh(); return true;
    }
    return false;
  }

  async function readCommitmentSource(values, method) {
    if (state.commitmentBusy) return;
    state.commitmentSource = { source: values.source, messageDate: values.messageDate };
    state.commitmentProposals = null;
    const quote = values.source.length <= 640 ? values.source.trim() : '';
    if (method !== 'extract') { state.commitmentDraft = { quote }; refresh(); return; }
    state.commitmentDraft = null;
    state.commitmentBusy = true;
    refresh();
    try {
      state.commitmentProposals = await commitments.extract(values.source, values.messageDate);
    } catch (error) {
      state.error = error.message;
      state.commitmentDraft = { quote };
      announce(error.message);
    } finally {
      state.commitmentBusy = false;
      refresh();
    }
  }

  async function stageMessages(form, values) {
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const selected=ClareonMessages.prepare(values);
      selected.forEach(i=>ClareonMessages.checkSelection(data(),i.message));
      const media=form.querySelector('[data-media-folder]').files;
      if(selected.some(i=>i.message.attachment)&&!media.length)throw Error('Choose the matching attachment folder or select text only.');
      if(selected.some(i=>i.message.category==='media')&&values.method==='process')throw Error('Review attachments before saving.');
      const inputs=await ClareonMessages.identify(await ClareonMessages.attach(selected,media,values.mediaTypes,f=>host.read(f)));
      if (!form.isConnected) return;
      const file = data();
      const known = new Set([...file.events.map(e => e.record?.origin?.fingerprint),
        ...file.records.map(r => r.origin?.fingerprint), ...(file.automation?.inbox ?? []).filter(row=>row.status==='Open').map(row=>row.input.origin?.fingerprint), ...state.staged.map(doc => doc.input.message?.fingerprint)]);
      const documents = inputs.filter(input => !known.has(input.message.fingerprint)).map(input => stage(input));
      if (!documents.length) throw new Error('These messages are already saved or in review.');
      applyPendingImportEdits();
      if (['queue','process'].includes(values.method) && state.mode === 'work') {
        state.busy = true;
        try {
          state.data = await globalThis.RelayAutomation.processMessages(documents,values.method==='process' && values.channel==='WhatsApp export');
          state.inboxFilter = '';
          state.notice = 'Selected messages checked. See the business inbox and recent processing counts.';
        } finally { state.busy = false; }
        refresh(); return;
      }
      state.staged.push(...documents);
      state.notice = documents.length === 1 ? 'One matching message added for review.' : documents.length + ' matching messages added for review.';
      if (inputs.length > documents.length) state.notice += ' Skipped ' + (inputs.length - documents.length) + ' already known.';
      refresh();
    } catch (error) { form.querySelector('[role="alert"]').textContent = error.message; }
    finally { button.disabled = false; }
  }
  function submitAi(form) {
    const original=data();
    const values=Object.fromEntries(new FormData(form));
    void ClareonAiWorkspace.submit(form,values,{original,file:data,staged:()=>state.staged,ui,registry:commands,draft(item){
      state.documentDraft=docs.wording(data(),item);
      state.cashOpen=false;
      host.navigate('documents');
    }});
  }
  function submit(form, submitter) {
    if (state.busy) return;
    const formData = submitter ? new FormData(form, submitter) : new FormData(form);
    const values = Object.fromEntries(formData);
    const file = data();
    const action = form.dataset.businessForm;
    state.error = ''; state.notice = '';
    switch (action) {
      case 'watch-statement': {
        try {
          const rows=values.mode==='clear'?[]:ClarionFinance.parseStatement(values.rows);
          if(!confirm(rows.length?'Retain '+rows.length+' statement rows in this workspace and replace the previous batch?':'Remove the saved statement batch? Existing review history and backups are retained.'))break;
          commit(current=>({...current,watchStatement:rows}),()=>{state.notice=rows.length?'Statement saved for review. No posting made.':'Saved statement batch removed.';});
        }catch(e){state.error=e.message;refresh();}
        break;
      }
      case 'financial-review': {
        const ctx=globalThis.ClareonCompany?.context();
        const sample=state.mode==='example';
        commit(current=>ClarionFinance.review(current,values,sample?'Sample reviewer':ctx?.user||values.author,sample&&ctx?.watch?.preview),()=>{state.notice='Review recorded. Financial approvals are unchanged.';});
        break;
      }
      case 'risk-review':
        commit(current=>ClareonAnomaly.retain(current,values),()=>{state.notice='Local evaluation saved.';});
        break;
      case 'command':
        state.commandResult=null;
        try {runCommand(file,values);} catch (error) {state.error=error.message;refresh();}
        break;
      case 'backup': if (state.mode === 'work') void globalThis.ClareonRecovery.process(form, values.method); break;
      case 'relationship':
        commit(current => transactions.decide(current, values), () => { state.notice = 'Relationship decision recorded.'; });
        break;
      case 'purchase-export': {
        if(state.mode!=='work')break;
        let csv;
        commit(current=>{const result=ClareonAccounting.voucher(current,values);csv=result.rows;return result.file;},async(_before,prepared)=>{
          if(await host.export('approved-purchase.csv',csv,prepared)===false)throw Error('Export was recorded but download was blocked. Check company access before reconciling.');state.notice='Purchase export prepared. Check the download before import.';
        });
        break;
      }
      case 'ledger':
        void globalThis.ClareonAccounting.review(form,values,ui,()=>state.mode==='work' ? memory.load('work') : file);
        break;
      case 'prepare-sale': beginDocument(values.method==='offer'?docs.quotation:docs.sale, values.source); break;
      case 'advance': case 'returned': case 'reconcile': {
        const method=form.dataset.businessForm;
        commit(current=>globalThis.ClareonSettlement[method](current,values),()=>{
          state.notice={advance:'Advance recorded.',returned:'Return recorded. Review the adjustment.',reconcile:'Ledger match recorded.'}[method];
        });
        break;
      }
      case 'delivery-plan':
        commit(current=>globalThis.ClareonWorkflow.deliveryPlan(current,values),()=>{state.notice='Delivery plan recorded.';}); break;
      case 'check-reply':
        commit(current=>ClareonMaster.checkReply(current,values),()=>{state.notice='Missing reply recorded. The order remains open for evidence.';});break;
      case 'acknowledge':
        commit(current=>ClareonMaster.acknowledge(current,values),()=>{state.notice='Supplier reply recorded.';});break;
      case 'doc-settings':
        commit(current=>docs.template(current,values),()=>{state.notice='Document defaults saved.';}); break;
      case 'doc-cancel':
        commit(current=>docs.cancel(current,values),()=>{state.notice='Document cancelled locally. History retained.';}); break;
      case 'message-style':
        commit(current=>docs.saveStyle(current,values),()=>{state.notice='Wording saved for new correspondence.';}); break;
      case 'message-log':
        commit(current=>globalThis.ClareonLetters.record(current,values),()=>{state.notice='External evidence recorded.';}); break;
      case 'rfq':
        try { state.documentDraft=docs.wording(file,globalThis.ClareonLetters.compose(file,'rfq',values.order,values.vendor)); refresh(); }
        catch(error) {state.error=error.message; refresh();}
        break;
      case 'prepare-letter': beginDocument('Correspondence', values.source); break;
      case 'document':
        state.documentDraft = documentView.read(state.documentDraft, values);
        commit(current => docs.save(current, state.documentDraft), (_, after) => {
          state.documentDraft = null; state.documentId = after.documents.at(-1).id;
          state.notice = 'Draft saved. Review the details before approval.';
        });
        break;
      case 'alias':
        commit(current=>ClareonDirectory.alias(current,values),()=>{state.notice='Directory alias decision recorded.';});
        break;
      case 'directory': {
        const directory=globalThis.ClareonDirectory;
        if (values.method!=='save') { void directory.preview(form,file,ui); break; }
        const plan=directory.plan(form);
        commit(current=>directory.save(current,plan,values.author),()=>{state.notice='Directory updated. Approved details are available for new documents.';});
        break;
      }
      case 'confirm-order':
        commit(current=>globalThis.ClareonWorkflow.confirmOrder(current,values),()=>{state.notice='Confirmation evidence saved.';}); break;
      case 'operating-rules':
        if (values.method==='test') {
          const output=form.querySelector('[data-policy-results]');
          try {
            let target=file;
            if(form.dataset.setup){
              if(applyPendingImportEdits()){refresh();announce('Review the updated fields and preview the policy again.');return;}
              const valid=state.staged.flatMap(d=>d.analysis?.candidates||[]).filter(c=>c.included&&!c.missing.length).map(c=>c.record);
              target=memory.save(file,[...uniqueImports(valid).values()]);
            }
            const result=globalThis.ClareonWorkflow.replay(target,values);
            if(form.dataset.setup)form.dataset.preview=JSON.stringify([...new FormData(form)]);
            const sample=labels=>labels.length?' / '+labels.slice(0,5).map(esc).join(', '):'';
            output.innerHTML=`<div class="import-impact"><strong>Policy preview only</strong>
              <p>${result.holds.length} of ${result.checked} saved record revisions trigger intake review${sample(result.holds.map(e=>e.record.label))}</p>
              <p>${result.escalated.length} of ${result.approvals} past decisions would require a manager${sample(result.escalated.map(e=>e.number))}</p>
              <p>${result.restricted.length} previous document approvals would be blocked${sample(result.restricted.map(e=>e.number))}</p>
              <p>${result.changes.length} current confirmation, partial receipt or payment checks${sample(result.changes.map(e=>e.title))}</p>
              <p>Only these rules are tested. Existing approvals remain unchanged.</p></div>`;
          } catch(error) { output.textContent=error.message; }
          break;
        }
        if(form.dataset.setup && form.dataset.preview!==JSON.stringify([...new FormData(form)])){
          form.querySelector('[data-policy-results]').textContent='Preview the current settings before confirming the policy.';
          break;
        }
        commit(current=>globalThis.ClareonWorkflow.saveRules(current,values),()=>{state.allocation=null;state.scenario=null;state.notice='Operating rules activated.';}); break;
      case 'knowledge': case 'knowledge-review':
        commit(current=>action==='knowledge'?ClareonKnowledge.propose(current,values):ClareonKnowledge.review(current,values),()=>{
          Object.assign(state,{knowledgeEdit:'',knowledgeSource:'',knowledgeIssue:'',knowledgeFocus:values.id||'',notice:action==='knowledge'?'Procedure awaiting review.':'Procedure decision recorded.'});
        });break;
      case 'resolution':
        commit(current=>ClareonResolution.save(current,values),()=>{state.openIssue=values.id;state.notice='Investigation recorded.';});break;
      case 'cash': case 'cash-decision': {
        const lines=Object.entries(values).filter(([k,v])=>k.startsWith('bill-')&&v.trim()).map(([k,amount])=>({id:k.slice(5),amount}));
        commit(current=>action==='cash'?ClareonLedger.propose(current,{...values,lines}):ClareonLedger.decide(current,values),()=>{
          state.cashOpen=true;state.notice=action==='cash'?'Movement prepared for review.':'Movement decision recorded.';
        });break;
      }
      case 'collection':
        commit(current=>globalThis.ClareonWorkflow.recordBalance(current,values),()=>{state.notice='Payment status updated from ledger evidence.';});
        break;
      case 'document-approve': {
        const item = docs.current(file).find(row => row.id === form.dataset.id);
        commit(current => {
          if (!item || item.revision !== Number(form.dataset.revision) || !values.reviewer.trim()) throw new Error('Open the current draft and enter a reviewer.');
          return docs.save(current, item, values.reviewer,values.exception,values.verifiedTax==='on');
        }, () => { state.documentId = item.id; state.notice = 'Document approved for export.'; });
        break;
      }
      case 'privacy-decision':
        commit(current => globalThis.ClareonOperations.decide(current, values), () => {
          state.privacyRecord = values.record; state.notice = 'Review decision saved locally. Nothing was sent.';
        });
        break;
      case 'privacy':
        commit(current => globalThis.ClareonOperations.saveReview(current, values), () => {
          state.privacyRecord = values.record;
          state.notice = 'Disclosure rules saved. Preview prepared on this device.';
        });
        break;
      case 'mapping': {
        const index = Number(form.dataset.index);
        const doc = state.staged[index];
        const original = doc.original ?? doc.input;
        const mapped = formData.getAll('column');
        try {
          const expected = form.dataset.preset || undefined;
          if (values.method==='forget') {
            applyPendingImportEdits();
            commit(current=>intake.savePreset(current,original,null,null,expected),()=>{ state.notice='Saved layout removed.'; });
            break;
          }
          const input = intake.remap(original,values.kind,mapped);
          const next = stage(input,values.kind);
          if (next.analysis.error) throw new Error(next.analysis.error);
          applyPendingImportEdits();
          const apply = () => {
            state.staged[index] = { ...next,original,mapped };
            state.notice = 'Column mapping applied. Review the extracted fields.';
          };
          if (values.method==='remember') commit(current=>intake.savePreset(current,original,values.kind,mapped,expected),apply);
          else { apply(); refresh(); }
        } catch (error) { form.querySelector('[role="alert"]').textContent = error.message; }
        break;
      }
      case 'voice': {
        const audio = form.querySelector('[data-voice-file]').files[0];
        let input;
        try {input=ClareonVoice.reviewed(audio,values);}
        catch(error){form.querySelector('[role=alert]').textContent=error.message;break;}
        applyPendingImportEdits();
        state.staged.push(stage(input));
        state.notice = 'Transcript ready for review.'; refresh(); break;
      }
      case 'business-selection':
        if(state.mode==='work')commit(current=>ClareonMessages.settings(current,values),()=>{
          state.staged=state.staged.filter(d=>d.input.message?.channel!=='WhatsApp Business');
          state.notice='Business import settings updated. Reopen any unsaved Business JSON selection.';
        });
        break;
      case 'messages': void stageMessages(form, values); break;
      case 'commitment-source': void readCommitmentSource(values, values.method); break;
      case 'commitment-save':
        state.commitmentDraft = values;
        commit(current => commitments.save(current, { ...state.commitmentSource, ...values }), (_, after) => {
          state.commitmentOpen = after.commitments.at(-1).id;
          state.commitmentDraft = null;
          state.notice = 'Reviewed commitment added.';
        });
        break;
      case 'commitment-update': {
        const { id, revision } = form.dataset;
        state.commitmentOpen = id;
        commit(current => commitments.update(current, id, { ...values, revision: Number(revision) }), () => { state.notice = 'Commitment outcome recorded.'; });
        break;
      }
      case 'approve-quote': {
        const { id, revision } = form.dataset;
        commit(current => firewall.approveQuote(current, id, { ...values, revision: Number(revision) }), () => { state.notice = 'Quote terms approved.'; });
        break;
      }
      case 'verify-invoice': {
        const { id, signature } = form.dataset;
        commit(current => firewall.reviewInvoice(current, id, { ...values, signature }), () => { state.notice = 'Invoice decision recorded.'; });
        break;
      }
      case 'simulate-order': {
        const { id } = form.dataset;
        try {
          state.orderScenario = { id, signature: firewall.evaluate(file, id).signature, result: firewall.simulateOrder(file, id, values.quantity, values.order) };
        } catch (error) { state.error = error.message; state.orderScenario = null; }
        refresh(); break;
      }
      case 'manager-review': {
        const { id, base } = form.dataset;
        commit(current => firewall.managerReview(current, id, { ...values, base }), () => { state.notice = 'Manager sign-off recorded.'; });
        break;
      }
      case 'draft-invoice-policy':
        state.verificationPolicyOpen = true;
        commit(current => firewall.draftPolicy(current, values), () => { state.notice = 'Policy draft saved. A separate reviewer can activate it.'; });
        break;
      case 'publish-invoice-policy': {
        const { id } = form.dataset;
        commit(current => firewall.publishPolicy(current, { ...values, id }), () => { state.notice = 'Invoice policy activated.'; });
        break;
      }
      case 'work-person':
        state.decisionFocus=''; state.workPerson = String(values.person ?? '').trim().slice(0, 80);
        state.workFilter = 'My assignments';
        if (state.mode === 'work') {
          try { if(!globalThis.ClareonCompany)localStorage.setItem(personPreference, state.workPerson); } catch { /* Use the selection for this visit. */ }
        }
        refresh(); break;
      case 'record-delivery': {
        const { orderId, revision } = form.dataset;
        const invoiceId = state.receiptInvoice;
        state.receiptDraft = { ...values, order: orderId };
        commit(current => {
          const order = byId(current, orderId);
          if (order?.type !== 'order' || order.revision !== Number(revision)) throw new Error('The order line changed. Check its details before recording the delivery.');
          const receipt = core.makeRecord('receipt', { ...values, orderId: order.fields.orderId, sku: order.fields.sku }, 'Order desk');
          if (current.records.some(record => (record.identity ?? record.id) === receipt.identity)) throw new Error('This receipt reference is already saved for the supplier and item. Open the saved receipt to review or correct it.');
          return memory.save(current, [receipt]);
        }, () => {
          Object.assign(state, { receiptDraft: null, receiptOrder: '', receiptInvoice: '', notice: 'Goods receipt saved. Invoice and order checks updated.' });
          if (invoiceId && host.route() === 'desk') { state.verificationId = invoiceId; host.navigate('verification'); }
        });
        break;
      }
      case 'paste':
        applyPendingImportEdits();
        if (String(values.text).trim()) state.staged.push(stage({ name: 'Pasted text', text: values.text }));
        refresh(); break;
      case 'handover-save': {
        const draft = shiftBoard.draftFrom(form);
        const id = crypto.randomUUID();
        state.handoverDraft = draft;
        commit(current => handover.save(current, draft, { id }), () => {
          Object.assign(state, { handoverDraft: null, handoverIssue: '', handoverOpen: id, notice: 'Shift handover saved locally.' });
        });
        break;
      }
      case 'handover-ack': {
        const { id, revision } = form.dataset;
        state.handoverOpen = id;
        commit(current => handover.acknowledge(current, id, { ...values, revision: Number(revision) }), () => {
          state.notice = 'Handover acknowledgment saved.';
        });
        break;
      }
      case 'guide-search':
        Object.assign(state, { guideTopic: values.topic ?? '', guideQuery: values.query ?? '' }); refresh(); break;
      case 'guide-save':
        commit(current => guides.save(current, values), () => {
          Object.assign(state, { guideTopic: values.topic, guideQuery: '', notice: 'Problem guide saved locally.' });
        });
        break;
      case 'stage-edit': {
        applyPendingImportEdits(form);
        applyStagedEdits(form, true); refresh(); break;
      }
      case 'record-search': state.recordFilters = Object.fromEntries(['customer','supplier','date','status','source'].map(key => [key,values[key] || ''])); state.query = values.query; state.typeFilter = values.type; refresh(); break;
      case 'record-edit': {
        const { recordId, recordRevision, recordKind } = form.dataset;
        const existing = byId(file, recordId);
        const kind = existing?.type ?? recordKind;
        const record = core.makeRecord(kind, values, existing?.source || 'Manual entry');
        if (recordId) record.id = recordId;
        commit(current => {
          if (recordId) requireRecordVersion(current, recordId, recordRevision);
          else if (memory.indexRecords(current).has(record.identity)) {
            throw new Error('This reference is already saved. Edit that record to save a revision.');
          }
          return memory.save(current, [record], { replace: Boolean(recordId) });
        }, (before, after) => {
          const savedId = memory.indexRecords(after).get(record.identity)?.id;
          state.effect = memory.effect(before, after, savedId ? [savedId] : []);
          state.notice = before.version === after.version ? 'The record was unchanged.' : 'Record saved. Related checks updated.';
          state.selected = savedId ?? ''; state.editing = false;
        });
        break;
      }
      case 'approve-proof':
        commit(current=>ClareonQuality.approve(current,values),()=>{state.notice='Packaging approved against the current specification.';});break;
      case 'approve-spec': {
        const { recordId: id, recordRevision } = form.dataset;
        commit(current => {
          requireRecordVersion(current, id, recordRevision);
          return memory.approve(current, id, values.author.trim(), values.note.trim());
        }, (before, after) => { state.effect = memory.effect(before, after, [id]); state.notice = 'Specification approved. Related checks recalculated.'; });
        break;
      }
      case 'decision': {
        const { id, evidence, reviewedAt } = form.dataset;
        commit(current => memory.decide(current, id, evidence, values.status, values.author.trim(), values.note.trim(), reviewedAt), () => { state.openIssue = id; state.issueFilter = values.status === 'Reopened' ? 'Open' : 'Reviewed'; state.notice = 'Review decision saved to business memory.'; });
        break;
      }
      case 'action': {
        const { id, evidence, revision } = form.dataset;
        state.openAction = id;
        commit(current => actions.save(current, id, { ...values, evidence, revision: Number(revision) }), (before, after) => {
          if ((values.status === 'Done' && state.actionFilter === 'Active') || state.actionFilter === 'Overdue') state.actionFilter = 'All';
          if (state.actionOwner && state.actionOwner !== values.assignee.trim()) state.actionOwner = '';
          state.notice = before === after ? 'Action was unchanged.' : 'Action saved locally.';
        });
        break;
      }
      case 'allocation': {
        const order = byId(file, values.order);
        if (order?.type !== 'order') { state.error = 'Select a saved order line.'; refresh(); break; }
        const ids = formData.getAll('quotes');
        const quotes = quotesFor(file, order).filter(record => ids.includes(record.id));
        const lines = file.records.filter(record => record.type === 'order' && core.ref(record.fields.orderId) === core.ref(order.fields.orderId));
        const baseline = core.approvedSpecs(file.records, file.events).get(core.ref(order.fields.sku));
        const limit = Number(values.limit);
        const result = sourcing.solve(order, quotes, baseline, { quantity: values.quantity, start: values.start, limit, allowUnspecifiedSku: lines.length === 1 });
        state.allocationInput = { ids, quantity: values.quantity, start: values.start, limit };
        state.allocation = { result, version: file.version, orderId: order.id, start: values.start };
        refresh(); break;
      }
      case 'allocation-disruption': {
        const output = state.allocation;
        const excluded = output?.result.best?.allocations.find(row => row.supplier === values.supplier);
        const order = byId(file, output?.orderId);
        if (!excluded || !order || output.version !== file.version) { state.error = 'Refresh the allocation before testing this disruption.'; refresh(); break; }
        const { ids, quantity, start, limit } = state.allocationInput;
        const remaining = quotesFor(file, order).filter(quote => ids.includes(quote.id) && core.supplierKey(quote.fields.supplier) !== excluded.supplier);
        const lines = file.records.filter(record => record.type === 'order' && core.ref(record.fields.orderId) === core.ref(order.fields.orderId));
        const baseline = core.approvedSpecs(file.records, file.events).get(core.ref(order.fields.sku));
        const result = sourcing.solve(order, remaining, baseline, { quantity, start, limit, allowUnspecifiedSku: lines.length === 1 });
        state.allocation = { ...output, disruption: { supplier: excluded.supplier, name: excluded.quote.fields.supplier, result } };
        refresh(); break;
      }
      case 'scenario': {
        const order = byId(file, values.order), first = byId(file, values.quote), second = byId(file, values.alternative), quantity = core.integer(values.quantity);
        const allowed = new Set(quotesFor(file, order).map(record => record.id));
        if (!order || !first || !second || first.id === second.id || !quantity || !allowed.has(first.id) || !allowed.has(second.id)) { state.error = 'Choose two different quotes for the selected order and a positive whole quantity.'; refresh(); return; }
        Object.assign(state, { planOrder: order.id, planQuantity: quantity, planQuote: first.id, planAlternative: second.id, planDate: values.start,
          scenario: { result: core.scenario(order, first, second, quantity, values.start), first, second, version: file.version } }); refresh(); break;
      }
    }
  }

  globalThis.RelayBusiness = Object.freeze({ views, render, renderOverview, findRecords, click, input, onChange, submit, submitAi, queueDesktop, reloadInbox, files, fromTool, reviewAutomation,
    mountFinance:root=>ClarionFinance.mount(root,data()),
    example:()=>state.mode==='example',demonstrating:()=>Boolean(state.show),
    connect: adapter => { host = adapter; } });
})();
