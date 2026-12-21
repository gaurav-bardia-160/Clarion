(() => {
  'use strict';
  const core = globalThis.RelayImpact;
  const edition = globalThis.ClareonServices.edition(globalThis.ClareonBrand.edition);
  const purposes = {
    reconcile: ['order','invoice','payment','quote','receipt'],
    receiving: ['order','receipt','invoice'],
    sourcing: ['order','quote','spec']
  };
  const health = new Map();
  const providers = new Map();
  const processorCounts=new Map();
  function usage(){
    return [...processorCounts].map(([name,values])=>({name,...values}));
  }
  function processor(profile,preference){
    if(preference==='conventional')return {available:true,local:true};
    if(!profile.planned.includes(preference))throw Error('Provider outside this edition.');
    return {available:false,local:preference!=='cloud-filtered',reason:'AI capability not configured'};
  }
  function register(task, execute, validate) {
    if (typeof execute !== 'function' || typeof validate !== 'function') throw new Error('A local handler and result validator are required.');
    if(!/^[a-z][a-zA-Z0-9_-]{0,63}$/.test(task)||providers.has(task))throw Error('Invalid or duplicate processor capability.');
    providers.set(task, { execute, validate });
    health.set(task, 'Ready');
  }
  function run(task, input, { signal, timeout = 10000 } = {}) {
    if(!Number.isInteger(timeout)||timeout<1||timeout>300000)throw Error('Choose a processing timeout between 1 and 300000 ms.');
    const provider = providers.get(task);
    if (!provider) throw new Error('Provider unavailable. Review the source manually.');
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.throwIfAborted();
    signal?.addEventListener('abort', cancel, { once: true });
    const counter=processorCounts.get(task) || {completed:0,failed:0,cancelled:0,elapsedMS:0};
    processorCounts.set(task,counter);
    const start=performance.now();
    const timer = setTimeout(cancel, timeout);
    const stopped = new Promise((_, reject) => controller.signal.addEventListener('abort',
      () => reject(new Error('Processing cancelled or timed out.')), { once: true }));
    const work = Promise.resolve().then(() => {
      controller.signal.throwIfAborted();
      return provider.execute(input, controller.signal);
    });
    return Promise.race([work, stopped]).then(result => {
      controller.signal.throwIfAborted();
      if (provider.validate(result)!==true) throw new Error('Invalid local result. Check the source manually.');
      counter.completed++;
      health.set(task, 'Ready');
      return result;
    }).catch(error => {
      if(controller.signal.aborted)counter.cancelled++;else counter.failed++;
      health.set(task, controller.signal.aborted ? 'Interrupted' : 'Review required');
      throw error;
    }).finally(() => {
      counter.elapsedMS+=Math.round(performance.now()-start);
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    });
  }

  const permissions = { references: 'Replace names and references with aliases', quantity: 'Order and invoice quantities',
    accepted: 'Accepted units', rejected: 'Rejected units', difference: 'Invoice arithmetic difference and currency' };
  const aliases = { supplier: 'Supplier', customer: 'Customer', invoiceId: 'Invoice', orderId: 'Order', quoteId: 'Quote',
    paymentId: 'Payment', receiptId: 'Receipt', sku: 'Item', receiver: 'Employee' };
  const counts = ['quantity', 'accepted', 'rejected'];
  function classify(key,value){
    // Only fixed, published application labels qualify. Imported data cannot declare itself public.
    if(key==='productIdentity' && ['Clareon','Clarion'].includes(value))return 'Public information';
    if(key==='productTagline' && value==='From Documents to Decisions')return 'Public information';
    if(['paymentVersion','paymentTerms','discount'].includes(key))return 'Disclosure prohibited';
    return category(key);
  }
  function category(key) {
    if (/password|token|secret|credential/i.test(key)) return 'Credentials';
    if (['total', 'subtotal', 'amount', 'fees', 'unitPrice', 'tax', 'currency'].includes(key)) return 'Financial';
    if (key === 'receiver') return 'Restricted personal';
    if (counts.includes(key) || key === 'date') return 'Internal';
    if (core.specs.includes(key) || key === 'sku') return 'Intellectual property';
    return Object.hasOwn(aliases, key) ? 'Confidential' : 'Disclosure prohibited';
  }
  function inspect(file, id) {
    const root = file.records.find(record => record.id === id);
    if (!root) return null;
    const assessment = core.assess(file.records, file.events, file.decisions, file.reviewHistory);
    const { linked } = globalThis.ClareonTransactions.reconstruct(file, id, assessment);
    const requested=file.disclosure?.purpose ?? 'reconcile';
    const task=typeof requested==='string' && Object.hasOwn(purposes,requested)?requested:'blocked';
    const scope = Object.hasOwn(purposes, task) ? purposes[task] : [];
    const policy = new Set(file.disclosure?.allowed ?? []);
    if (task !== 'reconcile') policy.delete('difference');
    if (task === 'sourcing') { policy.delete('accepted'); policy.delete('rejected'); }
    const mapping = new Map();
    const fields = [], records = [], localIds=[];
    const related = [root, ...file.records.filter(record => record.id !== id && linked.has(record.id))];
    for (const record of related) {
      const output = {};
      for (const [key, value] of Object.entries(record.fields)) {
        let reason = 'Excluded by policy';
        if (!scope.includes(record.type)) reason = 'Excluded · outside review purpose';
        else if (Object.hasOwn(aliases, key) && policy.has('references') && typeof value==='string' && value.trim()) {
          const alias = aliases[key];
          const lookup = alias + ':' + value;
          if (!mapping.has(lookup)) mapping.set(lookup, alias + ' ' + (mapping.size + 1));
          output[key] = mapping.get(lookup);
          reason = 'Replaced with ' + output[key];
        } else if (counts.includes(key) && policy.has(key)) {
          const units = typeof value==='string' && /^\d{1,9}$/.test(value) ? Number(value) : null;
          if (units !== null) output[key] = units;
          reason = units === null ? 'Excluded · invalid number' : 'Permitted';
        } else if (!counts.includes(key) && !Object.hasOwn(aliases, key)) reason = 'Excluded · original value protected';
        fields.push({ record, key, value, category: classify(key,value), reason });
      }
      if (scope.includes(record.type) && record.type === 'invoice' && policy.has('difference')) {
        const difference = assessment.issues.find(issue => issue.kind === 'invoice-math' && issue.ids.includes(record.id))?.exposure;
        if (difference && Number.isSafeInteger(difference.cents) && core.declaredCurrency(record.fields) === difference.currency) {
          output.difference = { minorUnits: difference.cents, currency: difference.currency };
        }
      }
      if (Object.keys(output).length && Object.hasOwn(core.types, record.type)) { records.push({ type: record.type, fields: output });localIds.push(record.id); }
    }
    const events = file.events.filter(event => linked.has(event.id)).slice().reverse();
    const issues = assessment.issues.filter(issue => issue.ids.includes(id));
    return { root, related, linked, events, issues, fields, localIds, request: { task, records } };
  }

  function validRequest(request) {
    const shape=(v,keys)=>v && Object.getPrototypeOf(v)===Object.prototype &&
      Object.keys(v).length===keys.length && keys.every(k=>Object.hasOwn(v,k));
    if (!shape(request,['task','records']) || typeof request.task!=='string' || !Object.hasOwn(purposes,request.task) ||
        !Array.isArray(request.records) || request.records.length>3000) return false;
    return request.records.every(row=>shape(row,['type','fields']) && purposes[request.task].includes(row.type) &&
      row.fields && Object.getPrototypeOf(row.fields)===Object.prototype && Object.keys(row.fields).length>0 &&
      Object.entries(row.fields).every(([key,v])=>{
        if (key==='difference') return row.type==='invoice' && request.task==='reconcile' && shape(v,['minorUnits','currency']) &&
          Number.isSafeInteger(v.minorUnits) && ['USD','EUR','GBP','INR'].includes(v.currency);
        if (!core.types[row.type].fields.includes(key)) return false;
        if (counts.includes(key)) return Number.isInteger(v) && v>=0 && v<=999999999;
        return Object.hasOwn(aliases,key) && typeof v==='string' && v.startsWith(aliases[key]+' ') && /^[1-9][0-9]{0,5}$/.test(v.slice(aliases[key].length+1));
      }));
  }
  function restricted(file,id) {
    const request=inspect(file,id)?.request;
    if (!validRequest(request)) throw new Error('Disclosure preview blocked. Review the permitted fields locally.');
    return {task:request.task,records:request.records.map(row=>({type:row.type,fields:structuredClone(row.fields)}))};
  }
  function saveReview(file, values) {
    const previous = file.disclosure ?? { revision: 0, history: [] };
    if (Number(values.revision) !== previous.revision) throw new Error('Disclosure rules changed. Reopen the review before saving.');
    const allowed = Object.keys(permissions).filter(key => values[key] === 'on');
    const revision = previous.revision + 1;
    const purpose = values.purpose ?? 'reconcile';
    if (!Object.hasOwn(purposes, purpose)) throw new Error('Choose a supported review purpose.');
    if (values.version !== undefined && (Number(values.version) !== file.version || Number(values.links) !== (file.relationships?.length ?? 0))) throw new Error('The supporting records changed. Reload before preparing this preview.');
    const next = { ...file, disclosure: { ...previous, revision, allowed, purpose } };
    const result = inspect(next, values.record);
    if (!result) throw new Error('Choose a current business record.');
    const entry = { at: new Date().toISOString(), revision, allowed, purpose, considered: result.related.length, prepared: result.request.records.length };
    next.disclosure.history = [entry, ...previous.history].slice(0, 100);
    return next;
  }

  function applicable(file, root) {
    const policy = file.disclosure;
    const item = policy?.decisions?.[0];
    return item && item.revision === policy.revision && item.version === file.version &&
      item.links === (file.relationships?.length ?? 0) && item.index === file.records.indexOf(root) && root && item.preview &&
      item.preview===JSON.stringify(restricted(file,root.id)) ? item : null;
  }

  function decide(file, values) {
    const policy = file.disclosure;
    const reviewer = values.reviewer?.trim();
    if (!reviewer || reviewer.length > 80 || !['Accepted','Rejected'].includes(values.verdict)) throw new Error('Choose a decision and enter a reviewer.');
    if (!policy || Number(values.revision) !== policy.revision || Number(values.version) !== file.version ||
        Number(values.links) !== (file.relationships?.length ?? 0) || Number(values.sequence) !== (policy.sequence ?? 0))
      throw new Error('Review the latest preview before deciding.');
    const result = inspect(file, values.record);
    if (!result?.request.records.length || !validRequest(result.request)) throw new Error('The current preview contains no permitted fields.');
    const preview=JSON.stringify(restricted(file,values.record));
    if (values.preview!==undefined && values.preview!==preview) throw new Error('The request changed. Reopen the privacy preview.');
    const decision = { preview,at:new Date().toISOString(), reviewer, verdict:values.verdict, revision:policy.revision,
      version:file.version, links:file.relationships?.length ?? 0, index:file.records.indexOf(result.root), purpose:result.request.task,
      count:result.request.records.length };
    return { ...file, disclosure:{ ...policy, sequence:(policy.sequence ?? 0)+1, decisions:[decision,...(policy.decisions ?? [])].slice(0,100) } };
  }
  // Local only. Keep the binding outside the request. Never execute returned text.
  function bindReview(file,id){
    const decision=applicable(file,file.records.find(row=>row.id===id));
    const fresh=item=>item?.verdict==='Accepted' && Date.parse(item.at)<=Date.now() && Date.now()-Date.parse(item.at)<15*60*1000;
    if(!fresh(decision))throw Error('A current accepted preview is required.');
    const sequence=file.disclosure.sequence;
    const ids=inspect(file,id).localIds;
    return Object.freeze({request:restricted(file,id),resolve(current,json){
      const latest=applicable(current,current.records.find(row=>row.id===id));
      if(!fresh(latest) || current.disclosure.sequence!==sequence || decision.at!==latest.at ||
        decision.preview!==latest.preview || JSON.stringify(ids)!==JSON.stringify(inspect(current,id).localIds))
        throw Error('The disclosure decision changed.');
      if(typeof json!=='string'||json.length>160)throw Error('Invalid review result.');
      const value=JSON.parse(json);
      if(!value || Array.isArray(value) || Object.keys(value).sort().join('|')!=='index|signal' ||
        !Number.isSafeInteger(value.index) || !ids[value.index] || !['check-evidence','check-quantity','check-total'].includes(value.signal))
        throw Error('Invalid review result.');
      return {record:ids[value.index],signal:value.signal,requiresHumanReview:true};
    }});
  }
  function render(file, ui, state) {
    const { esc, headline, recordLink, option } = ui;
    const title = headline('Privacy review', 'Inspect related records and prepare a local reconciliation preview.');
    const result = inspect(file, state.privacyRecord) ?? inspect(file, file.records[0]?.id);
    if (!result) return title + '<section class="panel business-body"><a class="business-link" href="#intake">Import a record to start a review</a></section>';
    const { root, related, linked, events, fields, request, issues } = result;
    const policy = file.disclosure ?? { revision: 0, allowed: [], history: [] };
    const decision = applicable(file, root);
    const approval = request.records.length ? `<p>Local review · ${decision ? esc(decision.verdict + ' by ' + decision.reviewer) : 'Pending'}</p>
      <form class="business-form edit-form" data-business-form="privacy-decision">
      <input type="hidden" name="record" value="${esc(root.id)}"><input type="hidden" name="revision" value="${policy.revision}">
      <input type="hidden" name="version" value="${file.version}"><input type="hidden" name="links" value="${file.relationships?.length ?? 0}">
      <input type="hidden" name="preview" value="${esc(JSON.stringify(request))}"><input type="hidden" name="sequence" value="${policy.sequence ?? 0}">
      <label>Privacy reviewer<input required name="reviewer" maxlength="80"></label><div class="page-actions">
      <button class="button button-dark button-small" name="verdict" value="Accepted">Accept local preview</button>
      <button class="button button-outline button-small" name="verdict" value="Rejected">Reject preview</button></div></form>` : '';
    const choices = file.records.map(record => option(record.id, [core.types[record.type].name, record.label, record.fields.supplier || record.fields.customer, record.fields.sku].filter(Boolean).join(' · '), record.id === root.id));
    const checks = Object.entries(permissions).map(([key, label]) => '<label class="policy-choice"><input type="checkbox" name="' + key + '" ' + (policy.allowed.includes(key) ? 'checked' : '') + '> ' + label + '</label>');
    const evidence = related.map(record => '<li>' + recordLink(record.id, record.label) + ' · ' + esc(linked.get(record.id)) + '</li>');
    const rows = fields.map(field => '<tr><td>' + esc(field.record.label) + '</td><td>' + esc(core.fieldLabels[field.key] ?? field.key) + '</td><td>' + esc(field.value) + '</td><td>' + esc(field.category) + '</td><td>' + esc(field.reason) + '</td></tr>');
    const timeline = events.map(event => '<li>' + esc(new Date(event.at).toLocaleString()) + ' · ' + esc(event.type) + ' ' + recordLink(event.id, event.record?.label || root.label) + ' · ' + esc(event.record?.source) + '</li>');
    const history = policy.history.map(entry => '<li>' + esc(new Date(entry.at).toLocaleString()) + ' · ' + esc(entry.purpose ?? 'reconcile') + ' · Revision ' + entry.revision + ' · ' + entry.prepared + ' of ' + entry.considered + ' records included · ' + esc(entry.allowed.map(key => permissions[key]).join(', ') || 'All fields blocked') + '</li>');
    const reviews = (policy.decisions ?? []).map(entry => '<li>' + esc(new Date(entry.at).toLocaleString()) + ' · Revision ' + entry.revision + ' · ' + esc(entry.purpose) + ' · ' + entry.count + ' records · ' + esc(entry.verdict + ' by ' + entry.reviewer) + '</li>');
    const panel = (heading, body) => '<section class="panel business-panel"><div class="panel-heading"><h2>' + heading + '</h2></div><div class="business-body privacy-body">' + body + '</div></section>';
    const list = items => '<ul class="plain-list">' + items.join('') + '</ul>';
    const diagnostics='<details class="panel business-panel message-import"><summary>Local processing · '+esc(edition.name)+'</summary><div class="business-body privacy-body">'+
      '<p>Local AI requires the Hybrid runtime and owner permission. Network AI requests are disabled. Windows x64 with CPU inference is supported. A dedicated GPU is optional. 8 GB RAM is the unverified minimum target. 16 GB is recommended. Allow 1.48 GB for the portable files plus company data and backups. Browser memory readings are estimates. The 13.8 CPU test peaked at 2.72 GB in isolation. Windows 10 and 11 are targets. Offline imports and searches need no Gmail connection.</p><p>'+esc(edition.runtime.logicalCores || 'Unknown')+' logical processors available to the browser. Memory estimate in GB / '+esc(edition.runtime.approximateRAMGB || 'Unavailable')+'. Browser estimates can be capped.</p>'+
      '<p>Local processor calls in this tab only. Direct manual actions are excluded.</p>'+list(usage().map(x=>'<li>'+esc(x.name)+' / '+x.completed+' completed / '+x.failed+' failed / '+x.cancelled+' interrupted / '+x.elapsedMS+' ms</li>'))+'</div></details>';
    return title + diagnostics + (globalThis.ClareonCloudPreview?.panel() || '') + panel('Review scope', '<label for="privacy-record">Business record</label><select id="privacy-record" data-privacy-record>' + choices.join('') + '</select>' + list(evidence) +
      (issues.length ? list(issues.map(issue => '<li><strong>' + esc(issue.title) + '</strong> · ' + esc(issue.action) + '</li>')) : '') +
      '<details><summary>Record timeline (' + events.length + ')</summary>' + list(timeline) + '</details>') +
      '<div class="business-columns">' + panel('Workspace disclosure rules', '<form class="business-form edit-form" data-business-form="privacy"><input type="hidden" name="record" value="' + esc(root.id) + '"><input type="hidden" name="revision" value="' + policy.revision + '">' +
      '<input type="hidden" name="version" value="' + file.version + '"><input type="hidden" name="links" value="' + (file.relationships?.length ?? 0) + '">' +
      '<label>Review purpose<select name="purpose">' + Object.keys(purposes).map(key => option(key, { reconcile: 'Invoice reconciliation', receiving: 'Goods receiving', sourcing: 'Supplier comparison' }[key], key === request.task)).join('') + '</select></label>' +
      checks.join('') + '<button class="button button-dark button-small">Save rules and prepare preview</button></form>') +
      panel('Local preview · revision ' + policy.revision, '<p>External transfer blocked. Identifying combinations can remain after replacement. Any future disclosure requires approval.</p><pre>' +
      esc(JSON.stringify(request, null, 2)) + '</pre>' + approval) + '</div>' +
      panel('Original fields on this device', '<div class="table-wrap"><table><thead><tr><th>Record</th><th>Field</th><th>Original</th><th>Classification</th><th>Preview decision</th></tr></thead><tbody>' + '<tr><td>Product</td><td>Published name</td><td>Clarion</td><td>'+esc(classify('productIdentity','Clarion'))+'</td><td>Excluded from request</td></tr>'+rows.join('') + '</tbody></table></div>') +
      (reviews.length ? panel('Local review decisions', list(reviews)) : '') +
      panel('Policy and preview history', history.length ? list(history) : 'No saved reviews yet.');
  }
  register('document', input => globalThis.RelayIntake.inspect(input), result => Boolean(result?.error || Array.isArray(result?.candidates)));
  // A provider can only invoke the operations granted to this particular request.
  for (const operation of globalThis.ClareonServices.actions) {
    register(operation, ({ file, input, allowed = [] }) =>
      globalThis.ClareonServices.workspace(file, edition, allowed).execute(operation,input), value => value != null);
  }
  function route(task, granted = []) {
    if (task !== 'document' && !granted.includes(task)) return { target:'review', reason:'Permission required' };
    if (providers.has(task)) return { target:'local', reason:'Validated local processor' };
    return { target:'review', reason:'AI capability not configured. Review manually.' };
  }
  globalThis.ClareonOperations = Object.freeze({ classify, edition, usage, processor, route, bindReview, decide, applicable, validRequest, restricted, inspect, saveReview, render, run, register, health: task => health.get(task) ?? 'Not configured', available: task => providers.has(task) });
})();
