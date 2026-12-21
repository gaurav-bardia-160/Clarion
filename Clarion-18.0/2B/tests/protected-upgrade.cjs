'use strict';
const {spawn}=require('node:child_process'),{once}=require('node:events'),delay=require('node:timers/promises').setTimeout;
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const port=String(50000+require('node:crypto').randomInt(12000)),url='http://127.0.0.1:'+port;
if(fs.existsSync(path.join(os.tmpdir(),'ClareonTest-'+port)))throw Error('Use an isolated test folder');
const creds={name:'migration-check',password:'Synthetic pilot credentials'};
let key='';
async function api(op,data={}){
 return (await fetch(url+'/company',{method:'POST',headers:{Origin:url,'X-Clareon':'1','X-Session':key,'Content-Type':'application/json'},body:JSON.stringify({...data,op})})).json();
}
const workspace=JSON.stringify({schema:6,version:1,records:[{id:'test',type:'order',revision:1,fields:{orderId:'DEMO-45',quantity:'22'}}],events:[],reviewHistory:[],decisions:{}});
async function open(exe,first){
 const launch=spawn(exe,['--workspace-port',port,'--no-browser'],{windowsHide:true});
 try{
  for(let i=0;i<60;i++){try{if((await fetch(url)).ok)break;}catch{}await delay(150);}
  if(first)assert((await api('setup',creds)).ok);
  else assert((await api('load')).expired);
  key=(await api('login',creds)).token;assert(key);
  if(first){
   assert.equal((await api('save',{workspace,revision:0})).revision,1);
   await api('ai-setting',{enabled:'yes'});
  }else{
   assert.equal((await api('load')).workspace,workspace);
   assert((await api('ai-setting')).enabled);
   assert.equal((await api('hybrid-settings')).mode,'Strict Local');
   assert((await api('hybrid-history')).integrity);
   assert((await api('hybrid-prepare',{record:'@sample',revision:'1'})).error);
  }
 }finally{if(launch.exitCode===null){const done=once(launch,'exit');launch.kill();await done;}}
}
(async()=>{await open(process.argv[2],true);await open(process.argv[3],false);await open(process.argv[3],false);
 console.log('Protected upgrade and second restart passed. Exact records, opt-in, session expiry, Strict Local and audit integrity verified.');
})().catch(e=>{console.error(e);process.exitCode=1;});
