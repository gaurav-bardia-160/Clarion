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
 const fresh=password+' change';
 await api('create',{role:'Manager',name:'manager',password});
 const trial=await login('manager');
 await block(api('govern-view',{},trial));
 assert((await api('password',{name:'manager',current:password,password:fresh},trial)).ok);
 const manager=async()=>(await api('login',{name:'manager',password:fresh})).token;
 let sign=await manager();
 const save=(file,revision)=>api('save',{workspace:JSON.stringify(file),revision});
 const file={schema:6,records:[{id:'order1',revision:1,type:'order',fields:{orderId:'GO-55'}}]};assert.equal((await save(file,0)).revision,1);
 await block(save({...file,records:[{...file.records[0],fields:{orderId:'rewritten'}}]},1));
 await block(save({...file,records:[]},1));
 await block(save({...file,records:[{...file.records[0],type:'invoice'}]},1));
 await block(save({...file,purchaseExports:[{id:'order1',key:'forged'}]},1));
 assert.equal((await api('load')).revision,1);
 console.log('Rejected same-revision mutation, removal, type substitution and unapproved purchase export.');
 const rule={revision:1,author:'owner',manager:'manager',note:'Require signed review'};
 const changed={...file,operatingRules:rule,operatingHistory:[rule]};
 const stage=async(f,r)=>{assert.match((await save(f,r)).error,/Held/);return (await api('govern-view')).digest;};
 let digest=await stage(changed,1);
 await block(api('govern-sign',{digest}));
 await block(api('govern-sign',{digest:'tampered'},sign));
 assert((await api('govern-sign',{digest},sign)).ok);
 await api('logout',{},sign);await block(api('govern-apply',{digest}));
 sign=await manager();digest=await stage(changed,1);
 assert((await api('govern-sign',{digest},sign)).ok);
 assert.equal((await api('govern-apply',{digest})).revision,2);
 await block(api('govern-apply',{digest}));
 await block(save({...changed,operatingRules:{...rule,revision:2}},2));
 const exception={id:'case-8',ids:['order1'],basis:'[["order1",1]]',stage:'Authorised exception',signature:'verified-source',author:'manager',policy:1,note:'Temporary variance',until:'2099-10-30'};
 const proposed={...changed,resolutions:[exception]};
 assert.match((await save({...changed,resolutions:[{...exception,basis:'[["order1",2]]'}]},2)).error,/current records/);
 await block(save({...proposed,resolutions:[exception,{id:'hidden',stage:'Investigating'}]},2));
 await block(save({...proposed,resolutions:[{...exception,basis:'bad json'}]},2));
 await block(save({...changed,records:[{...file.records[0],revision:0}]},2));
 for(const bad of [{blocked:['Apex Pvt. Ltd.'],authorised:['APEX']},{blocked:['Pvt Ltd']},{unexpected:true},{revision:'2',manager:123},{blocked:['A Corp'],authorised:['a   corp']},{reviewStart:'2028-04-05',reviewEnd:'2028-04-01'},{substitute:'MANAGER'},{quality:'false'},{units:-1},{limit:5,currency:'bad'},{grace:91}]){
   const candidate={...rule,...bad,revision:2};
   assert.match((await save({...changed,operatingRules:candidate,operatingHistory:[rule,candidate]},2)).error,/conflicting/);
 }
 const finance={cents:500,currency:'INR',manager:'manager',effective:'2027-04-01',author:'peter',approvedBy:'reviewer'};
 for(const invalid of [{cents:0},{cents:2.5},{approvedBy:' Peter '},{effective:'2027-02-29'},{currency:'unknown'}]){
   const bad={...finance,...invalid};
   assert.match((await save({...changed,invoicePolicy:bad,invoicePolicyHistory:[bad]},2)).error,/threshold/);
 }
 await block(save({...changed,invoicePolicy:finance,invoicePolicyHistory:[null,finance]},2));
 await block(save({...changed,invoicePolicy:finance,invoicePolicyHistory:[finance,finance]},2));
 await block(save({...changed,operatingHistory:[null,rule]},2));
 console.log('Rejected alias conflicts, unsupported fields and malformed or duplicate histories.');
 const financeDigest=await stage({...changed,invoicePolicy:finance,invoicePolicyHistory:[finance]},2);
 assert((await api('govern-reject',{digest:financeDigest},sign)).ok);
 digest=await stage(proposed,2);
 assert((await api('govern-sign',{digest},sign)).ok);
 assert.equal((await api('govern-apply',{digest})).revision,3);
 await block(save(changed,3));
 await block(save({...proposed,records:[null]},3));
 const persisted=await api('load');await stop();
 const target=path.join(dir,'team.bin'), original=fs.readFileSync(target);
 assert(!original.includes(Buffer.from('Temporary variance')));
 for(const broken of [Buffer.from(original.subarray(0,32)),Buffer.from(original)]){
   broken[24]^=1;fs.writeFileSync(target,broken);
   await start();assert((await api('status',{},'')).error);await stop();
   assert.deepEqual(fs.readFileSync(target),broken);
 }
 fs.writeFileSync(target,original);
 console.log('Corrupt/truncated store rejected without overwrite. Conflicting rules, malformed revisions and bundled exception rejected.');
 fs.writeFileSync(path.join(dir,'team.bin.new'),'unfinished temporary write');
 await start();token=await login('owner');assert.deepEqual(await api('load'),persisted);
 console.log('Manager review passed, including role checks, held policy, expiry by logout, replay, exception history and interrupted pre-replace restart.');
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(stop);
