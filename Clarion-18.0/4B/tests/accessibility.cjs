'use strict';
const {chromium}=require('playwright-core'),{spawn}=require('node:child_process'),{once}=require('node:events');
const assert=require('node:assert/strict'),fs=require('node:fs'),delay=require('node:timers/promises').setTimeout;
const port='47897',url='http://127.0.0.1:'+port+'/';
const exe=spawn(process.argv[2],['--no-browser','--workspace-port',port],{windowsHide:true});
let browser;
async function run(){
 for(let n=0;n<60;n++){try{if((await fetch(url)).ok)break;}catch{}await delay(150);}
 browser=await chromium.launch({executablePath:process.env.CLAREON_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const page=await browser.newPage({viewport:{width:1280,height:850}});
 await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(8000);
 await page.goto(url+'#desk');
 await page.getByRole('button',{name:'Try a linked example'}).first().click();
 await page.getByRole('button',{name:'Return to working records'}).first().waitFor();
 const cdp=await page.context().newCDPSession(page);
 const pages=await page.evaluate(()=>[...document.querySelectorAll('#navigation a[href^="#"]')].map(a=>a.hash.slice(1)));
 const inventory={},missing=[];
 for(const route of pages){
   await page.goto(url+'#'+route);
   await page.waitForFunction(r=>document.querySelector('nav [aria-current=page]')?.hash==='#'+r,route);
   const info=await page.evaluate(()=>{
     const fields=f=>[...f.elements].filter(e=>e.type!=='hidden'&&e.name).map(e=>[e.name,e.type,e.required?'required':'optional',e.value?'prefilled':'blank']);
     const forms=[...document.forms].map(f=>({id:f.id||Object.values(f.dataset)[0]||f.className,fields:fields(f)}));
     return {forms,actions:[...new Set([...document.querySelectorAll('main button')].map(b=>b.dataset.business||b.dataset.action||b.dataset.automation||b.textContent.trim()))]};
   });
   inventory[route]=info;
   const tree=await cdp.send('Accessibility.getFullAXTree');
   for(const n of tree.nodes.filter(n=>!n.ignored&&['link','button','combobox','textbox','searchbox','checkbox','spinbutton','DisclosureTriangle'].includes(n.role?.value)&&!n.name?.value)){
     const {node}=await cdp.send('DOM.describeNode',{backendNodeId:n.backendDOMNodeId});
     missing.push([route,n.role.value,node.nodeName,node.attributes.slice(0,8)]);
   }
   await page.evaluate(()=>document.documentElement.style.zoom='200%');
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   if(overflow>3){
     console.log('Zoom overflow',route,overflow,await page.evaluate(()=>[...document.querySelectorAll('main *')].filter(e=>e.getBoundingClientRect().right>innerWidth+3).slice(-8).map(e=>[e.tagName,e.className,Math.round(e.getBoundingClientRect().right)])));
     errors.push('Zoom overflow on '+route);
   }
   await page.evaluate(()=>document.documentElement.style.zoom='');
 }
 fs.writeFileSync('build/forms.json',JSON.stringify(inventory,null,2));
 console.log('Routes',pages.length,'forms',Object.values(inventory).flatMap(r=>r.forms).length,'unnamed',missing.length,JSON.stringify(missing.slice(0,10)));
 await page.goto(url+'#intake');await page.locator('#intake-files').waitFor({state:'attached'});
 await page.locator('#main').focus();
 await page.keyboard.press('Tab');
 assert(await page.evaluate(()=>document.querySelector('main').contains(document.activeElement)&&document.activeElement!==document.querySelector('main')));
 await page.keyboard.press('Control+k');
 await page.waitForFunction(()=>document.querySelector('dialog[open]'));
 await page.keyboard.press('Escape');
 assert(await page.evaluate(()=>document.querySelector('main').contains(document.activeElement)));
 assert.deepEqual(errors,[]);assert.equal(missing.length,0);
 console.log('Native accessibility tree names, keyboard entry and Escape focus restoration passed.');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();if(exe.exitCode===null){const done=once(exe,'exit');exe.kill();await done;}});

