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
 for(const title of ['Create owner','Sign in']){
   await page.getByLabel('Employee ID',{exact:true}).fill('pilot-admin');
   await page.locator('input[name=password]').first().fill('Temporary demo workspace');
   await btn(title).click();await btn(title).waitFor({state:'detached'});
 }
 await btn('Enable local AI').click();await btn('Disable local AI').waitFor();
 await page.getByLabel('Disclosure mode').selectOption({label:'Approval Required'});
 await btn('Save privacy policy').click();
 await page.locator('input[name=policy][value="1"]').waitFor({state:'attached'});
 await btn('Open company records').click();
 await btn('Run offline demo').click();await text('Live local AI demonstration').click();
 await btn('Load competition example').click();
 if(process.env.CLAREON_MEMORY){
   const cdp=await browser.newBrowserCDPSession();
   const ids=(await cdp.send('SystemInfo.getProcessInfo')).processInfo.map(i=>i.id);
   monitor=spawn(process.env.CLAREON_TEST_SHELL||'powershell.exe',['-NoProfile','-File','tests/memory.ps1',String(server.pid),ids.join(',')],{windowsHide:true});
   monitor.stdout.on('data',s=>process.stdout.write(s));
   monitor.stderr.on('data',s=>process.stderr.write(s));
 }
 const start=performance.now();
 await btn('Analyse conversation and check invoice').click();
 const demo=page.locator('[data-ai-form=demo]');
 await demo.getByText(/Qwen called live/).waitFor({timeout:95000});
 console.log('Local evidence stage ms',Math.round(performance.now()-start));
 const output=demo.locator('[data-ai-output]');
 assert.match(await output.innerText(),/4 extra units · USD 14.00/);
 await output.locator('[data-sample-comparison] summary').first().click();
 assert.match(await output.locator('[data-sample-comparison]').innerText(),/GY-918.*8 units/);
 assert.match(await output.locator('[data-sample-comparison]').innerText(),/Pine Ridge Tools.*late/);
 await btn('Inspect restricted request').click();
 const body=output.locator('pre').first();const outbound=await body.innerText();
 assert.doesNotMatch(outbound,/Wren|GY-918|RN-821|MK-423|Silver|USD|14\.00/);
 await btn('Approve this rehearsal').click();await btn('Run offline simulation').click();
 await text('Simulated response · No data transmitted').waitFor();
 await btn('Interpret with local Qwen').click();
 const guidance=output.getByText(/Qwen suggestion for review/);
 await guidance.waitFor({timeout:95000});
 console.log('Total through interpretation ms',Math.round(performance.now()-start),await guidance.innerText());
 await btn('View protected history').click();
 await output.getByText(/Integrity checked/).waitFor();
 const search=output.getByLabel('Search AI history');await search.fill('Approved rehearsal');
 const list=output.locator('.hy-history details');assert.equal(await list.count(),1);await list.locator('summary').click();
 assert((await list.innerText()).includes(outbound));
 await search.fill('');await output.getByLabel('Activity type').selectOption({label:'Simulation'});
 assert.equal(await list.count(),1);await list.locator('summary').click();
 assert.match(await list.innerText(),/Qwen3.5-4B/);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Mobile overflow');
 await page.screenshot({path:'build/connected-mobile.png'});
 await btn('Close demo').click();
 assert.equal(await page.evaluate(async()=>(await RelayMemory.load('work')).records.length),0);
 await page.evaluate(async()=>{const keys={orderId:'TX-331',sku:'LK-17',supplier:'Glen',currency:'USD'};
   const pairs=[['order',{...keys,quantity:'8',customer:'Testing'}],['invoice',{...keys,quantity:'12',invoiceId:'BI-874',subtotal:'42',total:'42',tax:'0'}],['quote',{...keys,quoteId:'QU-901',unitPrice:'3.50'}]];
   await RelayMemory.write('work',file=>RelayMemory.save(file,pairs.map(([kind,fields])=>RelayImpact.makeRecord(kind,fields))));
 });
 await page.reload();await page.getByLabel('Employee ID',{exact:true}).fill('pilot-admin');
 await page.locator('input[name=password]').first().fill('Temporary demo workspace');
 await btn('Sign in').click();await btn('Open company records').click();await text('Clarion AI Assistant').click();
 const form=page.locator('[data-ai-form=route]');
 await form.locator('textarea').fill('Why is this supplier invoice unusually expensive?');
 const option=await form.locator('select option').filter({hasText:'BI-874'}).first().getAttribute('value');
 await form.locator('select').selectOption(option);
 await btn('Suggest an operation').click();await btn('Run reviewed operation').click();
 await form.getByText(/Financial comparison.*14/).waitFor();
 await btn('Inspect restricted request').click();await btn('Discard request').click();
 await text('Request withdrawn.').waitFor();await text('Review a multi-product conversation').click();
 await page.locator('textarea[name=chat]').fill('SKU DD-71 12 pcs\nSKU PT-5 11 pcs\nSKU DD-71 now 14 pcs');
 await btn('Review product lines').click();await page.getByText(/DD-71 · 14 units/).waitFor();
 console.log('UI clicks including setup and follow-up',clicks);assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
 console.log('Passed local Qwen, quote comparison, preview, approval, simulated response, Qwen context, protected history, exact request, mobile width, protected investigation and multi-product UI. Zero browser egress attempts.');
}
main().catch(async e=>{console.error(e,errors);if(page)console.error((await page.locator('body').innerText()).slice(0,1600));process.exitCode=1;}).finally(async()=>{
 await browser?.close();if(server?.exitCode===null){const closed=once(server,'exit');server.kill();await closed;}
 if(monitor?.exitCode===null)await once(monitor,'exit');
});
