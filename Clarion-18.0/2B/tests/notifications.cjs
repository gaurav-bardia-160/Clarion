'use strict';
const assert=require('node:assert/strict');
require('../dist/administration.js');
const {render,preview,help}=ClareonAdministration;
const s={company:'<img src=x>',language:'English',version:'16.0.0',permissions:['*'],profile:{Guided:false,Company:'<img>'},changes:[],
 workspace:3,alerts:'All',dismissed:{},cash:2,pending:true,tasks:[{slot:0},{slot:1}],audit:['Failed sign-in / example'],
 diagnostics:{integrationError:true,gmail:'Review tray connection',backup:'Newer records'},updates:{version:'16.0.1.0',status:'Available'}};
const jobs={jobs:[{id:'a',status:'Failed'},{id:'b',status:'Failed'},{id:'c',ai:'Interrupted'}]};
const issues=[{title:'Missing evidence',exposure:{cents:123}}];
function draw(){
 const ui=render(s,{role:'Owner',name:'tester'},null,jobs,issues,{card:(t,h)=>h,submit:(a,b,c)=>c});
 assert(!ui.includes('<img'));assert(ui.includes('No support destination configured.'));
 assert(ui.includes('Failed imports · 2')||s.alerts==='Essential');
 const notices=[...ui.matchAll(/data-admin="dismiss" data-value="([a-z]+)\|([0-9a-f]{8})"/g)];
 const map=Object.fromEntries(notices.map(([,a,b])=>[a,b]));
 assert.equal(Object.keys(map).length,notices.length);return map;
}
const first=draw();
assert.deepEqual(Object.keys(first).sort(),'approval backup evidence financial import integration queue security task update'.split(' '));
s.dismissed.task=first.task;assert(!draw().task);s.workspace++;assert(draw().task);
s.alerts='Important';assert.equal(Object.keys(draw()).length,8);
s.alerts='Essential';assert.deepEqual(Object.keys(draw()).sort(),['approval','financial','security']);
assert.throws(()=>preview(null,s,{subject:'test',details:'My access token'}),/Remove sensitive/);
assert.equal(help().match(/data-index="topic"/g).length,24);
console.log('Ten grouped alerts, refresh, dismissal, three preferences, escaping, support guard and 24 Help topics passed.');
