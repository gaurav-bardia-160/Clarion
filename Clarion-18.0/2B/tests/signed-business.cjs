'use strict';
// Offline test transport only. No listener, real credentials or provider calls.
const {createHmac,timingSafeEqual,createHash}=require('node:crypto');
const assert=require('node:assert/strict');
require('../dist/messages');
const hash=data=>createHash('sha256').update(data).digest('hex');
const mac=(bytes,key)=>createHmac('sha256',key).update(bytes).digest();
function receive(bytes,signature,key,settings,prior,commit){
 if(!Buffer.isBuffer(bytes)||bytes.length>1e6||!Buffer.isBuffer(key)||key.length<32||
    typeof signature!=='string'||!/^sha256=[0-9a-f]{64}$/.test(signature)||
    !timingSafeEqual(mac(bytes,key),Buffer.from(signature.slice(7),'hex')))throw Error('Invalid signed event');
 const {workspace,account,phone,sender,paused,media,expires}=settings;
 if(paused!==false||!Number.isFinite(expires)||expires<=Date.now()||
    ![workspace,account,phone,sender].every(x=>typeof x==='string'&&/^[\w-]{1,100}$/.test(x)))throw Error('Inactive selection');
 const body=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(bytes));
 if(body.object!=='whatsapp_business_account'||!Array.isArray(body.entry)||!body.entry.length||
    !body.entry.every(e=>e.id===account&&Array.isArray(e.changes)&&e.changes.length&&e.changes.every(c=>
    c.field==='messages'&&c.value?.messaging_product==='whatsapp'&&c.value.metadata?.phone_number_id===phone&&
    Array.isArray(c.value.messages)&&c.value.messages.length&&c.value.messages.every(m=>m.from===sender&&
    typeof m.id==='string'&&m.id.trim()&&m.id.length<=200&&(m.type==='text'||media===true&&['document','image'].includes(m.type))))))throw Error('Outside selection');
 const messages=ClareonMessages.businessMessages(body,phone,account);
 if(messages.length!==body.entry.reduce((n,e)=>n+e.changes.reduce((a,c)=>a+c.value.messages.length,0),0)||messages.length>50)throw Error('Malformed event');
 const scope=hash(JSON.stringify([workspace,account,phone,sender]));
 if(prior&&prior.scope!==scope)throw Error('Changed selection');
 const saved=new Map(prior?.seen), pending=[];
 for(const row of messages){
   const id=hash(row.reference),digest=hash(JSON.stringify(row));
   if(saved.has(id)){
     if(saved.get(id)!==digest)throw Error('Conflicting message');
     continue;
   }
   saved.set(id,digest);
   pending.push(row);
 }
 if(!pending.length)return 0;
 if(saved.size>10000)throw Error('Test checkpoint full');
 commit({scope,seen:[...saved],revision:(prior?.revision||0)+1},pending,prior?.revision||0);
 return pending.length;
}
const key=Buffer.alloc(32,43), config={workspace:'sample',account:'91',phone:'101',sender:'12345',paused:false,media:false,expires:Date.now()+60000};
const item={id:'wamid.test1',type:'text',from:'12345',timestamp:'1771234567',text:{body:'Synthetic order 123'}};
const encode=(...messages)=>Buffer.from(JSON.stringify({object:'whatsapp_business_account',entry:[{id:'91',changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:'101'},messages}}]}]}));
const sign=data=>'sha256='+mac(data,key).toString('hex');
let store,accepted=[],fail=true;
function run(data,settings={},signature=sign(data)){
 return receive(data,signature,key,{...config,...settings},structuredClone(store),(next,rows,expected)=>{
   assert.equal(expected,store?.revision||0);
   if(fail)throw Error('Interrupted');
   store=JSON.parse(JSON.stringify(next));accepted.push(...rows);
 });
}
const data=encode(item);
for(const bad of ['',sign(data)+'0',sign(Buffer.concat([data,Buffer.from(' ')]))])assert.throws(()=>run(data,{},bad),/Invalid signed/);
for(const bad of [{paused:true},{expires:0},{phone:'102'},{sender:'2'},{account:'other'}])assert.throws(()=>run(data,bad),/selection/);
assert.throws(()=>run(data),/Interrupted/);assert.equal(store,undefined);
fail=false;
assert.equal(run(data),1);assert.equal(run(data),0);
assert.throws(()=>run(data,{workspace:'other'}),/selection/);
assert.throws(()=>run(encode({...item,text:{body:'changed'}})),/Conflicting/);
const media={...item,id:'wamid.2',type:'document',document:{id:'1',filename:'test.pdf'}};
assert.throws(()=>run(encode(item,media)),/selection/);
assert.equal(run(encode(item,media,media),{media:true}),1);
assert.equal(accepted.length,2);
accepted=[]; // Delete content while preserving replay tombstones
assert.equal(run(data),0);assert.equal(accepted.length,0);
assert(!JSON.stringify(store).includes('Synthetic'));
console.log('Offline signed Business fixtures passed including scope, signature, pause, retry, replay, deletion and media consent.');
