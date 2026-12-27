(() => {
  'use strict';
  const core = globalThis.RelayImpact;
  const intake = globalThis.RelayIntake;
  const memory = globalThis.RelayMemory;
  const actions = globalThis.RelayActions;
  const sourcing = globalThis.RelaySourcing;
  const handover = globalThis.RelayHandover;
  const shiftBoard = globalThis.RelayShiftBoard;
  const recap = globalThis.ClarionRecap;
  const guides = globalThis.RelayProblemGuides;
  const firewall = globalThis.RelayFirewall;
  const verification = globalThis.RelayVerification;
  const commitments = globalThis.RelayCommitments;
  const backup = globalThis.ClarionBackup;
  const approvers = globalThis.ClarionApprovers;
  const account = globalThis.ClarionAccount;
  const views = { 'my-work': 'My work', desk: 'Order desk', impact: 'Business impact', actions: 'Action queue', recap: 'Day recap', handover: 'Shift handover', guides: 'Problem guides',
    intake: 'Universal import', records: 'Business records', planning: 'Scenario planning', verification: 'Invoice verification',
    commitments: 'Commitments', suppliers: 'Supplier evidence', preferences: 'Preferences', privacy: 'Privacy and backup', ...(globalThis.ClarionGrowth?.VIEWS ?? {}) };
  const state = { mode: 'work', data: null, sample: null, staged: [], error: '', busy: false, notice: '', selected: '', typeFilter: '', query: '', issueFilter: 'Open', actionFilter: 'Active' };
  const personPreference = 'relay-work-person-v1';
  function savedPerson() {
    try { return (account.settings.get(personPreference) ?? '').slice(0, 80); } catch { return ''; }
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
  const recordIdentities = file => core.recordIndex(file.records);
  const summary = record => record?.label || 'Unlabelled record';
  const statusColor = status => ({ Documented: 'amber', Projected: 'blue', Possible: 'muted', Confirmed: 'green', Dismissed: 'muted', 'Action approved': 'green' })[status] ?? 'muted';
  const recordLink = (id, text) => `<a href="#records" class="business-link" data-business="record" data-record-id="${esc(id)}">${esc(text)}</a>`;
  const headline = (title, desc) => `<div class="business-head"><div><h1>${title}</h1><p>${desc}</p></div><div class="page-actions">${state.mode === 'example' ? `${badge('Example workspace', 'blue')} ${button('Return to working records', 'mode')}` : button('Try a linked example', 'mode')}</div></div>`;
  const ui = { esc, option, badge, button, headline, recordLink };
  const growthContext = () => ({ ui: { ...ui, info }, state, data, commit, memory, refresh: () => host?.refresh(), announce: text => host?.announce(text),
    navigate: id => host?.navigate(id), exportCsv: (name, rows) => host?.export(name, rows) });
  const guideButton = issue => guides.topicFor(issue.kind) ? button('Open problem guide', 'open-guide', `data-kind="${esc(issue.kind)}"`) : '';

  function refresh() { if (host && (views[host.route()] || host.route() === 'overview')) host.refresh(); }
  function announce(text) { host.announce(text); }
  globalThis.ClarionGst?.setOwner(() => globalThis.ClarionGrowth?.owner(state.mode === 'example') ?? {});
  function loaded() {
    if (state.data || loading) return;
    loading = memory.load('work').then(file => { state.data = file; }, error => { state.error = `Local records are unavailable. ${error.message}`; state.data = memory.blank(); })
      .finally(() => { loading = null; refresh(); host?.searchUpdated?.(); });
  }
  if (channel) channel.onmessage = async () => {
    try {
      state.data = await memory.load('work');
      if (host?.route() !== 'intake' && !state.busy && !state.editing && !document.querySelector('.business-form[data-dirty]')) refresh();
      host?.searchUpdated?.();
      queueAutoBackup();
    } catch { /* The current view remains usable. */ }
  };

  // Ask the browser not to clear the saved records when the disk is low. Asked once per visit, after something was saved.
  async function protectStorage() {
    if (state.storage !== undefined) return;
    state.storage = null;
    try { state.storage = await navigator.storage.persisted() || await navigator.storage.persist(); } catch { state.storage = false; }
  }

  async function commit(transform, success, { quiet = false } = {}) {
    if (state.busy) return;
    const mode = state.mode;
    const origin = document.querySelector('.business-view');
    state.error = ''; state.notice = ''; state.busy = true;
    origin?.setAttribute('aria-busy', 'true');
    origin?.querySelector('.save-error')?.remove();
    let keepDraft = false;
    try {
      let before;
      const apply = file => {
        before = file;
        const next = transform(file), by = account.who();
        // New lines in the history say who was signed in.
        if (!by || !next?.events || next.events === file.events) return next;
        return { ...next, events: next.events.map((event, index) => index < file.events.length || event.by ? event : { ...event, by }) };
      };
      if (mode === 'example') state.sample = apply(state.sample);
      else { state.data = await memory.write('work', apply); channel?.postMessage('updated'); void protectStorage(); queueAutoBackup(); }
      success?.(before, mode === 'example' ? state.sample : state.data);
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
      if (!keepDraft && !quiet) refresh();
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
      <section class="panel business-panel"><div class="panel-heading"><h2>Resolution workspace</h2><div><a class="button button-outline button-small" href="#actions">Action queue</a>${result.issues.length ? button('Export findings', 'report') : ''}<a class="button button-dark button-small" href="#intake">Import records</a></div></div>
      <div class="business-body"><div class="issue-toolbar"><div class="filters" role="group" aria-label="Filter findings">${['Open', 'Reviewed', 'All'].map(value => `<button type="button" class="filter ${state.issueFilter === value ? 'active' : ''}" aria-pressed="${state.issueFilter === value}" data-business="issue-filter" data-value="${value}">${value}</button>`).join('')}</div><p>Estimates are listed per finding. Related amounts can overlap.</p></div>
      ${list.length ? `<div class="issue-list">${list.map(item => issueCard(item, file)).join('')}</div>` : `<div class="business-empty"><h3>${file.records.length ? 'No findings match this view' : 'Start with a document or spreadsheet'}</h3><p>${file.records.length ? 'Import more records or check a different review status.' : 'Import orders, invoices, quotes, or product records. Clarion will propose links and show their consequences for review.'}</p></div>`}</div></section>`;
  }

  function issueCard(issue, file) {
    return `<details class="issue" ${state.openIssue === issue.id ? 'open' : ''} data-issue="${esc(issue.id)}"><summary><span><strong>${esc(issue.title)}</strong>${issue.exposure ? `<small>${esc(issue.exposure.label)} · ${esc(core.money(issue.exposure.cents, issue.exposure.currency))}</small>` : ''}</span>${badge(issue.decision?.status || issue.certainty, statusColor(issue.decision?.status || issue.certainty))}<span class="issue-caret" aria-hidden="true">›</span></summary><div class="issue-detail">
      <h3>Evidence</h3><ul class="plain-list">${issue.evidence.map(item => `<li>${esc(item)}</li>`).join('')}</ul><div class="linked-records">${issue.ids.map(id => recordLink(id, summary(byId(file, id)))).join('')}</div>
      <h3>Recommended action</h3><p>${esc(issue.action)}</p>
      <div class="shift-scope">${button('Track this action', 'open-action', `data-issue-id="${esc(issue.id)}"`)}${guideButton(issue)}</div>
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

  // Problems are worked out on the record as it would be saved, so a sheet that only adds HSN codes to saved invoices still imports.
  function importProblems(item, existing = recordIdentities(data())) {
    const saved = existing.get(item.record);
    const fields = saved ? { ...saved.fields, ...item.record.fields } : item.record.fields;
    const problems = core.problems(item.record.type, fields);
    return { blocked: core.blocksImport(item.record.type) && problems.length > 0, notes: [...problems, ...core.gaps(item.record.type, fields)] };
  }
  const savable = (item, existing) => item.included && !item.missing.length && !importProblems(item, existing).blocked;

  function previewChanges(staged) {
    const file = data(), existing = recordIdentities(file);
    const valid = staged.flatMap(doc => doc.analysis?.candidates ?? []).filter(item => savable(item, existing)).map(item => item.record);
    if (!valid.length) return null;
    try { return memory.effect(file, memory.save(file, valid), valid.map(item => item.id)); } catch { return null; }
  }

  function intakePage() {
    const existing = recordIdentities(data());
    state.importSnapshot = existing;
    const review = previewChanges(state.staged);
    const ready = state.staged.flatMap(doc => doc.analysis?.candidates ?? []).filter(item => savable(item, existing)).length;
    return `${headline('Universal import', 'Add business records from PDFs, images, spreadsheets, or pasted text.')}
      <section class="panel business-panel"><div class="panel-heading"><h2>Import files or text</h2></div><div class="business-body intake-inputs"><label class="intake-drop" id="intake-drop"><strong>Drop or choose files</strong><span>PDF, PNG, JPG, WebP, XLSX, CSV, TSV, or TXT</span><input type="file" id="intake-files" multiple aria-label="Choose business files" accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.csv,.tsv,.txt" ${state.busy ? 'disabled' : ''}></label><form class="business-form intake-paste" data-business-form="paste"><label>Paste text<textarea name="text" rows="5" maxlength="1300000" placeholder="Paste an order, invoice, table, or notes…" required></textarea></label><button class="button button-outline button-small" ${state.busy ? 'disabled' : ''}>Analyse text</button></form></div></section>
      ${state.staged.length ? `<section class="panel business-panel"><div class="panel-heading"><h2>Review extracted records</h2>${button('Clear inbox', 'clear-inbox')}</div><div class="business-body"><p class="muted-copy">Confirm the record type and key fields. Records with missing or unreadable fields stay in this inbox until you correct them. Saving a specification creates a draft for separate approval.</p>
        ${state.staged.map((doc, index) => stagedDocument(doc, index, existing)).join('')}
        ${review ? `<div class="import-impact"><strong>Projected impact of this import</strong><span>${review.affected.length} linked records · ${review.raised.length} new or changed findings · ${review.cleared.length} cleared</span>${review.raised.length ? `<ul class="plain-list">${review.raised.slice(0, 4).map(issue => `<li>${esc(issue.title)}</li>`).join('')}</ul>` : ''}</div>` : ''}
        <button type="button" class="button button-dark" data-business="confirm-import" ${ready && !state.busy ? '' : 'disabled'}>Save ${ready} reviewed record${ready === 1 ? '' : 's'}</button></div></section>` : ''}`;
  }

  function stagedDocument(doc, index, existing) {
    const result = doc.analysis;
    const title = [doc.input.name, doc.input.sheet].filter(Boolean).join(' · ');
    if (result.error) return `<div class="stage-document"><strong>${esc(title)}</strong>${info(result.error, 'warn')}</div>`;
    return `<div class="stage-document"><div class="stage-heading"><div><strong>${esc(title)}</strong><p>${esc(result.classification.certainty)}${result.classification.clues.length ? ` · Matched fields: ${esc(result.classification.clues.map(key => core.fieldLabels[key]).join(', '))}` : ''}</p></div><label>Record type<select data-intake-type="${index}">${typeOptions(result.kind)}</select></label></div>
      ${doc.automationId ? `<p class="muted-copy">Automation review · ${esc(doc.reasons.join(' '))}</p>` : ''}
      ${result.notes.map(note => `<p class="muted-copy">${esc(note)}</p>`).join('')}${result.classification.certainty === 'Review classification' && !doc.input.forced ? `<p class="muted-copy">Also consider ${result.classification.alternatives.map(kind => esc(core.types[kind].name.toLowerCase())).join(' or ')}. Confirm the type and fields before including this import.</p>` : ''}
      ${result.candidates.map((item, row) => {
        const saved = existing.get(item.record);
        const { changes, formats } = saved ? globalThis.RelayRevisions.compare(saved, item.record) : { changes: [], formats: [] };
        const different = saved ? core.differentDocument(saved, item.record) : '';
        const { blocked, notes: problems } = importProblems(item, existing);
        const status = item.missing.length ? `Missing ${item.missing.map(key => core.fieldLabels[key]).join(', ')}`
          : !item.included ? 'Excluded' : blocked ? 'Fix before saving' : changes.length ? 'Updates saved record' : formats.length ? 'Equivalent formats' : saved ? 'Already saved' : problems.length ? 'Check details' : 'Ready for review';
        const color = item.missing.length || changes.length || problems.length ? 'amber' : item.included && !saved ? 'green' : 'muted';
        const list = entries => `<ul class="plain-list">${entries.map(entry => `<li>${esc(entry.message)}</li>`).join('')}</ul>`;
        return `<details class="stage-row" ${state.openStage === `${index}-${row}` || (item.included && (blocked || different)) ? 'open' : ''}><summary>${esc(item.record.label || `Record ${row + 1}`)} ${badge(status, color)}</summary>
        ${problems.length ? `<div class="import-impact"><strong>${blocked ? 'Correct these before saving' : 'Check these fields'}</strong><ul class="plain-list">${problems.map(text => `<li>${esc(text)}</li>`).join('')}</ul></div>` : ''}
        ${different ? info(different, 'warn') : ''}
        ${changes.length ? `<div class="import-impact"><strong>Field changes if saved</strong>${list(changes)}</div>` : ''}
        ${formats.length ? `<details class="record-revisions"><summary>Equivalent values (${formats.length})</summary>${list(formats)}</details>` : ''}
        <form class="business-form edit-form" data-business-form="stage-edit" data-doc="${index}" data-row="${row}"><div class="record-fields">${editFields(result.kind, item.record.fields, `${index}-${row}`)}</div>
        <div class="page-actions"><button class="button button-outline button-small">Apply field edits</button>${button(item.included ? 'Exclude record' : 'Include record', 'toggle-row', `data-doc="${index}" data-row="${row}"`)}</div></form></details>`;
      }).join('') || '<p>No business rows were found.</p>'}</div>`;
  }

  function recordsPage(file) {
    const result = impact(file);
    const selected = byId(file, state.selected);
    const filtered = file.records.filter(record => (!state.typeFilter || record.type === state.typeFilter) && (!state.query || core.normalize([record.label, ...Object.values(record.fields)].join(' ')).includes(core.normalize(state.query))));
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
      ${changeNotice(file)}<div class="business-columns"><section class="panel business-panel"><div class="panel-heading"><h2>Record register</h2><div>${button('Add record', 'new-record')}<a class="button button-dark button-small" href="#intake">Import</a></div></div>
      <div class="business-body"><form class="business-form record-search" data-business-form="record-search"><label>Record type<select name="type">${option('', 'All records', !state.typeFilter)}${typeOptions(state.typeFilter)}</select></label><label>Search records<input name="query" value="${esc(state.query)}" placeholder="Supplier, SKU, or reference"></label><button class="button button-outline button-small">Filter</button></form>
      ${filtered.length ? `<div class="table-wrap"><table class="record-table"><thead><tr><th>Reference</th><th>Type</th><th>Source</th></tr></thead><tbody>${filtered.slice(0, 100).map(record => `<tr><td>${recordLink(record.id, summary(record))}</td><td>${esc(core.types[record.type].name)}</td><td>${esc(record.source)}</td></tr>`).join('')}</tbody></table></div>${filtered.length > 100 ? '<p class="muted-copy">Showing 100 records. Narrow the search to find another record.</p>' : ''}` : '<p class="empty-copy">No records match this view.</p>'}</div></section>
      <section class="panel business-panel"><div class="panel-heading"><h2>Business memory</h2></div><div class="business-body memory-summary"><dl><div><dt>Approved specification baselines</dt><dd>${result.specsBySku.size}</dd></div><div><dt>Suppliers in transaction history</dt><dd>${knownSuppliers.size}</dd></div><div><dt>Recorded review decisions</dt><dd>${file.reviewHistory.length}</dd></div></dl>
        <h3>Recurring confirmed findings</h3>${[...repeats.values()].some(item => item.count > 1) ? `<ul class="plain-list">${[...repeats.values()].filter(item => item.count > 1).sort((a, b) => b.count - a.count).slice(0, 6).map(item => `<li><strong>${esc(item.title)}</strong><br>${esc(item.supplier || 'Across product or order records')} · ${item.count} distinct reviewed occurrences</li>`).join('')}</ul>` : '<p class="muted-copy">Repeated issues appear after reviewers confirm distinct occurrences.</p>'}
        ${file.reviewHistory.length ? `<h3>Latest decisions</h3><ul class="plain-list">${file.reviewHistory.slice(-4).reverse().map(item => `<li>${esc(item.status)} · ${esc(item.title)}<br><small>${esc(item.author)} · ${esc(item.note)}</small></li>`).join('')}</ul>` : ''}</div></section></div>
      ${state.editing || selected ? recordDetail(file, selected, result) : ''}${backupNote(file)}`;
  }

  const backupKey = 'clarion-last-backup-v1';
  function lastBackup() {
    try { const at = Date.parse(localStorage.getItem(backupKey) ?? ''); return Number.isFinite(at) ? at : null; } catch { return null; }
  }
  async function saveBackup(file, name = 'clarion-backup', text = '') {
    const now = new Date();
    const stamp = `${actions.today()}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    // With an account, a copy with no password of its own is still sealed with the records' key, so it is never plaintext on disk.
    let body = text || backup.create(file, globalThis.ClarionGrowth?.settings());
    if (!text && account.vault?.needed()) body = await backup.sealWith(body, account.vault);
    const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url; link.download = `${name}-${stamp}.json`;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  // Automatic copies go to a folder the person picks, one file per weekday, a few seconds after a change.
  const autoKey = 'backup-folder';
  const auto = { handle: null, permission: 'none', saved: '', error: '', loaded: false, timer: null };
  const folderAccess = async (handle, ask = false) => {
    const options = { mode: 'readwrite' };
    const current = await handle.queryPermission(options);
    return ask && current !== 'granted' ? handle.requestPermission(options) : current;
  };
  async function loadAutoBackup() {
    if (auto.loaded) return;
    auto.loaded = true;
    try {
      const stored = await memory.load(autoKey);
      auto.handle = stored.handle ?? null; auto.saved = stored.saved ?? '';
      if (auto.handle) auto.permission = await folderAccess(auto.handle);
    } catch { auto.handle = null; }
    if (host?.route() === 'records' && !document.querySelector('.business-form[data-dirty]')) refresh();
  }
  function queueAutoBackup(delay = 4000) {
    clearTimeout(auto.timer);
    auto.timer = setTimeout(() => { void writeAutoBackup(); }, delay);
  }
  async function writeAutoBackup() {
    await loadAutoBackup();
    if (!auto.handle || !state.data?.records.length) return;
    try {
      auto.permission = await folderAccess(auto.handle);
      if (auto.permission !== 'granted') return;
      const day = new Date().toLocaleDateString('en-GB', { weekday: 'long' }).toLowerCase();
      const target = await (await auto.handle.getFileHandle(`clarion-auto-backup-${day}.json`, { create: true })).createWritable();
      const plain = backup.create(state.data, globalThis.ClarionGrowth?.settings());
      await target.write(account.vault?.needed() ? await backup.sealWith(plain, account.vault) : plain);
      await target.close();
      auto.saved = new Date().toISOString(); auto.error = '';
      try { localStorage.setItem(backupKey, auto.saved); } catch { /* The time is also kept with the folder. */ }
      await memory.write(autoKey, () => ({ handle: auto.handle, saved: auto.saved }));
    } catch (error) { auto.error = `The automatic backup failed. ${error.message}`; }
  }
  function autoBackupPanel() {
    void loadAutoBackup();
    if (typeof globalThis.showDirectoryPicker !== 'function') return '<p class="muted-copy">Automatic backup needs Chrome or Edge.</p>';
    if (!auto.handle) return `<p class="muted-copy">Clarion can keep a copy in a folder you choose, such as a synced or USB folder, after every change.</p><div class="page-actions">${button('Choose automatic backup folder', 'auto-backup-pick')}</div>`;
    return `${auto.error ? info(auto.error, 'warn') : ''}${auto.permission === 'granted' ? `<p class="muted-copy">Automatic backup is on: folder <span data-as-typed>${esc(auto.handle.name)}</span>${auto.saved ? `, last saved ${esc(new Date(auto.saved).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }))}` : ''}. ${account.exists() ? 'These files are sealed with this computer\u2019s account.' : 'These files are not encrypted, because there is no account yet.'}</p>`
      : info('Automatic backup is paused because the browser needs your permission again.', 'warn')}
      <div class="page-actions">${auto.permission === 'granted' ? '' : button('Resume automatic backup', 'auto-backup-resume', '', true)}${button('Turn off automatic backup', 'auto-backup-off')}</div>`;
  }

  function archivePanel(file) {
    const plan = state.archive?.version === file.version ? state.archive : null;
    const used = Math.round(file.records.length / core.RECORD_LIMIT * 100);
    return `<section class="panel business-panel" aria-labelledby="archive-title"><div class="panel-heading"><h2 id="archive-title">Space and archive</h2></div><div class="business-body">
      <p class="${used >= 80 ? 'business-notice warn' : 'muted-copy'}">${file.records.length.toLocaleString('en-IN')} of ${core.RECORD_LIMIT.toLocaleString('en-IN')} records used.</p>
      <form class="business-form record-search" data-business-form="archive-preview"><label>Archive finished records dated before<input name="before" type="date" required value="${esc(plan?.before ?? '')}"></label><label class="check-label"><input name="includeOpen" type="checkbox" value="yes" ${plan?.includeOpen ? 'checked' : ''}> Include records with open problems</label><button class="button button-outline button-small">Check what can be archived</button></form>
      <p class="muted-copy">Orders, quotes, bills, deliveries and payments move out together. Anything linked to a newer record stays.</p>
      ${plan ? plan.ids.length ? `<div class="import-impact"><strong>Archive ${plan.ids.length} records?</strong><span>A backup with everything is downloaded first. Archived bills are no longer checked for repeats, so keep at least a year.</span>
        <div class="page-actions">${button('Download backup and archive', 'archive-confirm', '', true)}${button('Cancel', 'archive-cancel')}</div></div>` : info('No finished records are older than this date.') : ''}</div></section>`;
  }

  function pinPanel(file) {
    const people = approvers.list(file);
    return `<section class="panel business-panel" aria-labelledby="pins-title"><div class="panel-heading"><h2 id="pins-title">Approval PINs</h2></div><div class="business-body">
      <p class="muted-copy">${people.length ? 'Approvals need a name from this list and that person’s PIN.' : 'Optional. Add a PIN for each person who approves, so nobody can approve under another name.'} PINs do not lock the computer or hide records. If every PIN is forgotten, restore a backup made before they were set.</p>
      ${people.length ? `<ul class="plain-list">${people.map(item => `<li data-as-typed>${esc(item.name)}</li>`).join('')}</ul>` : ''}
      <form class="business-form edit-form" data-business-form="approver-save"><div class="record-fields"><label>Person who approves<input name="person" maxlength="80" required></label>
        <label>New PIN, 6 to 12 digits<input name="newPin" type="password" inputmode="numeric" autocomplete="new-password" minlength="6" maxlength="12" pattern="[0-9]{6,12}"></label>
        ${people.length ? '<label>Confirmed by<input name="author" maxlength="80" required></label><label>PIN of the person confirming<input name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="12" required></label>' : ''}</div>
        <div class="page-actions"><button class="button button-outline button-small" name="method" value="save">Save PIN</button>${people.length ? '<button class="button button-outline button-small" name="method" value="remove">Remove person</button>' : ''}</div></form></div></section>`;
  }

  // The backup itself is in Settings. The reminder stays next to the records it protects.
  function backupNote(file) {
    if (state.mode === 'example' || account.refusal('backup-save')) return '';
    const last = lastBackup(), late = file.records.length && (last === null || Date.now() - last > 7 * 864e5);
    return `<p class="${late ? 'business-notice warn' : 'muted-copy'}">${late ? 'These records have no recent backup. ' : ''}Backup, archive and approval PINs are in <a class="business-link" href="#privacy">Settings</a>.</p>`;
  }

  function preferencesPage(file) {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    return `${headline('Preferences', 'How Clarion looks and what it knows about your business.')}
      <section class="panel business-panel" aria-labelledby="look-title"><div class="panel-heading"><h2 id="look-title">Appearance</h2></div><div class="business-body"><div class="filters" role="group" aria-labelledby="look-title">
        ${[['light', 'Light'], ['dark', 'Dark']].map(([id, label]) => `<button type="button" class="filter ${theme === id ? 'active' : ''}" data-theme-choice="${id}" aria-pressed="${theme === id}">${label}</button>`).join('')}</div></div></section>
      ${globalThis.ClarionGrowth?.section('settings', file, growthContext()) ?? ''}`;
  }

  function privacyPage(file) {
    const reason = account.refusal('backup-save');
    return `${headline('Privacy and backup', 'Where your data is, and how to keep a copy.')}
      <section class="panel business-panel" aria-labelledby="privacy-title"><div class="panel-heading"><h2 id="privacy-title">Your data stays on this computer</h2></div><div class="business-body"><ul class="plain-list">
        <li>Clarion works without internet. Bills, orders and logins are kept in this browser, on this computer.</li>
        <li>Nothing is sent to us. A message leaves only when you press WhatsApp or Email.</li>
        ${account.exists() ? '<li>The saved records are encrypted. Without a password or the recovery code nobody can open them, including us, so keep a backup too.</li><li>Backups are encrypted too: a password backup opens on any computer, a quick copy opens only on this one.</li>' : '<li>The saved records are not encrypted. Create an account to encrypt them.</li>'}
        <li>Roles are kept by the app on this computer. Give a login only to people you trust, and use a password on the computer itself.</li></ul></div></section>
      ${reason ? info('Only the owner can back up, restore or archive records.') : state.mode === 'example' ? info('This is sample data. Go back to your data to use backup, archive and approval PINs.') : backupPanel(file)}`;
  }

  function backupPanel(file) {
    if (state.mode === 'example') return '';
    const last = lastBackup(), days = last === null ? null : Math.floor((Date.now() - last) / 864e5);
    const pending = state.restore, plan = pending ? backup.compare(file, pending.workspace) : null;
    const line = last === null ? 'No backup saved from this browser yet.' : `Last backup: ${new Date(last).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}.`;
    return `<section class="panel business-panel" id="backup-panel" aria-labelledby="backup-title"><div class="panel-heading"><h2 id="backup-title">Backup</h2></div><div class="business-body">
      <p class="muted-copy">Your records are kept only in this browser on this computer. Clearing browsing data or changing browser leaves Clarion empty, so save a backup file and keep a copy on another drive.</p>
      ${file.records.length && (days === null || days > 7) ? info(days === null ? 'No backup saved yet.' : `The last backup is ${days} days old.`, 'warn') : `<p class="muted-copy">${esc(line)}</p>`}
      <div class="page-actions">
        <label class="button button-outline button-small file-button" for="backup-file">Restore from a backup<input id="backup-file" type="file" accept=".json,application/json" class="sr-only"></label></div>
      ${state.sealedBackup
        ? `<form class="business-form record-search" data-business-form="backup-unlock"><label>Password for this backup<input name="password" type="password" autocomplete="off" required></label><button class="button button-dark button-small">Open backup</button></form>`
        : `<form class="business-form record-search" data-business-form="backup-sealed"><label>Backup password, 8 or more characters<input name="password" type="password" autocomplete="new-password" minlength="8" required></label><button class="button button-dark button-small" ${file.records.length ? '' : 'disabled'}>Save a backup</button></form>
      <p class="muted-copy">Your backup is encrypted with this password. Keep it safe — nobody can open the file without it, not even us. A password backup is the one to use to move your records to another computer.</p>
      <details class="record-revisions"><summary>Save a quick copy for this computer</summary><div class="page-actions">${button('Save without a password', 'backup-save', file.records.length ? '' : 'disabled')}</div><p class="muted-copy">${account.exists() ? 'Sealed with this computer\u2019s account, so it needs no password but opens only here, while someone is signed in.' : 'This copy is not encrypted, because there is no account yet. Anyone who opens it can read your records.'}</p></details>`}
      <h3 class="record-subheading">Automatic backup</h3>${autoBackupPanel()}
      ${plan ? `<div class="import-impact"><strong>Replace your records with this backup?</strong>
        <span>${esc(pending.name)}${pending.created ? `, saved ${esc(new Date(pending.created).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }))}` : ''}</span>
        <ul class="plain-list"><li>${plan.now} records now, ${plan.backup} in the backup</li><li>${plan.added} added, ${plan.changed} changed, ${plan.removed.length} removed</li>
        ${plan.removed.length ? `<li>Removed: <span data-as-typed>${esc(plan.removed.slice(0, 6).join(', '))}${plan.removed.length > 6 ? ` and ${plan.removed.length - 6} more` : ''}</span></li>` : ''}</ul>
        ${file.records.length ? '<p class="muted-copy">A copy of your current records is downloaded first.</p>' : ''}
        <div class="page-actions">${button('Replace my records', 'backup-restore', '', true)}${button('Cancel', 'backup-cancel')}</div></div>` : ''}</div></section>
      ${archivePanel(file)}${pinPanel(file)}`;
  }

  function recordDetail(file, record, result) {
    const kind = record?.type ?? state.newType ?? 'order';
    const related = record ? result.links.filter(item => item.a === record.id || item.b === record.id) : [];
    const history = record ? file.events.filter(item => item.id === record.id).slice(-8).reverse() : [];
    const checked = record && kind !== 'receipt' && (!['invoice', 'payment', 'quote'].includes(kind) || core.currencyOf(record.fields) === 'INR');
    const supplier = core.supplierKey(record?.fields.supplier);
    const transactions = supplier ? file.records.filter(item => core.supplierKey(item.fields.supplier) === supplier) : [];
    return `<section class="panel business-panel" id="business-record-detail" tabindex="-1"><div class="panel-heading"><h2>${record ? `${esc(core.types[kind].name)} · ${esc(summary(record))}` : 'New business record'}</h2><div>${record?.type === 'order' ? button('Open in order desk', 'open-desk', `data-record-id="${esc(record.id)}"`) : ''}${record?.type === 'invoice' ? button('Verify invoice', 'open-verification', `data-record-id="${esc(record.id)}"`) : ''}${checked ? button('Open tool', 'run-legacy', `data-record-id="${esc(record.id)}"`) : ''}${record && !state.editing ? button('Edit record', 'edit-record') + button('Delete record', 'delete-record') : ''}${button('Close', 'close-record')}</div></div><div class="business-body">
      ${record && state.deleting === record.id ? `<div class="import-impact"><strong>Delete ${esc(summary(record))}?</strong><span>This also removes its history and cannot be undone. Linked records stay.</span>
        <div class="page-actions">${button('Delete permanently', 'delete-confirm', `data-record-id="${esc(record.id)}" data-revision="${record.revision ?? 0}"`)}${button('Keep it', 'delete-cancel')}</div></div>` : ''}
      ${state.editing ? `<form class="business-form edit-form" data-business-form="record-edit" data-record-id="${esc(record?.id)}" data-record-revision="${esc(record?.revision)}" data-record-kind="${esc(kind)}">
        ${record ? '' : `<div class="business-field"><label for="new-record-type">Record type</label><select id="new-record-type">${typeOptions(kind)}</select></div>`}<div class="record-fields">${editFields(kind, record?.fields ?? {})}</div><button class="button button-dark button-small">Save and check impact</button></form>` : `<dl class="field-readout">${Object.entries(record.fields).map(([key, value]) => `<div><dt>${esc(core.fieldLabels[key])}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`}
      ${record?.type === 'spec' ? (record.approved ? `<p>${badge('Approved baseline', 'green')}</p>` : `<form class="business-form decision-form" data-business-form="approve-spec" data-record-id="${esc(record.id)}" data-record-revision="${esc(record.revision)}"><p class="muted-copy">Approve this revision to use it as the comparison baseline. Existing approvals remain active until then.</p><label>Reviewer<input name="author" maxlength="80" required></label><label>Approval note<input name="note" maxlength="500" required></label>${verification.pinBox(file, 'Specification reviewer PIN')}<button class="button button-outline button-small">Approve specification</button></form>`) : ''}
      ${record?.type === 'quote' && !state.editing ? verification.quotePanel(file, record, ui) : ''}
      ${transactions.length ? `<h3 class="record-subheading">Supplier history</h3><p class="muted-copy">${transactions.filter(item => item.type === 'quote').length} quotes · ${transactions.filter(item => item.type === 'invoice').length} invoices · ${transactions.filter(item => item.type === 'payment').length} payment records</p>
        ${button('Review supplier evidence', 'open-supplier', `data-supplier="${esc(supplier)}"`)}` : ''}
      ${related.length ? `<h3 class="record-subheading">Related records</h3><ul class="plain-list">${related.slice(0, 20).map(link => { const id = link.a === record.id ? link.b : link.a; return `<li>${recordLink(id, summary(byId(file, id)))} · ${esc(link.basis)} ${badge(link.confidence, link.confidence === 'Matched' ? 'green' : 'blue')}</li>`; }).join('')}</ul>` : ''}
      ${history.length ? `<details class="record-revisions"><summary>Revision history</summary><ul class="plain-list">${history.map(event => `<li><strong>${esc(event.type)}</strong> · ${esc(new Date(event.at).toLocaleString())}${event.by ? ` · by ${esc(event.by)}` : ''}${event.changed?.length ? ` · ${esc(event.changed.slice(0, 8).map(key => `${core.fieldLabels[key]}: ${event.record.fields[key] || 'cleared'}`).join(' · '))}` : ''}${event.note ? `<br>${esc(event.author)} · ${esc(event.note)}` : ''}</li>`).join('')}</ul></details>` : ''}</div></section>`;
  }

  function deskPage(file) {
    const entries = globalThis.RelayOrderDesk.build(file);
    const chosen = entries.find(entry => entry.order.id === state.deskOrder) ?? entries[0];
    const head = headline('Order desk', 'Track quoted, received, and billed quantities alongside payment and product checks.');
    if (!chosen) return `${head}<section class="panel business-panel"><div class="panel-heading"><h2>No customer orders saved</h2><a href="#intake" class="button button-dark button-small">Import orders</a></div></section>`;
    const { order, stages, findings, ledger, sharedInvoices } = chosen;
    const visibleStatus = status => badge(status, status === 'Review needed' ? 'amber' : status === 'Awaiting records' ? 'blue' : status === 'Closed' ? 'muted' : 'green');
    return `${head}<section class="panel business-panel"><div class="panel-heading"><h2>Order line</h2><div>${button('Plan suppliers', 'desk-planning', `data-record-id="${esc(order.id)}"`)}${button('Order actions', 'open-action', `data-record-id="${esc(order.id)}"`)}${button('Start handover', 'open-handover', `data-order-id="${esc(order.id)}"`)}${button('Export order brief', 'desk-export', `data-record-id="${esc(order.id)}"`)}</div></div>
      <div class="business-body desk-summary"><div class="business-form"><label>Selected order line<select id="desk-order">${entries.map(entry => option(entry.order.id, `${summary(entry.order)} · ${entry.order.fields.sku || 'SKU not entered'} · ${entry.status}`, entry.order.id === order.id)).join('')}</select></label></div>
      <div><strong>${esc(order.fields.customer || 'Customer not entered')}</strong><p>${esc(order.fields.quantity || 'Unknown')} units · Needed by ${esc(order.fields.due || 'date not entered')}</p></div>${visibleStatus(chosen.status)}</div></section>
      ${receivingPanel(file, chosen)}
      ${sharedInvoices.length ? `<section class="panel business-panel"><div class="panel-heading"><h2>Invoices covering multiple order lines</h2></div><div class="business-body">
      <p class="muted-copy">Verify each document to see its line amounts, total, and payments.</p><div class="linked-records">
      ${sharedInvoices.map(record => button(esc(record.label), 'open-verification', `data-record-id="${esc(record.id)}"`)).join('')}</div></div></section>` : ''}
      <div class="business-columns desk-stages">${stages.map(stage => `<section class="panel business-panel"><div class="panel-heading"><h2>${esc(stage.title)}</h2>${visibleStatus(stage.status)}</div><div class="business-body">
        ${stage.collected.length ? `<ul class="plain-list desk-links">${stage.collected.map(record => `<li>${esc(core.types[record.type].name)} ${recordLink(record.id, summary(record))}</li>`).join('')}</ul>` : '<p class="muted-copy">No matched records yet.</p>'}
        ${stage.gaps.length ? `<p class="muted-copy">Waiting for ${esc(stage.gaps.join(', ').toLowerCase())}.</p>` : ''}${stage.issues.length ? `<p class="muted-copy">${stage.issues.length} open finding(s).</p>` : ''}</div></section>`).join('')}</div>
      ${ledger.length ? `<section class="panel business-panel"><div class="panel-heading"><h2>Invoice and settlement totals</h2></div><div class="business-body"><div class="table-wrap"><table><thead><tr><th>Currency</th><th>Invoiced</th><th>Settled payments</th><th>Open balance</th><th>Excess paid</th></tr></thead><tbody>${ledger.map(entry => `<tr><td>${entry.currency}</td>${['invoiced','paid','open','excess'].map(key => `<td>${esc(core.money(entry[key], entry.currency))}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="muted-copy">Uses linked invoices and settled payments in the same currency. Open and excess amounts are calculated per invoice.</p></div></section>` : ''}
      <section class="panel business-panel"><div class="panel-heading"><h2>Open findings for this order</h2></div><div class="business-body">${findings.length ? `<div class="auto-list">${findings.map(issue => `<article class="auto-queue-row"><div><h3>${esc(issue.title)}</h3><p>${esc(issue.evidence[0])}</p></div>${button('Open finding', 'desk-issue', `data-issue-id="${esc(issue.id)}"`)}</article>`).join('')}</div>` : '<p class="muted-copy">No open findings among the linked records.</p>'}</div></section>`;
  }

  function receivingPanel(file, entry) {
    const { order, receiving, receipts } = entry;
    const suppliers = [...new Set([...receipts, ...entry.stages.flatMap(stage => stage.collected)].map(record => record.fields.supplier).filter(Boolean))];
    const draft = state.receiptDraft?.order === order.id ? state.receiptDraft : {};
    const reference = order.fields.orderId && order.fields.sku;
    return `<section class="panel business-panel" id="goods-receiving"><div class="panel-heading"><h2>Goods receiving</h2><div>${reference ? button('Record delivery', 'receipt-form', `data-order-id="${esc(order.id)}"`) : button('Complete order details', 'record', `data-record-id="${esc(order.id)}"`)}</div></div>
      <div class="business-body">${receiving.length ? `<div class="table-wrap"><table><thead><tr><th>Supplier</th><th>Accepted</th><th>Rejected</th><th>Billed</th><th>Billing above receipts</th><th>Check</th></tr></thead>
        <tbody>${receiving.map(row => `<tr><td>${esc(row.supplier)}</td>${['accepted', 'rejected', 'billed', 'unmatched'].map(key => `<td>${esc(row[key] ?? 'Unknown')}</td>`).join('')}<td>${esc(row.status)}</td></tr>`).join('')}</tbody></table></div>
        <div class="linked-records">${receipts.map(record => recordLink(record.id, summary(record))).join('')}</div>` : '<p class="muted-copy">Record a delivery to compare accepted units with supplier invoices for this order line.</p>'}
      ${reference && state.receiptOrder === order.id ? `<form class="business-form edit-form delivery-form" data-business-form="record-delivery" data-order-id="${esc(order.id)}" data-revision="${order.revision}">
        ${state.receiptInvoice ? `<p class="muted-copy">Delivery evidence for invoice ${esc(summary(byId(file, state.receiptInvoice)))}. Enter the accepted and rejected counts from the receipt.</p>` : ''}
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
    return file.records.filter(item => item.type === 'quote' && ids.has(item.id));
  }

  function planningPage(file) {
    const orders = file.records.filter(record => record.type === 'order');
    const chosen = orders.find(record => record.id === state.planOrder) ?? orders[0];
    const quotes = quotesFor(file, chosen);
    const head = headline('Scenario planning', 'Compare supplier quotes or find a split that can cover the order.');
    if (!chosen) return `${head}<section class="panel business-panel"><div class="panel-heading"><h2>No customer orders saved</h2><a href="#intake" class="button button-dark button-small">Import orders</a></div></section>`;
    return `${head}<section class="panel business-panel"><div class="business-body desk-summary"><div class="business-form business-field"><label for="plan-order">Order line</label><select id="plan-order">${orders.map(record => option(record.id, [summary(record), record.fields.sku].filter(Boolean).join(' · '), record.id === chosen.id)).join('')}</select></div><div><strong>${esc(chosen.fields.customer || 'Customer not entered')}</strong><p>${esc(chosen.fields.quantity || 'Unknown')} units · Needed by ${esc(chosen.fields.due || 'date not entered')}</p></div></div></section>
      ${allocationPanel(file, chosen, quotes)}
      <section class="panel business-panel"><div class="panel-heading"><h2>Supplier comparison</h2></div><div class="business-body"><form class="business-form edit-form" data-business-form="scenario">
      <input type="hidden" name="order" value="${esc(chosen.id)}"><div class="record-fields"><label>Units needed<input name="quantity" type="number" min="1" step="1" value="${esc(state.planQuantity ?? core.quantity(chosen.fields.quantity) ?? '')}" required></label><label>Order placement date<input name="start" type="date" value="${esc(state.planDate || actions.today())}" required></label>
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
        <div class="record-fields allocation-fields"><label>Units to allocate<input name="quantity" type="number" min="1" step="1" value="${esc(input.quantity ?? core.quantity(order.fields.quantity) ?? '')}" required></label>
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
    const content = ({ 'my-work': () => globalThis.RelayMyWork.render(file, ui, state), desk: deskPage, impact: impactPage, actions: actionPage, intake: intakePage, records: recordsPage,
      planning: current => planningPage(current) + (globalThis.ClarionGrowth?.section('prices', current, growthContext()) ?? ''),
      recap: () => recap.render(file, ui, state), handover: () => shiftBoard.render(file, ui, state), guides: () => guides.render(file, ui, state),
      verification: () => verification.render(file, ui, state), commitments: () => commitments.render(file, ui, state),
      preferences: preferencesPage, privacy: privacyPage,
      suppliers: () => globalThis.RelaySuppliers.render(file, { ...ui, headline: (title, desc) => ui.headline(title, desc) + (globalThis.ClarionGrowth?.section('scorecard', file, growthContext()) ?? '') }, state) }[view] ?? (current => globalThis.ClarionGrowth.render(view, current, growthContext())))(file);
    return `<div class="business-view" aria-busy="${state.busy}">${state.error ? info(state.error, 'warn') : ''}${state.notice ? info(state.notice) : ''}${state.busy ? info('Processing local records…') : ''}${content}</div>`;
  }

  function renderOverview() {
    loaded();
    const filter = state.attentionFilter;
    const file = state.mode === 'example' ? state.sample : state.data;
    const date = actions.today();
    if (file && (attentionCache?.file !== file || attentionCache?.date !== date)) {
      attentionCache = { file, date, result: globalThis.RelayAttention.build(file, { date }) };
    }
    const { rows, sections } = attentionCache?.file === file && file ? attentionCache.result : { rows: [], sections: [] };
    const selected = rows.filter(row => filter === 'All' || row.group === filter);
    const labels = { 'open-verification': 'Verify invoice', 'open-action': 'Open action', 'open-commitment': 'Review commitment',
      'open-brief': 'Read handover', 'open-supplier': 'View supplier evidence' };
    const renderRow = row => {
      const key = { 'open-verification': 'record-id', 'open-action': 'issue-id', 'open-commitment': 'commitment-id', 'open-brief': 'brief-id',
        'open-supplier': 'supplier' }[row.route];
      const tone = row.rank <= 1 ? 'amber' : row.rank <= 2 ? 'blue' : 'muted';
      return `<li class="attention-row" data-attention-row="${esc(row.key)}"><div class="attention-main"><div class="attention-meta">${badge(row.status, tone)}
        ${row.context ? `<span>${esc(row.context)}</span>` : ''}</div><h3>${esc(row.title)}</h3><p>${esc(row.detail)}</p>
        ${row.exposure ? `<small>${esc(row.exposure.label)} · ${esc(core.money(row.exposure.cents, row.exposure.currency))}</small>` : ''}</div>
        ${row.route === 'automation' ? '<a class="button button-outline button-small" href="#automation">Review imports</a>'
          : button(labels[row.route], row.route, `data-${key}="${esc(row.id)}"`)}
        </li>`;
    };
    return `${globalThis.ClarionGrowth?.overview(file, growthContext()) ?? ''}<section class="panel attention-panel" aria-labelledby="attention-title"><div class="panel-heading"><h2 id="attention-title">Needs attention</h2>
      <div class="page-actions">${state.mode === 'example' ? `${badge('Example workspace', 'blue')} ${button('Return to working records', 'mode')}`
        : button('Try a linked example', 'mode')}<a class="button button-outline button-small" href="#recap">Day recap</a><a class="button button-outline button-small" href="#my-work">My work</a></div></div>
      <div class="attention-body">${state.error ? info(state.error, 'warn') : ''}
      ${state.data || state.mode === 'example' ? `${rows.length ? `<div class="filters attention-tabs" role="group" aria-label="Filter work priorities">
        ${sections.map(section => `<button class="filter ${section === filter ? 'active' : ''}" type="button" data-business="attention-filter"
          data-value="${esc(section)}" aria-pressed="${section === filter}">${esc(section)}
          <span>${section === 'All' ? rows.length : rows.filter(row => row.group === section).length}</span></button>`).join('')}</div>` : ''}
        ${selected.length ? `<ul class="attention-list">${selected.slice(0, state.attentionLimit).map(renderRow).join('')}</ul>`
          : '<p class="attention-empty">Nothing needs attention in this view. Imported records and saved follow-ups are checked here.</p>'}
        ${selected.length > state.attentionLimit ? `<div class="attention-more">${button('Show more priorities', 'attention-more')}</div>` : ''}`
        : '<p class="attention-empty" role="status">Loading local work priorities…</p>'}</div></section>`;
  }

  function findRecords(query) {
    loaded();
    const searchable = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{Letter}\p{Mark}\p{Number}]+/gu, ' ').trim();
    const input = searchable(query);
    if (input.length < 2) return [];
    const file = state.mode === 'example' ? state.sample : state.data;
    if (!file) return [];
    if (searchCache?.file !== file) {
      const index = file.records.map(record => {
        const f = record.fields;
        const lines = record.type === 'invoice' && f.invoiceItems ? core.invoiceDetails(record).rows : [];
        const references = [record.label, f.invoiceId, f.orderId, f.sku, f.quoteId, f.receiptId, f.paymentId,
          ...lines.flatMap(({ fields }) => [fields.orderId, fields.sku, fields.quoteId])].filter(Boolean);
        const compact = value => searchable(value).replaceAll(' ', '');
        const description = [core.types[record.type]?.name, f.supplier || f.customer, f.sku].filter(Boolean).join(' · ');
        return { id: record.id, title: summary(record), details: description, direct: compact(record.label),
          refs: [...new Set(references.map(compact))], text: searchable([description, f.title, ...references].filter(Boolean).join(' ')),
          updated: record.updated || '' };
      });
      searchCache = { file, index };
    }
    const words = input.split(' '), compact = input.replaceAll(' ', '');
    const matches = [];
    for (const row of searchCache.index) {
      const score = row.direct === compact ? 4 : row.refs.includes(compact) ? 3 : row.refs.some(ref => ref.startsWith(compact)) ? 2
        : words.every(word => row.text.includes(word)) ? 1 : 0;
      if (score) matches.push({ ...row, score });
    }
    return matches.sort((a, b) => b.score - a.score || b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title)).slice(0, 8);
  }
  function stage(input, forced) {
    const analysis = intake.inspect(input, forced);
    const selected = analysis.classification?.certainty !== 'Review classification' || Boolean(forced);
    analysis.candidates?.forEach(item => { item.included = selected; });
    return { input, analysis };
  }
  function fromTool(inputs) {
    state.staged.push(...inputs.map(input => stage(input, input.forced)));
    host.navigate('intake');
  }
  function reviewAutomation(ticket) {
    if (state.mode === 'example' && state.staged.length) throw new Error('Save or clear the example import before opening a working record.');
    if (state.mode === 'example') { state.mode = 'work'; state.effect = null; state.selected = ''; }
    const index = state.staged.findIndex(doc => doc.automationId === ticket.id);
    if (index < 0) {
      state.staged.push({ input: ticket.input, analysis: structuredClone(ticket.analysis), automationId: ticket.id, reasons: ticket.reasons ?? [] });
      state.openStage = `${state.staged.length - 1}-0`;
    } else state.openStage = `${index}-0`;
    host.navigate('intake');
  }
  async function files(list) {
    if (!list.length || state.busy) return;
    state.error = ''; state.notice = ''; state.busy = true; refresh();
    for (const file of Array.from(list).slice(0, 12)) {
      try {
        const inputs = /\.xlsx$/i.test(file.name) ? await intake.workbook(file) : [{ name: file.name, ...(await host.read(file)) }];
        state.staged.push(...inputs.map(input => stage(input)));
      } catch (error) { state.staged.push({ input: { name: file.name }, analysis: { error: error.message } }); }
    }
    if (list.length > 12) state.notice = 'The first 12 files were read. Add the remaining files in another batch.';
    state.busy = false; refresh();
  }

  // Never takes the cursor from someone who has already started typing in the record.
  function focusDetail() { const detail = document.getElementById('business-record-detail'); if (detail && !(detail.contains(document.activeElement) && document.activeElement.matches('input, select, textarea'))) detail.focus(); }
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
    item.record = core.makeRecord(result.kind, fields, item.record.source);
    item.missing = core.missing(result.kind, fields);
    if (include) item.included = true;
    state.openStage = `${doc}-${row}`;
  }

  function click(element) {
    const action = element.dataset.business;
    if ((state.busy || state.commitmentBusy || state.recapBusy) && ['mode', 'confirm-import', 'clear-inbox', 'toggle-row'].includes(action)) return;
    const file = data();
    if (refused(action)) return;
    switch (action) {
      case 'mode':
        if (state.staged.length) { state.error = 'Save or clear the current import before switching workspaces.'; refresh(); return; }
        state.mode = state.mode === 'work' ? 'example' : 'work'; state.sample ??= memory.example({ team: true });
        Object.assign(state, { selected: '', editing: false, effect: null, openIssue: '', issueFilter: 'Open', error: '', notice: '', scenario: null,
          deskOrder: null, planOrder: null, planQuantity: null, planQuote: null, planAlternative: null, planDate: null, allocationInput: null, allocation: null,
          actionOrder: '', actionOwner: '', openAction: '', actionFilter: 'Active', recap: null, recapDraft: null, recapAuthor: '', handoverDraft: null, handoverOrder: '', handoverIssue: '',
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
      case 'record': state.selected = element.dataset.recordId; state.editing = false; state.deleting = ''; state.notice = ''; host.navigate('records'); setTimeout(focusDetail, 80); break;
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
      case 'recap-show': keepRecapDraft(); state.notice = ''; state.error = ''; state.recap = { date: element.dataset.date, scope: element.dataset.scope }; refresh(); break;
      case 'recap-ai': void summariseRecap(); break;
      case 'recap-print':
        document.querySelectorAll('.recap .issue').forEach(item => { item.open = true; });
        window.print(); break;
      case 'recap-whatsapp': window.open(globalThis.ClarionInsights.whatsapp(recap.message(recap.build(file, state.recap ?? {}))), '_blank', 'noopener'); break;
      case 'recap-copy':
        Promise.resolve().then(() => navigator.clipboard.writeText(recap.message(recap.build(file, state.recap ?? {})))).then(() => {
          announce('Recap copied.'); element.textContent = 'Copied';
          setTimeout(() => { if (element.isConnected) element.textContent = 'Copy'; }, 1600);
        }, () => announce('The recap could not be copied. Use Print instead.'));
        break;
      case 'open-brief': state.handoverOpen = element.dataset.briefId; state.notice = ''; host.navigate('handover');
        focusCard('handover', state.handoverOpen, 'handover'); break;
      case 'receipt-form':
        state.receiptOrder = element.dataset.orderId; state.receiptInvoice = ''; refresh(); document.querySelector('.delivery-form input')?.focus(); break;
      case 'receipt-from-invoice': {
        const { orderId, invoiceId } = element.dataset;
        const invoice = byId(file, invoiceId);
        if (invoice?.type !== 'invoice' || byId(file, orderId)?.type !== 'order') break;
        Object.assign(state, { deskOrder: orderId, receiptOrder: orderId, receiptInvoice: invoiceId, notice: '', error: '',
          receiptDraft: { order: orderId, supplier: invoice.fields.supplier } });
        host.navigate('desk');
        // Leaves the cursor alone when the person has already started filling the form.
        setTimeout(() => { const form = document.querySelector('.delivery-form'); if (host.route() === 'desk' && form && !form.contains(document.activeElement)) form.querySelector('input')?.focus(); }, 60);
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
        if (brief) host.export('clarion-shift-handover.csv', shiftBoard.exportRows(brief, file));
        break;
      }
      case 'open-guide':
        Object.assign(state, { guideTopic: guides.topicFor(element.dataset.kind), guideQuery: '', notice: '', error: '' });
        host.navigate('guides');
        break;
      case 'all-actions': Object.assign(state, { actionOrder: '', actionOwner: '', openAction: '' }); refresh(); break;
      case 'export-actions': {
        const rows = visibleActions(actionRows(file));
        host.export('clarion-action-queue.csv', [['Finding', 'Priority', 'Action status', 'Assignee', 'Due', 'Order lines', 'Source status', 'Currency', 'Exposure amount', 'Recommended action', 'Latest note'],
          ...rows.map(row => [row.issue.title, row.priority, actionStatus(row), row.task?.assignee ?? '', row.task?.due ?? '', row.orderIds.map(id => summary(byId(file, id))).join(' | '),
            row.cleared ? 'Cleared' : row.issue.decision?.status || row.issue.certainty, row.issue.exposure?.currency ?? '',
            row.issue.exposure ? row.issue.exposure.cents / 100 : '', row.issue.action, row.task?.note ?? ''])]);
        break;
      }
      case 'export-allocation': {
        const output = state.allocation;
        if (output?.version !== file.version || !output.result.best) break;
        const { cost, allocations } = output.result.best;
        const order = byId(file, output.orderId);
        const heading = ['Order', 'SKU', 'Placement date', 'Supplier', 'Quote', 'Units', 'Currency', 'Unit price', 'Freight', 'Delivered cost', 'Estimated arrival', 'Confirm before ordering'];
        host.export('clarion-supplier-allocation.csv', [heading, ...allocations.map(offer => [order.label, order.fields.sku, output.start,
          offer.quote.fields.supplier, summary(offer.quote), offer.units, cost.currency, offer.unit / 100, offer.fees / 100, offer.cost / 100, offer.eta, offer.caveats.join(' | ')])]);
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
        host.export('clarion-order-brief.csv', [heading, row('Order desk', entry.status, entry.order.fields.customer || ''), ...stages, ...totals, ...deliveries, ...findings]);
        break;
      }
      case 'issue-filter': state.issueFilter = element.dataset.value; refresh(); break;
      case 'report': {
        const fields = ['Finding', 'Evidence status', 'Exposure type', 'Currency', 'Amount', 'Evidence', 'Recommended action', 'Case decision', 'Reviewer', 'Note'];
        host.export('clarion-business-findings.csv', [fields, ...impact(file).issues.map(item => [item.title, item.certainty, item.exposure?.label ?? '', item.exposure?.currency ?? '', item.exposure ? item.exposure.cents / 100 : '', item.evidence.join(' | '), item.action, item.decision?.status ?? '', item.decision?.author ?? '', item.decision?.note ?? ''])]);
        break;
      }
      case 'dismiss-effect': state.effect = null; refresh(); break;
      case 'clear-inbox': state.staged = []; state.error = ''; refresh(); break;
      case 'toggle-row': {
        const { doc, row } = element.dataset;
        const item = state.staged[doc].analysis.candidates[row];
        item.included = !item.included; state.openStage = `${doc}-${row}`; refresh(); break;
      }
      case 'confirm-import': {
        const drafts = [...document.querySelectorAll('form[data-business-form="stage-edit"][data-dirty]')];
        if (drafts.length) {
          drafts.forEach(form => applyStagedEdits(form));
          state.error = ''; state.notice = 'Your edits are now in the preview. Check the updated fields before saving.';
          refresh(); announce(state.notice); document.querySelector('[data-business="confirm-import"]')?.focus({ preventScroll: true });
          break;
        }
        const known = recordIdentities(file);
        const rows = state.staged.flatMap(doc => doc.analysis?.candidates ?? []).filter(item => savable(item, known)).map(item => item.record);
        if (!rows.length) return;
        const duplicateRows = new Map();
        for (const row of rows) {
          const previous = duplicateRows.get(row.id);
          if (previous && JSON.stringify(previous.fields) !== JSON.stringify(row.fields)) {
            state.error = `Conflicting values were extracted for ${row.label}. Exclude one copy or edit the records before saving.`; refresh(); return;
          }
          duplicateRows.set(row.id, row);
        }
        const reviewed = state.staged.filter(doc => doc.automationId && doc.analysis.candidates?.some(item => savable(item, known))).map(doc => doc.automationId);
        const snapshot = state.importSnapshot;
        commit(current => {
          const existing = recordIdentities(current);
          for (const record of duplicateRows.values()) {
            const earlier = snapshot?.get(record), latest = existing.get(record);
            if (latest?.id !== earlier?.id || latest?.revision !== earlier?.revision) {
              const error = new Error(`The saved version of ${record.label} changed. Review the updated import preview before saving.`);
              error.name = 'StaleImportError';
              throw error;
            }
          }
          return globalThis.RelayAutomation.resolve(memory.save(current, [...duplicateRows.values()]), reviewed, 'Saved');
        }, (before, after) => {
          state.effect = memory.effect(before, after, rows.map(record => record.id));
          state.notice = before.version === after.version ? 'These records were already saved. No revisions were added.' : `${duplicateRows.size} reviewed record(s) processed.`;
          for (const doc of state.staged) if (doc.analysis?.candidates) doc.analysis.candidates = doc.analysis.candidates.filter(item => !item.included || !savable(item, known));
          state.staged = state.staged.filter(doc => doc.analysis.error || doc.analysis.candidates.length);
          if (!state.staged.length && host.route() === 'intake') host.navigate('impact');
        });
        break;
      }
      case 'backup-save':
        void saveBackup(file).catch(() => {});
        try { localStorage.setItem(backupKey, new Date().toISOString()); } catch { /* The reminder stays visible. */ }
        state.error = ''; state.notice = `Backup of ${file.records.length} records downloaded.`; refresh(); announce(state.notice); break;
      case 'delete-record': state.deleting = state.selected; refresh(); focusDetail(); break;
      case 'delete-cancel': state.deleting = ''; refresh(); focusDetail(); break;
      case 'delete-confirm': {
        const { recordId, revision } = element.dataset;
        const label = summary(byId(file, recordId));
        commit(current => { requireRecordVersion(current, recordId, revision); return memory.remove(current, [recordId]); },
          () => { Object.assign(state, { deleting: '', selected: '', notice: `${label} deleted.` }); });
        break;
      }
      case 'archive-cancel': state.archive = null; refresh(); break;
      case 'archive-confirm': {
        const plan = state.archive;
        if (!plan || plan.version !== file.version || state.mode !== 'work') { state.error = 'Records changed. Check what can be archived again.'; state.archive = null; refresh(); break; }
        void saveBackup(file, 'clarion-archive').catch(() => {});
        commit(current => {
          if (current.version !== plan.version) throw new Error('Records changed. Check what can be archived again.');
          return memory.remove(current, plan.ids, { type: 'Archived' });
        }, () => { Object.assign(state, { archive: null, selected: '', notice: `${plan.ids.length} records archived. Keep the downloaded file. To look at them later, save a backup of your current records first, then restore that file.` }); });
        break;
      }
      case 'auto-backup-pick': void setAutoBackup('pick'); break;
      case 'auto-backup-resume': void setAutoBackup('resume'); break;
      case 'auto-backup-off': void setAutoBackup('off'); break;
      case 'backup-cancel': state.restore = null; refresh(); break;
      case 'backup-restore': {
        const pending = state.restore;
        if (!pending || state.mode !== 'work') return;
        if (file.records.length) void saveBackup(file, 'clarion-before-restore').catch(() => {});
        commit(current => {
          if (current.version !== pending.basis) throw new Error('Your records changed while this backup was open. Choose the backup file again.');
          return backup.replace(current, pending.workspace);
        }, () => {
          const kept = globalThis.ClarionGrowth?.restoreSettings(pending.settings) ?? true;
          Object.assign(state, { restore: null, selected: '', editing: false, staged: [], effect: null,
            notice: `${pending.workspace.records.length} records restored.${kept ? '' : ' GST settings could not be saved in this browser.'}` });
        });
        break;
      }
      case 'new-record': state.selected = ''; state.editing = true; state.newType = 'order'; refresh(); focusDetail(); break;
      case 'edit-record': state.editing = true; refresh(); focusDetail(); break;
      case 'close-record': state.selected = ''; state.editing = false; refresh(); break;
      case 'run-legacy': { const record = byId(file, element.dataset.recordId); if (record) host.legacy(record, file); break; }
      default: globalThis.ClarionGrowth?.click(element, growthContext());
    }
  }

  async function setAutoBackup(step) {
    state.error = ''; state.notice = '';
    try {
      if (step === 'pick') {
        const handle = await globalThis.showDirectoryPicker({ id: 'clarion-backup', mode: 'readwrite' });
        Object.assign(auto, { handle, saved: '', error: '', permission: await folderAccess(handle, true) });
      } else if (step === 'resume') auto.permission = await folderAccess(auto.handle, true);
      else Object.assign(auto, { handle: null, saved: '', error: '', permission: 'none' });
      await memory.write(autoKey, () => ({ handle: auto.handle, saved: auto.saved }));
      if (auto.handle) await writeAutoBackup();
      state.notice = !auto.handle ? 'Automatic backup turned off.' : auto.permission === 'granted' ? 'Automatic backup is on.' : 'The folder was not allowed, so automatic backup is paused.';
    } catch (error) { if (error.name !== 'AbortError') state.error = error.message; }
    refresh();
    if (state.error || state.notice) announce(state.error || state.notice);
  }

  async function openBackup(file, password) {
    if (refused('backup-restore')) return;
    if (!file) return;
    state.error = ''; state.notice = ''; state.restore = null;
    try {
      if (file.size > backup.LIMIT * 2) throw new Error('This file is too large to be a Clarion backup.');
      let text = await file.text();
      if (backup.sealed(text)) {
        state.sealedBackup = file;
        if (password === undefined) { refresh(); document.querySelector('[data-business-form="backup-unlock"] input')?.focus(); return; }
        text = await backup.unseal(text, password);
      } else if (backup.vaultSealed(text)) {
        if (!account.vault?.needed()) throw new Error('This backup is sealed with a computer account. Sign in on the computer that made it to open it.');
        text = await backup.unsealWith(text, account.vault);
      }
      state.sealedBackup = null;
      const opened = backup.read(text);
      state.restore = { ...opened, name: file.name, basis: data().version };
    } catch (error) { state.error = error.message; }
    refresh();
    if (state.error) announce(state.error);
    else document.getElementById('backup-panel')?.scrollIntoView({ block: 'nearest' });
  }

  function onChange(target) {
    if (target.id === 'backup-file') { void openBackup(target.files?.[0]); return true; }
    if (target.id === 'intake-files') { void files(Array.from(target.files)); return true; }
    if (globalThis.ClarionGrowth?.onChange(target, growthContext())) return true;
    if (target.dataset.intakeType !== undefined) {
      const index = Number(target.dataset.intakeType);
      const doc = state.staged[index];
      if (doc.automationId) {
        const kind = target.value;
        doc.analysis.kind = kind;
        doc.analysis.candidates = doc.analysis.candidates.map(item => ({ ...item, record: core.makeRecord(kind, item.record.fields, item.record.source), missing: core.missing(kind, item.record.fields) }));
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

  // The page is redrawn around a half-written event, so what was typed is kept first.
  function keepRecapDraft() {
    const form = document.querySelector('[data-business-form="recap-event"]:not([data-id])[data-dirty]');
    if (!form) return;
    state.recapDraft = Object.fromEntries(new FormData(form));
    delete state.recapDraft.pin;
  }
  async function summariseRecap() {
    if (state.recapBusy || state.busy) return;
    const report = recap.build(data(), state.recap ?? {});
    keepRecapDraft();
    state.recap = { date: report.date, scope: report.period.scope };
    Object.assign(state, { recapBusy: true, error: '', notice: '' });
    refresh();
    let summary, problem = '';
    try { summary = await recap.summarise(report); } catch (error) { problem = error.message; }
    keepRecapDraft();
    state.recapBusy = false;
    // The reader may have moved on to another page while waiting. Redrawing it would clear a form they are filling in.
    const here = host.route() === 'recap';
    if (summary) await commit(current => recap.keep(current, summary), () => { if (here) state.notice = 'Summary written. Check it against the events below.'; }, { quiet: !here });
    else if (here) { state.error = problem; announce(problem); refresh(); }
  }

  // These save an approval, so they need the approver's PIN once PINs are in use.
  const guarded = new Set(['approve-quote', 'verify-invoice', 'manager-review', 'draft-invoice-policy', 'publish-invoice-policy', 'approve-spec', 'approver-save', 'recap-event']);
  function refused(action) {
    const reason = account.refusal(action);
    if (reason) { state.error = reason; state.notice = ''; refresh(); announce(reason); }
    return Boolean(reason);
  }
  function submit(form, submitter) {
    if (state.busy || state.checkingPin || refused(form.dataset.businessForm)) return;
    // A signed-in person can only decide under their own name.
    if (account.who() && account.NAMED.includes(form.dataset.businessForm) && form.elements.author) form.elements.author.value = account.who();
    if (!guarded.has(form.dataset.businessForm) || !approvers.list(data()).length) { perform(form, submitter); return; }
    state.checkingPin = true;
    form.querySelector('.save-error')?.remove();
    approvers.verify(data(), form.elements.author.value, form.elements.pin?.value ?? '').then(({ pass }) => { state.checkingPin = false; perform(form, submitter, pass); }, error => {
      state.checkingPin = false;
      form.insertAdjacentHTML('afterbegin', `<p class="business-notice warn save-error" role="alert">${esc(error.message)}</p>`);
      const box = form.elements.pin;
      if (box) { box.value = ''; box.focus(); }
    });
  }

  async function saveApprover(values, method) {
    try {
      if (method === 'remove' && !approvers.find(data(), values.person)) throw new Error('This person has no PIN.');
      const basis = data().version;
      const entry = method === 'remove' ? null : await approvers.prepare(values.person, values.newPin);
      commit(current => {
        if (current.version !== basis) throw new Error('Records changed while the PIN was being saved. Try again.');
        return entry ? approvers.save(current, entry) : approvers.remove(current, values.person);
      }, () => { state.notice = entry ? `PIN saved for ${entry.name}.` : 'Person removed.'; });
    } catch (error) { state.error = error.message; refresh(); announce(error.message); }
  }

  async function saveSealed(file, password) {
    try {
      const text = await backup.seal(backup.create(file, globalThis.ClarionGrowth?.settings()), password);
      await saveBackup(file, 'clarion-backup-encrypted', text);
      try { localStorage.setItem(backupKey, new Date().toISOString()); } catch { /* The reminder stays visible. */ }
      state.notice = `Encrypted backup of ${file.records.length} records downloaded.`;
    } catch (error) { state.error = error.message; }
    refresh(); announce(state.error || state.notice);
  }

  function perform(form, submitter, pinPass = null) {
    if (state.busy) return;
    const formData = submitter ? new FormData(form, submitter) : new FormData(form);
    const values = Object.fromEntries(formData);
    delete values.pinPass;
    if (pinPass) values.pinPass = pinPass;
    const file = data();
    const action = form.dataset.businessForm;
    state.error = ''; state.notice = '';
    if (action.startsWith('g-')) { globalThis.ClarionGrowth?.submit(form, submitter, growthContext()); return; }
    switch (action) {
      case 'approver-save': void saveApprover(values, values.method); break;
      case 'backup-sealed': void saveSealed(file, values.password); break;
      case 'backup-unlock': void openBackup(state.sealedBackup, values.password); break;
      case 'archive-preview':
        try { state.archive = { before: values.before, includeOpen: values.includeOpen === 'yes', ids: memory.archivable(file, values.before, { includeOpen: values.includeOpen === 'yes' }), version: file.version }; } catch (error) { state.error = error.message; }
        refresh(); break;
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
        state.workPerson = String(values.person ?? '').trim().slice(0, 80);
        state.workFilter = 'My assignments';
        if (state.mode === 'work') {
          try { account.settings.set(personPreference, state.workPerson); } catch { /* Use the selection for this visit. */ }
        }
        refresh(); break;
      case 'recap-date': keepRecapDraft(); state.recap = { ...state.recap, date: values.date }; refresh(); break;
      case 'recap-event': {
        const { id } = form.dataset, revision = Number(form.dataset.revision);
        if (!id) state.recapDraft = { ...values, pin: undefined, pinPass: undefined };
        commit(current => id && values.method === 'remove' ? recap.remove(current, id, revision, values) : recap.save(current, values, { id, revision }), () => {
          state.recapAuthor = values.author;
          if (id && values.method === 'remove') { state.notice = 'Event removed.'; return; }
          if (!id) state.recapDraft = null;
          state.recap = { ...state.recap, date: values.date };
          state.notice = id ? 'Event changed.' : 'Event saved.';
        });
        break;
      }
      case 'record-delivery': {
        const { orderId, revision } = form.dataset;
        const invoiceId = state.receiptInvoice;
        state.receiptDraft = { ...values, order: orderId };
        commit(current => {
          const order = byId(current, orderId);
          if (order?.type !== 'order' || order.revision !== Number(revision)) throw new Error('The order line changed. Check its details before recording the delivery.');
          const receipt = core.makeRecord('receipt', { ...values, orderId: order.fields.orderId, sku: order.fields.sku }, 'Order desk');
          if (recordIdentities(current).get(receipt)) throw new Error('This receipt reference is already saved for the supplier and item. Open the saved receipt to review or correct it.');
          return memory.save(current, [receipt]);
        }, () => {
          Object.assign(state, { receiptDraft: null, receiptOrder: '', receiptInvoice: '', notice: 'Goods receipt saved. Invoice and order checks updated.' });
          if (invoiceId && host.route() === 'desk') { state.verificationId = invoiceId; host.navigate('verification'); }
        });
        break;
      }
      case 'paste': if (String(values.text).trim()) state.staged.push(stage({ name: 'Pasted text', text: values.text })); refresh(); break;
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
        applyStagedEdits(form, true); refresh(); break;
      }
      case 'record-search': state.query = values.query; state.typeFilter = values.type; refresh(); break;
      case 'record-edit': {
        const { recordId, recordRevision, recordKind } = form.dataset;
        const existing = byId(file, recordId);
        const kind = existing?.type ?? recordKind;
        const record = core.makeRecord(kind, values, existing?.source || 'Manual entry');
        if (recordId) record.id = recordId;
        commit(current => {
          if (recordId) requireRecordVersion(current, recordId, recordRevision);
          else if (recordIdentities(current).get(record)) {
            throw new Error('This reference is already saved. Edit that record to save a revision.');
          }
          // The same rule as an import. A problem that was already in the saved record does not stop someone correcting another field.
          const known = existing ? core.problems(kind, byId(current, recordId)?.fields ?? {}) : [];
          const fresh = core.problems(kind, record.fields).filter(text => !known.includes(text));
          if (fresh.length) throw new Error(`Not saved. ${fresh.join(' ')}`);
          return memory.save(current, [record], { replace: true });
        }, (before, after) => { state.effect = memory.effect(before, after, [record.id]); state.notice = before.version === after.version ? 'The record was unchanged.' : 'Record saved. Related checks updated.'; state.selected = record.id; state.editing = false; });
        break;
      }
      case 'approve-spec': {
        const { recordId: id, recordRevision } = form.dataset;
        commit(current => {
          requireRecordVersion(current, id, recordRevision);
          return memory.approve(current, id, values.author.trim(), values.note.trim(), values.pinPass);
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

  globalThis.RelayBusiness = Object.freeze({ views, render, renderOverview, findRecords, click, onChange, submit, files, fromTool, reviewAutomation,
    connect: adapter => { host = adapter; } });
})();
