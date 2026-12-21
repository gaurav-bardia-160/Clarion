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
async function policy(mode){const {policy}=await h('settings');assert((await h('policy',{policy:String(policy),mode,retention:'7'})).ok);}
async function run(){
 await start();
 assert((await api('setup',{name:'owner',password})).ok);
 token=await login('owner');assert(token);
 await api('create',{name:'audit',role:'Accounting',password});
 const staff=await login('audit'),second=await login('owner');assert(staff&&second);
 for(const op of ['settings','prepare','approve','simulate','history','archive','export','delete','stop','policy'])await block(h(op,{},staff));
 for(const op of ['provider','feedback','event','calibration','witness','queue','retry','discard'])await block(h(op,{},staff));
 await policy('Controlled Hybrid');
 const source={record:'@sample',revision:'0'},proof=({id,digest})=>({id,digest});
 const old=await h('prepare',source);
 const settings=async extra=>({policy:String((await h('settings')).policy),profile:'evidence-fixture',model:'receipt-v1',enabled:'yes',sample:'yes',day:'3',month:'8',tokens:'1680',...extra});
 for(const extra of [{profile:'external'},{model:'simulated-v1'},{tokens:'0'},{month:'1'},{sample:{grant:true}},{apiKey:'fake'},{endpoint:'elsewhere'},{policy:'0'}])await block(h('provider',await settings(extra)));
 assert((await h('provider',await settings())).ok);
 await block(h('approve',proof(old)));
 await stop();await start();token=await login('owner');
 let item=await h('prepare',source);
 assert(item.preapproved&&item.provider==='evidence-fixture');assert.equal(JSON.parse(item.body).model,'receipt-v1');
 const result=await h('simulate',proof(item));assert.equal(result.check,'check-receipt');assert.equal(result.item.bytes,Buffer.byteLength(item.body));assert.equal(result.item.transmitted,false);
 await block(h('simulate',proof(item)));
 item=await h('prepare',source);await block(h('approve',proof(item)));
 await block(h('simulate',proof(item)));
 const fields={orderId:'O-8808',sku:'R-90',supplier:'Private Seller',customer:'Synthetic Customer',quantity:'18',currency:'INR'};
 const data={schema:6,records:[{id:'o',type:'order',revision:1,fields},{id:'i',type:'invoice',revision:1,fields:{...fields,quantity:'23',invoiceId:'I-87'}}]};
 const save=(revision,workspace=data)=>api('save',{revision,workspace:JSON.stringify(workspace)});
 assert.equal((await save(0)).revision,1);
 const prep=()=>h('prepare',{record:'i',revision:'1'});
 item=await prep();assert.equal(item.preapproved,false);await block(h('simulate',proof(item)));
 item=await prep();assert((await h('approve',proof(item))).ok);
 const before=await api('load');
 assert((await h('provider',await settings({enabled:'no'}))).ok);
 await block(h('simulate',proof(item)));await block(prep());
 assert((await h('provider',await settings({sample:'no'}))).ok);
 item=await prep();assert((await h('approve',proof(item))).ok);await block(h('approve',proof(item)));await block(h('simulate',proof(item)));
 item=await prep();assert((await h('approve',proof(item))).ok);
 const race=await Promise.all([h('simulate',proof(item)),h('simulate',proof(item))]);assert.equal(race.filter(r=>r.item).length,1);
 const event={task:'Assistant',route:'Local Qwen',status:'Suggested',duration:'13'};
 await block(h('event',{...event,source:'private'}));await block(h('event',{...event,route:'Approve'}));
 let id;
 for(let n=0;n<5;n++){
   id=(await h('event',event)).id;assert(id);
   if(n<4){assert((await h('feedback',{id,outcome:'Incorrect'})).ok);await block(h('feedback',{id,outcome:'Useful'}));}
 }
 assert.deepEqual((await h('calibration',{task:'Assistant'})).outcomes,Array(4).fill('Incorrect'));
 const witness=await h('witness');assert.equal(witness.commitment,require('crypto').createHash('sha256').update(witness.body).digest('hex'));assert(!witness.body.includes('Seller'));
 assert.deepEqual(await api('load'),before);
 const receipt={order:'o',customer:fields.customer,recipient:'Test Recipient',revision:1,units:12,reference:'POD 867',date:'2026-01-01'};
 const attempt=(extra={})=>save(1,{...data,deliveryProofs:[{...receipt,...extra}]});
 for(const extra of [{units:19},{revision:2},{customer:'another'},{date:'2099-01-01'},{recipient:''},{units:1.1},{amount:1200},{recipient:{nested:true}}])await block(attempt(extra));
 assert.deepEqual(await api('load'),before);
 assert((await api('create',{name:'signer',role:'Manager',password})).ok);
 const changed=password+' change';
 assert((await api('password',{name:'signer',current:password,password:changed},await login('signer'))).ok);
 const manager=(await api('login',{name:'signer',password:changed})).token;
 const sign=async(revision)=>{
   const {digest,summary}=await api('govern-view',{},manager);assert(digest);assert.match(JSON.stringify(summary),/POD/);
   await block(api('govern-sign',{digest}));await block(api('govern-apply',{digest}));
   await block(api('govern-sign',{digest:'modified'},manager));
   assert((await api('govern-sign',{digest},manager)).ok);
   assert.equal((await api('govern-apply',{digest})).revision,revision+1);
   await block(api('govern-apply',{digest}));
 };
 assert.match((await attempt()).error,/independent review/);await sign(1);
 await block(h('feedback',{id,outcome:'Useful'}));await block(prep());
 const more=extra=>save(2,{...data,deliveryProofs:[receipt,{...receipt,...extra}]});
 await block(more({units:6}));await block(more({units:7,reference:'POD 868'}));
 assert.match((await more({units:6,reference:'POD 868'})).error,/independent review/);await sign(2);
 await stop();await start();token=await login('owner');
 assert.equal(JSON.parse((await api('load')).workspace).deliveryProofs.reduce((a,x)=>a+x.units,0),18);
 const history=await h('history');assert.equal(history.usage.Attempts,2);assert(history.integrity);
 assert(!/Synthetic Customer|Private Seller/.test(JSON.stringify(history)));
 console.log('Two offline adapter profiles, synthetic-only consent, current authority, revision, concurrent replay, feedback, witness and 18/18 customer units independently signed across restart. Denials',denied,'wire bytes',result.item.bytes);
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(stop);
