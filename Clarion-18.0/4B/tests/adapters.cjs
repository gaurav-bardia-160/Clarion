'use strict';
const assert=require('node:assert/strict');
require('../dist/messages');
const {sourcePage}=ClareonSources;
const profiles={
 gmail:['mailbox','id','historyId'],whatsapp:['phone','reference','timestamp'],
 outlook:['mailbox','immutableId','changeKey'],onedrive:['driveId','itemId','eTag'],
 googleDrive:['driveId','fileId','version'],dropbox:['namespace','id','rev'],
 network:['share','relativePath','digest'],accounting:['company','voucherId','revision'],
 erp:['tenant','entityId','revision'],crm:['organisation','contactId','revision'],repository:['library','documentId','version']
};
async function run(){
 const refs=new Set();
 for(const [source,[space,id,version]] of Object.entries(profiles)){
   const request={source,account:'company',partition:'selected',sender:'author',workspace:'workspace-A'};
   const grant=()=>({...request,permission:'read',expires:Date.now()+10000});
   const row={account:'company',[space]:'selected',[id]:'A-10',[version]:'1',sender:'author',text:'one'};
   const page=()=>({items:[row,row,{...row,account:'other'},{...row,[space]:'unselected'}],cursor:'next'});
   let saved=0;
   const commit=batch=>{saved++;return batch};
   const first=await sourcePage(request,grant,page,commit);
   assert.equal(first.inputs.length,1);
   const msg=first.inputs[0].message;
   assert.equal(msg.reference,'A-10');assert.equal(msg.revision,'1');refs.add(msg.fingerprint);
   assert.equal((await sourcePage(request,grant,page,b=>b)).inputs[0].message.fingerprint,msg.fingerprint);
   const again={...request,checkpoint:{scope:first.scope,cursor:first.cursor}};
   const next=await sourcePage(again,grant,({cursor})=>{
     assert.equal(cursor,'next');return {items:[{...row,[version]:'2'}],cursor:'done'};
   },b=>b);
   assert.notEqual(next.inputs[0].message.fingerprint,msg.fingerprint);
   await assert.rejects(sourcePage({...again,workspace:'B'},grant,page,commit));
   await assert.rejects(sourcePage(request,()=>({...grant(),expires:0}),page,commit));
   let calls=0;
   await assert.rejects(sourcePage(request,()=>++calls===3?null:grant(),page,commit));
   await assert.rejects(sourcePage(request,grant,()=>({items:[row,{...row,text:'other'}],cursor:'X'}),commit));
   await assert.rejects(sourcePage(request,grant,page,commit,AbortSignal.abort()));
   await assert.rejects(sourcePage(request,grant,page,()=>{throw Error('Interrupted commit')}));
   if(source==='network')await assert.rejects(sourcePage(request,grant,()=>({items:[{...row,relativePath:'../outside'}],cursor:'y'}),commit));
   assert.equal(saved,1);
   console.log(source,'scoped read, stable identity, revision, restart cursor, interruption, cancellation and revocation passed');
 }
 assert.equal(refs.size,11);
}
run().catch(e=>{console.error(e);process.exitCode=1});
