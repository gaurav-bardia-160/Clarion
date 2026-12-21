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
 await page.getByLabel('Offline adapter and model').selectOption('evidence-fixture');
 await btn('Apply rehearsal settings').click();
 await page.locator('input[name=policy][value="2"]').waitFor({state:'attached'});
 await btn('Open company records').click();
 await btn('Run offline demo').waitFor();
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
 await btn('Inspect restricted request').click();await btn('Minimise with local Qwen').click();
 await form.getByText(/Qwen identified commercial|Prepare a fresh request|Inspect a fresh request/).first().waitFor({timeout:95000});
 console.log('Local privacy pass',await page.evaluate(async()=>(await ClareonCompany.hybrid('history')).local.map(r=>[r.task,r.status,r.duration,r.inputTokens,r.tokens])));
 const body=await form.locator('pre').first().innerText();assert(!body.includes('quantity-conflict'));assert.match(body,/exception/);
 await btn('Approve this rehearsal').click();await btn('Run offline simulation').click();
 await form.getByText(/Review customer delivery proof/).waitFor();
 await btn('View protected history').click();
 await form.getByText(/Integrity checked/).waitFor();
 const start=page.waitForEvent('download');await btn('Export audit commitment').click();
 const dl=await start;
 const commitment=fs.readFileSync(await dl.path(),'utf8');
 assert.equal(dl.suggestedFilename(),'clareon-'+require('crypto').createHash('sha256').update(commitment).digest('hex')+'.json');
 assert(!commitment.includes('Testing'));assert.equal(JSON.parse(commitment).attempts,1);
 await text('Review a multi-product conversation').click();
 await page.locator('input[name=speaker]').fill('Pat');
 await page.locator('textarea[name=chat]').fill('Pat: SKU AD-20 8 pcs\nOther: SKU AD-20 now 100 pcs\nPat: replace SKU AD-20 with SKU QF-98 7 units');
 await btn('Review product lines').click();await page.getByText(/QF-98 · 7 units/).first().waitFor();
 await text('Customer delivery proof').click();
 const proof=page.locator('[data-ai-form=proof]');
 await proof.locator('select').selectOption({index:1});
 for(const [name,value] of Object.entries({recipient:'Test consignee',reference:'POD-814',date:'2026-01-01',units:'6'}))await proof.locator('[name='+name+']').fill(value);
 await btn('Request delivery review').click();
 await proof.getByText(/Held for independent review/).waitFor();
 assert(!await page.evaluate(async()=>(await RelayMemory.load('work')).deliveryProofs?.length));
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
 console.log('Saved order and invoice. Local Qwen sensitivity review, stricter rebuilt request, second adapter, history hash, speaker substitution and held delivery proof passed. No external browser requests.');
}
main().catch(async e=>{console.error(e,errors);if(page)console.error((await page.locator('body').innerText()).slice(0,1600));process.exitCode=1;}).finally(async()=>{
 await browser?.close();if(server?.exitCode===null){const closed=once(server,'exit');server.kill();await closed;}
 if(monitor?.exitCode===null)await once(monitor,'exit');
});
