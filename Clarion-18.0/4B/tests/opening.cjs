const {spawn}=require('node:child_process'),{once}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const delay=require('node:timers/promises').setTimeout;
function isolated(){
 for(let n=0;n<100;n++){
   const key=String(50000+require('node:crypto').randomInt(12000));
   if(!fs.existsSync(path.join(os.tmpdir(),'ClareonTest-'+key)))return key;
 }
 throw Error('No unused test workspace');
}
let port=isolated(),url='http://127.0.0.1:'+port;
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
 const manager=await setup();
 const fields={orderId:'B7',sku:'MB',quantity:'5',customer:'Dale',unitPrice:'12',currency:'INR'};
 const draft={kind:'Sales invoice',number:'SI-00001',seller:'North',customer:'Dale',currency:'INR',id:'I',revision:1,
  status:'Draft',lines:[{id:'O',sku:'MB',quantity:'3',price:'12',rate:'10'}],sources:[{id:'O',revision:1}],totals:{total:3960}};
 const issued={...draft,status:'Approved',revision:2,reviewer:'Ben',taxCheck:{draft:1,reviewer:'Ben',confirmed:true}};
 const file={schema:6,version:1,records:[{id:'O',type:'order',fields,revision:1}],decisions:{},reviewHistory:[],events:[],documents:[draft,issued],
 cashJournal:[{id:'a',status:'Approved',type:'Receipt',reference:'R710',author:'A',reviewer:'B',party:'Dale',issuer:'North',amount:'20.00',total:2000,currency:'INR',
 lines:[{id:'I',revision:2,number:'SI-00001',amount:'20.00',cents:2000}]}]};
 const workspace=JSON.stringify(file);
 const staged=await api('restore-stage',{workspace});
 assert((await api('restore-sign',{digest:staged.digest},manager)).ok);
 assert.equal((await api('save',{revision:0,workspace})).revision,1);
 const {archive}=await api('vault-export',{secret,revision:'1'});
 assert(archive);await stop();
 port=isolated();url='http://127.0.0.1:'+port;
 assert(!fs.existsSync(path.join(os.tmpdir(),'ClareonTest-'+port)));
 let signer=await setup();
 assert((await api('vault-stage',{archive,secret})).ok);
 const ticket={digest:(await api('vault-view',{},signer)).digest};
 assert((await api('vault-sign',ticket,signer)).ok);
 assert((await api('vault-apply',ticket)).ok);
 token=await login('owner');
 const info=await api('activation-view');
 assert.equal(JSON.parse(info.summary).eligibleOpeningPositions[0].net,1960);
 assert((await api('activation-request',{basis:info.basis,note:'Cash source R710 checked with invoice SI-00001',jobs:'hold',previous:'',finance:'opening',confirm:'reviewed'})).ok);
 const proof={digest:(await api('activation-view')).digest};
 assert((await api('activation-apply',proof)).error);
 signer=await managerLogin();
 assert((await api('activation-sign',proof,signer)).ok);
 assert((await api('activation-apply',proof)).ok);
 await stop();await start();token=await login('owner');
 const saved=await api('load'),live=JSON.parse(saved.workspace);
 assert.equal(live.openingPositions[0].received,2000);assert.equal(live.openingPositions[0].net,1960);
 assert(!live.cashJournal);
 const report=JSON.parse((await api('activation-view')).report);
 assert.equal(report.manager,'manager');assert.equal(report.financialEntriesPosted,0);
 for(const altered of [{openingPositions:[]},{documents:[draft]},{records:[...live.records,{id:'R',revision:1,type:'payment',fields:{paymentId:'Ｒ710'}}]}]){
   const answer=await api('save',{revision:saved.revision,workspace:JSON.stringify({...live,...altered})});
   assert(answer.error,JSON.stringify(altered));
 }
 assert.deepEqual(await api('load'),saved);
 console.log('Independent opening balance activation, exact revision, restart, immutable amount, reserved number, duplicate denial and zero cash posting passed.');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(stop);
