const {spawn}=require('node:child_process'),{once}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const pause=require('node:timers/promises').setTimeout;
const port=String(50000+require('node:crypto').randomInt(12000));
const url='http://127.0.0.1:'+port,dir=path.join(os.tmpdir(),'ClareonTest-'+port);
if(fs.existsSync(dir))throw Error('Existing test folder. Retry with a new port.');
let server,browser,page;
const password='Test deposit 527/742';
async function api(op,args={},token='') {
 const r=await fetch(url+'/company',{method:'POST',headers:{'Origin':url,'X-Clareon':'1','X-Session':token,'Content-Type':'application/json'},body:JSON.stringify({...args,op})});
 return r.json();
}
async function start(){
 server=spawn(process.argv[2] || './outputs/Clareon-Offline.exe',['--workspace-port',port,'--no-browser'],{windowsHide:true});
 for(let i=0;i<50;i++){try{if((await fetch(url)).ok)return;}catch{} await pause(120);}
 throw Error('Startup failed');
}
async function stop(){if(server?.exitCode===null){const closed=once(server,'exit');server.kill();await closed;}}
async function run(){
 await start();
 assert.equal((await api('status')).setup,true);
 assert.ok((await api('load')).expired);
 browser=await chromium.launch({executablePath:process.env.CLAREON_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 page=await browser.newPage({viewport:{width:375,height:815}});page.setDefaultTimeout(6500);
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await page.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
 const btn=name=>page.getByRole('button',{name,exact:true}).first();
 await page.goto(url+'/?company');
 async function sign(name,setup){
   await page.getByLabel('Employee ID',{exact:true}).fill(name);
   await page.locator('input[name=password]').first().fill(password);
   await btn(setup?'Create owner':'Sign in').click();
 }
 await sign('abbey',true);
 await btn('Sign in').waitFor();
 await sign('abbey');
 await btn('Open company records').click();
 await page.getByRole('heading',{name:'Operations overview'}).waitFor();
 await page.evaluate(async()=>{
   const incoming=RelayMemory.save(RelayMemory.blank(),[
   RelayImpact.makeRecord('order',{orderId:'JQ-409',customer:'Marigold',quantity:'27',currency:'USD',unitPrice:'19.00',sku:'VE-10',due:'2026-12-04'}),
   RelayImpact.makeRecord('invoice',{invoiceId:'PRIVATE-7',supplier:'Vela',orderId:'JQ-409',quantity:'9',currency:'USD',total:'179.99',subtotal:'179.99',tax:'0'})
 ]);
   const key='Synthetic backup password';
   const bundle=await ClareonRecovery.encrypt(incoming,key);
   const recovered=await ClareonRecovery.decrypt(bundle,key);
   const previous=await RelayMemory.load('work');
   const restored=await RelayMemory.write('work',file=>ClareonRecovery.restore(file,recovered.file));
   await ClareonCompany.exportCheck(restored,'backup');
   let denied=false;
   try{await ClareonCompany.exportCheck(previous,'backup');}catch{denied=true;}
   if(!denied)throw Error('Stale protected backup allowed');
 });
 assert.equal(await page.evaluate(async()=>(await indexedDB.databases()).some(db=>db.name==='relay-business-v1')),false);
 await btn('Company').click();
 await page.getByLabel('Separate backup passphrase').fill('Standalone synthetic passphrase');
 await page.getByLabel('Repeat backup passphrase').fill('Standalone synthetic passphrase');
 const archiveEvent=page.waitForEvent('download');
 await btn('Download encrypted company').click();
 const archive=await archiveEvent;
 assert(archive.suggestedFilename().endsWith('.clareon-company'));
 assert(!fs.readFileSync(await archive.path()).includes(Buffer.from('Marigold')));
 await page.getByText('Encrypted company verified. Check your download.').waitFor();
 console.log('Encrypted company download passed.');
 await page.getByText('Add employee',{exact:true}).click();
 await page.locator('form[data-team-form=create] input[name=name]').fill('fern');
 await page.locator('form[data-team-form=create] input[name=password]').fill(password);
 await btn('Create account').click();
 await page.getByText('fern / Reviewer',{exact:true}).waitFor();
 await btn('Sign out').click();await btn('Sign in').waitFor();
 await sign('fern');
 await page.getByText(/row-1.*JQ-409/).waitFor();
 assert.doesNotMatch(await page.locator('body').innerText(),/PRIVATE|Marigold|Vela/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 const login=async name=>(await api('login',{name,password})).token;
 const owner=await login('abbey'),reader=await login('fern');
 assert.ok(owner && reader);
 const call=(op,args)=>api(op,args,owner);
 assert.ok((await api('login',{name:'fern',password:'incorrect credentials'})).error);
 for(const op of ['people','jobs','load','save','role','observe','watch','setup','create'])assert.ok((await api(op,{},reader)).error,op);
 const data=await call('load');
 const request={format:'csv',revision:String(data.revision)};
 assert((await call('export-check',request)).ok);
 for(const format of ['backup','csv','document-copy','document-print','tool']){
   assert((await api('export-check',{...request,format},reader)).error);
 }
 assert((await call('export-check',{...request,revision:'0'})).error);
 assert((await call('export-check',{...request,format:'external'})).error);
 assert((await call('export-check',{...request,extra:'tampered'})).error);
 assert((await call('people')).audit.some(s=>s.includes('Authorised local export / csv')));
 console.log('Export checks passed for owner, restricted seat, stale revision, malformed request and audit.');
 assert.equal(JSON.parse(data.workspace).records.length,2);
 assert.ok((await call('save',{workspace:data.workspace,revision:0})).error);
 assert.ok((await call('disable',{name:'fern'})).ok);
 assert.equal((await api('view',{action:'find'},reader)).expired,true);
 assert.ok((await call('enable',{name:'fern'})).ok);
 for(const role of ['Administrator','Accounting','Operations','Procurement','Manager']){
   const name=role.toLowerCase();
   assert.ok((await call('create',{role,name,password})).ok);
   const token=await login(name);assert.ok(token);
   assert.ok((await api('load',{},token)).error);
   const view=await api('view',{action:'find'},token);
   if(role==='Administrator'){assert.ok(view.error);assert.ok((await api('role',{name:'abbey',role:'Reviewer'},token)).error);continue;}
   assert.equal(view.changed.length,view.records.length);
   assert.ok((await api('bookmark',{action:'find',revision:0},token)).error);
   assert.ok((await api('bookmark',{action:'find',revision:view.revision},token)).ok);
   assert.deepEqual((await api('view',{action:'find'},token)).changed,[]);
   assert.equal(view.records.length,['Manager','Accounting'].includes(role)?2:1);
   assert.ok((await api('view',{action:'privacy'},token)).error);
   if(role==='Operations')assert.ok((await api('observe',{row:1,revision:1,note:'Packing slip verified'},token)).ok);
 }
 assert.equal((await call('view',{action:'find'})).notes.length,1);
 const again=await login('operations');
 const currentVisit=await api('view',{action:'find'},again);
 assert.deepEqual(currentVisit.sinceVisit,[]);assert.equal(currentVisit.firstVisit,false);
 const encrypted=fs.readFileSync(path.join(dir,'team.bin'));
 assert.ok(!encrypted.includes('Marigold') && !encrypted.includes(password));
 await browser.close();browser=null;
 assert.ok((await call('watch')).ok);
 const inbox=(await call('jobs')).inbox;
 assert.equal(inbox,path.join(dir,'Incoming'));
 const put=(file,body)=>{const p=path.join(inbox,file);fs.writeFileSync(p,body);fs.utimesSync(p,new Date(Date.now()-15000),new Date(Date.now()-15000));};
 put('order.txt','Order ID: NY-12');put('copy.txt','Order ID: NY-12');put('empty.csv','');
 await call('scan');
 let batch=await call('jobs');
 assert.deepEqual(batch.jobs.map(j=>j.status).sort(),['Duplicate','Failed','Ready for review']);
 assert.equal(batch.reports.length,1);assert.equal(batch.reports[0].waiting,1);assert.equal(batch.reports[0].failed,1);
 const failure=batch.jobs.find(j=>j.status==='Failed');
 assert((await call('retry',{id:failure.id})).ok);await call('scan');
 const rechecked=await call('jobs');assert.equal(rechecked.jobs.find(j=>j.id===failure.id).status,'Failed');
 assert.equal(rechecked.reports.length,1);assert.deepEqual(rechecked.reports,batch.reports);
 const ready=batch.jobs.find(j=>j.status==='Ready for review');
 assert((await call('prioritise',{id:ready.id})).ok);
 assert((await call('pause-folder')).ok);
 await call('pause');put('new.csv','Invoice ID,Vendor\nV-224,Fern');await stop();await start();
 assert.equal((await call('load')).expired,true);
 const fresh=await login('abbey');assert.ok(fresh);
 const later=(op,args)=>api(op,args,fresh);
 batch=await later('jobs');
 assert.ok(batch.paused && batch.jobs.length===3);
 assert.ok((await later('cancel',{id:batch.jobs.find(j=>j.status==='Ready for review').id})).ok);
 assert.equal(batch.jobs[0].priority,'High');
 assert(batch.folderPaused);assert.deepEqual(batch.reports,rechecked.reports);
 await later('resume');await later('scan');
 assert.equal((await later('jobs')).jobs.length,3);assert.equal((await later('jobs')).reports[0].waiting,0);console.log('Daily report, retry, restart and refresh passed');
 assert((await later('resume-folder')).ok);await later('scan');
 console.log('Priority and independent folder pause persisted across restart and global resume.');
 const jobs=(await later('jobs')).jobs;
 assert.ok(jobs.some(j=>j.status==='Cancelled') && jobs.some(j=>j.name==='new.csv'));
 put('review.pdf','%PDF-1.6 synthetic queue bytes');
 put('bad.xlsx','not a spreadsheet');
 await later('scan');
 const snapshot=await later('jobs');
 const queue=snapshot.jobs;
 assert(queue?.some(j=>j.name==='bad.xlsx'),JSON.stringify(snapshot));
 assert.equal(queue.find(j=>j.name==='bad.xlsx').status,'Failed');
 const pdf=queue.find(j=>j.name==='review.pdf');
 assert.equal(Buffer.from((await later('read',{id:pdf.id})).binary,'base64').toString(),'%PDF-1.6 synthetic queue bytes');
 await later('cancel',{id:pdf.id});assert.ok((await later('read',{id:pdf.id})).error);
 assert.deepEqual(await later('load'),data);
 const previous=JSON.parse(data.workspace);
 const task={assignee:'operations',issue:{ids:[previous.records[0].id]},status:'Waiting',due:'2027-04-03',history:[]};
 const withTask={...previous,actions:{...previous.actions,example:task}};
 const updated=await later('save',{workspace:JSON.stringify(withTask),revision:data.revision});
 assert.equal(updated.revision,data.revision+1);
 const worker=await login('operations');
 const visit=()=>api('view',{action:'find'},worker);
 assert.deepEqual((await visit()).sinceVisit,['row-1']);
 assert.equal((await visit()).assigned[0].status,'Waiting');
 assert.equal((await visit()).records.length,1);
 const newToken=await login('operations');
 assert.deepEqual((await api('view',{action:'find'},newToken)).sinceVisit,[]);
 task.assignee='manager';
 assert.equal((await later('save',{workspace:JSON.stringify(withTask),revision:updated.revision})).revision,updated.revision+1);
 const after=await api('view',{action:'find'},newToken);
 assert.equal(after.assigned.length,0);assert.deepEqual(after.sinceVisit,['row-1']);
 const bound=JSON.parse((await later('load')).workspace);
 const source=bound.records[0];
 Object.assign(bound.actions.example,{revision:1,policy:0,refs:[{id:source.id,revision:source.revision}]});
 const assigned=await later('save',{workspace:JSON.stringify(bound),revision:updated.revision+1});
 const manager=await login('manager');
 const snap=await api('view',{action:'find'},manager);
 const step=(token,status,revision)=>api('task-step',{slot:String(snap.assigned[0].slot),status,revision:String(revision),note:'Synthetic check'},token);
 assert(snap.assigned[0].ready);
 assert((await step(worker,'In progress',assigned.revision)).error);
 assert((await step(manager,'Done',assigned.revision)).error);
 assert((await step(manager,'In progress',assigned.revision)).ok);
 assert((await step(manager,'Done',assigned.revision)).error);
 assert((await step(manager,'Waiting',assigned.revision+1)).ok);
 await stop();await start();
 const returning=await login('manager');
 const resumed=await api('view',{action:'find'},returning);
 assert.equal(resumed.assigned[0].status,'Waiting');
 assert((await step(returning,'In progress',resumed.revision)).ok);
 assert((await step(returning,'Done',resumed.revision+1)).ok);
 assert((await step(returning,'Waiting',resumed.revision+2)).error);
 assert.deepEqual((await api('view',{action:'find'},returning)).assigned[0].priorSteps,['In progress','Waiting','In progress','Done']);
 assert(Number.isFinite((await api('view',{action:'find'},returning)).assigned[0].progressSeconds));
 console.log('Scoped steps, stale and reassigned denial, blocked work, restart and durable completion passed.');
 console.log('Previous session changed assignments, removed tasks, restart and role filtering passed.');
 console.log('Passed seven native roles, encrypted restart, stale writes, revoked sessions, mobile staff view, folder pause, deduplication and cancellation with the browser closed.');
 assert.deepEqual(errors,[]);
}
run().catch(async e=>{console.error(e);if(browser && page)console.error((await page.locator('body').innerText()).slice(0,600));process.exitCode=1;}).finally(async()=>{await browser?.close();await stop();});
