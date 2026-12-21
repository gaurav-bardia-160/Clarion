(() => {
  'use strict';
  const c=RelayImpact;
  function inspect(file,row){
    const sku=row.fields.sku;
    const matches=file.records.filter(r=>r.type==='spec' && sku && r.fields.sku===sku);
    const spec=matches.length===1 && matches[0];
    if(!spec || !spec.approved)return {reason:'A current approved specification with the exact product code is required.'};
    const keys=c.specs.filter(k=>spec.fields[k]);
    if(!keys.length)return {reason:'Approve measurable specification fields before reviewing the packaging.'};
    const differences=keys.filter(key=>!row.fields[key] || !RelayEngine.compareValue(spec.fields[key],row.fields[key]));
    if(differences.length)return {reason:'Missing or conflicting proof fields for '+spec.label+' v'+spec.revision+' / '+differences.map(k=>c.fieldLabels[k]).join(', ')};
    const proof=(file.packagingReviews || []).findLast(r=>r.id===row.id && r.revision===row.revision && r.spec===spec.id && r.baseline===spec.revision);
    return {spec,proof,keys};
  }
  function approve(file,v){
    const row=file.records.find(r=>r.type==='packaging' && r.id===v.id);
    const author=String(v.author||'').trim(),note=String(v.note||'').trim();
    if(!row || Number(v.revision)!==row.revision || !author || !note || author.length>80 || note.length>300)
      throw Error('Review the current proof and provide a reviewer and evidence.');
    const {spec,proof,reason}=inspect(file,row);
    if(reason || proof || v.spec!==spec.id || Number(v.baseline)!==spec.revision)
      throw Error(reason || 'The approval or specification changed. Review the proof again.');
    const review=ClareonWorkflow.approval(file,{kind:'Packaging'},0,author,'');
    const item={id:v.id,revision:row.revision,spec:spec.id,baseline:spec.revision,author,note,review,at:new Date().toISOString()};
    return {...file,packagingReviews:[...(file.packagingReviews||[]),item]};
  }
  function gaps(file){
    const rows=[];
    for(const row of file.records){
      if(row.type==='spec' && !row.approved)
        rows.push({key:'baseline:'+row.id,route:'record',id:row.id,rank:3,title:row.label,group:'Orders and quality',
          status:'Specification review',detail:'The current specification revision is unapproved. Verify the source before replacing the baseline.'});
      if(row.type!=='packaging')continue;
      const {reason,proof}=inspect(file,row);
      if(!proof)rows.push({key:'proof:'+row.id,id:row.id,rank:3,title:row.label,group:'Orders and quality',route:'record',
        status:'Check packaging approval',detail:reason || 'No approval is recorded for this proof and specification revision. Check for evidence before release.'});
    }
    return rows;
  }
  function panel(file,row,ui){
    const {esc,recordLink}=ui;
    const {spec,proof,reason,keys}=inspect(file,row);
    const history=(file.packagingReviews||[]).filter(r=>r.id===row.id).reverse();
    return '<h3 class="record-subheading">Packaging approval</h3>'+
      (reason?'<p>'+esc(reason)+'</p>':'<p>'+recordLink(spec.id,spec.label+' v'+spec.revision)+' / '+esc(keys.map(k=>c.fieldLabels[k]).join(', '))+'</p>')+
      (proof?'<p>Approved by '+esc(proof.author)+'</p>':reason?'':`<form class="business-form decision-form" data-business-form="approve-proof">
        <input type="hidden" name="id" value="${esc(row.id)}"><input type="hidden" name="revision" value="${row.revision}">
        <input type="hidden" name="spec" value="${esc(spec.id)}"><input type="hidden" name="baseline" value="${spec.revision}">
        <label>Packaging reviewer<input name="author" maxlength="80" required></label>
        <label>Supporting evidence<input name="note" maxlength="300" required></label>
        <button class="button button-dark button-small">Approve packaging</button></form>`)+
      history.map(r=>'<p>'+esc([r.at.slice(0,10),'Proof v'+r.revision,'Spec v'+r.baseline,r.author,r.note].join(' / '))+'</p>').join('');
  }
  globalThis.ClareonQuality=Object.freeze({inspect,approve,gaps,panel});
})();
