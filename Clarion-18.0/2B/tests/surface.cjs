const assert=require('node:assert/strict');
const {chromium}=require('playwright-core'),{spawn}=require('node:child_process'),fs=require('node:fs'),{once}=require('node:events'),os=require('node:os'),path=require('node:path');
const delay=require('node:timers/promises').setTimeout;
const port=String(50000+require('node:crypto').randomInt(12000)),url='http://127.0.0.1:'+port+'/';
if(fs.existsSync(path.join(os.tmpdir(),'ClareonTest-'+port)))throw Error('Use an isolated port');
let browser,page,server,monitor;
const errors=[],blocked=[];
async function main(){
 server=spawn(process.argv[2],['--workspace-port',port,'--no-browser'],{windowsHide:true});
 for(let i=0;i<65;i++){try{if((await fetch(url)).ok)break;}catch{}await delay(150);}
 browser=await chromium.launch({executablePath:process.env.CLAREON_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 page=await browser.newPage({viewport:{width:390,height:850}});page.setDefaultTimeout(9000);
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>{
   if(route.request().url().startsWith(url)||route.request().url().startsWith('data:'))return route.continue();
   blocked.push(route.request().url());return route.abort();
 });
 const btn=name=>page.getByRole('button',{name,exact:true}).first();
 const text=name=>page.getByText(name,{exact:true}).first();
 let clicks=0;await page.exposeFunction('countClick',()=>{clicks++});await page.addInitScript(()=>document.addEventListener('click',()=>window.countClick(),true));
 await page.goto(url+'?company');
 await page.setViewportSize({width:1366,height:768});
 assert.equal(await page.title(),'Clarion — From Documents to Decisions');
 const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
 const nav=page.locator('#navigation');
 await page.locator('input[name="company"]').fill('Iris Works');
 for(const title of ['Create owner','Sign in']){
   await page.getByLabel('Employee ID',{exact:true}).fill('pilot-admin');
   await page.locator('input[name=password]').first().fill('Temporary demo workspace');
   await btn(title).click();await btn(title).waitFor({state:'detached'});
 }
 await page.locator('.admin-index').waitFor();assert(await page.getByText('About Clarion',{exact:true}).count());await page.locator('.admin-index summary').filter({hasText:'Team and policy'}).click();
 await btn('Go to Employee directory').click();assert(await page.locator('.setting-stack section:focus').count());
 await btn('Open company records').click();
 await page.locator('#ask-input').waitFor();
 assert.equal(await page.locator('.indicators').count(),0);assert(await fits());
 assert(await nav.evaluate(n=>n.scrollHeight<=n.clientHeight+1));
 await page.setViewportSize({width:1280,height:800});
 await page.evaluate(()=>document.documentElement.style.zoom='200%');
 assert(await fits(),'Protected header at double zoom');
 await page.evaluate(()=>document.documentElement.style.zoom='');
 await page.setViewportSize({width:1366,height:768});
 await btn('Toggle sidebar').click();assert(await page.locator('body.rail').count());
 await nav.locator('summary[title=Operations]').click();await nav.locator('[href="#planning"]').click();
 await page.locator('h1').filter({hasText:'Scenario planning'}).waitFor();
 await nav.locator('[href="#overview"]').click();
 await page.locator('#ask-input').fill('What needs attention?');await btn('Open question in assistant').click();
 const question=page.locator('#main [name=question]');await question.waitFor();assert.equal(await question.inputValue(),'What needs attention?');
 await btn('Suggest an operation').click();await btn('Run reviewed operation').click();
 await page.locator('#main [data-ai-form=route] [data-ai-output]').getByText(/Review open business cases/).first().waitFor();
 await nav.locator('[href="#overview"]').click();await btn('Try a linked example').click();
 await page.locator('.indicators').waitFor();assert(await page.locator('.indicator b').first().textContent()!=='0');
 await btn('Review notifications').click();await page.locator('#alerts[open] .quick').first().waitFor();await page.keyboard.press('Escape');
 await page.keyboard.press('Control+k');await page.locator('#finder-query').fill('PC-994');
 await page.locator('#finder-results h3').first().waitFor();await btn('Close search').click();
 await btn('Lock').click();await btn('Sign in').waitFor();
 await page.goto(url);await btn('Try a linked example').click();await page.locator('.indicators').waitFor();
 await page.goto(url+'#financial');await page.locator('[data-watch-filter]').waitFor();
 await page.setViewportSize({width:1366,height:820});await page.screenshot({path:'build/finance.png'});
 const finding=page.locator('[data-finding]:visible').first();await finding.locator('summary').click();
 await finding.locator('[name=note]').fill('Cross-checked statement');await finding.locator('[name=status]').selectOption('Resolved');
 await finding.locator('button').last().click();await page.getByText(/Review recorded/).first().waitFor();
 await page.locator('[data-watch-filter]').selectOption('Closed');assert.equal(await page.locator('[data-finding]:visible').count(),1);
 await page.locator('[data-watch-bank] textarea').fill('missing,USD,-10');await btn('Compare statement').click();
 await page.locator('[data-watch-bank] pre').filter({hasText:'Missing ledger entry'}).waitFor();
 page.once('dialog',d=>d.accept());await btn('Save for monitoring').click();
 await page.getByText(/Statement saved for review/).first().waitFor();await page.getByText('Bank entry needs reconciliation',{exact:true}).waitFor();
 page.once('dialog',d=>d.accept());await btn('Forget saved batch (1)').click();await page.getByText(/Saved statement batch removed/).first().waitFor();
 for(const width of [320,390,768,1366]){await page.setViewportSize({width,height:750});assert(await fits(),String(width));}
 console.log('Financial queue, review, bank statement and four widths passed');
 await page.goto(url+'#planning');const table=page.locator('.quote-board');await table.waitFor();
 assert.match(await table.innerText(),/Restricted/);
 await table.locator('th button').first().click();assert.equal(await table.locator('th').first().getAttribute('aria-sort'),'ascending');
 await page.goto(url+'#verification');await page.locator('.reconcile-line').waitFor();assert.equal(await page.locator('.variance strong').first().innerText(),'2');
 await page.locator('.ask-context').click();await question.waitFor();assert.equal(await question.inputValue(),'Verify this invoice');
 assert(await page.locator('#rules-ask select').inputValue());await btn('Suggest an operation').click();
 await page.locator('#rules-ask .business-link').waitFor();
 await page.goto(url+'#overview');await btn('Run offline demo').click();
 await btn('Next step').click();await page.locator('.revision-exhibit').waitFor();assert.match(await page.locator('.revision-exhibit').innerText(),/8 units/);
 for(let i=0;i<3;i++)await btn('Next step').click();
 await btn('Approve corrected sample as reviewer').click();
 await page.getByText(/Sample approval recorded by Sample reviewer/).waitFor();await btn('Next step').click();
 await btn('Restart demo').click();await btn('Next step').waitFor();
 await btn('Close demo').click();await btn('Return to working records').click();
 await page.locator('#ask-input').waitFor();
 assert.equal(await page.evaluate(async()=>(await RelayMemory.load('work')).records.length),0);
 await page.evaluate(async()=>{
 const order=RelayImpact.makeRecord('order',{orderId:'QA-102',sku:'QR-11',quantity:'3'});
 const inbox=['Gmail','File'].map((channel,i)=>({status:'Open',id:'g'+i+':0',analysis:{candidates:[{record:order,missing:[]}]},name:'Packet-'+i,input:{origin:{channel}},reasons:[]}));
 await RelayMemory.write('work',file=>({...file,automation:{...file.automation,inbox}}));
 });
 await page.goto(url+'#intake');await page.reload();
 const query=page.locator('[data-queue-query]');await query.waitFor();
 await query.fill('Packet-1');assert.equal(await page.locator('.inbox-panel details.issue').count(),1);
 await query.fill('');await page.locator('[data-queue-channel]').selectOption('Gmail');
 assert.equal(await page.locator('.inbox-panel details.issue').count(),1);
 await btn('Toggle sidebar').click();await page.reload();await page.locator('body.rail').waitFor();await btn('Toggle sidebar').click();
 for(const width of [320,390,768,1366]){await page.setViewportSize({width,height:750});assert(await fits(),String(width));}
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
 console.log('Company navigation, 1366px sidebar fit, assistant handoff and confirmed operation, alerts, search, quote sorting, discrepancy, linked context, Hindi revision, sample reviewer approval, demo reset, Clarion identity, source and inbox filters, persistent collapse and four widths passed. No browser egress.');
}
main().catch(async e=>{console.error(e,errors);if(page)console.error((await page.locator('body').innerText()).slice(0,1600));process.exitCode=1;}).finally(async()=>{
 await browser?.close();if(server?.exitCode===null){const closed=once(server,'exit');server.kill();await closed;}
 if(monitor?.exitCode===null)await once(monitor,'exit');
});
