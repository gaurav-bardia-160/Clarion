(() => {
  'use strict';
  const encoder = new TextEncoder();
  const magic = encoder.encode('ClareonBackup01');
  const limit = 64 * 1024 * 1024;
  async function derive(passphrase, salt) {
    if (passphrase.length < 12) throw new Error('Use at least 12 characters for the backup passphrase.');
    const base = await crypto.subtle.importKey('raw',encoder.encode(passphrase),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({ name:'PBKDF2', salt, iterations:600000, hash:'SHA-256' },base,
      { name:'AES-GCM',length:256 },false,['encrypt','decrypt']);
  }
  function retained(file){
    if(file.riskReviews?.length)file={...file,riskReviews:file.riskReviews.filter(r=>Date.parse(r.expires)>Date.now())};
    if(!file.sourceEvidence?.length)return file;
    const now=new Date();
    const day=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
    return {...file,sourceEvidence:file.sourceEvidence.filter(r=>typeof r.expires==='string' && /^\d{4}-\d{2}-\d{2}$/.test(r.expires) && r.expires>=day)};
  }
  async function encrypt(file, passphrase) {
    if(file.openingPositions?.length)throw Error('Use an encrypted company backup to include verified opening balances.');
    file=retained(validate(file));
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await derive(passphrase,salt);
    const bytes = encoder.encode(JSON.stringify({ created:new Date().toISOString(),file }));
    if (bytes.length + 64 > limit) throw new Error('This workspace exceeds the 64 MB backup limit.');
    const encrypted = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:magic},key,bytes);
    return new Blob([magic,salt,iv,encrypted], { type:'application/octet-stream' });
  }
  function validate(file) {
    if (file?.schema !== 6 || !Number.isSafeInteger(file.version) || !Array.isArray(file.records) || file.records.length > 3000 ||
        !Array.isArray(file.events) || !Array.isArray(file.reviewHistory) || !file.decisions || typeof file.decisions !== 'object') throw new Error('Unsupported workspace format.');
    if(file.version<0 || Array.isArray(file.decisions))throw Error('Invalid workspace version or decisions.');
    for(const key of ['documents','purchaseExports','riskReviews','financialReviews','watchStatement','openingPositions','resolutions','replyChecks','sourceEvidence','cashJournal','operatingHistory','invoicePolicyHistory','events','reviewHistory']){
      if(file[key]!==undefined && (!Array.isArray(file[key]) || file[key].some(row=>!row||typeof row!=='object'||Array.isArray(row))))
        throw Error('Invalid backup history: '+key);
    }
    if(file.automation && (typeof file.automation!=='object'||Array.isArray(file.automation)))throw Error('Invalid automation settings.');
    function checkRows(rows){
      if(rows!==undefined&&(!Array.isArray(rows)||rows.some(row=>!row||typeof row!=='object'||Array.isArray(row))))throw Error('Invalid nested history.');
    }
    for(const item of [...file.documents||[],...file.cashJournal||[]]){
      checkRows(item.lines);checkRows(item.sources);checkRows(item.totals?.lines);
      if(item.totals!==undefined&&item.totals!==null&&(typeof item.totals!=='object'||Array.isArray(item.totals)))throw Error('Invalid document totals.');
    }
    for(const key of ['inbox','runs','planReviews'])checkRows(file.automation?.[key]);
    for(const ticket of file.automation?.inbox||[]){
      if(typeof ticket.id!=='string'||!ticket.id||!ticket.analysis||!ticket.input)throw Error('Invalid intake ticket.');
      checkRows(ticket.analysis.candidates);
    }
    if(file.businessSelection){
      const s=file.businessSelection;
      if(![s.account,s.phone,s.sender].every(x=>typeof x==='string'&&/^[a-zA-Z0-9_+-]{1,100}$/.test(x))||!['','image','pdf','all'].includes(s.media))
        throw Error('Invalid Business selection.');
    }
    const ids = new Set();
    const core = globalThis.RelayImpact;
    for (const row of file.records) {
      if (typeof row?.id!=='string' || !row.id.trim() || row.revision<1 || Array.isArray(row.fields) || typeof row.fields!=='object' || ids.has(row.id) || !Object.hasOwn(core.types,row.type) || !Number.isInteger(row.revision) ||
          !row.fields || Object.values(row.fields).some(value => typeof value !== 'string')) throw new Error('Invalid or duplicate record in backup.');
      ids.add(row.id);
    }
    if(file.watchStatement?.length){
      if(file.watchStatement.some(s=>!s||['reference','currency','signed'].some(k=>typeof s[k]!=='string'||/[,\r\n\t]/.test(s[k]))))throw Error('Malformed statement.');
      ClarionFinance.parseStatement(file.watchStatement.map(s=>[s.reference,s.currency,s.signed].join(',')).join('\n'));
    }
    if(file.financialReviews&&(file.financialReviews.length>1000||file.financialReviews.some(r=>!r||['title','id','signature','author','note','status','at'].some(k=>typeof r[k]!=='string'||!r[k].trim())||r.note.length>500||!Number.isFinite(Date.parse(r.at))||!['Investigating','False positive','Verified discrepancy','Resolved'].includes(r.status))))throw Error('Malformed financial review history.');
    core.assess(file.records,file.events,file.decisions,file.reviewHistory);
    return file;
  }
  async function decrypt(blob, passphrase) {
    if (blob.size > limit || blob.size < magic.length + 44) throw new Error('Select a supported Clarion backup up to 64 MB.');
    const data = new Uint8Array(await blob.arrayBuffer());
    if (magic.some((byte,i)=>byte!==data[i])) throw new Error('Unrecognised backup version.');
    const start = magic.length;
    const key = await derive(passphrase,data.slice(start,start+16));
    let bytes;
    try {
      bytes = await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(start+16,start+28),additionalData:magic},key,data.slice(start+28));
    } catch { throw new Error('Wrong passphrase or damaged backup.'); }
    const result = JSON.parse(new TextDecoder().decode(bytes));
    result.file=retained(validate(result.file));
    return result;
  }
  function empty(file) {
    return Object.keys(file).every(key => ['schema','version','records','events','decisions','reviewHistory'].includes(key)) &&
      file.version === 0 && !file.records.length && !file.events.length && !file.reviewHistory.length && !Object.keys(file.decisions).length;
  }
  function restore(current, incoming) {
    if (!empty(current)) throw new Error('Restore requires a fresh browser profile. The current workspace contains saved data.');
    const next = structuredClone(retained(validate(incoming)));
    // A restore transfers evidence, never a live permission from another company.
    for(const row of next.resolutions||[])if(row.stage==='Authorised exception'){
      row.previousStage=row.stage;
      row.stage='Historical exception - review required';
    }
    if (next.automation) next.automation.autoSave = false;
    if(next.businessSelection)next.businessSelection={...next.businessSelection,paused:true,media:''};
    if(next.openingPositions?.length)throw Error('Use protected company recovery to verify opening balances.');
    delete next.riskReviews;
    return next;
  }
  function panel() {
    return `<details class="panel business-panel message-import"><summary>Backup and recovery</summary>
      <form class="business-form business-body edit-form" data-business-form="backup">
      <p>Includes business records, history, policies, documents and the automation queue. Native identities, security audit and AI activity are excluded. Browser preferences, separate case files, source folders and account credentials stay on this computer.</p>
      <label>Backup passphrase<input type="password" autocomplete="new-password" required minlength="12" maxlength="256" name="passphrase"></label>
      <p>Keep the passphrase separately. It cannot be recovered.</p>
      <button name="method" value="backup" class="button button-dark button-small">Download encrypted backup</button>
      <label>Existing backup<input type="file" name="archive" accept=".clareon"></label>
      <button name="method" value="verify" class="button button-outline button-small">Verify and preview backup</button>
      <p role="status"></p><button type="button" hidden data-business="restore-backup" class="button button-dark button-small">Restore into empty workspace</button>
      </form></details>`;
  }
  const previews = new WeakMap();
  function reset(form) {
    previews.delete(form);
    form.querySelector('[data-business="restore-backup"]').hidden = true;
    form.querySelector('[role="status"]').textContent = '';
  }
  async function process(form, method) {
    const status = form.querySelector('[role="status"]');
    const restoreButton = form.querySelector('[data-business="restore-backup"]');
    const passphrase = form.elements.passphrase.value;
    const archive = form.elements.archive.files[0];
    reset(form);
    for (const field of form.elements) field.disabled = true;
    status.textContent = 'Checking local data…';
    try {
      const file = await globalThis.RelayMemory.load('work');
      if (method === 'backup') {
        const blob = await encrypt(file,passphrase);
        await decrypt(blob,passphrase);
        if(globalThis.ClareonCompany)await ClareonCompany.exportCheck(file,'backup');
        const link = document.createElement('a');
        link.download = 'clareon-' + new Date().toISOString().slice(0,10) + '.clareon';
        link.href = URL.createObjectURL(blob);
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
        status.textContent = 'Backup integrity verified. Check your downloads.';
      } else {
        if (!archive) throw new Error('Select a backup first.');
        const result = await decrypt(archive,passphrase);
        status.textContent = `Verified · ${new Date(result.created).toLocaleString()} · ${result.file.records.length} records · ${result.file.events.length} events · ${result.file.documents?.length ?? 0} document revisions. ` +
          (empty(file) ? 'Automatic saving will start disabled.' : 'Restore in a fresh browser profile to protect current data.');
        const preview=result.file;
        const digestBytes=await crypto.subtle.digest('SHA-256',await archive.arrayBuffer());
        const fingerprint=Array.from(new Uint8Array(digestBytes),b=>b.toString(16).padStart(2,'0')).join('');
        const historical=(preview.resolutions||[]).filter(r=>r.stage==='Authorised exception').length;
        status.textContent+=' '+(preview.resolutions||[]).length+' investigation entries, '+(preview.cashJournal||[]).length+
          ' cash entries, '+(preview.operatingHistory||[]).length+' operating policy versions. '+historical+
          ' exceptions will require fresh review. Expired source text is excluded. Archive SHA-256 '+fingerprint+'.';
        status.style.overflowWrap='anywhere';
        if (empty(file)) {
          if(globalThis.ClareonCompany && result.file.cashJournal?.some(e=>e.status!=='Pending')){
            const {digest}=await ClareonCompany.stageRestore(restore(file,result.file));
            status.textContent+=' This preview closes after five minutes. Ask a signed-in Manager or Accounting reviewer to refresh the company panel, compare this fingerprint and accept the historical allocations. Then restore while both sessions remain open. '+digest;
          }
          previews.set(form,result.file); restoreButton.hidden = false;
          setTimeout(()=>{if(previews.get(form)===preview)reset(form);},5*60*1000);
        }
      }
    } catch (error) { status.textContent = error.message; }
    finally { form.elements.passphrase.value = ''; for (const field of form.elements) field.disabled = false; }
  }
  globalThis.ClareonRecovery = Object.freeze({ encrypt,decrypt,restore,panel,process,reset,preview:form=>previews.get(form) });
})();
