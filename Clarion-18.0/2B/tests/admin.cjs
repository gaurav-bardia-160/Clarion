const {spawn}=require('node:child_process'),{once}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const delay=require('node:timers/promises').setTimeout;
let port=String(50000+require('node:crypto').randomInt(12000)),url='http://127.0.0.1:'+port;
const dir=path.join(os.tmpdir(),'ClareonTest-'+port);
if(fs.existsSync(dir))throw Error('Use an isolated port.');
let server,token;
const password='Synthetic rehearsal testing';
async function api(op,args={},key=token) {
 const r=await fetch(url+'/company',{method:'POST',headers:{Origin:url,'X-Clareon':'1','X-Session':key||'','Content-Type':'application/json'},body:JSON.stringify({...args,op})});
 return r.json();
}
const login=async name=>(await api('login',{name,password})).token;
async function start(){
 server=spawn(process.argv[2],['--workspace-port',port,'--no-browser'],{windowsHide:true});
 for(let i=0;i<70;i++){try{if((await fetch(url)).ok)return;}catch{} await delay(120);}
 throw Error('Startup failed');
}
async function stop(){if(server?.exitCode===null){const closed=once(server,'exit');server.kill();await closed;}}
let denied=0;
async function block(task){const answer=await task;assert(answer.error,JSON.stringify(answer));denied++;}
const view=()=>api('admin-view');
async function ok(op,args,key){const v=await api(op,args,key);assert(v.ok,op+' '+v.error);}
async function run(){
 const setup={company:'Private Works',name:'owner',password};
 await start();
 for(const fields of [{name:'x'},{company:'A'},{company:'a\nb'},{password:'bad'},{role:'Owner'}])await block(api('setup',{...setup,...fields}));
 await stop();await start();assert((await api('status')).setup);
 await ok('setup',setup);await stop();
 const file=path.join(dir,'team.bin'),stage=file+'.new';
 const complete=fs.readFileSync(file);assert(!fs.existsSync(stage));
 fs.renameSync(file,stage);
 fs.writeFileSync(stage,complete.subarray(0,64));await start();assert((await api('status')).error);
 await block(api('setup',setup));await stop();assert(!fs.existsSync(file)&&fs.statSync(stage).size===64);
 fs.writeFileSync(stage,complete);await start();assert.equal((await api('status')).setup,false);
 assert.deepEqual(fs.readFileSync(file),complete);assert(!fs.existsSync(stage));
 console.log('First write recovered byte for byte. Truncated staging file preserved and blocked.');
 
 await block(api('setup',setup));token=await login('owner');assert(token);
 const profile={revision:String((await view()).revision),company:'Private Works',industry:'Synthetic',type:'Company',currency:'GBP',language:'Hindi',support:'test@example.invalid',performance:'Low CPU',guided:'yes'};
 for(const fields of [{currency:'XYZ'},{language:'?'},{support:'a@'},{guided:'ok'},{type:'Unknown'},{performance:'Turbo'}])await block(api('admin-profile',{...profile,...fields}));
 await ok('admin-profile',profile);await block(api('admin-profile',profile));
 await block(api('admin-signing',{revision:String((await view()).revision),pin:'invalid',current:password}));
 for(const [name,role] of Object.entries({staff:'Operations',staff2:'Operations',manager:'Manager',admin:'Administrator'}))await ok('create',{name,role,password});
 await block(api('create',{name:'STAFF',role:'Accounting',password}));
 const admin=await login('admin'),staff=await login('staff');assert(admin&&staff);
 for(const role of ['Accounting','Manager','Owner','Administrator']){
  await block(api('create',{role,name:'extra',password},admin));
  await block(api('role',{role,name:'staff'},admin));
 }
 for(const op of ['admin-health','admin-depart','admin-signing','admin-update','admin-profile','admin-clean','load'])await block(api(op,{},staff));
 assert.equal((await api('admin-view',{},staff)).people,null);
 for(const op of ['disable','admin-sessions','admin-recovery'])await block(api(op,{name:'manager'},admin));
 await block(api('admin-recovery',{name:'manager',current:password}));
 await ok('admin-person',{name:'staff',revision:String((await view()).revision),display:'Private Employee'},admin);
 await ok('admin-sessions',{name:'staff'},admin);await block(api('alive',{},staff));
 const second=await login('owner');await ok('admin-sessions',{name:'owner'});await block(api('alive',{},second));await ok('alive');
 for(let i=0;i<5;i++)await block(api('login',{name:'staff',password:'bad'}));
 assert((await view()).people.find(x=>x.name==='staff').locked);assert(!await login('staff'));
 await ok('admin-unlock',{name:'staff',current:password});const prior=await login('staff');assert(prior);
 const code=(await api('admin-recovery',{name:'staff',current:password})).code;assert(code);
 await block(api('alive',{},prior));assert(!await login('staff'));
 const reset={name:'staff',code,password:password+' temporary'};
 await ok('recover',reset);await block(api('recover',reset));
 const changed=await api('login',{name:'staff',password:reset.password});assert.equal(changed.role,'Operations');
 await block(api('admin-recovery',{name:'staff',current:reset.password},changed.token));
 await ok('password',{name:'staff',current:reset.password,password},changed.token);
 const old=await login('staff');assert(old);await ok('role',{name:'staff',role:'Procurement'});await block(api('alive',{},old));
 await ok('role',{name:'staff',role:'Operations'});
 const work={schema:6,records:[{id:'o',type:'order',revision:1,fields:{quantity:'8',sku:'SPR',orderId:'PRIVATE-729'}}],actions:{a:{issue:{ids:['o'],title:'Private Task'},revision:1,assignee:'staff',status:'In progress',refs:[{id:'o',revision:1}],policy:0,history:[{note:'Prior step'}]}}};
 const saved=await api('save',{workspace:JSON.stringify(work),revision:'0'});assert.equal(saved.revision,1,saved.error);
 const handover={name:'staff',to:'staff2',revision:'1',slot:'0',reason:'Scheduled transfer'};
 await block(api('admin-reassign',handover,admin));await block(api('admin-reassign',{...handover,to:'admin'}));
 await ok('admin-reassign',handover);await block(api('admin-reassign',handover));
 const leaving=await login('staff2');assert(leaving);
 await ok('admin-depart',{...handover,name:'staff2',to:'staff',revision:'2',slot:'-1'});
 await block(api('alive',{},leaving));assert(!await login('staff2'));
 const after=JSON.parse((await api('load')).workspace);
 assert.deepEqual(after.records,work.records);assert.equal(after.actions.a.assignee,'staff');assert.equal(after.actions.a.history.length,3);assert.equal(after.actions.a.history[0].note,'Prior step');
 await ok('enable',{name:'staff2'});assert(await login('staff2'));await ok('disable',{name:'staff2'});
 await ok('admin-alerts',{level:'Important'});await block(api('admin-alerts',{level:'never'}));await block(api('admin-dismiss',{key:'password',stamp:'12345678'}));await ok('admin-dismiss',{key:'task',stamp:'12345678'});
 await block(api('admin-clean',{confirm:'all'}));await ok('admin-clean',{confirm:'expired'});
 const recovery=(await api('admin-recovery',{name:'owner',current:password})).code;assert(recovery&&!JSON.stringify(await view()).includes(recovery));
 const input={name:'owner',code:recovery,password:password+' updated'};
 await block(api('recover',{...input,code:'wrong'}));await ok('recover',input);await block(api('alive'));await block(api('recover',input));assert(!await login('owner'));
 await stop();await start();token=(await api('login',{name:'owner',password:input.password})).token;assert(token);
 const s=await view();assert.equal(s.profile.Currency,'GBP');assert.equal(s.profile.Language,'Hindi');assert.equal(s.profile.Performance,'Low CPU');assert.equal(s.changes.length,1);assert.equal(s.alerts,'Important');assert.equal(s.dismissed.task,'12345678');
 await ok('admin-restore-alerts');assert.deepEqual((await view()).dismissed,{});
 assert.deepEqual(JSON.parse((await api('load')).workspace),after);
 assert.equal(s.people.find(p=>p.name==='staff').display,'Private Employee');
 const report=JSON.stringify(s.diagnostics);
 for(const secret of [password,token,recovery,'Private','staff','PRIVATE-729','example.invalid',dir])assert(!report.includes(secret));
 const probe=await login('staff');
 for(let i=0;i<5;i++)await block(api('admin-recovery',{name:'staff',current:'wrong'},probe));
 await block(api('alive',{},probe));assert(!await login('staff'));
 await ok('logout');await block(api('admin-view'));
 console.log('Registration interruption and resume, settings and alerts across restart, role escalation controls, lockout, single-use recovery, revocation, handover with retained history, cleanup and diagnostics passed. Denials',denied);
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(stop);
