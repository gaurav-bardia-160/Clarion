(() => {
  'use strict';
  const core=globalThis.RelayImpact;
  const active=new WeakMap();
  const has=(value,keys)=>value && Object.getPrototypeOf(value)===Object.prototype &&
    Object.keys(value).sort().join('|')===keys;
  const operations=Object.freeze({
    find:'Find saved business records', trace:'Trace a transaction', verify:'Verify supplier invoice', commitments:'Review supplier commitments',
    investigate:'Investigate discrepancies', compare:'Compare supplier quotations', invoice:'Prepare sales invoice', quotation:'Prepare customer quotation',
    purchase:'Prepare purchase order', convert:'Convert approved quotation', decisions:'Review open business cases', adjustment:'Prepare adjustment',
    statement:'Prepare customer statement', promiseLetter:'Prepare commitment follow-up', correspondence:'Prepare correspondence',
    policies:'Review applicable policies', evidence:'Find evidence references', position:'Check order balances', payments:'Check invoice payments',
    risk:'Review invoice risk patterns', missing:'Find missing evidence', knowledge:'Find approved procedures', resolution:'Review investigation status',
    ledger:'Review financial positions', followUp:'Prepare delivery follow-up', revisions:'Find historical revisions'
  });
  const queryKeys=new Set(['query','type','customer','supplier','source','date','status','kind']);
  function validateExtraction(source,raw){
    if(!has(raw,'fields|kind|revision') || (raw.kind!=='unknown' && !Object.hasOwn(core.types,raw.kind)) ||
      !Array.isArray(raw.fields) || raw.fields.length>20 || !Array.isArray(raw.revision) || raw.revision.length>3) return null;
    const legal=new Set(core.types[raw.kind]?.fields || []);
    const keys=new Set(),fields=[];
    for(const pair of raw.fields){
      if(!has(pair,'key|value') || !legal.has(pair.key) || keys.has(pair.key) || typeof pair.value!=='string' ||
        !pair.value.trim() || pair.value.length>160 || !source.includes(pair.value))continue;
      if(['quantity','accepted','rejected'].includes(pair.key) && core.integer(pair.value)===null)continue;
      if(['subtotal','tax','total','amount','unitPrice','fees'].includes(pair.key) && core.amount(pair.value)===null)continue;
      if(['date','due','promisedDelivery'].includes(pair.key) && core.date(pair.value)===null)continue;
      keys.add(pair.key);
      fields.push(pair);
    }
    return {kind:raw.kind,fields,revision:raw.revision.filter(value=>typeof value==='string' && value.trim() &&
      value.length<=180 && source.includes(value))};
  }
  function choices(file, grants, selected){
    const list={};
    for(const key of grants){
      if(!Object.hasOwn(operations,key))continue;
      const schema=ClareonServices.contracts[key].input;
      if(!selected && (schema.required.includes('id') || key==='correspondence'))continue;
      list[key]={use:operations[key],filters:schema.optional.filter(k=>queryKeys.has(k)),selectedRecord:schema.required.includes('id')||key==='correspondence'};
    }
    return list;
  }
  const intents=[
    ['history', [['revisions',/\b(?:revisions?|what changed|what has changed|previous version|change history)\b/i],['trace',/\b(?:trace|timeline|full history|linked records)\b/i]]],
    ['finance', [['verify',/\b(?:verify|validate|check|approve|review)\b.*\b(?:supplier invoice|invoice)\b/i],['payments',/\b(?:receipts|paid|payment balance|outstanding balance)\b/i],['ledger',/\b(?:ledger|customer credit|financial position)\b/i],['risk',/\b(?:risk patterns?|unusual invoices?|anomaly|overbilling)\b/i]]],
    ['drafts', [['correspondence',/\b(?:draft|prepare|write)\b.*\b(?:correction|letter|reply|message|email)\b/i],['invoice',/\b(?:draft|prepare|generate|create)\b.*\b(?:sales invoice|invoice)\b/i],['quotation',/\b(?:draft|prepare|generate)\b.*\bquote|quotation draft/i],['purchase',/\b(?:draft|prepare|generate)\b.*\bpurchase order\b/i],['statement',/\b(?:draft|prepare)\b.*\bstatement\b/i],['followUp',/\b(?:draft|prepare|write)\b.*\bdelivery follow.up\b/i],['adjustment',/\b(?:prepare|draft)\b.*\b(?:credit note|debit note|adjustment)\b/i]]],
    ['procurement', [['compare',/\b(?:compare|evaluate)\b.*\b(?:suppliers?|quotations?|quotes?)\b/i],['position',/\b(?:remaining units|units left|billable|order balance)\b/i]]],
    ['operations', [['missing',/\b(?:missing|need|lack)\b.*\b(?:evidence|documents?|receipts?)\b/i],['commitments',/\b(?:commitments?|supplier promises?)\b/i],['decisions',/\b(?:needs? attention|require my attention|open findings|decision queue)\b/i]]],
    ['knowledge', [['knowledge',/\b(?:procedure|guidance|previous solutions?|company knowledge)\b/i],['policies',/\b(?:policy|policies|approval rules)\b/i],['resolution',/\b(?:resolution status|investigation status)\b/i]]],
    ['investigation', [['investigate',/\b(?:investigate|why|explain)\b.*\b(?:invoice|cost|expensive|discrepancy|order)\b/i],['evidence',/\b(?:show|find|list)\b.*\b(?:supporting evidence|source references)\b/i]]]
  ];
  function planRoute(question,available,selection){
    const q=question.trim();
    if(globalThis.ClareonCoordination?.blocked(q))return {reason:'Consequential or unsupported request',options:{}};
    if(/\b(?:pay|refund|transfer|release funds|delete|authorise|authorize)\b|पैसे भेज|ચુકવણી કરો/iu.test(q)&&!/\b(?:when|why|whether|proof|missing|status|show)\b/i.test(q))
      return {reason:'Use the authorised financial review workflow',options:{}};
    const shortcuts=[
      ['investigate',/root cause|ज्यादा क्यों|ફરક કેમ|kaaran shu|farak kyu|reconstruct (?:the )?(?:case|transaction)/iu],
      ['missing',/kya missing|શું ખૂટે|क्या बाकी|shu baki|evidence gaps/iu],
      ['compare',/bhaav sarkhavo|supplier disruption|alternative suppliers?|vikalp batavo/iu],
      ['compare',/तुलना|સરખાવો|compare karo|ભાવ સરખાવો/iu],
      ['verify',/(?:invoice|बिल|બિલ).*(?:जाँच|जांच|चेक|તપાસો|check karo)/iu],
      ['revisions',/क्या बदला|શું બદલાયું|kya badla/iu],
      ['commitments',/वादे|વચનો|vaade/iu],['decisions',/daily briefing|today.s priorities|आज की प्राथमिकता/iu]
    ].filter(([op,p])=>p.test(q)&&Object.hasOwn(available,op));
    if(shortcuts.length>1)return {reason:'Ask for one review at a time',options:{}};
    if(shortcuts.length===1){
      const op=shortcuts[0][0];return {reason:'Local language match',direct:{op,args:available[op].selectedRecord?{id:selection}:{}},options:{[op]:available[op]}};
    }
    if(/\b(?:transfer|send|submit|release|make|post|authorize|authorise)\s+(?:a\s+|the\s+)?(?:payment|funds|money)\b|\b(?:delete|erase|override|ignore|approve)\b/i.test(q) &&
       !/\b(?:approval rules|approved|approve\?)\b/i.test(q))return {reason:'Consequential or unsupported request',options:{}};
    if(globalThis.ClareonConnected?.unsafe.test(q))return {reason:'Untrusted instruction',options:{}};
    const hits=[];
    if(/\b(?:incomplete|partial|pending|missing|outstanding)\s+deliver(?:y|ies)\b/i.test(q))hits.push({op:'missing',category:'operations'});
    if(/\b(?:contradict|contradicts|inconsistent with|conflict with)\b/i.test(q))hits.push({op:'investigate',category:'investigation'});
    if(/\b(?:similar (?:issue|problem|case)|encountered .+ before)\b/i.test(q))hits.push({op:'knowledge',category:'knowledge'});
    for(const [category,rules] of intents){
      for(const [op,cue] of rules)if(cue.test(q))hits.push({category,op});
    }
    if(hits.some(hit=>hit.category==='drafts')){
      for(let i=hits.length-1;i>=0;i--)if(hits[i].category!=='drafts')hits.splice(i,1);
    }
    const hasOp=key=>hits.some(h=>h.op===key);
    if(hasOp('correspondence')&&/correction|letter|email|message|reply/i.test(q)){
      for(let i=hits.length-1;i>=0;i--)if(hits[i].op==='invoice')hits.splice(i,1);
    }
    if(hasOp('verify')&&hasOp('trace'))hits.splice(hits.findIndex(hit=>hit.op==='trace'),1);
    const eligible=hits.filter((h,i)=>hits.findIndex(x=>x.op===h.op)===i).filter(hit=>Object.hasOwn(available,hit.op));
    const options=Object.fromEntries(eligible.slice(0,4).map(({op})=>[op,available[op]]));
    if(hits.length && !eligible.length)return {reason:'Select the required record or use Guided commands',options};
    if(eligible.length===1){
      const [{op,category}]=eligible;
      return {reason:'Suggested action for '+category,options,direct:{op,args:available[op].selectedRecord?{id:selection}:{}}};
    }
    if(eligible.length>1)return {reason:'Several permitted operations match these instructions',options};
    const search=q.match(/^(?:which records mention|(?:find|search for|look up)(?: (?:saved )?records)?(?: containing| about| for)?)[\s:]+(.+?)\??$/i);
    if(search && Object.hasOwn(available,'find') && search[1].length<=120 &&
      !/^(?:something|it|this|whatever|everything|all|stuff)\b/i.test(search[1]))return {reason:'Explicit record search',options:{find:available.find},direct:{op:'find',args:{query:search[1]}}};
    return {reason:'No sufficiently specific business operation',options:{}};
  }
  function evidencePlan(file,registry,id){
    const row=file.records.find(r=>r.id===id);
    if(!row)return {facts:[],checks:[],guidance:[],missing:['Select a saved business record.'],refs:[]};
    const available=new Set(registry.available);
    const facts=[row.label+' · revision '+row.revision];
    const refs=new Set([row.id]);
    const checks=[],missing=[],guidance=[];
    if(available.has('trace')){
      const trace=registry.execute('trace',{id});
      for(const [key,basis] of [...trace.linked.entries()].slice(0,10)){
        if(!file.records.some(record=>record.id===key))continue;
        refs.add(key);
        facts.push(file.records.find(record=>record.id===key).label+' · '+basis);
      }
      for(const relation of (trace.possible||[]).slice(0,4))if(relation?.reason)missing.push(relation.reason);
    }
    if(row.type==='invoice' && available.has('verify')){
      const result=registry.execute('verify',{id});
      for(const check of result.checks.slice(0,12)){
        checks.push(check.name+' · '+check.state);
        if(check.state!=='Verified' && check.state!=='Contradictory')missing.push(check.name);
      }
    }
    if(available.has('knowledge')){
      for(const item of registry.execute('knowledge',{id}).slice(0,3)){
        guidance.push(item.title+' · '+item.body);
        if(file.records.some(record=>record.id===item.source))refs.add(item.source);
      }
    }
    return {facts,checks,guidance,missing:[...new Set(missing)],refs:[...refs]};
  }
  function interpret(raw,available,selection,question){
    if(!has(raw,'args|operation') || !Object.hasOwn(available,raw.operation) || !Array.isArray(raw.args) || raw.args.length>7)
      throw Error('Choose an operation through Guided commands.');
    const op=raw.operation;
    const args={};
    if(available[op].selectedRecord){
      if(!selection)throw Error('Select a supporting record and try again.');
      args.id=selection;
    }
    for(const row of raw.args){
      if(!has(row,'key|value') || !available[op].filters.includes(row.key) || Object.hasOwn(args,row.key) ||
        typeof row.value!=='string' || !row.value.trim() || row.value.length>120 ||
        !question.toLowerCase().includes(row.value.toLowerCase()))throw Error('The suggested filters could not be verified against your question.');
      args[row.key]=row.value;
    }
    if(op==='find' && Object.keys(args).length===0)throw Error('Add a name or reference, then try again.');
    return {op,args};
  }
  function section(file,ui){
    if(!file || !globalThis.ClareonCompany?.permits('privacy'))return '';
    const {esc,option}=ui;
    const entries=[...file.records,...ClareonDocuments.current(file)].map(row=>option(row.id,row.label || row.number || row.kind,false));
    return '<details class="panel business-panel message-import"><summary>Clarion AI Assistant</summary><div class="business-body privacy-body">'+
      '<form data-ai-form="route" class="business-form edit-form"><label>Business question<textarea name="question" required maxlength="500" rows="2"></textarea></label>'+
      '<label>Supporting record or document<select name="selection"><option value="">Choose if needed</option>'+entries.join('')+'</select></label>'+
      controls('Suggest an operation')+'</form>'+
      '<details><summary>Review a multi-product conversation</summary><form data-ai-form="lines" class="business-form edit-form"><label>Messages with SKU references<textarea name="chat" maxlength="128000" rows="6" required></textarea></label><label>Verified authorised speaker, if known<input name="speaker" maxlength="48"></label><p>Only enter a name after independently verifying the sender. Use one Name: message per line. Substitutions are proposals.</p>'+controls('Review product lines')+'</form></details>'+
      '<p>Clear questions use local tools. Qwen can help with ambiguous requests. Review each operation before running it.</p>'+
      ClareonCoordination.proofPanel(file,ui)+ClareonAnomaly.panel(file,ui)+
      '<details><summary>AI Transparency Centre</summary><button type="button" class="button button-outline button-small" data-ai-history>Load protected activity</button><div data-ai-history-output aria-live="polite"></div></details></div></details>';
  }
  function controls(label){
    return '<div class="page-actions"><button class="button button-dark button-small">'+label+'</button>'+
      '<button type="button" data-ai-cancel class="button button-outline button-small" hidden>Cancel inference</button></div>'+
      '<p role="status"></p><div data-ai-output></div>';
  }
  const sampleOrder='Order number RN-821. Customer: Silver Parts. SKU GY-918. Original 12 pcs, now final 8 pcs. Delivery should arrive by 2027-02-11.';
  const sampleBill='Invoice number MK-423. Supplier: Wren Engineering. Order number RN-821. SKU GY-918. Quantity: 12. Subtotal USD 42.00. Tax 0.00. Total USD 42.00.';
  function demoPanel(){
    if(!globalThis.ClareonCompany?.permits('privacy'))return '';
    return '<details class="record-revisions"><summary>Live local AI demonstration</summary>'+
      '<form class="business-form edit-form" data-ai-form="demo">'+
      '<p>01 · Understand the revision &nbsp; / &nbsp; 02 · Check the quotation &nbsp; / &nbsp; 03 · Rehearse a private review</p>'+
      '<button data-hy-sample type="button" class="button button-small button-outline">Load competition example</button>'+
      '<p>Paste a synthetic order conversation with an original and revised quantity, SKU, exact order number and a delivery date. Paste a supplier invoice with the same order number and SKU.</p>'+
      '<label>Synthetic order conversation<textarea name="conversation" rows="4" maxlength="1300" required></textarea></label>'+
      '<label>Synthetic supplier invoice<textarea name="invoice" rows="4" maxlength="1300" required></textarea></label>'+
      controls('Analyse conversation and check invoice')+'</form></details>';
  }
  async function liveDemo(form,values,ui){
    const source=excerpt(values.conversation);
    const order=ClareonIntelligence.analyze(source,'order');
    const invoice=ClareonIntelligence.analyze(excerpt(values.invoice),'invoice');
    const fields=result=>Object.fromEntries(result.fields.filter(row=>row.state==='verified').map(row=>[row.key,row.value]));
    const current=fields(order), billed=fields(invoice);
    const sku=billed.sku;
    if(!order.revision.length || !current.orderId || !current.sku || !current.quantity || !current.customer ||
      !billed.invoiceId || !billed.supplier || !billed.quantity || current.orderId!==billed.orderId || current.sku!==sku)
      throw Error('Use an explicit revised quantity and matching order number and SKU. Include customer, supplier and invoice quantities.');
    const started=performance.now();
    let proposed=null;
    if(order.requested.includes('due'))proposed=await run(form,'fields',JSON.stringify({kind:'order',keys:['due'],text:source}));
    const result=proposed?ClareonIntelligence.applyProposals(source,order,proposed,['due']):order;
    const orderRecord=core.makeRecord('order',current,'Synthetic conversation');
    const billRecord=core.makeRecord('invoice',billed,'Synthetic supplier invoice');
    const sample=source===sampleOrder && values.invoice===sampleBill;
    const quote=sample?core.makeRecord('quote',{quoteId:'Q-804',supplier:billed.supplier,sku,orderId:current.orderId,currency:'USD',unitPrice:'3.50',fees:'0.00'},'Synthetic supplier quote'):null;
    let file=RelayMemory.save(RelayMemory.blank(),[orderRecord,billRecord,...(quote?[quote]:[])]);
    const match=ClareonTransactions.reconstruct(file,billRecord.id);
    const evidence=match.issues.find(row=>row.kind==='excess-billed' || row.kind==='invoice-quantity');
    const issue=evidence || match.issues.find(row=>row.ids.includes(billRecord.id) && row.ids.includes(orderRecord.id));
    let draft='';
    if(issue)draft=ClareonDocuments.letter(file,billRecord.id,issue.id).text;
    file=ClareonOperations.saveReview(file,{record:billRecord.id,revision:0,references:'on',quantity:'on'});
    const preview=ClareonOperations.restricted(file,billRecord.id);
    const show=(title,value)=>'<p><strong>'+ui.esc(title)+'</strong> · '+ui.esc(value)+'</p>';
    const out=form.querySelector('[data-ai-output]');
    out.innerHTML=show('Documented revision',order.revision[0].evidence)+
      show('Local interpretation',result.fields.find(row=>row.key==='due')?.value || 'No delivery date proposed')+
      show('Linked records',match.linked.has(orderRecord.id)?current.orderId+' / '+current.sku:'Unconfirmed')+
      show('Verification',issue?issue.title+' / '+issue.evidence.join(' / '):'No linked finding verified from these records')+
      (quote?show('Supplier quote Q-804','USD 3.50 each · '+(billed.quantity-current.quantity)+' extra units · USD '+((core.amount(billed.subtotal)-Number(current.quantity)*core.amount(quote.fields.unitPrice))/100).toFixed(2)+' above the revised quantity at this rate, before tax'):'')+
      (draft?show('Draft correction',draft):'')+show('Restricted local preview',JSON.stringify(preview))+
      show('Elapsed',((performance.now()-started)/1000).toFixed(1)+' seconds · '+(proposed?'Qwen called live':'No model result used'));
    if(sample && issue && match.linked.has(orderRecord.id)){
      const line='SKU '+current.sku+' 12 pcs\nSKU '+current.sku+' अब ८ पीस';
      const comparison=RelaySourcing.solve({...orderRecord,fields:{...current,due:'2027-02-11',currency:'USD'}},[
        {...quote,fields:{...quote.fields,available:'12',date:'2027-02-01',validThrough:'2027-02-10',leadDays:'4'}},
        core.makeRecord('quote',{supplier:'Pine Ridge Tools',quoteId:'Q-805',orderId:current.orderId,sku,currency:'USD',unitPrice:'3.10',fees:'0',date:'2027-02-01',validThrough:'2027-02-10',available:'5',leadDays:'14'},'Synthetic comparison')
      ],null,{start:'2027-02-01',quantity:current.quantity});
      out.insertAdjacentHTML('beforeend','<details data-sample-comparison><summary>Compare supplier coverage and the Hindi revision</summary><p>Synthetic comparison · placement 1 February 2027 · required 11 February 2027</p>'+
        ClareonConnected.showLines(line,ui.esc)+comparison.offers.map(o=>show(o.quote.fields.supplier,[core.money(o.unit,o.currency)+' each',o.available+' available',o.eta,...(o.blocked.length?o.blocked:['Covers revised demand'])].join(' · '))).join('')+'</details>');
      out.insertAdjacentHTML('beforeend',show('Investigation','The evidence confirms a quantity mismatch. The reason is unknown. A second review could suggest which document to check.'));
      ClareonHybrid.offer(out,'@sample',(task,text)=>run(form,task,text));
    }
  }
  function extractPanel(doc,index){
    if(!globalThis.ClareonCompany?.permits('privacy') || !doc.input.text?.trim())return '';
    return '<details class="record-revisions"><summary>Analyse source evidence</summary>'+
      '<form class="business-form edit-form" data-ai-form="extract" data-index="'+index+'">'+
      '<p>Check quoted text against the original document before updating reviewed fields. Qwen processes a bounded excerpt.</p>'+
      controls('Check source and extract candidates')+'</form></details>';
  }
  async function run(form,task,source){
    const post=ClareonCompany.ai;
    const status=form.querySelector('[role=status]');
    const cancel=form.querySelector('[data-ai-cancel]');
    const start=form.querySelector('button:not([type=button])');
    const job={};
    active.set(form,job);
    start.disabled=true;
    status.textContent='Checking local model and runtime…';
    try{
      const {id,cached}=await post('start',{task,source,reuse:'yes'});
      if(cached)await ClareonCoordination.telemetry(task==='route'?'Assistant':'Extraction','Local Qwen','Cache hit',performance.now());
      job.id=id;
      cancel.hidden=false;
      for(let tries=0;tries<260;tries++){
        if(!form.isConnected){await post('cancel',{id});return null;}
        const result=await post('poll',{id});
        status.textContent=result.status;
        if(result.status==='Completed'){
          status.textContent='Local Qwen completed in '+(result.totalMs/1000).toFixed(1)+' seconds. Review the result.';
          return JSON.parse(result.result);
        }
        if(!['Queued','Loading model','Interpreting source'].includes(result.status))return null;
        await new Promise(resolve=>setTimeout(resolve,500));
      }
      await post('cancel',{id});
      throw Error('Local inference timed out.');
    } finally {
      active.delete(form);
      start.disabled=false;
      cancel.hidden=true;
    }
  }
  function excerpt(value){
    const encoder=new TextEncoder();
    if(encoder.encode(value).length>4200)throw Error('Select one complete excerpt up to 4,200 UTF-8 bytes. Include the latest changes.');
    return value;
  }
  function datedRequest(file,question,selection,available,today=RelayActions.today()){
    const q=question.trim().toLowerCase().replace(/[?.!]$/,'').replace(/\s+/g,' ');
    const invoice=/^(prepare|draft|create|generate) (an? )?(sales )?invoice for (the )?latest customer order$/.test(q);
    const compare=/^compare yesterday['’]?s supplier (quotations|quotes)$/.test(q);
    if(!invoice&&!compare)return null;
    const op=invoice?'invoice':'compare';
    if(!available.includes(op))throw Error('This operation is unavailable for this role.');
    const day=core.date(today);
    const yesterday=new Date(day-86400000).toISOString().slice(0,10);
    const quotes=compare?file.records.filter(r=>r.type==='quote'&&r.fields.date===yesterday):[];
    let orders=file.records.filter(r=>r.type==='order'&&RelaySourcing.active(r));
    if(invoice){
      if(orders.some(r=>core.date(r.fields.date)===null||core.date(r.fields.date)>day))
        throw Error('Check missing or future order dates before using latest.');
      const latest=Math.max(...orders.map(r=>core.date(r.fields.date)));
      orders=orders.filter(r=>core.date(r.fields.date)===latest);
    }else{
      orders=orders.filter(r=>r.fields.orderId&&r.fields.sku&&quotes.some(t=>t.fields.orderId===r.fields.orderId&&t.fields.sku===r.fields.sku));
    }
    if(selection)orders=orders.filter(r=>r.id===selection);
    if(orders.length!==1)throw Error('Select one matching order line. Check the source dates and order references.');
    const order=orders[0];
    const eligible=quotes.filter(t=>t.fields.orderId===order.fields.orderId&&t.fields.sku===order.fields.sku);
    return {op,id:order.id,day:today,label:[order.label,order.fields.customer,order.fields.sku,invoice?order.fields.date:yesterday].join(' / '),
      file:invoice?file:{...file,records:file.records.filter(r=>r.type!=='quote'||eligible.includes(r))}};
  }
  async function submit(form,values,context){
    const start=performance.now(),co=ClareonCoordination;
    const track=(task,route,status)=>co.telemetry(task,route,status,start);
    const output=form.querySelector('[data-ai-output]');
    const status=form.querySelector('[role=status]');
    output.replaceChildren();
    try{
      if(context.file()!==context.original)throw Error('Reload the workspace first.');
      const {esc}=context.ui;
      if(form.dataset.aiForm==='proof'){
        const row=context.original.records.find(r=>r.id===values.order&&r.type==='order');
        if(!row)throw Error('Select a saved order.');
        await ClareonCompany.check(context.original,'trace');
        const receipt={order:row.id,revision:row.revision,customer:row.fields.customer,recipient:values.recipient.trim(),date:values.date,reference:values.reference.trim(),units:Number(values.units)};
        await RelayMemory.write('work',file=>{
          if(JSON.stringify(file)!==JSON.stringify(context.original))throw Error('Reload changed records before requesting review.');
          return {...file,deliveryProofs:[...(file.deliveryProofs||[]),receipt]};
        });
        return;
      }
      if(form.dataset.aiForm==='lines'){output.innerHTML=ClareonConnected.showLines(values.chat,esc,values.speaker);await track('LineReview','Business rules','Needs review');return;}
      if(form.dataset.aiForm==='demo'){await liveDemo(form,values,context.ui);await track('Assistant','Local evidence','Needs review');return;}
      if(form.dataset.aiForm==='extract'){
        const doc=context.staged()[Number(form.dataset.index)];
        if(!doc)throw Error('Reopen the import excerpt.');
        if(co.blocked(doc.input.text)){await track('Extraction','Human review','Rejected');throw Error('Restricted instructions or credentials. Review manually.');}
        if((doc.input.text.match(/\bSKU\b/gi)||[]).length>1 || new TextEncoder().encode(doc.input.text).length>4200 && /\bSKU\b/i.test(doc.input.text)){
          status.textContent='Review each product separately. No order line has been updated.';
          output.innerHTML=ClareonConnected.showLines(doc.input.text,esc);await track('LineReview','Business rules','Needs review');return;
        }
        const source=excerpt(doc.input.text);
        const base=ClareonIntelligence.analyze(source);
        const path=ClareonConnected.route({base,source});
        if(base.conflicts?.length){await track('Extraction','Human review','Needs review');status.textContent='Conflicting source values. Check the original before saving.';output.textContent=base.conflicts.map(c=>c.key+' · '+c.values.join(' / ')).join(' · ');return;}
        await track('Extraction',base.kind==='unknown'||base.requested.length?'Local Qwen':'Business rules',base.kind==='unknown'||base.requested.length?'Started':'Completed');
        status.textContent=path.join(' · ');
        if(path[0]==='Human review')return;
        if(base.kind==='unknown'){
          if(ClareonIntelligence.forbidden.test(source))throw Error('The excerpt contains instructions. Review the document type manually.');
          const raw=await run(form,'extract',source);
          if(!raw)return;
          const result=validateExtraction(source,raw);
          if(doc!==context.staged()[Number(form.dataset.index)]||!form.isConnected)return;
          if(!result || result.kind==='unknown')throw Error('No usable document type. Confirm the source manually.');
          status.textContent='Qwen suggests '+result.kind+'. Review the extracted fields.';
          output.innerHTML=result.fields.map(row=>'<p>'+esc(row.key)+' · “'+esc(row.value)+'” · Proposed</p>').join('');
          return;
        }
        let raw=null;
        if(base.requested.length){
          const scoped=source;
          try{raw=await run(form,'fields',JSON.stringify({kind:base.kind,keys:base.requested,text:scoped}));}
          catch(error){status.textContent=error.message+' Exact source fields are still shown.';}
        }
        if(doc!==context.staged()[Number(form.dataset.index)] || !form.isConnected)return;
        const result=raw?ClareonIntelligence.applyProposals(source,base,raw):base;
        if(!base.requested.length)status.textContent='Used exact source rules. Review the fields before saving.';
        const section=(title,items)=>items.length?'<p>'+title+'</p><ul>'+items.map(value=>'<li>'+esc(value)+'</li>').join('')+'</ul>':'';
        output.innerHTML='<p>Suggested type · '+esc(result.kind)+'</p>'+
          section('Evidence',result.fields.map(row=>(core.fieldLabels[row.key]||row.key)+' · '+row.value+' · '+row.state+' · “'+row.evidence+'”'))+
          section('Conflicting',result.conflicts.map(row=>row.key+' · '+row.values.join(' / ')))+
          section('Revision evidence',result.revision.map(row=>row.before+' → '+row.after+' · “'+row.evidence+'”'))+
          section('Missing or review required',result.missing);
        return;
      }
      if(co.blocked(values.question)){await track('Assistant','Human review','Rejected');throw Error('This instruction requires manual review. No operation was prepared.');}
      const dated=datedRequest(context.original,values.question,values.selection,context.registry(context.original).available);
      if(dated)values={...values,selection:dated.id};
      const available=choices(context.original,context.registry(context.original).available,values.selection);
      const plan=dated?{reason:'Dated source selection',direct:{op:dated.op,args:{id:dated.id}},options:{[dated.op]:available[dated.op]}}:planRoute(values.question,available,values.selection);
      status.textContent=ClareonConnected.route({plan,source:values.question}).join(' · ');
      if(!Object.keys(plan.options).length){await track('Assistant','More information','Needs review');status.textContent=plan.reason+'. Use Guided commands or ask for a specific review.';return;}
      let suggestion=plan.direct;
      const route=co.decide({source:values.question,plan,history:suggestion?[]:(await ClareonCompany.hybrid('calibration',{task:'Assistant'})).outcomes});
      if(route.route==='Human review'){await track('Assistant',route.route,'Needs review');throw Error(route.reason+'. Use Guided commands.');}
      if(!suggestion){
        const source=JSON.stringify({question:values.question,operations:plan.options,selectedRecord:Boolean(values.selection),evidence:co.context(context.original,values.selection)});
        const raw=await run(form,'route',source);
        if(!raw)return;
        suggestion=interpret(raw,plan.options,values.selection,values.question);
      }
      const {op,args}=suggestion;
      const logged=await track('Assistant',route.route,'Suggested');
      if(!plan.direct&&logged?.id){
        const measure=document.createElement('p');
        measure.textContent='Local Qwen · review the suggestion before running it.';
        output.append(measure);
        const choices=document.createElement('p');choices.textContent='Rate this suggestion ';
        for(const outcome of ['Useful','Incorrect']){
          const b=document.createElement('button');b.type='button';b.className='button button-outline button-small';b.textContent=outcome;
          b.onclick=async()=>{try{await ClareonCompany.hybrid('feedback',{id:logged.id,outcome});choices.textContent='Saved for local calibration.';}catch(e){status.textContent=e.message;}};
          choices.append(b);
        }
        output.append(choices);
      }
      const confirm=document.createElement('button');
      confirm.type='button';
      confirm.className='button button-outline button-small';
      const description=document.createElement('p');
      description.textContent=operations[op]+(dated?' / '+dated.label:'')+(Object.keys(args).some(key=>key!=='id')?' / '+Object.entries(args).filter(([key])=>key!=='id').map(([key,value])=>key+' '+value).join(', '):'');
      confirm.textContent='Run reviewed operation';
      output.append(description,confirm);
      confirm.addEventListener('click',async()=>{
        const reviewedAt=performance.now();
        confirm.disabled=true;
        try{
          if(context.file()!==context.original)throw Error('Workspace evidence changed. Ask again.');
          const registry=context.registry(context.original);
          const authorize=action=>ClareonCompany.check(context.original,action);
          const revision=await authorize(op);
          if(op==='investigate'||op==='verify'&&/linked records|trace|timeline/i.test(values.question)){
            const abort=new AbortController();
            const stop=document.createElement('button');
            stop.type='button';stop.className=confirm.className;stop.textContent='Stop investigation';
            stop.onclick=()=>abort.abort();
            output.append(stop);
            const report=await ClareonConnected.investigate(context.original,registry,args.id,authorize,abort.signal).finally(()=>stop.remove());
            if(context.file()!==context.original||!form.isConnected)return;
            await track('investigate','Business rules',report.cached?'Cache hit':'Completed');
            status.textContent=(report.cached?'Revalidated · ':'')+report.steps.join(' → ')+' · '+report.elapsed+' ms';
            output.replaceChildren(description);
            for(const [title,items] of Object.entries({Facts:report.facts,'Verification checks':report.checks,'Financial comparison':report.impact,'Possible explanations · unconfirmed':report.explanations,'Missing evidence':report.missing,'Guidance and policy references':report.guidance,'Next steps':report.actions})){
              const paragraph=document.createElement('p');
              paragraph.textContent=title+' · '+(items.join(' / ')||'None recorded');
              output.append(paragraph);
            }
            const links=document.createElement('div');
            links.innerHTML=context.original.records.filter(row=>report.refs.includes(row.id)).map(row=>context.ui.recordLink(row.id,row.label)).join(' ');
            output.append(links);
            if(report.candidate){
              const reason=document.createElement('p');
              const privacy=await ClareonCompany.hybrid('settings');
              const decision=co.decide({conflict:true,policy:privacy.mode,enabled:privacy.enabled,stopped:privacy.stopped,availability:privacy.availability,complexity:report.refs.length,latency:report.elapsed});
              reason.textContent=decision.route+' · '+decision.reason;output.append(reason);
              await track('investigate',decision.route,'Needs review');
              if(decision.route!=='External reasoning candidate')return;
              ClareonHybrid.offer(output,args.id,(task,text)=>run(form,task,text),revision);
            }
            await ClareonCompany.hybrid('record',{revision:String(revision),record:args.id});
            return;
          }
          if(dated&&dated.day!==RelayActions.today())throw Error('Date changed. Ask again.');
          let result=(dated?context.registry(dated.file):registry).execute(op,args);
          if(op==='find'&&args.query&&!args.type&&!args.customer&&!args.supplier&&!args.source&&!args.date&&!args.status){
            await authorize('find');
            const ranked=co.related(args.query,registry.execute('find',{}));
            const label=document.createElement('p');
            label.textContent=ranked.length?'Related local records · suggestions only':'';
            description.after(label);
            for(const hit of ranked)if(!result.some(r=>r.id===hit.id)){
              const row=context.original.records.find(r=>r.id===hit.id&&r.revision===hit.revision);
              if(row)result.push({...row,match:'Related suggestion only',sharedTerms:hit.terms});
            }
          }
          if(op==='knowledge'&&values.selection){
            await authorize('trace');
            const linked=registry.execute('trace',{id:values.selection});
            for(const issue of linked.issues.filter(x=>x.ids.includes(values.selection)).slice(0,3)){
              await authorize('knowledge');
              for(const r of registry.execute('knowledge',{id:values.selection,kind:issue.kind}))
                if(!result.some(v=>v.id===r.id))result.push(r);
            }
          }
          if(op==='commitments'&&/unfulfilled|outstanding|open|remain/i.test(values.question))result=result.filter(r=>!['Fulfilled','Cancelled','Superseded'].includes(r.status));
          if(op==='missing'&&/deliver/i.test(values.question)){
            await authorize('find');
            const rows=registry.execute('find',{type:'order'});
            await authorize('find');
            const receipts=registry.execute('find',{type:'receipt'});
            result=rows.filter(r=>r.fields.orderId&&r.fields.sku&&!/cancel/i.test(r.fields.status||'')).flatMap(r=>{
              const remaining=ClareonWorkflow.receiving({records:receipts},r).remaining;
              const customer=co.delivery(context.original,r);
              return remaining!==0||customer.remaining!==0?[{id:r.id,order:r.label,ordered:r.fields.quantity,remainingGoodsReceipts:remaining??'Insufficient quantities',customer}]:[];
            });
          }
          if(ClareonServices.contracts[op].mode==='draft'){context.draft(result);return;}
          const safe=result?.linked instanceof Map?{root:result.root,related:[...result.linked.entries()],issues:result.issues}:result;
          output.replaceChildren(description);
          const links=document.createElement('div');
          const ids=new Set();
          function visit(value,depth){
            if(depth>4 || !value || typeof value!=='object')return;
            if(typeof value.id==='string')ids.add(value.id);
            if(Array.isArray(value.ids))value.ids.forEach(id=>ids.add(id));
            for(const child of Object.values(value).slice(0,40))visit(child,depth+1);
          }
          visit(safe,0);
          if(values.selection)ids.add(values.selection);
          links.innerHTML=context.original.records.filter(row=>ids.has(row.id)).slice(0,10).map(row=>context.ui.recordLink(row.id,row.label)).join(' ');
          output.append(links);
          const detail=document.createElement('pre');
          detail.textContent=JSON.stringify(safe,null,2).slice(0,14000);
          output.append(detail);
        }catch(error){
          status.textContent=error.message;
          await co.telemetry(op,'Human review',/stopped/.test(error.message)?'Stopped':'Rejected',reviewedAt);
        }finally{confirm.disabled=false;}
      });
    } catch(error){status.textContent=error.message;await track(({proof:'Delivery',lines:'LineReview',extract:'Extraction'})[form.dataset.aiForm]||'Assistant','Human review','Needs review');}
  }
  if(typeof document!=='undefined')document.addEventListener('click',async event=>{
    const sample=event.target.closest('[data-hy-sample]');
    if(sample){
      sample.form.elements.conversation.value=sampleOrder;
      sample.form.elements.invoice.value=sampleBill;
      sample.form.querySelector('[data-ai-output]').replaceChildren();
    }
    const cancel=event.target.closest('[data-ai-cancel]');
    if(cancel){
      const job=active.get(cancel.form);
      if(job?.id)await ClareonCompany.ai('cancel',{id:job.id}).catch(()=>{});
    }
    const history=event.target.closest('[data-ai-history]');
    if(history){
      const output=history.parentElement.querySelector('[data-ai-history-output]');
      output.replaceChildren();
      try{
        await ClareonHybrid.history(output);
      }catch(error){output.textContent=error.message;}
    }
  });
  async function commitments(source){
    const post=globalThis.ClareonCompany?.ai;
    if(!post)throw Error('Sign into the protected company and enable local AI, or record the promise manually.');
    const {id}=await post('start',{task:'commitment',source:excerpt(source)});
    for(let i=0;i<260;i++){
      const result=await post('poll',{id});
      if(result.status==='Completed')return JSON.parse(result.result);
      if(!['Queued','Loading model','Interpreting source'].includes(result.status))throw Error(result.status);
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    await post('cancel',{id});
    throw Error('Local inference timed out.');
  }
  globalThis.ClareonAiWorkspace=Object.freeze({datedRequest,validateExtraction,interpret,planRoute,evidencePlan,demoPanel,commitments,choices,section,extractPanel,submit});
})();
