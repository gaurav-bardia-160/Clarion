const {chromium}=require("playwright-core"),{spawn}=require("child_process");
require("fs").mkdirSync("build",{recursive:true});
const server=spawn(process.execPath,['serve.cjs','47896'],{windowsHide:true});
(async()=>{
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try {
const page=await browser.newPage();
const url='http://127.0.0.1:47896/';
await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
page.on("pageerror",e=>{console.error(e.message);process.exitCode=1});
page.setDefaultTimeout(4000);
await page.goto(url+'#desk');
const btn=name=>page.getByRole('button',{name,exact:true}).first();
await btn('Try a linked example').click();await btn('Return to working records').waitFor();
const check=async (name,width)=>{
await page.setViewportSize({width,height:800});
const result=await page.evaluate(()=>[document.documentElement.scrollWidth,...[...document.querySelectorAll("main *")].filter(e=>e.clientWidth>0 && e.scrollWidth>e.clientWidth+3 && !['auto','scroll'].includes(getComputedStyle(e).overflowX) && !e.closest('.table-wrap,pre,textarea,input,select,.filter,.nav') ).slice(-8).map(e=>[e.tagName+'.'+e.className,(e.textContent||'').trim().slice(0,20),e.scrollWidth-e.clientWidth])]);
if(result.length>1 ||result[0]>width){console.log(name,width,JSON.stringify(result));process.exitCode=1}
if ((width===320||width===1280)&&['desk','overview','documents','guided','demo','invoice','records','transactions','verification'].includes(name)) await page.screenshot({path:'build/'+name+width+'.png'});
};
for (let name of ['desk','documents','transactions','records','verification','planning','suppliers','impact','actions','commitments','handover','guides','privacy','intake','my-work','assistant','financial','overview']){
await page.goto(url+'#'+name); await page.waitForTimeout(70);
for(let width of [1280,768,390,320])await check(name,width);
}
await btn('Guided commands').click();for(let w of [1280,320])await check('guided',w);
await btn('Run offline demo').click();await page.locator('[data-show]').waitFor();
for(let w of [1280,320])await check('demo',w);
await btn('Close demo').click();
await page.goto(url+'#desk');await btn('Draft sales invoice').click();
for(let w of [1280,390,320])await check('invoice',w);
if(!process.exitCode)console.log('No overflow or page errors across 18 routes at four widths and seven guided, demo and invoice views.');
}finally{await browser.close();server.kill();}
})().catch(e=>{server.kill();console.error(e);process.exitCode=1})