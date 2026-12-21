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

 await page.goto(url+'#intake');
 await page.getByText('Start with one record',{exact:true}).waitFor();
 await page.getByText('Import and setup guide',{exact:true}).click();
 await page.getByText('Device and company setup',{exact:true}).click();
 await page.getByText(/16 GB is recommended/).first().waitFor();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.getByText('Device and company setup',{exact:true}).click();
 const source='Purchase Order,Customer,SKU,Quantity,Needed By,Currency,Note\nPO-T790,Ashpoint Works,CR-8,15,2027-07-01,INR,indigo-example';
 await page.evaluate(()=>{window.testClicks=0;document.addEventListener("click",e=>{if(e.isTrusted)window.testClicks++},true)});
 const tic=performance.now();
 await page.getByLabel('Choose business files').setInputFiles({name:'order.csv',mimeType:'text/csv',buffer:Buffer.from(source)});
 await page.locator('[data-retain-text]').selectOption('7');
 await page.locator('[data-business="confirm-import"]').click();
 await page.waitForFunction(async()=>!!(await RelayMemory.load('work')).sourceEvidence?.length);
 console.log('One file through reviewed save with retained source ms',Math.round(performance.now()-tic));
 console.log('Trusted click events during automated file input through save',await page.evaluate(()=>window.testClicks));
 await page.reload();
 await page.goto(url+'#transactions');
 await page.getByText('Read retained text',{exact:true}).click();
 assert((await page.locator('.letter-text').first().innerText()).includes('indigo-example'));
 assert(await page.evaluate(()=>RelayBusiness.findRecords('indigo-example').length===1));
 assert(await page.evaluate(()=>RelayBusiness.findRecords('semantic test',pool=>pool.map(r=>r.i)).length>0));
 assert.equal(await page.evaluate(()=>RelayBusiness.findRecords('source: indigo-example').length),1);
 await page.getByRole('heading',{name:'Current approved documents'}).waitFor();
 await btn('Draft sales invoice').click();
 await page.getByLabel('Tax %').fill('5');
 await page.locator('.document-editor input[name=price0]').fill('7.60');
 await page.locator('.document-editor input[name=seller]').fill('Carbon Goods');
 await page.locator('.document-editor input[name=sellerTax]').fill('27AAFCI7403K1Z0');
 await btn('Save draft for review').click();
 await page.getByLabel('Document reviewer').waitFor();
 await page.getByText(/Seller GSTIN checksum mismatch/).first().waitFor();
 console.log('GSTIN warning rendered on saved draft');

 await page.evaluate(async()=>{
   await RelayMemory.write('work',file=>RelayMemory.save(file,[RelayImpact.makeRecord('order',{...file.records[0].fields,quantity:'18'})]));
 });
 await page.goto(url+'#transactions');await page.reload();
 await page.getByText('Affected documents · 1',{exact:true}).click();
 await page.getByRole('button',{name:/SI-00001 · Draft/}).waitFor();
 await page.getByRole('button',{name:/Prepare corrected draft/}).first().click();
 assert.equal(await page.getByLabel('Quantity',{exact:true}).inputValue(),'18');
 const originalDraft=await page.evaluate(async()=> (await RelayMemory.load('work')).documents);
 assert.equal(originalDraft.length,1);
 assert.equal(originalDraft[0].status,'Draft');
 console.log('Order revision identifies affected documents and prepares replacement quantities without saving or changing approvals.');
 await page.goto(url+'#overview');
 await page.locator('summary').filter({hasText:'Daily briefing'}).click();
 await page.locator('[data-mode="Finance"]').click();
 await page.getByText('Selected · Finance',{exact:true}).waitFor();
 await page.evaluate(async()=>RelayMemory.write('work',file=>({...file,sourceEvidence:['Gmail','WhatsApp'].map((channel,i)=>({...file.sourceEvidence[0],name:'Evidence '+i,origin:{channel,sender:'North'},text:'common source '+i}))})));
 await page.reload();
 await page.waitForFunction(()=>RelayBusiness.findRecords('source: common').length===2);
 assert.deepEqual(await page.evaluate(()=>['email','message'].map(k=>RelayBusiness.findRecords(k+': common',rows=>rows.map(r=>r.i)).map(r=>r.title))),[['Evidence 0'],['Evidence 1']]);
 console.log('Scoped Gmail, WhatsApp and retained document searches passed, including optional ranker.');
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
 console.log('Passed first-run guidance, source retention, search and timeline after reload, revised-order shortcut, and selectable finance briefing at 390px.');
}
main().catch(async e=>{console.error(e,errors);if(page)console.error((await page.locator('body').innerText()).slice(-850));process.exitCode=1;}).finally(async()=>{
 await browser?.close();if(server?.exitCode===null){const closed=once(server,'exit');server.kill();await closed;}
});
