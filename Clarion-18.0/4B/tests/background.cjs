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
const h=(op,args,key)=>api('hybrid-'+op,args,key);

async function run(){
 await start();
 assert((await api('setup',{name:'owner',password})).ok);
 token=await login('owner');
 const records=Array.from({length:600},(_,i)=>({id:'order-'+i,revision:1,type:'order',fields:{orderId:'ORD-'+i,sku:'M1',quantity:'5'}}));
 assert.equal((await api('save',{workspace:JSON.stringify({schema:6,version:1,records,events:[],reviewHistory:[],decisions:{}}),revision:0})).revision,1);
 assert((await api('watch')).ok);
 const write=i=>{
   const name=path.join(dir,'Incoming','order-'+i+'.csv');
   fs.writeFileSync(name,'Order,Quantity\nA-'+i+',5');
   fs.utimesSync(name,new Date(Date.now()-20000),new Date(Date.now()-20000));
 };
 for(let i=0;i<8;i++)write(i);
 await api('scan');
 const initial=await api('jobs');assert.equal(initial.jobs.length,8);
 const {execFileSync}=require('node:child_process');
 const sample=()=>{
   const stats=execFileSync('powershell.exe',['-NoProfile','-Command','$p=Get-Process -Id '+server.pid+'; $p.TotalProcessorTime.TotalMilliseconds; $p.WorkingSet64; $p.PrivateMemorySize64'],{encoding:'utf8',windowsHide:true}).trim().split(/\s+/).map(Number);
   return {t:performance.now(),cpu:stats[0],ws:stats[1],private:stats[2]};
 };
 const points=[sample()];
 for(let i=1;i<=13;i++){
   if(i===3)write(9);
   await delay(10000);const s=sample();
   const jobs=await api('jobs');assert(!jobs.error);
   points.push({...s,jobs:jobs.jobs.length,last:jobs.last});
   console.log(JSON.stringify(points.at(-1)));
 }
 const end=points.at(-1),first=points[0];
 assert.equal(end.jobs,9);assert.notEqual(initial.last,end.last);
 console.log(JSON.stringify({scope:'Windows launcher with browser closed, 600 orders, incoming queue and deadline scan',seconds:(end.t-first.t)/1000,
  oneCorePercent:(end.cpu-first.cpu)*100/(end.t-first.t),peakWorkingSet:Math.max(...points.map(s=>s.ws)),privateDelta:end.private-first.private,queue:end.jobs}));
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(stop);
