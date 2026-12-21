const {spawn}=require('node:child_process'),{once}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const delay=require('node:timers/promises').setTimeout;
let port=String(50000+require('node:crypto').randomInt(12000)),url='http://127.0.0.1:'+port;
const dir=path.join(os.tmpdir(),'ClareonTest-'+port);
if(fs.existsSync(dir))throw Error('Use an isolated port.');
let server,token;
const password='Synthetic rehearsal testing';
async function api(op,args={},key=token) {
 const r=await fetch(url+'/company',{method:'POST',headers:{Origin:url,'X-Clareon':'1','X-Session':key||'','Content-Type':'application/json'},body:JSON.stringify({...args,op})});
 return r.json();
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
const view=()=>api('admin-view');
async function ok(op,args,key){const v=await api(op,args,key);assert(v.ok,op+' '+v.error);}
async function run(){
 await start();await ok('setup',{name:'owner',password,company:'Sample Financial'});
 token=await login('owner');await ok('create',{name:'worker',role:'Operations',password});
 const staff=await login('worker');
 const change=async mode=>({mode,current:password,revision:String((await view()).revision),reason:'Synthetic checks only'});
 const enable=await change('Enable sample scoring');
 await block(api('admin-watch',enable,staff));await block(api('admin-watch',{...enable,current:'incorrect'}));
 await ok('admin-watch',enable);await block(api('admin-watch',enable));
 assert((await view()).watch.preview);
 await ok('admin-watch',await change('Rollback to rules'));assert(!(await view()).watch.preview);
 const file={schema:6,records:['a','b'].map(id=>({id,type:'invoice',revision:1,fields:{invoiceId:id,supplier:'Vendor',total:'10',currency:'USD'}}))};
 const save=async()=>api('save',{revision:(await api('load')).revision,workspace:JSON.stringify(file)});
 assert((await save()).revision);await ok('watch');await ok('scan');
 const first=(await view()).watch;assert.equal(first.buckets,2);
 file.records.push({id:'c',revision:1,type:'payment',fields:{amount:'12',currency:'USD',invoiceId:'b',supplier:'Vendor',status:'Paid',paymentId:'OUT-31'}});
 assert((await save()).revision);await ok('scan');const next=(await view()).watch;
 assert.equal(next.buckets,1);assert(next.count>0,JSON.stringify(next));
 await ok('scan');assert.equal((await view()).watch.at,next.at);
 file.watchStatement=[{reference:'OUT-31',currency:'USD',signed:'-12.00'}];assert((await save()).revision);
 await ok('scan');assert.equal((await view()).watch.count,next.count);
 file.watchStatement[0].signed='NaN';await block(save());file.watchStatement[0].signed='-14';
 assert((await save()).revision);await ok('scan');assert.equal((await view()).watch.count,next.count+1);
 file.financialReviews=[{title:'Overpayment',id:'review',author:'worker',signature:'example',at:new Date().toISOString(),note:'Checked invoice',status:'Investigating'}];
 await block(save());file.financialReviews[0].author='owner';assert((await save()).revision);file.financialReviews[0].note='rewrite prior';await block(save());
 await ok('admin-watch',await change('Pause'));await ok('scan');assert.equal((await view()).watch.revision,-1);
 await ok('pause');await block(api('scan'));await ok('resume');
 await stop();await start();token=await login('owner');const w=(await view()).watch;assert(w.paused&&!w.preview&&w.history.length===3);
 await ok('admin-watch',await change('Resume'));await ok('scan');assert((await view()).watch.revision>=0);
 console.log('Owner-only controls, restart, pause, rollback, stale requests, immutable review and incremental monitor passed.',denied,'denied. First and changed scan ms',first.ms,next.ms);
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(stop);
