(() => {
  'use strict';
  const core = globalThis.RelayImpact;
  const { byId, reconstruct } = globalThis.ClareonTransactions;
  const docs = globalThis.ClareonDocuments;
  const local = Object.freeze(['records','documents','verification','recommendations','privacy','inbox','backup','manual-transcription']);
  const profiles = {
    Offline: ['local', 'CPU · independent of internet'],
    Hybrid: ['local-first', 'Local preparation · optional remote processing planned']
  };
  function edition(name, disabled = []) {
    if (!Object.hasOwn(profiles, name)) throw new Error('Unknown edition.');
    const [processing, hardware] = profiles[name];
    const planned=Object.freeze({Offline:['local-full'],Hybrid:['local-small','cloud-filtered']}[name]);
    const runtime=Object.freeze({logicalCores:globalThis.navigator?.hardwareConcurrency || null,
      approximateRAMGB:globalThis.navigator?.deviceMemory || null,crypto:Boolean(globalThis.crypto?.subtle),
      workers:typeof Worker==='function',storage:typeof indexedDB!=='undefined'});
    return Object.freeze({ name, processing, hardware, planned, runtime, cloud: false, models: false, entitlement: null, usageAllowance: null,
      capabilities: Object.freeze(local.filter(key => !disabled.includes(key))) });
  }

  function search(file, input) {
    const terms = core.normalize(input.query).split(' ').filter(Boolean);
    const filters = ['customer','supplier','status','date'];
    return file.records.filter(record => {
      if (input.type && record.type !== input.type) return false;
      if (filters.some(key => input[key] && core.normalize(input[key]) !== core.normalize(record.fields[key]))) return false;
      if (input.source && !core.normalize(record.source).includes(core.normalize(input.source))) return false;
      const text = core.normalize([record.label,record.source,...Object.values(record.fields),...Object.values(record.origin ?? {})].join(' '));
      return terms.every(word => text.includes(word));
    });
  }
  const routes = {
    find: ['records', search, Array.isArray],
    timeline: ['records',(file,input)=>globalThis.ClareonTransactions.timeline(file,byId(file,input.id),input.role),Array.isArray],
    trace: ['records', (file, input) => reconstruct(file, input.id), result => result.linked instanceof Map],
    verify: ['verification', (file, input) => globalThis.RelayFirewall.evaluate(file,input.id), result => Array.isArray(result.checks)],
    commitments: ['records', file => globalThis.RelayCommitments.build(file), Array.isArray],
    investigate: ['verification', (file,input) => reconstruct(file,input.id).issues, Array.isArray],
    compare: ['recommendations', (file,input) => {
      const order = byId(file,input.id);
      if (order?.type !== 'order') throw new Error('Select an order line.');
      const result = core.assess(file.records, file.events, file.decisions, file.reviewHistory);
      const quotes = file.records.filter(row => row.type === 'quote' && !core.supplierHold(file,row.fields.supplier) && core.ref(row.fields.orderId) === core.ref(order.fields.orderId) && core.ref(row.fields.sku) === core.ref(order.fields.sku));
      return globalThis.RelaySourcing.solve(order, quotes, result.specsBySku.get(core.ref(order.fields.sku)), { start: globalThis.RelayActions.today() });
    }, result => Array.isArray(result.offers)],
    invoice: ['documents', (file,input) => docs.prepare(file,input.id), result => result.kind === docs.sale],
    quotation: ['documents', (file,input)=>docs.offer(file,input.id), result=>result.kind===docs.quotation],
    purchase: ['documents', (file,input)=>docs.buy(file,input.id), result=>result.kind===docs.purchase],
    convert: ['documents', (file,input)=>docs.convert(file,input.id), result=>result.kind===docs.sale],
    decisions: ['verification',file=>globalThis.RelayAttention.build(file).cases,Array.isArray],
    adjustment: ['documents',(file,input)=>globalThis.ClareonSettlement.note(file,input.id),result=>Boolean(result.returnId)],
    statement: ['documents',(file,input)=>docs.statement(file,input.id),result=>result.kind==='Payment statement'],
    promiseLetter: ['documents',(file,input)=>docs.commitmentLetter(file,input.id),result=>Boolean(result.promiseId)],
    correspondence: ['documents', (file,input) => docs.letter(file,input.id,input.issueId), result => Boolean(result.text)],
    policies:['verification',file=>({operating:file.operatingRules || null,invoice:file.invoicePolicy || null}),r=>Object.hasOwn(r,'invoice') && Object.hasOwn(r,'operating')],
    simulate:['verification',(file,input)=>globalThis.RelayFirewall.simulateOrder(file,input.id,input.quantity,input.order),r=>Number.isInteger(r.quantity) && Array.isArray(r.newIssues)],
    assignment:['records',assignment,r=>Boolean(r.evidence && r.assignee && r.id)],
    evidence:['records',(file,input)=>reconstruct(file,input.id).events.map(({at,type,id,document})=>({at,type,id,document})),r=>Array.isArray(r) && r.every(row=>row.at && row.type)],
    position:['documents',(file,input)=>{
      const order=byId(file,input.id);
      if (order?.type!=='order') throw new Error('Select an order.');
      const {ordered,billed,billable,committed,accepted,available}=docs.allocations(file,order);
      return {ordered,billed,billable,committed,accepted,available};
    },r=>Number.isSafeInteger(r.billed) && Number.isSafeInteger(r.committed)],
    payments:['documents',(file,input)=>{
      const item=docs.current(file).find(doc=>doc.id===input.id && doc.kind===docs.sale && doc.status==='Approved');
      if (!item || docs.stale(file,item)) throw new Error('Choose a current approved invoice.');
      const ledger=globalThis.ClareonWorkflow.balance(file,item);
      return {number:item.number,currency:item.currency,invoice:item.totals.total,advance:item.advanceCents || 0,
        credit:globalThis.ClareonSettlement.credit(file,item),received:ledger?.received ?? ledger?.cents ?? null,
        outstanding:ledger?item.totals.total-ledger.cents:null};
    },r=>Number.isSafeInteger(r.invoice) && (r.outstanding===null || Number.isSafeInteger(r.outstanding))],
    risk:['verification',file=>[...core.invoiceSignals(file.records),...core.patternSignals(file.records)],r=>Array.isArray(r)&&r.every(x=>x.metric && x.sources.length)],
    missing:['verification',file=>globalThis.ClareonWorkflow.missing(file,RelayActions.today()),Array.isArray],
    knowledge:['records',(file,input)=>ClareonKnowledge.retrieve(file,[input.id],input.kind),r=>Array.isArray(r)&&r.every(x=>x.source && x.reviewer)],
    resolution:['verification',(file,input)=>ClareonResolution.current(file,input.id),r=>Boolean(r?.stage)],
    ledger:['documents',(file,input)=>ClareonLedger.position(file,input.customer),r=>Array.isArray(r)&&r.every(x=>Number.isSafeInteger(x.total))],
    followUp:['documents',(file,input)=>ClareonWorkflow.followUp(file,input.id),r=>Boolean(r?.delivery && r.text)],
    revisions:['records',(file,input)=>file.events.filter(e=>e.id===input.id && e.record).map(e=>({at:e.at,id:e.id,revision:e.record.revision,changed:e.changed || []})),Array.isArray],
    privacy: ['privacy', (file,input) => globalThis.ClareonOperations.restricted(file,input.id), result => globalThis.ClareonOperations.validRequest(result)],
    navigate: ['records', (_,input) => ['documents','transactions','records','impact','intake','verification','planning','commitments'].includes(input.page) ? input.page : null, Boolean]
  };
  const optional={ledger:['customer'],knowledge:['kind'],find:['query','type','customer','supplier','source','date','status'],timeline:['role'],simulate:['order'],correspondence:['id','issueId']};
  const required={risk:[],missing:[],ledger:[],find:[],policies:[],commitments:[],decisions:[],navigate:['page'],simulate:['id','quantity'],correspondence:[],assignment:['id','assignee']};
  const outputs={
    risk:'invoice observation[]',missing:'evidence gap[]',knowledge:'approved procedure[]',ledger:'invoice position[]',
    resolution:'investigation status',followUp:'delivery letter draft',revisions:'revision reference[]',
    find:'record[]',timeline:'event[]',trace:'transaction',verify:'invoice checks',commitments:'commitment[]',
    investigate:'issue[]',compare:'offers',invoice:'sales draft',quotation:'quotation draft',purchase:'purchase draft',
    convert:'sales draft',decisions:'case[]',adjustment:'adjustment draft',statement:'statement draft',promiseLetter:'letter draft',
    correspondence:'letter draft',privacy:'restricted request',navigate:'workspace',simulate:'scenario',policies:'rules',
    payments:'collection check',assignment:'assignment preview',evidence:'reference[]',position:'order balances'
  };
  const contracts=Object.freeze(Object.fromEntries(Object.entries(routes).map(([name,[capability]])=>{
    const fields=required[name] || ['id'];
    return [name,Object.freeze({version:1,permission:name,capability,
      input:Object.freeze({required:Object.freeze(fields),optional:Object.freeze(optional[name] || []),type:'string',maxLength:4096}),
      output:outputs[name],mode:['position','payments','ledger'].includes(name)?'read':name==='assignment'?'preview':capability==='documents'?'draft':'read'})];
  })));
  function validateInput(key,input) {
    const {required,optional}=contracts[key].input;
    const invalid=()=>{throw new Error('Invalid operation parameters. Check the selected fields.');};
    if (!input || Object.getPrototypeOf(input)!==Object.prototype || Object.getOwnPropertySymbols(input).length) invalid();
    for (const [field,descriptor] of Object.entries(Object.getOwnPropertyDescriptors(input))) {
      if (!Object.hasOwn(descriptor,'value')) invalid();
      const value=descriptor.value;
      if (value===undefined) continue;
      if (![...required,...optional].includes(field) || typeof value!=='string' || value.length>4096) invalid();
    }
    if (required.some(field=>!Object.hasOwn(input,field) || !input[field]?.trim())) invalid();
    if (key==='correspondence' && !input.id && !input.issueId || key==='timeline' && !['supplier','customer'].includes(input.role) ||
        key==='simulate' && !core.integer(input.quantity) || key==='find' && input.type && !Object.hasOwn(core.types,input.type)) invalid();
  }
  function assignment(file,{id,assignee}) {
    const row=globalThis.RelayActions.build(file).find(row=>row.id===id);
    if (!row || row.cleared || row.done || row.changed || assignee.trim().length>80) throw new Error('Choose a current open finding and owner.');
    return {id,assignee:assignee.trim(),title:row.issue.title,previous:row.task?.assignee || '',revision:row.task?.revision || 0,evidence:row.evidence};
  }
  function workspace(file, profile, permissions) {
    const granted = new Set(permissions);
    const allowed = key => (!globalThis.ClareonCompany || globalThis.ClareonCompany.permits(key)) && Object.hasOwn(routes,key) && granted.has(key) && profile.capabilities.includes(routes[key][0]);
    return Object.freeze({
      available: Object.keys(routes).filter(allowed),
      commitAssignment(preview,confirmation) {
        if (!allowed('assignment') || !granted.has('assign') || confirmation!=='Confirm assignment') throw new Error('Assignment approval required.');
        const current=this.execute('assignment',{id:preview.id,assignee:preview.assignee});
        if (JSON.stringify(current)!==JSON.stringify(preview)) throw new Error('The assignment or evidence changed.');
        const task=file.actions?.[current.id];
        return globalThis.RelayActions.save(file,current.id,{...current,status:task?.status || 'To do',due:task?.due || '',note:'Reviewed assignment to '+current.assignee});
      },
      execute(key, input = {}) {
        if (!allowed(key)) throw new Error('Operation unavailable for this workspace.');
        const started=performance.now();
        try{
        validateInput(key,input);
        const [, handler, validate] = routes[key];
        const result = handler(file, input);
        if (!validate(result)) throw new Error('Review the selected record or workspace.');
        const output=structuredClone(result);
        if(key!=='find'||input.query)globalThis.ClareonCoordination?.telemetry(key,'Business rules','Completed',started);
        return output;
        }catch(e){globalThis.ClareonCoordination?.telemetry(key,'Business rules','Rejected',started);throw e;}
      }
    });
  }
  globalThis.ClareonServices = Object.freeze({ edition, workspace, contracts, actions: Object.freeze(Object.keys(routes)) });
})();
