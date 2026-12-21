(() => {
  'use strict';
  function transcript(text) {
    const messages = [];
    let current;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.replace(/[\u200e\u200f\u202f]/g, value => value === '\u202f' ? ' ' : '');
      const header = line.match(/^\[?(\d{1,4}[./-]\d{1,2}[./-]\d{1,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]m)?)\]?\s+(?:-\s+)?(.*)$/i);
      if (!header) {
        if (current) current.text += '\n' + line;
        continue;
      }
      const sender = header[2].match(/^([^:]{1,120}):\s*(.*)$/);
      current = null;
      if (!sender) continue;
      current = { sender: sender[1].trim(), timestamp: header[1], text: sender[2], channel: 'WhatsApp' };
      const name=sender[2].match(/^(?:<attached:\s*(.+?)>|(.+?)\s+\(file attached\))$/i);
      if(name){current.attachment=name[1]||name[2];current.category='media';}
      messages.push(current);
    }
    return messages;
  }

  function gmail(message) {
    const header = key => message.payload?.headers?.find(item => item.name.toLowerCase() === key.toLowerCase())?.value ?? '';
    const from = header('From').trim();
    const sender = (from.match(/<([^<>]+)>$/)?.[1] ?? from).toLowerCase();
    if (!message.id || !/^[^\s<>@]+@[^\s<>@]+$/.test(sender)) return [];
    const parts = [], attachments = [];
    function walk(part,depth=0) {
      if(!part||depth>20)throw Error('Invalid or deeply nested email.');
      if (part.filename) { attachments.push(part.filename); return; }
      if (part.mimeType === 'text/plain' && part.body?.data) {
        const data = atob(part.body.data.replace(/-/g, '+').replace(/_/g, '/'));
        parts.push(new TextDecoder().decode(Uint8Array.from(data, char => char.charCodeAt(0))));
      }
      for (const child of part.parts ?? []) walk(child,depth+1);
    }
    walk(message.payload);
    // Quoted history and forwarded text are separate evidence, never a new instruction.
    const plain=parts.join('\n').replace(/\r\n?/g,'\n');
    const boundary=/^[ \t]*(?:(?:On [^\n]{1,500}(?:\n[^\n]{0,300})? wrote:)|>+|[- ]{2,}(?:Original Message|Forwarded message)[ -]*|Begin forwarded message:|From: [^\n]+\n(?:Sent|Date):)/im.exec(plain);
    const history=boundary?(/forwarded/i.test(boundary[0])?'Forwarded':'Quoted'):'';
    return [{ channel: 'Gmail',history, sender, timestamp: header('Date'), reference: message.id, thread: message.threadId,
      subject: header('Subject'), recipients: [header('To'),header('Cc')].filter(Boolean).join(', '), labels: message.labelIds ?? [], attachments,
      text: boundary?plain.slice(0,boundary.index):plain }];
  }

  function businessMessages(payload,number,account){
    const messages=[];
    if(payload.object && payload.object!=='whatsapp_business_account')return [];
    for(const entry of payload.entry??[])for(const change of entry.changes??[]){
      const value=change.value;
      if(account&&entry.id!==account || change.field&&change.field!=='messages'||value?.messaging_product&&value.messaging_product!=='whatsapp'||
        !number||value?.metadata?.phone_number_id!==number)continue;
      for(const m of value.messages??[]){
        if(!m.id||!(m.from||m.from_user_id)||!/^\d{9,11}$/.test(m.timestamp))continue;
        const media=['document','image'].includes(m.type)&&m[m.type];
        const text=m.type==='text'?m.text?.body:media?.caption||media?.filename;
        if(typeof text!=='string'||!text.trim()||media&&!media.id)continue;
        messages.push({channel:'WhatsApp Business',account:entry.id,phone:number,reference:m.id,sender:m.from||m.from_user_id,
          timestamp:new Date(Number(m.timestamp)*1000).toISOString(),category:media?'media':'text',
          categoryId:m.type,attachment:media?.filename,mediaId:media?.id,mime:media?.mime_type,text});
      }
    }
    return messages.sort((a,b)=>a.timestamp.localeCompare(b.timestamp));
  }
  async function attach(inputs,files,types,read){
    if(!files?.length)return inputs;
    const media=Array.from(files);
    if(media.length>2000)throw Error('Choose a folder with at most 2,000 files.');
    const output=[];
    let remaining=12000000;
    for(const input of inputs){
      const m=input.message;
      if(!m.attachment){output.push(input);continue;}
      const name=m.attachment;
      if(!/^[^\\/:*?"<>|\x00-\x1f]{1,180}$/.test(name)||name.includes('..'))throw Error('Unsafe attachment reference.');
      const matches=media.filter(f=>f.name===name);
      if(matches.length!==1||inputs.filter(i=>i.message.attachment===name).length!==1)throw Error('Select a unique matching file and message for '+name+'.');
      const f=matches[0],ext=name.split('.').at(-1).toLowerCase();
      const info={pdf:['application/pdf',[37,80,68,70,45]],jpg:['image/jpeg',[255,216,255]],jpeg:['image/jpeg',[255,216,255]],png:['image/png',[137,80,78,71,13,10,26,10]]}[ext];
      if(!Array.isArray(info)||!(types==='all'||types==='pdf'&&ext==='pdf'||types==='image'&&ext!=='pdf')||m.mime&&m.mime!==info[0]||
         f.size>6000000||(remaining-=f.size)<0)throw Error('Check selected attachment types and sizes.');
      const bytes=new Uint8Array(await f.arrayBuffer());
      if(info[1].some((b,i)=>bytes[i]!==b))throw Error('Attachment contents disagree with the file type.');
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
      const result=await read(f);
      output.push({...result,name:input.name+' / '+name,message:{...m,digest,text:result.text,caption:m.text}});
    }
    return output;
  }
  function select(messages, filters, seen = new Set()) {
    const result = [];
    const batch = new Set(seen),versions=new Map();
    for (const [index, message] of messages.entries()) {
      if (index + 1 < filters.first || index + 1 > filters.last) continue;
      if (!filters.sender || message.sender !== filters.sender) continue;
      if(filters.category&&filters.category!=='both'&&(message.category||'text')!==filters.category)continue;
      if (filters.label && !message.labels?.includes(filters.label)) continue;
      if (filters.subject && !message.subject?.toLowerCase().includes(filters.subject.toLowerCase())) continue;
      const key = JSON.stringify([message.channel, message.reference ?? [message.timestamp, message.sender, message.text.trim()]]);
      const body=JSON.stringify([message.text,message.attachment,message.mediaId,message.sender,message.attachments,message.thread,message.subject,message.history]);
      if(versions.has(key)&&versions.get(key)!==body)throw Error('Conflicting copies of a message. Review the source versions separately.');
      versions.set(key,body);
      if (!message.text.trim() || batch.has(key)) continue;
      batch.add(key);
      result.push({ ...message, position: index + 1 });
    }
    return result;
  }

  function settings(file,v){
    const current=file.businessSelection;
    if(Number(v.generation)!==(file.businessGeneration||0))throw Error('Reload the latest Business settings.');
    const next={...file,businessGeneration:(file.businessGeneration||0)+1};
    if(v.method==='remove'){
      delete next.businessSelection;
      return next;
    }
    if(v.method==='pause'||v.method==='resume'){
      if(!current)throw Error('Save an account selection first.');
      next.businessSelection={...current,paused:v.method==='pause'};
      return next;
    }
    const account=v.account?.trim(),phone=v.phone?.trim(),sender=v.sender?.trim();
    if(v.method!=='save'||![account,phone,sender].every(x=>typeof x==='string'&&/^[a-zA-Z0-9_+-]{1,100}$/.test(x))||
      !['','image','pdf','all'].includes(v.media))throw Error('Check the account, phone ID, sender and media access.');
    const same=current&&current.account===account&&current.phone===phone&&current.sender===sender;
    next.businessSelection={account,phone,sender,media:v.media,paused:current?.paused||false,checkpoint:same?current.checkpoint:null};
    return next;
  }
  function checkSelection(file,message){
    const scope=file.businessSelection;
    if(message?.channel!=='WhatsApp Business'||!scope)return;
    if(scope.paused||message.account!==scope.account||message.phone!==scope.phone||message.sender!==scope.sender)
      throw Error('Business intake is paused or outside the saved account selection.');
    const type=/\.pdf$/i.test(message.attachment)?'pdf':/\.(png|jpe?g)$/i.test(message.attachment)?'image':'';
    if((message.mediaId||message.attachment)&&(!type||scope.media!=='all'&&scope.media!==type))throw Error('Media type is outside saved permission.');
  }
  function settingsPanel(file,esc){
    const s=file.businessSelection;
    const field=(name,label)=>'<label>'+label+'<input required name="'+name+'" maxlength="100" value="'+esc(s?.[name]||'')+'"></label>';
    return '<details class="panel business-panel message-import"><summary>WhatsApp Business selection · '+(s?s.paused?'Paused':'Local only':'Not saved')+'</summary>'+
      '<form class="business-form edit-form business-body" data-business-form="business-selection">'+
      '<p>Restrict Business JSON review to one account, sending number and media permission. This device does not receive live events. Removing settings clears the checkpoint. Reviewed records and their duplicate checks remain.</p>'+
      '<input type="hidden" name="generation" value="'+esc(file.businessGeneration||0)+'">'+field('account','Allowed account')+field('phone','Allowed phone ID')+field('sender','Allowed sender')+
      '<label>Allowed media<select name="media">'+[['','None'],['pdf','PDF'],['image','Images'],['all','PDF and images']].map(([key,label])=>'<option value="'+key+'" '+(s?.media===key?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
      '<p>Latest queued event · '+esc(s?.checkpoint||'None')+'</p><button class="button button-outline" name="method" value="save">Save selection</button>'+
      (s?'<button class="button button-outline" formnovalidate name="method" value="'+(s.paused?'resume':'pause')+'">'+(s.paused?'Resume':'Pause')+' Business JSON</button><button class="button button-outline" formnovalidate name="method" value="remove">Remove selection</button>':'')+'</form></details>';
  }
  function panel(working,scope,esc) {
    const attr=key=>scope?' value="'+esc(scope[key])+'"':'';
    return '<details class="panel business-panel message-import"><summary>Import selected messages</summary>' +
      '<form class="business-form business-body edit-form" data-business-form="messages">' +
      '<label>Source<select name="channel"><option>WhatsApp export</option><option>Gmail JSON</option><option>WhatsApp Business JSON</option></select></label>' +
      '<label>Choose a local TXT, ZIP or JSON file<input type="file" accept=".txt,.zip,.json" data-message-file></label>' +
      '<label>Conversation or message data<textarea name="conversation" rows="4" maxlength="1300000" required></textarea></label>' +
      '<div class="record-fields"><label>Exact sender name, number or email<input required name="sender" maxlength="150"></label>' +
      '<label>First message<input type="number" name="first" min="1" value="1" required></label><label>Last message (optional)<input type="number" name="last" min="1"></label>' +
      '<label>Gmail label ID (optional)<input name="label"></label><label>Gmail subject contains (optional)<input name="subject"></label>' +
      '<label>Business phone number ID (Business JSON)<input name="number"'+attr('phone')+'></label><label>Business account ID (Business JSON)<input name="account"'+attr('account')+'></label></div><label>Message categories<select name="category"><option value="text">Text only</option><option value="media">Documents and images</option><option value="both">Text and media</option></select></label><label>WhatsApp attachment folder<input type="file" webkitdirectory multiple data-media-folder></label><label>Permitted files<select name="mediaTypes"><option value="">None</option><option value="pdf">PDF</option><option value="image">PNG and JPEG</option><option value="all">PDF, PNG and JPEG</option></select></label>' +
      '<p class="muted-copy">Only the selected sender enters review. Message numbers follow the source order. ZIP reads one WhatsApp transcript only. For media, select the matching folder and file types. Only uniquely named files can be linked. Review extracted text before saving. JSON inputs use local API samples.</p>' +
      '<p role="alert"></p><button class="button button-outline button-small">Review matching messages</button>' + (working ? '<button name="method" value="queue" class="button button-dark button-small">Queue selected messages for review</button><button name="method" value="process" class="button button-outline button-small">Apply automation to selection</button><p>With automatic saving enabled, this can save strongly structured new orders and quotations from the selected WhatsApp export. Confirm the sender and range first. Other messages stay in review.</p>' : '') + '</form></details>';
  }

  async function readExport(file) {
    if (!/\.zip$/i.test(file.name)) {
      if (file.size > 1300000) throw new Error('Choose a text export smaller than 1.3 MB.');
      return file.text();
    }
    const zip = await globalThis.RelayIntake.archive(file);
    const names = zip.names.filter(name => /^(?:_chat|WhatsApp Chat(?: with)? [^/\\]+)\.txt$/i.test(name));
    if (names.length !== 1) throw new Error('Choose a ZIP with exactly one _chat.txt or WhatsApp Chat transcript at the top level.');
    const text = new TextDecoder('utf-8',{fatal:true}).decode(await zip.read(names[0],true,1300000));
    if (!transcript(text).length) throw new Error('No supported conversations found. Check the text export.');
    return text;
  }
  async function identify(inputs) {
    const encoder = new TextEncoder();
    for (const {message} of inputs) {
      const identity = message.sourceKey?[message.sourceKey]:[message.channel,message.sender,message.reference || [message.timestamp,message.text.trim()]];
      if(message.account||message.digest)identity.push(message.account,message.phone,message.digest);
      const bytes = await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(identity)));
      message.fingerprint = [...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join('');
    }
    return inputs;
  }
  // Source adapters supply already authorised, local contents. The coordinator
  // never receives a provider credential or fetches a remote URL.
  const profiles=Object.freeze({
    gmail:['mailbox','id','historyId','mail'],whatsapp:['phone','reference','timestamp','chat'],
    outlook:['mailbox','immutableId','changeKey','mail'],
    onedrive:['driveId','itemId','eTag','file'],googleDrive:['driveId','fileId','version','file'],
    dropbox:['namespace','id','rev','file'],network:['share','relativePath','digest','file'],
    accounting:['company','voucherId','revision','table'],erp:['tenant','entityId','revision','table'],
    crm:['organisation','contactId','revision','table'],repository:['library','documentId','version','file']
  });
  const required=value=>typeof value==='string'&&value.trim()!==''&&value.length<=512&&!/[\u0000-\u001f]/.test(value);
  function scoped(source,items,grant){
    if(!Object.hasOwn(profiles,source)||!Array.isArray(items)||!required(grant?.workspace)||!required(grant.partition)||
        !required(grant.account)||grant.source!==source||grant.permission!=='read'||!Number.isFinite(grant.expires)||grant.expires<=Date.now())throw Error('A current scoped read grant is required.');
    const [partition,,,kind]=profiles[source];
    return items.filter(item=>item?.account===grant.account && item[partition]===grant.partition &&
      (!['mail','chat'].includes(kind)||required(grant.sender)&&item.sender===grant.sender));
  }
  async function sourcePage(request,authorize,fetchPage,commit,signal){
    const {source,workspace,account,partition,sender,checkpoint}=request;
    if(!Object.hasOwn(profiles,source))throw Error('Unsupported source.');
    const [container,identity,version,kind]=profiles[source];
    const scope=JSON.stringify([workspace,source,account,partition,sender||'']);
    const requireGrant=async()=>{
      signal?.throwIfAborted();
      const grant=await authorize(Object.freeze({source,workspace,account,partition,sender}));
      if(grant?.workspace!==workspace||grant?.account!==account||grant?.partition!==partition||grant?.sender!==sender)throw Error('Source permission changed.');
      scoped(source,[],grant);
      return grant;
    };
    if(checkpoint&&(checkpoint.scope!==scope||!required(checkpoint.cursor)))throw Error('Checkpoint belongs to another source.');
    await requireGrant();
    const input=await fetchPage(Object.freeze({source,account,partition,cursor:checkpoint?.cursor||null}),signal);
    if(!Array.isArray(input?.items)||input.items.length>100||!required(input.cursor))throw Error('Invalid source page.');
    const items=scoped(source,input.items,await requireGrant());
    const result=[],seen=new Map();
    let size=0;
    for(const item of items){
      const id=item[identity],rev=item[version],text=item.text;
      if(!required(id)||!required(rev)||typeof text!=='string'||!text.trim()||(size+=text.length)>2000000)throw Error('Check source reference, revision and decoded text.');
      if(source==='network'&&(/^[\\/]|:|(^|[\\/])\.\.([\\/]|$)/.test(id)))throw Error('Expected a share-relative path.');
      const key=JSON.stringify([scope,id,rev]);
      if(seen.has(key)){
        if(seen.get(key)!==text)throw Error('Contradictory source revision.');
        continue;
      }
      seen.set(key,text);
      const message={channel:source,account,partition,reference:id,revision:rev,sourceKey:key,category:kind,sender:sender||'',text};
      result.push({name:source+' · '+id,text,message});
    }
    await identify(result);
    await requireGrant();
    signal?.throwIfAborted();
    // The host owns the single durable compare-and-swap for records and cursor.
    return commit({scope,expected:checkpoint?.cursor||null,cursor:input.cursor,inputs:result});
  }
  function manualScope(values,messages){
    const source=values.channel==='Gmail JSON'?'gmail':'whatsapp';
    const account=values.account?.trim()||'local export',partition=values.number?.trim()||'local export';
    const grant={source,workspace:'selected files',permission:'read',account,partition,sender:values.sender.trim(),expires:Date.now()+60000};
    const records=messages.map(m=>({account:m.account||account,mailbox:partition,phone:m.phone||partition,sender:m.sender,message:m}));
    return scoped(source,records,grant).map(row=>row.message);
  }
  globalThis.ClareonSources=Object.freeze({sourcePage,scoped});
  function prepare(values) {
    let messages;
    if (values.channel === 'WhatsApp export') messages = transcript(values.conversation);
    else {
      let payload;
      try { payload = JSON.parse(values.conversation); } catch { throw new Error('Check the JSON file format.'); }
      if (values.channel === 'Gmail JSON') messages = (Array.isArray(payload) ? payload : [payload]).flatMap(gmail);
      else {
        if(!values.account?.trim()||payload.object!=='whatsapp_business_account')throw Error('Select the business account and its messages payload.');
        messages = businessMessages(payload, values.number.trim(),values.account.trim());
      }
    }
    if(values.channel==='WhatsApp Business JSON'&&messages.some(m=>m.sender===values.sender.trim()&&m.category==='media'&&!m.attachment&&values.category!=='text'))
      throw Error('A media reference has no local filename. Select text only or use an export with named attachments.');
    if(!['WhatsApp export','WhatsApp Business JSON','Gmail JSON'].includes(values.channel))throw Error('Unknown import source.');
    if(!Number.isSafeInteger(Number(values.first))||Number(values.first)<1 ||
       values.last && (!Number.isSafeInteger(Number(values.last))||Number(values.last)<Number(values.first)))throw Error('Check message range.');
    if(values.category&&!['text','media','both'].includes(values.category))throw Error('Check message category.');
    const permitted=new Set(manualScope(values,messages));
    const selected = select(messages, { sender: values.sender.trim(), first: Number(values.first), last: Number(values.last || messages.length),
      category:values.category,label: values.label.trim(), subject: values.subject.trim() });
    if(selected.some(row=>!permitted.has(messages[row.position-1])))throw Error('Message falls outside the selected account.');
    if (!selected.length) throw new Error('No matching text messages. Check the sender, source and range.');
    if (selected.length > 50) throw new Error('Select up to 50 matching messages per review.');
    return selected.map(message => ({ name: [message.channel, message.timestamp, message.sender, message.reference || '#' + message.position].filter(Boolean).join(' · '),
      text: message.text.trim(), message }));
  }
  globalThis.ClareonMessages = Object.freeze({ settings,settingsPanel,checkSelection,attach,panel, readExport, identify, prepare, select, gmail, businessMessages, transcript });
})();
