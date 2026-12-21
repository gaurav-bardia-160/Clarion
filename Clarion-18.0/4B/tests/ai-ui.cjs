const {chromium}=require('playwright-core');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {resolve}=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const assert=require('node:assert/strict');

(async()=>{
 const port=50000+require('node:crypto').randomInt(12000),url='http://127.0.0.1:'+port+'/';
 if(require('fs').existsSync(require('path').join(require('os').tmpdir(),'ClareonTest-'+port)))throw Error('Existing company. Choose a clean test port.');
 const server=spawn(resolve(process.argv[2]),['--no-browser','--workspace-port',String(port)],{windowsHide:true});
 let browser;
 try{
  for(let i=0;i<60;i++){
   try{if((await fetch(url)).ok)break;}catch{}
   if(server.exitCode!==null)throw Error('Clareon closed during startup.');
   await delay(250);
  }
  let token='';
  const native=async(path,data)=>{
   const res=await fetch(url+path,{method:'POST',headers:{Origin:url.slice(0,-1),'X-Clareon':'1','X-Session':token,'Content-Type':'application/json'},body:JSON.stringify(data)});
   return res.json();
  };
  assert((await native('local-ai',{op:'status'})).error);
  const password='Synthetic AI UI passphrase';
  if((await native('company',{op:'status'})).setup)
    assert((await native('company',{op:'setup',name:'test-owner',password})).ok);
  token=(await native('company',{op:'login',name:'test-owner',password})).token;
  assert(token);assert.equal((await native('company',{op:'ai-setting',enabled:'no'})).enabled,false);
  assert((await native('local-ai',{op:'start',task:'extract',source:'Invoice test'})).error);
  browser=await chromium.launch({executablePath:process.env.CLAREON_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:390,height:850}});
  const outside=[];
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
   if(route.request().url().startsWith(url)||route.request().url().startsWith('data:'))return route.continue();
   outside.push(route.request().url());
   return route.abort();
  });
  await page.goto(url+'#overview');
  assert.equal(await page.getByText('Clarion AI Assistant',{exact:true}).count(),0);
  await page.goto(url+'?company');
  await page.getByLabel('Employee ID').fill('test-owner');
  await page.locator('input[name=password]').fill(password);
  const button=name=>page.getByRole('button',{name,exact:true});
  await button('Sign in').click();
  await button('Enable local AI').click();
  await button('Disable local AI').waitFor();
  await button('Open company records').click();
  await page.getByText('Clarion AI Assistant',{exact:true}).click();
  await page.locator('#main').getByText('AI Transparency Centre',{exact:true}).click();
  await button('Load protected activity').click();
  await page.goto(url+'?company');
  await page.getByLabel('Employee ID').fill('test-owner');
  await page.locator('input[name=password]').fill(password);
  await button('Sign in').click();
  await button('Open company records').click();
  await page.evaluate(()=>{location.hash='intake';});
  const input=page.getByLabel('Paste text',{exact:true});
  await input.fill('Technical specification. SKU ZQ-901. The housing spans 80 mm across. Cable socket uses an M14 connector.');
  await button('Analyse text').click();
  await page.getByText('Analyse source evidence',{exact:true}).first().click();
  await button('Check source and extract candidates').first().click();
  await page.getByText('Suggested type · spec',{exact:true}).waitFor({timeout:100000});
  assert.match(await page.locator('[data-ai-output]').first().innerText(),/ZQ-901/);
  assert.equal(await page.evaluate(async()=>(await RelayMemory.load('work')).records.length),0);
  await button('Check source and extract candidates').first().click();
  await page.waitForFunction(async()=>(await ClareonCompany.hybrid('history')).items.some(r=>r.status==='Cache hit'));
  await page.getByText('Suggested type · spec',{exact:true}).waitFor({timeout:5000});
  assert.equal(await page.evaluate(async()=>(await ClareonCompany.hybrid('history')).local.filter(r=>r.task==='fields').length),1);
  console.log('Repeated evidence reused with one inference.');
  await page.evaluate(()=>{location.hash='overview';});
  await button('Run offline demo').click();
  await page.getByText('Live local AI demonstration',{exact:true}).click();
  const demo=page.locator('[data-ai-form=demo]');
  await demo.locator('[name=conversation]').fill('Order number RN-821. Customer: Silver Parts. SKU GY-918. Original 12 pcs, now final 8 pcs. Delivery should arrive by 2027-02-11.');
  await demo.locator('[name=invoice]').fill('Invoice number MK-423. Supplier: Wren Engineering. Order number RN-821. SKU GY-918. Quantity: 12. Subtotal USD 42.00. Tax 0.00. Total USD 42.00.');
  await demo.getByRole('button',{name:'Analyse conversation and check invoice'}).click();
  const demoOutput=demo.locator('[data-ai-output]');
  await demoOutput.getByText(/Qwen called live/).waitFor({timeout:90000});
  assert.match(await demoOutput.innerText(),/RN-821.*GY-918/);
  assert.match(await demoOutput.innerText(),/Documented revision.*12 pcs, now final 8 pcs/);
  assert.doesNotMatch(await demoOutput.innerText(),/No linked finding verified/);
  assert.match(await demoOutput.innerText(),/Draft correction/);
  assert.equal(await page.evaluate(async()=>(await RelayMemory.load('work')).records.length),0);
  const elapsed=await demoOutput.locator('p').filter({hasText:/Elapsed/}).innerText();
  assert(Number(elapsed.match(/([\d.]+) seconds/)?.[1])<180);
  console.log('Live demo '+elapsed);
  assert.doesNotMatch(await demoOutput.locator('p').filter({hasText:/Restricted local preview/}).innerText(),/Silver Parts|Wren Engineering/);
  await button('Close demo').click();
  const cancel=await native('local-ai',{op:'start',task:'extract',source:'Synthetic cancellation check'});
  assert.ok(cancel.id);
  assert((await native('local-ai',{op:'cancel',id:cancel.id})).cancelled);
  let observed;
  for(let i=0;i<45;i++){
   observed=(await native('local-ai',{op:'poll',id:cancel.id})).status;
   if(observed==='Cancelled')break;
   await delay(250);
  }
  assert.equal(observed,'Cancelled');
  await page.evaluate(()=>{location.hash='overview';});
  await page.getByText('Clarion AI Assistant',{exact:true}).click();
  await page.locator('#main').getByText('AI Transparency Centre',{exact:true}).click();
  await button('Load protected activity').click();
  const history=page.locator('[data-ai-history-output]');
  await history.getByText(/fields.*Completed/).first().waitFor();
  await history.getByText(/extract.*Cancelled/).first().waitFor();
  assert.doesNotMatch(await history.innerText(),/Brent Engineering|ZQ-901/);
  assert.deepEqual(outside,[]);
  assert.deepEqual(errors,[]);
  console.log('Passed protected opt-in and actual local inference from staged intake. Cancellation and metadata-only transparency passed. No saved records and no outbound browser requests.');
 }finally{
  await browser?.close();
  if(server.exitCode===null){const exited=once(server,'exit');server.kill();await exited;}
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
