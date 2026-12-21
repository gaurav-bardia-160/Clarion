const {spawn}=require('node:child_process'),{once}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');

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
 assert((await api('setup',{name:'tester',password})).ok);
 let key=(await api('login',{name:'tester',password})).token;
 const call=(op,args)=>api(op,args,key);
 assert((await call('watch')).ok);
 const inbox=path.join(dir,'Incoming');
 const put=(name,text)=>{
   const p=path.join(inbox,name);fs.writeFileSync(p,text);
   const date=new Date(Date.now()-15000);fs.utimesSync(p,date,date);
 };
 let delayed=0;
 for(let i=0;i<36;i++){
   assert((await call('pause-folder')).ok);
   const pdf='proof-'+i+'.pdf',bad='bad-'+i+'.xlsx';
   put(pdf,'%PDF-1.6 synthetic queue bytes '+i);put(bad,'not a workbook '+i);
   assert((await call('scan')).ok);
   assert.equal((await call('jobs')).jobs.length,i*2);
   assert((await call('resume-folder')).ok);
   await Promise.all([call('scan'),call('scan')]);
   let queue=(await call('jobs')).jobs;
   if(!queue||queue.length!==i*2+2){delayed++;await pause(200);await call('scan');queue=(await call('jobs')).jobs;}
   assert.equal(queue.length,i*2+2);
   assert.equal(queue.find(j=>j.name===bad).status,'Failed');
   const ready=queue.find(j=>j.name===pdf);
   assert.equal(ready.status,'Ready for review');
   assert((await call('cancel',{id:ready.id})).ok);
   assert((await call('read',{id:ready.id})).error);
   if(i%9===8){
     await stop();await start();
     key=(await api('login',{name:'tester',password})).token;
     assert.equal((await call('jobs')).jobs.length,i*2+2);
   }
 }
 console.log('36 pause cycles, 72 simultaneous scans, 36 bad workbooks, 36 PDF cancellations and four restarts. No duplicate commits. Extra scans required',delayed);
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(stop);
