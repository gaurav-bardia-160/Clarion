(() => {
  'use strict';
  const core=globalThis.RelayImpact;
  const kinds=['Procedure','Supplier instruction','Customer requirement','Product mapping','Verified solution','Recorded mistake','Exception','Decision','Preventive policy','Handover'];
  const scopes={supplier:'Supplier',customer:'Customer',sku:'Product code',issue:'Finding type',record:'This record only'};
  const text=v=>String(v||'').trim();
  const norm=v=>text(v).normalize('NFKC').toLowerCase();
  const rows=file=>file.knowledge || [];
  const now=()=>new Date().toISOString();
  const today=()=>globalThis.RelayActions.today();
  const lookup=(file,id)=>file.records.find(r=>r.id===id);
  function propose(file,v){
    const source=lookup(file,v.source);
    const title=text(v.title),body=text(v.body),author=text(v.author),proof=text(v.proof);
    const start=text(v.start),end=text(v.end);
    if(Number(v.count)!==rows(file).length || !source || Number(v.version)!==file.version) throw Error('Refresh the source and latest procedures before proposing a revision.');
    if(!kinds.includes(v.kind) || !Object.hasOwn(scopes,v.scope) || !title || !body || !author || !proof ||
      title.length>100 || body.length>2000 || proof.length>300 || author.length>80 || core.date(start)===null || end && (core.date(end)===null || end<start))
      throw Error('Enter the procedure, evidence, author and a valid effective period.');
    const scope=v.scope;
    const issue=scope==='issue'?core.assess(file.records,file.events,file.decisions,file.reviewHistory).issues.find(i=>i.id===v.issue && i.ids.includes(source.id)):null;
    const value=scope==='record'?source.id:scope==='issue'?issue?.kind:source.fields[scope];
    if(!value)throw Error('The selected scope requires a matching value on the source record.');
    const slot=JSON.stringify([v.kind,scope,norm(value),v.kind==='Product mapping'?'':norm(title)]);
    const previous=rows(file).filter(k=>k.slot===slot);
    if(previous.some(row=>row.status==='Pending'))throw Error('Decide the pending revision first.');
    if(previous.some(row=>row.status==='Approved' && row.start>start))throw Error('A newer effective revision already exists. Check the proposed date.');
    const row={id:crypto.randomUUID(),slot,kind:v.kind,scope,value,title,body,author,proof,start,end,source:source.id,
      sourceRevision:source.revision,revision:previous.length+1,at:now(),status:'Pending'};
    return {...file,knowledge:[...rows(file),row]};
  }
  function review(file,v){
    const entry=rows(file).find(row=>row.id===v.id && row.status==='Pending');
    const reviewer=text(v.reviewer);
    if(!entry || !reviewer || reviewer.length>80 || norm(reviewer)===norm(entry.author) || !['Approved','Rejected'].includes(v.status))
      throw Error('Use a different reviewer for a pending procedure.');
    if(v.status==='Approved' && lookup(file,entry.source)?.revision!==entry.sourceRevision)
      throw Error('Source changed. Reject this draft and review the current record.');
    return {...file,knowledge:rows(file).map(row=>row===entry?{...entry,status:v.status,reviewer,reviewed:now()}:row)};
  }
  function status(file,row,date=today()){
    if(row.status!=='Approved')return row.status;
    if(row.start>date)return 'Scheduled';
    if(rows(file).some(other=>other.slot===row.slot && other.status==='Approved' && other.revision>row.revision && other.start<=date))return 'Superseded';
    if(row.end && row.end<date)return 'Expired';
    if(lookup(file,row.source)?.revision!==row.sourceRevision)return 'Source changed';
    return 'Approved';
  }
  function retrieve(file,ids,kind,date=today()){
    const records=ids.map(id=>lookup(file,id)).filter(Boolean);
    if(!records.length)return [];
    return rows(file).filter(row=>status(file,row,date)==='Approved' && (row.scope==='issue'?kind===row.value:
      records.some(record=>row.scope==='record'?record.id===row.value:record.fields[row.scope]===row.value)));
  }
  // An optional ranker may only reorder approved candidates already selected for this record.
  function retrieval(file,ids,kind){
    const candidates=retrieve(file,ids,kind);
    const keys=candidates.map(row=>row.id);
    const revision=JSON.stringify([file.version,keys]);
    return {candidates:candidates.map(({id,kind,title,body})=>({id,kind,title,body})),accept(current,ranking){
      const rows=retrieve(current,ids,kind);
      if(revision!==JSON.stringify([current.version,rows.map(row=>row.id)]) ||
        !Array.isArray(ranking) || ranking.length>keys.length || new Set(ranking).size!==ranking.length || ranking.some(id=>!keys.includes(id)))
        throw Error('Review updated knowledge before retrieving results.');
      return ranking.map(id=>structuredClone(rows.find(row=>row.id===id)));
    }};
  }
  function related(file,issue,ui){
    const {esc,recordLink}=ui;
    const matches=retrieve(file,issue.ids,issue.kind);
    const cases=(file.resolutions || []).filter(row=>row.stage==='Verified resolved' && row.kind===issue.kind && row.supplier &&
      row.supplier===issue.supplier && row.id!==issue.id && globalThis.ClareonResolution?.current(file,row.id)?.stage==='Verified resolved').slice(-3);
    return matches.map(row=>`<details class="record-revisions"><summary>Approved · ${esc(row.title)} · v${row.revision}</summary>
      <p class="letter-text">${esc(row.body)}</p><p>${recordLink(row.source,lookup(file,row.source)?.label)} · ${esc(row.proof)} · ${esc(row.reviewer)}</p></details>`).join('')+
      cases.map(row=>'<p>Prior verified case / '+esc(row.note)+' / '+esc(row.author)+'</p>').join('');
  }
  function panel(file,ui,state){
    const {option,esc,button,recordLink}=ui;
    const entries=rows(file), prior=entries.find(row=>row.id===state.knowledgeEdit);
    const source=prior?.source || state.knowledgeSource;
    const value=key=>esc(prior?.[key] || '');
    const editor=file.records.length?`<details ${prior || source?'open':''}><summary>${prior?'Revise procedure':'Propose company knowledge'}</summary>
      <form class="business-form edit-form" data-business-form="knowledge">
      <input type="hidden" name="count" value="${entries.length}"><input type="hidden" name="version" value="${file.version}">
      <p class="muted-copy">Use the same title, type and scope to supersede an entry. Product mappings have one current value per source code. An approved entry provides guidance only.</p>
      <div class="record-fields"><label>Knowledge type<select name="kind">${kinds.map(k=>option(k,k,k===prior?.kind)).join('')}</select></label>
      <label>Supporting record<select name="source">${file.records.map(row=>option(row.id,row.label+' / '+(row.fields.sku || row.type),row.id===source)).join('')}</select></label>
      <label>Match by<select name="scope">${Object.entries(scopes).map(([key,title])=>option(key,title,key===(prior?.scope || (state.knowledgeIssue?'issue':'record')))).join('')}</select></label>
      <label>Finding if matching by type<select name="issue"><option value="">Choose linked finding</option>${core.assess(file.records,file.events,file.decisions,file.reviewHistory).issues.map(row=>option(row.id,row.title+' / '+row.ids.map(id=>lookup(file,id)?.label).join(', '),row.id===state.knowledgeIssue)).join('')}</select></label>
      <label>Effective from<input name="start" type="date" required value="${today()}"></label>
      <label>Expires after<input name="end" type="date"></label></div>
      <label>Procedure title<input name="title" required maxlength="100" value="${value('title')}"></label>
      <label>Guidance or approved mapping<textarea name="body" required maxlength="2000">${value('body')}</textarea></label>
      <label>Source evidence<input name="proof" required maxlength="300"></label>
      <label>Author<input name="author" required maxlength="80"></label>
      <button class="button button-dark button-small">Submit for approval</button></form></details>`:'<p>Save a source record before creating procedures.</p>';
    return `<section class="panel business-panel"><div class="panel-heading"><h2>Company knowledge</h2></div><div class="business-body privacy-body">
      ${editor}${entries.slice().reverse().map(row=>`<details class="record-revisions" ${row.id===state.knowledgeFocus || row.status==='Pending'?'open':''}>
      <summary>${esc(row.title)} · v${row.revision} · ${esc(status(file,row))}</summary>
      <p>${esc([row.kind,scopes[row.scope],row.value,row.start,row.end].filter(Boolean).join(' / '))}</p>
      <p class="letter-text">${esc(row.body)}</p><p>${recordLink(row.source,lookup(file,row.source)?.label)} / ${esc([row.proof,row.author,row.reviewer].filter(Boolean).join(' / '))}</p>
      ${row.status==='Pending'?`<form class="business-form edit-form" data-business-form="knowledge-review"><input type="hidden" name="id" value="${esc(row.id)}">
      <label>Procedure reviewer<input name="reviewer" required maxlength="80"></label><div class="page-actions">
      <button class="button button-dark button-small" name="status" value="Approved">Approve procedure</button>
      <button class="button button-outline button-small" name="status" value="Rejected">Reject procedure</button></div></form>`:button('Prepare revision','knowledge-edit','data-id="'+esc(row.id)+'"')}</details>`).join('')}</div></section>`;
  }
  globalThis.ClareonKnowledge=Object.freeze({propose,review,status,retrieve,retrieval,panel,related});
})();
