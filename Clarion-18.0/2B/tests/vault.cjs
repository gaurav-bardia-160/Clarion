const {spawn}=require('node:child_process'),{once}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const delay=require('node:timers/promises').setTimeout;
let port=String(50000+require('node:crypto').randomInt(12000)),url='http://127.0.0.1:'+port;
const dir=path.join(os.tmpdir(),'ClareonTest-'+port);
if(fs.existsSync(dir))throw Error('Use an isolated port.');
let server,token;
const password='Synthetic rehearsal testing';
async function api(op,args={},key=token) {
 const t=performance.now();const r=await fetch(url+'/company',{method:'POST',headers:{Origin:url,'X-Clareon':'1','X-Session':key||'','Content-Type':'application/json'},body:JSON.stringify({...args,op})});
 const result=await r.json();if(op.startsWith('vault-')&&!result.error)console.log(op,'ms',Math.round(performance.now()-t));return result;
}
const login=async name=>(await api('login',{name,password})).token;
async function start(){
 server=spawn(process.argv[2],['--workspace-port',port,'--no-browser'],{windowsHide:true});
 for(let i=0;i<70;i++){try{if((await fetch(url)).ok)return;}catch{} await delay(120);}
 throw Error('Startup failed');
}
async function stop(){if(server?.exitCode===null){const closed=once(server,'exit');server.kill();await closed;}}
let denied=0;
async function block(task){const answer=await task;assert(answer.error,JSON.stringify(answer));denied++;}
const h=(op,args,key)=>api('hybrid-'+op,args,key);

