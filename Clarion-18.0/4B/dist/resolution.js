(() => {
  'use strict';
  const core=globalThis.RelayImpact;
  const stages=['Investigating','Waiting for evidence','Correction prepared','Awaiting approval','Authorised exception','Verified resolved'];
  const records=(file,ids)=>ids.map(id=>file.records.find(r=>r.id===id)).filter(Boolean);
  const evidence=(file,ids)=>JSON.stringify(records(file,ids).map(row=>[row.id,row.revision]));
  const last=(file,id)=>file.resolutions?.findLast(row=>row.id===id);
  const finding=(file,id)=>core.assess(file.records,file.events,file.decisions,file.reviewHistory).issues.find(row=>row.id===id);
  function current(file,id,issue=finding(file,id)){
    const row=last(file,id);
    if(!row)return issue?{stage:'Detected'}:null;
    if(row.basis!==evidence(file,row.ids) || (issue?.signature || '')!==row.signature ||
      (row.stage==='Authorised exception' && (row.until<RelayActions.today() || file.operatingRules?.revision!==row.policy)))
      return {...row,stage:issue?'Reopened':'Awaiting verification'};
    return row;
  }
  function save(file,v){
    const old=last(file,v.id),issue=finding(file,v.id),stage=v.stage;
    const note=String(v.note||'').trim(),author=String(v.author||'').trim();
    if((old?.sequence || 0)!==Number(v.sequence) || Number(v.version)!==file.version ||
      !note || note.length>500 || !author || author.length>80 || !stages.includes(stage) || (!old && !issue))
      throw Error('Check the current issue, reviewer and corrective evidence.');
    const ids=issue?.ids || old.ids;
    const basis=evidence(file,ids);
    if(stage==='Verified resolved'){
      if(issue || !old || old.stage==='Verified resolved' && old.basis===basis || basis===old.basis ||
        records(file,ids).length!==ids.length || records(file,ids).some(row=>core.missing(row.type,row.fields).length))
        throw Error('Verification needs a changed, complete supporting record and a cleared finding.');
      const failed=records(file,ids).filter(row=>row.type==='invoice').some(row=>RelayFirewall.evaluate(file,row.id).checks.some(c=>c.state==='Contradictory'));
      if(failed)throw Error('The related invoice still has contradictory evidence.');
    } else if(!issue)throw Error('The finding cleared. Review the original records for verification.');
    if(stage==='Authorised exception' && (!file.operatingRules?.manager || author!==file.operatingRules.manager ||
      core.date(v.until)===null || v.until<RelayActions.today()))throw Error('A current expiry date and the named operating manager are required.');
    const entry={id:v.id,stage,ids,basis,signature:issue?.signature||'',sequence:(old?.sequence || 0)+1,
      author,note,kind:issue?.kind || old.kind,supplier:issue?.supplier || old.supplier,title:issue?.title || old.title,
      at:new Date().toISOString(),until:stage==='Authorised exception'?v.until:'',policy:file.operatingRules?.revision};
    return {...file,resolutions:[...(file.resolutions || []),entry]};
  }
  // Only current, approved credits for the same source revision and sale.
  function credits(file,issue) {
    const docs=globalThis.ClareonDocuments;
    if(!docs||!file.documents?.length)return [];
    const current=docs.current(file);
    const bases=new Map(current.filter(d=>d.kind===docs.sale && d.status==='Approved' && !docs.stale(file,d)).map(d=>[d.id,d]));
    return current.filter(d=>{
      const base=bases.get(d.baseId);
      return d.kind==='Credit note' && d.status==='Approved' && base && d.returnReference &&
        d.baseNumber===base.number && d.customer===base.customer && d.currency===base.currency &&
        !docs.stale(file,d) && d.sources.some(s=>issue.ids.includes(s.id) &&
          base.sources.some(r=>r.id===s.id&&r.revision===s.revision));
    });
  }
  function form(file,issue,ui){
    const {esc,button}=ui,id=issue.id,prev=last(file,id);
    return `<details class="record-revisions"><summary>Resolution · ${esc(current(file,id,issue).stage)}</summary>
      ${credits(file,issue).map(doc=>'<p>'+button('Inspect credit '+esc(doc.number),'view-document','data-id="'+esc(doc.id)+'"')+' '+esc('Sale '+doc.baseNumber+' / return '+doc.returnReference)+' · Check whether it covers this discrepancy.</p>').join('')}
      <p>Closing a task or documenting an exception leaves invoice checks active.</p>
      <form class="business-form edit-form" data-business-form="resolution">
      <input type="hidden" name="id" value="${esc(id)}"><input type="hidden" name="sequence" value="${prev?.sequence||0}">
      <input type="hidden" name="version" value="${file.version}"><label>Investigation stage<select name="stage">${stages.slice(0,-1).map(s=>'<option>'+s+'</option>').join('')}</select></label>
      <label>Exception expiry if applicable<input type="date" name="until"></label>
      <label>Evidence or correction reference<input name="note" maxlength="500" required></label>
      <label>Reviewed by<input name="author" maxlength="80" required></label>
      <button class="button button-outline button-small">Record investigation</button></form>
      ${button('Propose preventive guidance','knowledge-new','data-id="'+esc(id)+'" data-source="'+esc(issue.ids[0])+'"')}</details>`;
  }
  function history(file,ui,issues){
    const {esc,recordLink}=ui;
    const rows=new Map((file.resolutions||[]).map(row=>[row.id,row]));
    if(!rows.size)return '';
    return `<details class="panel business-panel message-import"><summary>Investigation history · ${rows.size}</summary><div class="business-body privacy-body">
      ${[...rows.values()].reverse().map(row=>{
        const issue=issues.find(r=>r.id===row.id);
        const status=current(file,row.id,issue || null);
        return `<div><strong>${esc(row.title)} / ${esc(status.stage)}</strong>
        <div class="linked-records">${records(file,row.ids).map(r=>recordLink(r.id,r.label+' v'+r.revision)).join('')}</div>
        ${file.resolutions.filter(r=>r.id===row.id).map(r=>'<p>'+esc([r.at.slice(0,10),r.stage,r.author,r.note,r.until].filter(Boolean).join(' / '))+'</p>').join('')}
        ${!issue && status.stage!=='Verified resolved'?`<form class="business-form edit-form" data-business-form="resolution">
        <input type="hidden" name="id" value="${esc(row.id)}"><input type="hidden" name="sequence" value="${row.sequence}">
        <input type="hidden" name="version" value="${file.version}"><input type="hidden" name="stage" value="Verified resolved">
        <label>Verified correction and proof<input name="note" required maxlength="500"></label>
        <label>Verifier<input name="author" required maxlength="80"></label>
        <button class="button button-outline button-small">Verify resolution</button></form>`:''}</div>`;
      }).join('')}</div></details>`;
  }
  globalThis.ClareonResolution=Object.freeze({current,save,history,form,credits});
})();
