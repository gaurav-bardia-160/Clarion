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
 const company=page.locator('[data-team-form=setup] input[name=company]');
 await company.fill('Discard this');await btn('Cancel setup').click();await page.waitForURL(url);
 await page.goto(url+'?company');assert.equal(await company.inputValue(),'');await company.fill('Private Coast');
 for(const title of ['Create owner','Sign in']){
   await page.getByLabel('Employee ID',{exact:true}).fill('pilot-admin');
   await page.locator('input[name=password]').first().fill('Temporary demo workspace');
   await btn(title).click();await btn(title).waitFor({state:'detached'});
 }
 await page.locator('.admin-intro').waitFor();
 const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
 assert(await fits(),'settings overflow');
 assert.equal(await page.locator('progress[max="5"]').getAttribute('value'),'2');
 const nav=await page.locator('[data-admin-nav] option').allTextContents();console.log(nav.join(' / '));assert(nav.length>=18);
 const settings=page.locator('[data-team-form=admin-profile]');
 await settings.locator('[name=currency]').selectOption('GBP');
 await settings.locator('[name=language]').selectOption('Hindi');
 await settings.locator('[name=support]').fill('desk@example.invalid');
 await btn('Save company settings').click();await page.getByText(/Configured contact/).first().waitFor();
 assert.equal(await settings.locator('[name=currency]').inputValue(),'GBP');
 await page.locator('[data-search=person]').fill('nobody');
 await page.locator('[data-empty=person]').waitFor();
 await page.locator('[data-search=person]').fill('pilot');
 await page.locator('[data-index=person]').first().waitFor();
 const search=page.locator('[data-search=topic]');await search.fill('Gmail integration');
 assert.equal(await page.locator('[data-index=topic]:visible').count(),1);
 await btn('Help with financial controls').click();await page.locator('[data-index=topic][open]').first().waitFor();
 const support=page.locator('[data-team-form=support-preview]');
 assert.equal(await support.locator('option').count(),4);
 await support.locator('input[name=subject]').fill('A test <img>');
 await support.locator('textarea').fill('No confidential details');
 await btn('Preview support request').click();
 const report=page.locator('[data-support]');await report.locator('pre').waitFor();
 assert((await report.innerText()).includes('<img>'));assert(await report.locator('button').isDisabled());
 await report.locator('input').check();assert(await report.locator('button').isEnabled());
 const download=page.waitForEvent('download');await report.locator('button').click();assert.equal((await download).suggestedFilename(),'Clarion-support.txt');
 await btn('Check model and prepare diagnostics').click();
 const diag=page.locator('[data-diagnostics]');await diag.locator('pre').waitFor({timeout:60000});
 const content=await diag.locator('pre').innerText(),data=JSON.parse(content);
 assert(data.installed&&data.modelIntegrity==='Verified'&&!data.cloud&&!data.remoteUpdates);
 assert(!/Coast|example.invalid|pilot-admin|workspace|token|Temporary|password/i.test(content));assert(await diag.locator('button').isDisabled());assert(await fits());
 await btn('Open company records').click();await btn('Try a linked example').click();
 page.once('dialog',d=>d.accept());await btn('Reset demonstration').click();await btn('Return to working records').click();
 await btn('Try a linked example').waitFor();
 assert.equal((await page.evaluate(async()=>(await RelayMemory.load('work')).records)).length,0);
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
 console.log('390px cancellation, onboarding, navigation, profile, search, context help, review-gated support download, Qwen digest, filtered diagnostics, demo reset and return to zero live records passed. No external browser requests.');
}
main().catch(async e=>{console.error(e,errors);if(page)console.error((await page.locator('body').innerText()).slice(0,1600));process.exitCode=1;}).finally(async()=>{
 await browser?.close();if(server?.exitCode===null){const closed=once(server,'exit');server.kill();await closed;}
 if(monitor?.exitCode===null)await once(monitor,'exit');
});
