(() => {
  'use strict';
  const core = globalThis.RelayImpact;
  const supported = { 'application/pdf': ['pdf',[37,80,68,70,45]], 'image/png': ['png',[137,80,78,71,13,10,26,10]], 'image/jpeg': ['jpg',[255,216,255]] };
  async function mailInputs(file, read) {
    if (file.size > 10000000) throw new Error('Gmail package exceeds 10 MB.');
    const message = JSON.parse(await file.text());
    const parsed = globalThis.ClareonMessages.gmail(message)[0];
    if (!parsed || !/^[\w-]{1,100}$/.test(parsed.reference)) throw new Error('Invalid Gmail source reference or sender.');
    const name = ['Gmail', parsed.reference, parsed.sender, parsed.timestamp].join(' · ');
    const inputs = [];
    const hashes = new Set();
    if (parsed.text.trim()) inputs.push({ name, text: parsed.text, message: parsed });
    let remaining = 6000000;
    function* attachments(part,depth=0){
      if(depth>20)throw Error('Too many nested email parts.');
      if(part.filename)yield part;
      else for(const child of part.parts??[])yield* attachments(child,depth+1);
    }
    for (const part of attachments(message.payload)) {
      if (!part.filename) continue;
      if (!Object.hasOwn(supported, part.mimeType) || inputs.length >= 13) throw new Error('Unexpected attachment type or more than 12 attachments.');
      const [extension, magic] = supported[part.mimeType];
      const data = atob(part.body.data.replace(/-/g, '+').replace(/_/g, '/'));
      const bytes = Uint8Array.from(data, char => char.charCodeAt(0));
      remaining -= bytes.length;
      if (remaining < 0 || magic.some((value, i) => bytes[i] !== value)) throw new Error('Check the attachment type and size.');
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),x=>x.toString(16).padStart(2,'0')).join('');
      if (hashes.has(hash)) continue;
      hashes.add(hash);
      const attachment = new File([bytes], 'attachment.' + extension, { type: part.mimeType });
      const origin = name + ' · ' + String(part.filename).slice(0,100);
      try { inputs.push({ ...await read(attachment), name: origin, message: {...parsed,attachment:String(part.filename).slice(0,180),digest:hash} }); }
      catch { inputs.push({ name: origin, error: 'Attachment could not be read. Check the original message.' }); }
    }
    if (!inputs.length) throw new Error('No plain text or supported attachment. Review the original message.');
    return ClareonMessages.identify(inputs);
  }
  function category(ticket, existing) {
    const candidate = ticket.analysis?.candidates?.[0];
    if (!candidate) return 'Unreadable';
    if (candidate.missing?.length) return 'Missing information';
    const record = candidate.record;
    const previous = existing.get(record.identity ?? record.id);
    if (previous) {
      const delta = globalThis.RelayRevisions.compare(previous, record);
      return delta.changes.length ? 'Changed record' : 'Possible duplicate';
    }
    return ['invoice','payment'].includes(record.type) ? 'Finance review' : 'Needs confirmation';
  }
  function reviewRows(file,ticket,index){
    return (ticket.analysis?.candidates||[]).filter(c=>c.record).map(({record})=>{
      const result=ClareonMaster.inspect(file,record,index);
      return [record.label||record.type,result.summary,...result.related.slice(0,5).map(r=>r.label+' v'+r.revision)].join(' · ');
    });
  }
  function render(file, ui, staged, filter = '', requestedPage = 1, processing = {}, search = '', channel = '') {
    const { esc, badge, button } = ui;
    const auto = file.automation ?? {};
    const tickets = globalThis.ClareonWorkflow.liveTickets(file,(auto.inbox ?? []).filter(item => item.status === 'Open' && !staged.some(doc => doc.automationId === item.id)));
    const runs = auto.runs ?? [];
    const waiting=(processing.waiting||0)+(processing.reading||0)+(processing.manual||0);
    if (!tickets.length && !runs.length && !waiting&&!processing.more) return '';
    const progress=waiting||processing.more?'<p role="status">Waiting for processing · '+waiting+(processing.more?' plus additional batches':'')+' · '+(processing.waiting||0)+' awaiting stable files · '+((processing.reading||0)+(processing.manual||0))+' in progress'+(processing.paused&&(processing.waiting||processing.more)?' · Folder checks suspended':'')+'</p>':'';
    const existing = globalThis.RelayMemory.indexRecords(file);
    const groups = new Map();
    for (const ticket of tickets) {
      const key = ticket.id.split(':')[0];
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(ticket);
    }
    const statusesByTicket = new Map(tickets.map(row=>[row.id,category(row,existing)]));
    const priorities = ['Changed record','Finance review','Missing information','Needs confirmation','Possible duplicate','Unreadable'];
    const priority = group => Math.min(...group.map(row => priorities.indexOf(statusesByTicket.get(row.id))));
    const source=row=>row.input?.origin?.channel||'Automation';
    const channels=[...new Set(tickets.map(source))];
    const words=search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const selected = [...groups.values()].filter(group=>group.some(row=>{
      if(filter&&statusesByTicket.get(row.id)!==filter||channel&&source(row)!==channel)return false;
      if(!words.length)return true;
      const index=[row.name,source(row),row.input?.origin?.subject,row.input?.origin?.sender,...(row.analysis?.candidates||[]).map(c=>c.record?.label)].join(' ').toLowerCase();
      return words.every(word=>index.includes(word));
    }))
      .sort((a,b)=>priority(a)-priority(b));
    const choices = priorities.map(value=>ui.option(value,value + ' (' + tickets.filter(row=>statusesByTicket.get(row.id)===value).length + ')',filter === value));
    const pages=Math.ceil(selected.length/30),page=Math.max(1,Math.min(pages,Number(requestedPage)||1));
    const cards = selected.slice((page-1)*30,page*30).map(group => {
      const title = group[0].input?.origin?.subject || group[0].name;
      const statuses = [...new Set(group.map(row => statusesByTicket.get(row.id)))];
      return `<details class="issue"><summary><span><strong>${esc(title)}</strong><small>${esc(statuses.join(' · '))} · ${group.length} pending</small></span>${badge(group[0].input?.origin?.channel || 'Automation')}</summary>
        <div class="issue-detail">${group.filter(row=>!row.analysis.error).length > 1 ? button('Review source together','inbox-group','data-group="' + esc(group[0].id.split(':')[0]) + '"') : ''}${group.map(row => `<div class="auto-queue-row"><div><strong>${esc(row.analysis?.candidates?.[0]?.record.label || row.name)}</strong>
        ${row.analysis.candidates?.[0]&&globalThis.ClareonMaster?reviewRows(file,row,existing).map(line=>'<p>'+esc(line)+'</p>').join(''):''}
        <p>${esc(row.analysis.error || row.reasons.join(' '))}</p></div>${row.analysis.error ? '<a class="business-link" href="#automation">Review source</a>' : (row.financeGroup ? button('Review invoice and payments','inbox-finance',`data-id="${esc(row.id)}"`) : '') + button('Inspect import','inbox-review',`data-id="${esc(row.id)}"`)}</div>`).join('')}</div></details>`;
    });
    return `<section class="panel business-panel inbox-panel"><div class="panel-heading"><h2>Business inbox</h2><a class="business-link" href="#automation">Manage sources</a></div>
      <div class="business-body">${progress}<p>${tickets.length} awaiting review · ${groups.size} source groups · ${tickets.filter(row=>statusesByTicket.get(row.id)==='Possible duplicate').length} possible duplicates · ${staged.length} in the editor</p>${tickets.length ? '<div class="inbox-tools"><label>Search inbox<input type="search" data-queue-query maxlength="120" placeholder="File, reference or sender" value="'+esc(search)+'"></label><label>Source<select data-queue-channel><option value="">All sources</option>'+channels.map(c=>ui.option(c,c,c===channel)).join('')+'</select></label><label>Show sources with<select data-inbox-filter><option value="">All categories</option>' + choices.join('') + '</select></label></div>' : ''}${cards.join('') || (tickets.length ? '<p>No matching sources.</p>' : '')}
      ${pages>1 ? '<label>Source group page<select data-inbox-page>'+Array.from({length:pages},(_,i)=>ui.option(String(i+1),(i+1)+' of '+pages,page===i+1)).join('')+'</select></label>' : ''}
      <details class="record-revisions"><summary>Recent processing</summary><ul class="plain-list">${runs.slice(0,10).map(run => `<li>${esc(new Date(run.at).toLocaleString())} · ${esc(run.source)} · ${run.saved} saved automatically · ${run.review} for review · ${run.duplicates + run.unchanged} already known · ${run.errors} errors</li>`).join('')}</ul></details></div></section>`;
  }
  function provenance(input) {
    if (!input.message) return null;
    const result = {};
    for (const field of ['channel','partition','revision','sender','timestamp','reference','thread','subject','recipients','position','fingerprint','processing','account','phone','mediaId','attachment','digest','categoryId','history']) {
      if (input.message[field]) result[field] = String(input.message[field]).slice(0,300);
    }
    return result;
  }
  globalThis.ClareonInbox = Object.freeze({ mailInputs, render, provenance, category, reviewRows });
})();
