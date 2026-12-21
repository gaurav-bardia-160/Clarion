const {chromium}=require('playwright-core'),{spawn,execFileSync}=require('node:child_process'),{once}=require('node:events'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),delay=require('node:timers/promises').setTimeout;
async function run(exe){
 const port=50000+require('node:crypto').randomInt(12000),url='http://127.0.0.1:'+port+'/';
 if(fs.existsSync(path.join(os.tmpdir(),'ClareonTest-'+port)))throw Error('Port reused');
 const server=spawn(exe,['--workspace-port',String(port),'--no-browser'],{windowsHide:true});
 let browser;
 try{
  for(let i=0;i<60;i++){try{if((await fetch(url)).ok)break}catch{}await delay(150)}
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const p=await browser.newPage();
  await p.goto(url);await delay(3000);
  const cdp=await browser.newBrowserCDPSession();
  const ids=(await cdp.send('SystemInfo.getProcessInfo')).processInfo.map(i=>i.id);
  if(!ids.every(Number.isSafeInteger))throw Error('Unexpected PID');
  const meters=execFileSync('powershell.exe',['-NoProfile','-Command','(Get-Process -Id '+server.pid+').WorkingSet64;(Get-Process -Id '+ids.join(',')+' | Measure-Object WorkingSet64 -Sum).Sum'],{windowsHide:true}).toString().trim().split(/\s+/).map(Number);
  console.log(path.basename(path.dirname(path.dirname(exe))),browser.version(),ids.length,'Chrome processes, native and browser bytes',meters);
 }finally{await browser?.close();if(server.exitCode===null){const done=once(server,'exit');server.kill();await done}}
}
(async()=>{for(const exe of process.argv.slice(2))await run(exe)})().catch(e=>{console.error(e);process.exitCode=1});
