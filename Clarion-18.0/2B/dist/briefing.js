(() => {
  'use strict';
  const core = globalThis.RelayImpact;
  function briefing(file, today, person = '') {
    const midnight = core.date(today);
    const onDay = time => {
      const date = new Date(time);
      return Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()) === midnight;
    };
    const open = globalThis.RelayActions.build(file, { date: today });
    const tasks = open.filter(row => (!row.done || !row.cleared) && (!person || core.normalize(row.task?.assignee) === core.normalize(person)));
    const assigned = new Set(tasks.flatMap(row => [...row.issue.ids,...row.orderIds]));
    const visible = id => !person || assigned.has(id);
    const orders = file.events.filter(event => event.record?.type === 'order' && visible(event.id) && onDay(event.at));
    const upcoming = file.records.filter(row => row.type === 'order' && visible(row.id) && globalThis.RelaySourcing.active(row) &&
      core.date(row.fields.due) !== null && core.date(row.fields.due) <= midnight + 3 * 86400000);
    const pending = globalThis.ClareonDocuments.current(file).filter(item => item.status === 'Draft' && item.sources.some(source => visible(source.id)));
    const commitments = globalThis.RelayCommitments.build(file).filter(item => !['Fulfilled','Cancelled','Superseded'].includes(item.status) &&
      (!person || file.records.some(row => assigned.has(row.id) && row.fields.orderId && core.ref(row.fields.orderId) === core.ref(item.orderId))));
    const graph=core.assess(file.records,file.events,file.decisions,file.reviewHistory);
    const invoices=file.records.filter(row=>row.type==='invoice' && visible(row.id) && !RelayFirewall.evaluate(file,row.id,graph).approval);
    const resolved=(file.resolutions||[]).filter(row=>row.stage==='Verified resolved'&&onDay(row.at)&&row.ids.some(visible)
      && ClareonResolution.current(file,row.id)?.stage==='Verified resolved' && file.resolutions.findLast(r=>r.id===row.id)===row);
    const activity=offset=>file.events.filter(e=>{
      const d=new Date(e.at);
      return e.record && visible(e.id) && Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())===midnight+offset*86400000;
    });
    const changes=activity(0),previous=activity(-1);
    const overdue=commitments.filter(x=>core.date(x.due)===midnight-86400000);
    const cash=changes.filter(e=>e.record.type==='payment');
    return { orders, upcoming, pending, commitments, tasks,invoices,resolved,changes,previous,overdue,cash };
  }
  // A narrator can choose phrasing and order, but all references and values come from the computed report.
  function narrative(data,provider=rows=>rows.map(({key})=>({key,style:0}))){
    const labels={invoices:['Invoices awaiting review','Check these invoices'],resolved:['Corrections verified today','Newly resolved findings'],overdue:['Newly overdue commitments','Review missed commitment dates'],cash:['Payment record changes','Changes to payment evidence']};
    const facts=Object.keys(labels).map(key=>Object.freeze({key,count:data[key].length,refs:Object.freeze(data[key].map(row=>row.id))}));
    const selection=provider(Object.freeze(facts));
    if(!Array.isArray(selection)||selection.length!==facts.length||new Set(selection.map(s=>s.key)).size!==facts.length||
      selection.some(r=>!Object.hasOwn(labels,r.key)||![0,1].includes(r.style)))throw Error('Unsupported briefing selection.');
    return selection.map(r=>({key:r.key,label:labels[r.key][r.style],rows:data[r.key]}));
  }
  function render(file, ui, state, date) {
    if (!file?.records.length) return '';
    const { esc, recordLink, button } = ui;
    const person = state.briefMine ? state.workPerson : '';
    const started=performance.now();
    const data = briefing(file,date,person);
    const section = (name, entries) => entries.length ? `<h3>${name} (${entries.length})</h3><ul class="plain-list">${entries.slice(0,8).map(line=>`<li>${line}</li>`).join('')}</ul>` : '';
    const mode=state.briefMode||'All';
    const choose=label=>button((mode===label?'Selected · ':'')+label,'brief-mode','data-mode="'+label+'"');
    const activity=rows=>rows.map(e=>recordLink(e.id,e.record.label)+' · '+esc(e.type+' / v'+e.record.revision));
    const news=narrative(data).filter(r=>mode==='All'||(mode==='Finance')===['invoices','cash'].includes(r.key)).map(({key,label,rows})=>
      section(label,rows.map(r=>key==='cash'?recordLink(r.id,r.record.label)+' · '+esc([r.record.fields.amount,r.record.fields.currency,r.record.fields.status].filter(Boolean).join(' ')):
      key==='overdue'?button(esc(r.summary),'open-commitment','data-commitment-id="'+esc(r.id)+'"')+' · '+esc(r.due):
      key==='resolved'?esc(r.title)+' '+r.ids.map(id=>recordLink(id,'Evidence')).join(' '):recordLink(r.id,r.label)))).join('');
    const comparison='<details><summary>Record activity · '+data.changes.length+' today / '+data.previous.length+' yesterday</summary>'+section('Today',activity(data.changes))+section('Yesterday',activity(data.previous))+'</details>';
    const gaps=globalThis.ClareonCoordination&&file.deliveryProofs?.length&&mode!=='Finance'?file.records.filter(r=>r.type==='order'&&r.fields.customer&&(!person||data.tasks.some(t=>t.orderIds.includes(r.id)))&&RelaySourcing.active(r))
      .map(r=>({r,check:ClareonCoordination.delivery(file,r)})).filter(x=>x.check.remaining>0):[];
    const body = comparison+news+section('Customer acceptance still unverified',gaps.map(({r,check})=>recordLink(r.id,r.label)+' · '+esc(check.remaining+' units · v'+r.revision)))+(mode==='Finance'?'':section('Orders entered or revised today', data.orders.map(event => `${recordLink(event.id,event.record.label)} · ${esc(event.type)} · ${esc(event.record.fields.sku)}`)) +
      section('Open order dates through the next three days', data.upcoming.map(row => `${recordLink(row.id,row.label)} · ${esc(row.fields.due)} · ${esc(row.fields.customer)}`)) +
      section('Drafts awaiting review', data.pending.map(item => button(esc(item.number),'view-document',`data-id="${esc(item.id)}"`) + ' · ' + esc(item.kind))) +
      section('Outstanding commitments', data.commitments.map(item=>button(esc(item.summary),'open-commitment',`data-commitment-id="${esc(item.id)}"`) + ' · ' + esc(item.status))) +
      section('Follow-ups', data.tasks.filter(row=>!row.cleared).map(row => button(esc(row.issue.title),'open-action',`data-issue-id="${esc(row.id)}"`) +
        ' · ' + esc([row.task?.assignee,row.overdue ? 'Overdue' : row.task?.due, row.issue.exposure && core.money(row.issue.exposure.cents,row.issue.exposure.currency)].filter(Boolean).join(' · ')))) +
      section('Evidence cleared for tracked actions',data.tasks.filter(row=>row.cleared).map(row=>button(esc(row.issue.title),'open-action',`data-issue-id="${esc(row.id)}"`))));
    return `<details data-briefing-ms="${Math.max(0,Math.round(performance.now()-started))}" class="record-revisions" ${state.openBriefing ? 'open' : ''}><summary>Daily briefing · ${esc(date)}</summary><div class="privacy-body">
      ${['All','Finance','Operations'].map(choose).join(' ')}
      ${state.workPerson ? button(person ? 'Show all work' : 'Assigned to ' + esc(state.workPerson),'brief-scope') : ''}
      <p class="muted-copy">Up to eight entries per group. Exposure estimates may overlap. Order dates alone do not establish a missed delivery.</p>
      ${body || 'No matching activity.'}</div></details>`;
  }
  globalThis.ClareonBriefing = Object.freeze({ briefing, render, narrative });
})();