const crypto=require('node:crypto');
const secret='Synthetic archive passphrase 4609';
const startClock=async()=>{let t=Date.now();await start();console.log('Launcher to ready ms',Date.now()-t)};
async function setup(){
 await startClock();
 assert((await api('setup',{name:'owner',password})).ok);
 token=await login('owner');
 await api('create',{role:'Manager',name:'manager',password});
 const first=await login('manager');
 const changed=password+' updated';
 assert((await api('password',{name:'manager',current:password,password:changed},first)).ok);
 return (await api('login',{name:'manager',password:changed})).token;
}
const managerLogin=async()=>(await api('login',{name:'manager',password:password+' updated'})).token;
function checkArchive(archive){
 const bytes=Buffer.from(archive,'base64'),pos=Buffer.byteLength('CLAREON-COMPANY-01');
 const key=crypto.pbkdf2Sync(secret,bytes.subarray(pos,pos+16),600000,64,'sha256');
 assert(crypto.createHmac('sha256',key.subarray(32)).update(bytes.subarray(0,-32)).digest().equals(bytes.subarray(-32)));
 const decrypt=crypto.createDecipheriv('aes-256-cbc',key.subarray(0,32),bytes.subarray(pos+16,pos+32));
 return JSON.parse(Buffer.concat([decrypt.update(bytes.subarray(pos+32,-32)),decrypt.final()]).toString());
}
async function run(){
 const manager=await setup();
 await api('create',{role:'Procurement',name:'oldbuyer',password});
 const file={schema:6,version:4,records:[{id:'test1',type:'order',label:'PO-773',approved:true,revision:2,fields:{orderId:'PO-773',customer:'Nadir',sku:'SK-11',quantity:'7'}}],
  events:[{id:'test1',type:'Revised',at:new Date().toISOString()}],reviewHistory:[],decisions:{a:{status:'Approved'}},
  sourceEvidence:[{text:'expired-private',expires:'2022-01-01'},{text:'current text',expires:'2099-01-01'}],
  relationships:[{id:'rel1'}],documents:[{id:'doc',status:'Approved'}],knowledge:[{note:'Guide'}],resolutions:[{id:'old',stage:'Investigating'}],
  cashJournal:[{id:'mig-1',status:'Approved',type:'Receipt',reference:'REF',amount:'45.00',currency:'USD',lines:[{number:'M1',amount:'45.00'}]}]};
 file.records.push({id:'test2',type:'quote',label:'Q-88',revision:1,fields:{orderId:'PO-773',sku:'SK-11'}});
 file.relationships.push({a:'test1',b:'test2',status:'Confirmed',revisions:[2,1]});
 const eligibleDoc={id:'SI',kind:'Sales invoice',status:'Approved',revision:1,number:'SI-4',currency:'USD',customer:'Test Customer',seller:'Synthetic Shop'};
 file.documents.push(eligibleDoc);
 file.cashJournal.push({id:'eligible',type:'Receipt',status:'Approved',reference:'BANK-4',author:'prep',party:'Test Customer',issuer:'Synthetic Shop',amount:'1.03',total:103,currency:'USD',
   lines:[{id:'SI',revision:1,number:'SI-4',amount:'1.03',cents:103}]});
 const workspace=JSON.stringify(file);
 const req=await api('restore-stage',{workspace});assert(req.digest);
 assert((await api('restore-sign',{digest:req.digest},manager)).ok);
 assert.equal((await api('save',{revision:0,workspace})).revision,1);
 assert((await api('watch')).ok);
 const pathIn=path.join(dir,'Incoming','retained.pdf');
 fs.writeFileSync(pathIn,'%PDF-1.6 synthetic archive');
 fs.utimesSync(pathIn,new Date(Date.now()-30000),new Date(Date.now()-30000));
 const fallback=read=>require('node:child_process').execFileSync(process.env.CLAREON_TEST_SHELL||'powershell.exe',['-NoProfile','-File',path.join(__dirname,'fallback-fixture.ps1'),'-Port',port,...(read?['-Read']:[])],{windowsHide:true});
 await api('scan');
 fallback(false);
 await api('scan');
 fallback(true);
 console.log('Expired source removed from managed rollback copy with current evidence and user records intact.');
 assert.equal((await api('jobs')).jobs.length,1);await api('pause');
 const storedSource=JSON.parse((await api('load')).workspace).sourceEvidence;
 assert.deepEqual(storedSource.map(row=>row.text),['current text']);
 const erase=await api('save',{revision:1,workspace:JSON.stringify({...file,sourceEvidence:[]})});
 assert.match(erase.error,/Preserve unexpired source evidence/);
 console.log('Native retained source keeps unexpired evidence and drops expired text.');
 const options={secret,revision:'1'};
 await block(api('vault-export',options,manager));
 await block(api('vault-export',{...options,revision:'0'}));
 let t=Date.now();
 const {archive}=await api('vault-export',options);
 assert(archive);console.log('Encrypted and verified in ms',Date.now()-t);
 const original=checkArchive(archive);
 assert(!JSON.stringify(original).includes('expired-private'));
 assert(original.Accounts.every(a=>!a.Hash&&!a.Salt&&!a.PersonalPassword));
 assert.equal(original.Vault,null);assert.equal(Buffer.from(original.Jobs[0].binary,'base64').toString(),'%PDF-1.6 synthetic archive');assert.equal(original.DailyReports.length,1);
 assert.equal(original.Accounts.length,3);
 const stage={archive,secret};
 await block(api('vault-stage',stage));
 await stop();
 port=String(50000+crypto.randomInt(12000));url='http://127.0.0.1:'+port;
 const fresh=path.join(os.tmpdir(),'ClareonTest-'+port);
 assert(!fs.existsSync(fresh));
 let sign=await setup();
 const browser=await require('playwright-core').chromium.launch({executablePath:process.env.CLAREON_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
   const page=await browser.newPage({viewport:{width:390,height:840}});
   page.setDefaultTimeout(12000);
   await page.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
   await page.goto(url+'/?company');
   await page.getByLabel('Employee ID',{exact:true}).fill('owner');
   await page.locator('input[name=password]').first().fill(password);
   await page.getByRole('button',{name:'Sign in',exact:true}).click();
   await page.getByLabel('Separate backup passphrase').fill(secret);
   await page.getByLabel('Encrypted company file').setInputFiles({name:'test.clareon-company',mimeType:'application/octet-stream',buffer:Buffer.from(archive,'base64')});
   await page.getByRole('button',{name:'Preview company recovery'}).click();
   await page.getByText('Pending company recovery',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Discard recovery'}).click();
   await page.getByLabel('Encrypted company file').waitFor();
   assert.equal(await page.getByLabel('Separate backup passphrase').inputValue(),'');
   console.log('Mobile company preview, passphrase clearing and discard passed.');
 }finally{await browser.close()}
 await block(api('vault-stage',stage,sign));
 await block(api('vault-stage',{...stage,secret:secret+'!'}));
 const bytes=Buffer.from(archive,'base64');bytes[56]^=4;
 await block(api('vault-stage',{secret,archive:bytes.toString('base64')}));
 await block(api('vault-stage',{secret,archive:archive.slice(0,-8)}));
 // Re-encrypt an inconsistent synthetic attachment with a valid outer tag.
 const inconsistent=structuredClone(original);
 inconsistent.Jobs[0].binary=Buffer.from('%PDF-altered').toString('base64');
 const salt=crypto.randomBytes(16),iv=crypto.randomBytes(16);
 const keys=crypto.pbkdf2Sync(secret,salt,600000,64,'sha256');
 const cipher=crypto.createCipheriv('aes-256-cbc',keys.subarray(0,32),iv);
 const raw=Buffer.concat([Buffer.from('CLAREON-COMPANY-01'),salt,iv,cipher.update(JSON.stringify(inconsistent)),cipher.final()]);
 const malformed=Buffer.concat([raw,crypto.createHmac('sha256',keys.subarray(32)).update(raw).digest()]).toString('base64');
 assert.deepEqual(checkArchive(malformed),inconsistent);
 await block(api('vault-stage',{secret,archive:malformed}));
 assert.equal((await api('load')).revision,0);
 const absent=structuredClone(original);delete absent.Jobs[0].binary;
 const newIv=crypto.randomBytes(16),otherCipher=crypto.createCipheriv('aes-256-cbc',keys.subarray(0,32),newIv);
 const missing=Buffer.concat([Buffer.from('CLAREON-COMPANY-01'),salt,newIv,otherCipher.update(JSON.stringify(absent)),otherCipher.final()]);
 await block(api('vault-stage',{secret,archive:Buffer.concat([missing,crypto.createHmac('sha256',keys.subarray(32)).update(missing).digest()]).toString('base64')}));
 console.log('Missing binary attachment rejected.');
 console.log('Rejected valid envelope containing mismatched attachment digest');
 const preview=async()=>{
   assert((await api('vault-stage',stage)).ok);
   const p=await api('vault-view',{},sign);
   assert.equal(JSON.parse(p.summary).movements,2);
   assert(!p.summary.includes('Nadir'));
   return {digest:p.digest};
 };
 let ticket=await preview();
 await block(api('vault-sign',ticket));
 await block(api('vault-apply',ticket));
 await block(api('vault-sign',{digest:'modified'},sign));
 assert((await api('vault-sign',ticket,sign)).ok);
 await api('logout',{},sign);await block(api('vault-apply',ticket));
 sign=await managerLogin();ticket=await preview();
 assert((await api('vault-sign',ticket,sign)).ok);
 await stop();await startClock();token=await login('owner');sign=await managerLogin();
 await block(api('vault-apply',ticket));
 assert.equal((await api('load')).revision,0);
 ticket=await preview();assert((await api('vault-sign',ticket,sign)).ok);
 const temp=path.join(fresh,'team.bin.new');
 fs.mkdirSync(temp);
 await block(api('vault-apply',ticket));
 fs.rmdirSync(temp);
 token=await login('owner');sign=await managerLogin();
 assert.equal((await api('load')).revision,0);
 t=Date.now();ticket=await preview();
 assert((await api('vault-sign',ticket,sign)).ok);
 assert((await api('vault-apply',ticket)).ok);
 console.log('Preview, independent signing and restore ms',Date.now()-t);
 assert((await api('load')).expired);assert((await api('people',{},sign)).expired);
 token=await login('owner');await block(api('vault-apply',ticket));
 await block(api('vault-stage',stage));
 assert(!(await login('oldbuyer')));
 const live=JSON.parse((await api('load')).workspace);
 assert.equal(live.records[0].approved,false);assert(!live.cashJournal);assert.deepEqual(live.decisions,{});
 assert.equal(live.sourceEvidence.length,1);assert.equal(live.recoveredLinks.length,1);assert(!live.relationships);
 assert.equal((await api('jobs')).paused,true);
 assert.equal((await api('hybrid-settings')).mode,'Strict Local');
 const history=JSON.parse((await api('vault-history')).history);
 assert.deepEqual(history,original);
 await stop();await startClock();token=await login('owner');
 assert.deepEqual(JSON.parse((await api('vault-history')).history),original);
 const view=await require('playwright-core').chromium.launch({executablePath:process.env.CLAREON_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
  const page=await view.newPage({viewport:{width:390,height:840}});
  page.setDefaultTimeout(9000);
  await page.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
  await page.goto(url+'/?company');
  await page.getByLabel('Employee ID',{exact:true}).fill('owner');
  await page.locator('input[name=password]').first().fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('button',{name:'Inspect recovered history'}).click();
  await page.getByText('USD / Approved / Receipt / 46.03',{exact:true}).waitFor();
  await page.getByText(/Entries requiring investigation.*0/).waitFor();
  assert.equal((await api('load')).workspace,JSON.stringify(live));
  console.log('Historical amounts visible at 390px without changing live records');
 }finally{await view.close()}
 await block(api('resume'));await block(api('save',{revision:1,workspace:JSON.stringify(live)}));
 await block(api('ai-setting',{enabled:'yes'}));
 const info=()=>api('activation-view');
 assert.deepEqual(JSON.parse((await info()).summary).eligibleOpeningPositions,[]);
 assert((await info()).held);
 sign=await managerLogin();
 const propose=async()=>{const basis=(await info()).basis;
   const reply=await api('activation-request',{basis,note:'Reconciled REF against M1, held for follow-up',jobs:'review',finance:'record',confirm:'reviewed',previous:(await info()).digest||''});assert(reply.ok,JSON.stringify({reply,same:(await info()).basis===basis,ready:(await info()).ready}));
   return {digest:(await info()).digest}};
 let key=await propose();
 const alternateOwner=await login('owner');
 const staleRequest={basis:(await info()).basis,note:'Second concurrent recovery request',jobs:'hold',confirm:'reviewed',previous:''};
 assert.match((await api('activation-request',staleRequest)).error,/changed/);
 assert.match((await api('activation-request',{...staleRequest,previous:key.digest},alternateOwner)).error,/owner session/);
 assert.equal((await info()).digest,key.digest);
 await api('logout',{},alternateOwner);
 await block(api('activation-sign',key));await block(api('activation-apply',key));
 assert((await api('activation-sign',key,sign)).ok);
 await api('logout',{},sign);await block(api('activation-apply',key));sign=await managerLogin();
 key=await propose();assert((await api('activation-sign',key,sign)).ok);
 assert((await api('create',{name:'oldbuyer',role:'Procurement',password})).ok);
 await block(api('activation-apply',key));assert.equal((await info()).ready,false);
 const employee=await login('oldbuyer');
 await block(api('view',{action:'find'},employee));
 assert((await api('password',{name:'oldbuyer',current:password,password:password+' fresh'},employee)).ok);
 key=await propose();assert((await api('activation-sign',key,sign)).ok);
 await block(api('activation-apply',key,sign));
 assert((await api('activation-apply',key)).ok);
 assert((await api('load')).expired);token=await login('owner');
 await block(api('activation-apply',key));assert(!(await login('oldbuyer')));
 await stop();await startClock();token=await login('owner');
 const report=JSON.parse((await info()).report);
 assert.equal(report.financialEntriesPosted,0);assert.deepEqual(report.request.reconciled.map(r=>r.id),['eligible']);assert.equal(report.scope.unresolvedMovements,1);assert.equal(report.manager,'manager');
 const jobs=await api('jobs');assert(jobs.paused&&jobs.jobs.length===1);
 assert.equal((await api('read',{id:jobs.jobs[0].id})).binary,original.Jobs[0].binary);
 assert.equal((await api('load')).revision,2);assert.deepEqual(JSON.parse((await api('load')).workspace),live);
 const carried={id:'D',revision:1,kind:'Sales invoice',number:'M1',status:'Approved',currency:'USD',seller:'Seller',customer:'Customer'};
 const attempted=await api('save',{revision:2,workspace:JSON.stringify({...live,documents:[carried],cashJournal:[{
   id:'new',reference:' ref ',type:'Receipt',status:'Pending',currency:'USD',author:'owner',issuer:'Seller',party:'Customer',
   amount:'45.00',total:4500,lines:[{id:'D',revision:1,number:'M1',amount:'45.00',cents:4500}]}]})});
 assert.match(attempted.error,/Historical movement reference/);
 const replay=await api("save",{revision:2,workspace:JSON.stringify({...live,records:[...live.records,{id:"recovered-replay",type:"payment",revision:1,fields:{paymentId:" ref ",amount:"45.00"}}]})});
 assert.match(replay.error,/Historical movement reference/);
 assert.equal((await api('load')).revision,2);
 console.log('Operational hold, credential rotation, reauthorisation, stale signatures, independent activation, attachment quarantine and restart report passed.');
 console.log('PASS entire portable snapshot equals independent decryption across restart. Tamper, truncation, stale sign-off, wrong key, write failure and replay rejected.',denied,'denials');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(stop);