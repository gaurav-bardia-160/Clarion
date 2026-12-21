const {chromium}=require('playwright-core');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const assert=require('node:assert/strict');
const delay=require('node:timers/promises').setTimeout;
(async()=>{
 const fs = require('node:fs');
 const baseline = process.argv[2]==='17.0'?'previous-17.0.exe':process.argv[2]==='16.0'?'previous-16.0.exe':process.argv[2]==='15.0'?'previous-15.0.exe':process.argv[2]==='14.2'?'previous-14.2.exe':process.argv[2]==='14.1' ? 'previous-14.1.exe' : process.argv[2]==='14.0' ? 'previous-14.0.exe' : process.argv[2]==='13.9' ? 'previous-13.9.exe' : process.argv[2]==='13.8' ? 'previous-13.8.exe' : process.argv[2]==='13.7' ? 'previous-13.7.exe' : process.argv[2]==='13.6.1' ? 'previous-13.6.1.exe' : process.argv[2]==='13.5.1' ? 'previous-13.5.1.exe' : process.argv[2]==='13.1' ? 'previous-13.1.exe' : process.argv[2]==='13.0' ? 'previous-13.0.exe' : process.argv[2]==='12.13' ? 'previous-12.13.exe' : process.argv[2]==='12.8' ? 'previous-12.8.exe' : process.argv[2]==='12.3' ? 'previous-12.3.exe' : process.argv[2] === '12.2' ? 'previous-12.2.exe' : process.argv[2] === '12.1' ? 'previous-12.1.exe' : 'previous-12.0.exe';
 if (!fs.existsSync('build/'+baseline)) throw new Error('Place '+baseline+' in build before running this check.');
 const browser=await chromium.launch({executablePath:process.env.CLAREON_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const page=await browser.newPage({viewport:{width:375,height:820}});
 page.setDefaultTimeout(9000);
 const url='http://127.0.0.1:47883/';
 await page.route('**/*',route=>route.request().url().startsWith(url)?route.continue():route.abort());
 try {
 for (const filename of ['../build/'+baseline,'Clareon-Offline.exe']) {
 const start=performance.now();
 const server=spawn(!filename.includes('previous') && process.argv[3] ? process.argv[3] : './outputs/'+filename,['--no-browser','--workspace-port','47883'],{windowsHide:true});
 try {
 for(let n=0;n<40;n++){try{if((await fetch(url)).ok)break}catch{}await delay(125)}
 await page.goto('about:blank');await page.goto(url+'#records');
 await page.getByRole('heading',{name:'Business records',exact:true}).waitFor({timeout:9000});
 console.log(filename.includes("previous")?process.argv[2]:process.argv[3]||filename,Math.round(performance.now()-start),'ms to records view');
 console.log('Launcher working set',require('child_process').execFileSync('powershell.exe',['-NoProfile','-Command','(Get-Process -Id '+server.pid+').WorkingSet64'],{encoding:'utf8',windowsHide:true}).trim());
 if(filename.includes('previous'))await page.evaluate(async()=>{
 const row=RelayImpact.makeRecord('invoice',{invoiceId:'MIG-817',supplier:'Maple Test',total:'101.27'});
 await RelayMemory.write('work',file=>RelayMemory.save(file,[row]));
 });
 else {
 await delay(10000);
 console.log('10s idle launcher working set, private bytes, total CPU seconds',require('child_process').execFileSync('powershell.exe',['-NoProfile','-Command','$p=Get-Process -Id '+server.pid+'; Write-Output "$($p.WorkingSet64) $($p.PrivateMemorySize64) $($p.CPU)"'],{encoding:'utf8',windowsHide:true}).trim());
 assert.deepEqual(await page.evaluate(()=>[ClareonBrand.edition,ClareonOperations.edition.name,ClareonOperations.edition.cloud,ClareonOperations.edition.entitlement]),['Hybrid','Hybrid',false,null]);
 assert.equal(await page.evaluate(async()=>(await RelayMemory.load('work')).records.find(r=>r.label==='MIG-817').fields.total),'101.27');
 await page.goto(url+'#privacy');
 await page.locator('.privacy-body pre').waitFor({timeout:5000});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.goto(url+'#desk');
 await page.getByRole('button',{name:'Try a linked example'}).first().click();
 await page.getByRole('button',{name:'Draft sales invoice'}).first().click();
 await page.locator('.document-editor').waitFor();
 console.log('Prefilled nonempty document fields',await page.locator('.document-editor input:not([type=checkbox]),.document-editor select').evaluateAll(fields=>[fields.filter(e=>e.value).length,fields.length]));
 console.log('Prior binary record preserved. Privacy review fits 375px.');
 }
 } finally {if(server.exitCode===null){const done=once(server,'exit');server.kill();await done}}
 }
 } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
