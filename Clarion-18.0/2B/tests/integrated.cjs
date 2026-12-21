const {spawn}=require('node:child_process'),{once}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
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
 assert.equal((await api('status')).setup,true);
 assert.ok((await api('load')).expired);
 browser=await chromium.launch({executablePath:process.env.CLAREON_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 page=await browser.newPage({viewport:{width:375,height:815}});page.setDefaultTimeout(6500);
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await page.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
 const btn=name=>page.getByRole('button',{name,exact:true}).first();
 await page.goto(url+'/?company');
 async function sign(name,setup){
   await page.getByLabel('Employee ID',{exact:true}).fill(name);
   await page.locator('input[name=password]').first().fill(password);
   await btn(setup?'Create owner':'Sign in').click();
 }
 await sign('abbey',true);
 await btn('Sign in').waitFor();
 await sign('abbey');
 await btn('Enable incoming folder').click();
 await btn('Check now').waitFor();
 const pathIn=path.join(dir,'Incoming','desk.csv');
 const csv='Purchase Order,Customer,SKU,Quantity,Needed By,Currency\nPO-R71,River Works,LT-200,8,2027-01-20,INR';
 fs.writeFileSync(pathIn,csv);
 fs.utimesSync(pathIn,new Date(Date.now()-15000),new Date(Date.now()-15000));
 await btn('Check now').click();
 await btn('Open in import').waitFor();
 await btn('Open company records').click();
 await page.goto(url+'/?company#intake');
 await btn('Queue for review').click();
 await page.getByText(/1 awaiting review/).first().waitFor();
 const read=()=>page.evaluate(()=>RelayMemory.load('work'));
 assert.equal((await read()).records.length,0);
 await page.reload();await sign('abbey');await btn('Open company records').click();
 await page.getByText(/1 awaiting review/).first().waitFor();
 assert.equal(await btn('Queue for review').count(),0);
 const inbox=(await read()).automation.inbox;
 assert.equal(inbox.length,1);assert.equal(inbox[0].input.origin.channel,'Company folder');
 assert.equal(fs.readFileSync(pathIn,'utf8'),csv);
 console.log('Protected desktop intake transferred once, pending count and source survived restart.');
 await page.goto(url+'/#intake');
 await page.getByLabel('Paste text',{exact:true}).fill(csv);
 await btn('Analyse text').click();
 await page.getByText('Proposed workspace',{exact:true}).waitFor();
 await page.getByText(/Company operating rules · revision/).click();
 const rules=page.locator('[data-setup]');
 await rules.locator('[name=units]').fill('4');
 await rules.locator('[name=author]').fill('Orin');
 await rules.locator('[name=note]').fill('Check large orders');
 await btn('Confirm policy for approval').click();
 await page.getByText(/Preview the current settings/).waitFor();
 await btn('Preview against proposed records').click();
 await page.getByText(/1 of 1 saved record/).waitFor();
 assert.equal((await read()).operatingRules,undefined);
 await btn('Cancel workspace preview').click();
 assert.equal((await read()).records.length,0);
 assert.equal((await read()).operatingRules,undefined);
 await page.getByLabel('Paste text',{exact:true}).fill(csv);
 await btn('Analyse text').click();
 await btn('Save 1 reviewed record').click();
 await page.waitForFunction(async()=>(await RelayMemory.load('work')).records.length===1);
 assert.equal((await read()).records[0].fields.customer,'River Works');
 console.log('Clean setup, read-only proposal, policy preview and cancellation, explicit confirmation and isolation passed.');
 await page.goto(url+'/#intake');
 const selection=page.locator('details:has(>form[data-business-form="business-selection"])');
 const scope=selection.locator('form');
 await selection.locator('summary').click();
 for(const [key,value] of Object.entries({account:'12',phone:'34',sender:'56'}))await scope.locator('[name='+key+']').fill(value);
 await scope.locator('select').selectOption('pdf');
 await btn('Save selection').click();
 await selection.getByText(/selection · Local only/).waitFor();
 await page.reload();await selection.locator('summary').click();
 assert.equal((await read()).businessSelection.media,'pdf');
 const result=await page.evaluate(async()=>{
   const file=await RelayMemory.load('work');
   const sample={account:'12',phone:'34',sender:'56',channel:'WhatsApp Business',attachment:'approved.pdf'};
   return [{},{account:'13'},{phone:'35'},{sender:'57'},{attachment:'photo.png'}].map(x=>{
     try{ClareonMessages.checkSelection(file,{...sample,...x});return true;}catch{return false;}
   });
 });
 assert.deepEqual(result,[true,false,false,false,false]);
 await btn('Pause Business JSON').click();
 await selection.getByText(/selection · Paused/).waitFor();
 await selection.locator('summary').click();
 await btn('Remove selection').click();
 await selection.getByText(/selection · Not saved/).waitFor();
 assert.equal((await read()).businessSelection,undefined);
 console.log('Business sender, media, phone, pause, reload and removal passed.');
 await page.goto(url+'/#automation');
 await btn('Pause WhatsApp imports').click();
 await btn('Resume WhatsApp imports').waitFor();
 await page.reload();await btn('Resume WhatsApp imports').waitFor();
 const attempt=()=>page.evaluate(async()=>{
   const input={name:'A',message:{channel:'WhatsApp',fingerprint:'aa01'}};
   try{await RelayAutomation.processMessages([{input,analysis:{error:'fixture'}}]);return '';}catch(e){return e.message;}
 });
 assert.match(await attempt(),/Paused/);
 await btn('Resume WhatsApp imports').click();await btn('Pause WhatsApp imports').waitFor();
 let checks=0;
 await page.route('**/intake-state.txt',r=>r.fulfill({status:200,body:++checks===1?'active':'paused'}));
 assert.match(await attempt(),/Desktop automation paused/);
 assert.equal((await read()).automation.inbox.length,0);
 await page.unroute('**/intake-state.txt');
 assert.deepEqual(await Promise.all([attempt(),attempt()]),['','']);
 assert.equal(await attempt(),'');
 assert.equal((await read()).automation.inbox.length,1);
 await btn('Pause all intake').click();await btn('Resume all intake').waitFor();
 assert.match(await attempt(),/Paused/);
 await btn('Resume all intake').click();await btn('Pause all intake').waitFor();
 assert.deepEqual(errors,[]);
 console.log('Per-source pause, persisted global controls and duplicate retry suppression passed.');
}
run().catch(async e=>{console.error(e);if(browser && page)console.error((await page.locator('body').innerText()).slice(0,600));process.exitCode=1;}).finally(async()=>{await browser?.close();await stop();});
