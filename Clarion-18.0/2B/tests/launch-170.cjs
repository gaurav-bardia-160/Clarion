'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const delay=require('node:timers/promises').setTimeout;
async function check(file){
 const port=String(50000+require('node:crypto').randomInt(12000));
 assert(!fs.existsSync(path.join(os.tmpdir(),'ClareonTest-'+port)));
 const root='http://127.0.0.1:'+port+'/';
 const server=spawn(path.resolve(file),['--no-browser','--workspace-port',port],{windowsHide:true});
 let b;
 try{
  for(let i=0;i<65;i++){try{if((await fetch(root)).ok)break;}catch{}await delay(120);}
  assert.equal(server.exitCode,null);
  b=await chromium.launch({executablePath:process.env.CLAREON_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const p=await b.newPage({viewport:{width:1366,height:768}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=r.request().url();if(u.startsWith(root)||u.startsWith('data:'))return r.continue();errors.push(u);return r.abort()});
  p.setDefaultTimeout(8000);
  await p.goto(root);
  await p.locator('#ask-input').waitFor();
  assert.equal(await p.title(),'Clarion — From Documents to Decisions');
  assert.equal(await p.locator('#brand-name').textContent(),'Clarion');
  assert.equal(await p.locator('.indicator').count(),0);
  assert.equal(await p.evaluate(()=>ClareonOperations.edition.cloud),false);
  await p.goto(root+'?company');
  await p.getByRole('button',{name:'Create owner',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('Clean setup, Clarion branding, empty personal dashboard, registration and cloud disabled verified for '+file);
 }finally{await b?.close();if(server.exitCode===null){const done=once(server,'exit');server.kill();await done}}
}
(async()=>{assert(process.argv.length>=3);for(const file of process.argv.slice(2))await check(file)})().catch(e=>{console.error(e);process.exitCode=1});
