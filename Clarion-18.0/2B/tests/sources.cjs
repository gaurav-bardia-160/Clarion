'use strict';
const assert=require('node:assert/strict');
for(const mod of ['engine','impact','intake','memory','sourcing','actions','revisions','firewall','commitments','suppliers','transactions','directory','documents','settlement','letters','workflow','attention','messages','inbox','master'])require('../dist/'+mod);
const msg=ClareonMessages;
async function run(){
 const entries=[
  {id:'wamid.102',from:'99201',timestamp:'1789187740',type:'document',document:{id:'media-id',filename:'Gate705.pdf',mime_type:'application/pdf'}},
  {id:'wamid.100',from:'99201',timestamp:'1789187700',type:'text',text:{body:'Gate 7'}},
  {id:'wamid.101',from:'998',timestamp:'1789187720',type:'text',text:{body:'private'}},
  {id:'wamid.103',from:'99201',timestamp:'1789187750',type:'location',location:{}}
 ];
 const webhook={object:'whatsapp_business_account',entry:[{id:'191',changes:[{field:'messages',value:{messaging_product:'whatsapp',metadata:{phone_number_id:'14'},messages:entries,statuses:[{id:'wamid.106'}]}}]}]};
 const config={account:'191',number:'14',channel:'WhatsApp Business JSON',sender:'99201',category:'both',conversation:JSON.stringify(webhook),first:'1',label:'',subject:''};
 assert.throws(()=>msg.prepare({...config,account:'192'}));
 assert.throws(()=>msg.prepare({...config,number:'777'}));
 assert.equal(msg.prepare({...config,category:'text'}).length,1);
 assert.throws(()=>msg.prepare({...config,category:'invalid'}));
 assert.throws(()=>msg.prepare({...config,first:'NaN'}));
 const conflict=structuredClone(webhook);
 conflict.entry[0].changes[0].value.messages.push({...entries[1],text:{body:'Different revision'}});
 assert.throws(()=>msg.prepare({...config,conversation:JSON.stringify(conflict)}),/Conflicting copies/);
 const chosen=msg.prepare(config);
 assert.deepEqual(chosen.map(i=>i.message.reference),['wamid.100','wamid.102']);
 const sample=new File(['%PDF-synthetic'],'Gate705.pdf');
 const read=async f=>({text:'Order number WA-705'});
 for(const files of [[sample,sample],[new File(['invalid'],'Gate705.pdf')],[new File(['%PDF-x'],'other.pdf')]])
  await assert.rejects(msg.attach(chosen,files,'pdf',read));
 await assert.rejects(msg.attach(chosen,[sample],'image',read));
 const parts=await msg.identify(await msg.attach(chosen,[sample],'pdf',read));
 const proof=ClareonInbox.provenance(parts[1]);
 assert.equal(proof.account,'191');assert.equal(proof.attachment,'Gate705.pdf');assert.equal(proof.mediaId,'media-id');assert.equal(proof.digest.length,64);
 assert(!JSON.stringify(parts).includes('private'));
 const other=await msg.identify([{message:{...chosen[0].message,account:'other'}}]);
 assert.notEqual(other[0].message.fingerprint,parts[0].message.fingerprint);
 assert.equal(proof.timestamp,chosen[1].message.timestamp);
 assert.equal(proof.sender,'99201');assert.equal(proof.reference,'wamid.102');
 const exportText=Array.from({length:10000},(_,i)=>'21/11/26, 09:01 - Lee: '+i).join('\n')+'\n21/11/26, 09:03 - Jo: Gate705.pdf (file attached)';
 const start=performance.now(),chat=msg.transcript(exportText);
 assert.equal(chat.length,10001);
 const selection=msg.select(chat,{sender:'Jo',first:10000,last:10001,category:'media'});
 assert.equal(selection[0].attachment,'Gate705.pdf');
 console.log('10001 transcript messages, one permitted attachment, elapsed ms',Math.round(performance.now()-start));
 const rows=Array.from({length:900},(_,i)=>'IN-'+i+',Vega '+i+',100.25,1.25,102.50,INR');
 const inputs=['Invoice number,Vendor,Subtotal,Tax,Total,Currency',...rows].join('\n');
 const tic=performance.now();
 const large=RelayIntake.inspect({name:'purchases.csv',text:inputs});
 assert.equal(large.candidates.length,250);assert(large.notes.some(n=>n.includes('250')));
 const values=[0,250,500,750].flatMap(i=>RelayIntake.inspect({name:'purchases.csv',text:[inputs.split('\n')[0],...rows.slice(i,i+250)].join('\n')}).candidates);
 assert.equal(values.length,rows.length);
 const saved=RelayMemory.save(RelayMemory.blank(),values.map(x=>x.record));
 assert.equal(saved.records.length,900);
 assert.equal(RelayMemory.save(saved,values.map(x=>x.record)).events.length,900);
 console.log('Accepted 900/900 structured rows in four batches and replayed without duplicate records, ms',Math.round(performance.now()-tic));
 const from=performance.now(),queue=RelayAttention.build(saved);
 console.log('Queue ms / rows / cases',Math.round(performance.now()-from),queue.rows.length,queue.cases.length);
 assert(queue.cases.length>=900);
 assert.equal(new Set(queue.cases.map(r=>r.key)).size,queue.cases.length);
 console.log('Passed selected business accounts, chronological text and media, filename ambiguity, byte validation and repeated import.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});

{
 const [message]=ClareonMessages.gmail({id:'fixture',payload:{headers:[{name:'From',value:'sender@example.test'},{name:'To',value:'buyer@example.test'},{name:'cc',value:'copy@example.test'},{name:'Bcc',value:'hidden@example.test'}]}});
 assert.equal(ClareonInbox.provenance({message}).recipients,'buyer@example.test, copy@example.test');
 console.log('Gmail To and Cc provenance passed without Bcc');
}
