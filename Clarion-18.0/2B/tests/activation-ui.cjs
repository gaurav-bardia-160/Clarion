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

async function run(){
 await setup();
 const data={schema:6,version:1,records:[{id:'A',type:'order',revision:1,label:'Order 113',fields:{orderId:'O-113',sku:'BR-39'}}],events:[],decisions:{},reviewHistory:[]};
 assert.equal((await api('save',{workspace:JSON.stringify(data),revision:0})).revision,1);
 const archive=(await api('vault-export',{secret,revision:'1'})).archive;
 await stop();port=String(50000+crypto.randomInt(12000));url='http://127.0.0.1:'+port;
 assert(!fs.existsSync(path.join(os.tmpdir(),'ClareonTest-'+port)));
 const manager=await setup();
 assert((await api('vault-stage',{secret,archive})).ok);
 const {digest}=await api('vault-view',{},manager);
 assert((await api('vault-sign',{digest},manager)).ok);
 assert((await api('vault-apply',{digest})).ok);
 const browser=await require('playwright-core').chromium.launch({executablePath:process.env.CLAREON_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const errors=[];
 const btn=(p,name)=>p.getByRole('button',{name,exact:true});
 async function signed(name){
   const p=await browser.newPage({viewport:{width:390,height:840}});
   p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
   await p.goto(url+'/?company');
   await p.getByLabel('Employee ID',{exact:true}).fill(name);
   await p.locator('input[name=password]').first().fill(name==='owner'?password:password+' updated');
   await btn(p,'Sign in').click();
   await p.getByText('Operational recovery review',{exact:true}).waitFor();
   assert.equal(await btn(p,'Open company records').count(),0);
   return p;
 }
 try{
  const a=await signed('owner');
  await a.getByLabel('Reconciliation evidence reference').fill('SYN-113 review completed');
  await a.getByRole('checkbox').check();
  await btn(a,'Request operational review').click();
  await a.getByText(/Waiting for Manager approval/).waitFor();
  const b=await signed('manager');
  await b.getByText(/SYN-113 review completed/).waitFor();
  await btn(b,'Approve review-only reopening').click();
  await b.getByText(/Stay signed in until the owner reopens/).waitFor();
  await btn(a,'Refresh').click();
  await btn(a,'Reopen for review and sign out').click();
  await btn(a,'Sign in').waitFor();
  token=await login('owner');
  const result=await api('activation-view');
  assert.equal(result.held,false);
  assert.equal(JSON.parse(result.report).manager,'manager');
  assert.equal((await api('jobs')).paused,true);
  assert.equal((await api('load')).revision,2);
  assert.deepEqual(errors,[]);
  console.log('Two separate mobile-width sessions completed operational review, sign-off, reopening, automatic logout and report checks.');
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1}).finally(stop);
