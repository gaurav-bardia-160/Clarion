'use strict';
// Status ranges index the unmodified requirement lines within each section, starting at zero.
// Columns: section, met, context, deferred, external, met this cycle (subset of met).
const marks=`1 2-3
2 1-9,11-15 0,10
3 1,3-6 0,2
4 0,3-5,13,15,17-21,26-29 1,6,11,16 2,7-10,12,14,22-24 - 21,26
5 0,2-8,10,12-15,18-25,27-28,33-37 1,16,26,29-32 11 - 12-13,34
6 0,2-11,13-17 1,12
7 0,2,3,6-8,10-13,15,18-19,23-26 1,17 4-5,20-22
8 0,3,5-6,8,12,17-19,23-24,26-30,32-36 1,4,16,22 - 2
9 4-6,12-14,16-17,19-24,26-27 3,15 - 0
10 11-12 1
11 1,3-13,15-16,18-19,22-25,27-31,33,35 2,14,26,36
12 0,2-9,13,15-21 1,14
13 0,2-9,11-16,18-20 1 - - 15-16
14 1,3-10,14-28,30-31 2,13
15 0,2-4,6-10,13-14 1
16 1,4-7,11-15,23 2-3,16
17 0-1,3-6,8-12,14,17 2
18 0,2-9,12,15,17-18 1,14 - 16
19 0-1,3,6-10,12-22,24-25 2,11 - - 9
20 0,2-8,12-18,20-22 1 - - 15,17
21 1,3-8,10-15,17,19-20 2
22 2-8,10,13-16 1
23 0-1,3-5,7-11,13-15,18 2
24 1-2,4-9,11-13,15-16,19-21 3 - - 8
25 2-7,9-15,17 1
26 1,3-5,7,11,13-19 2
27 0,2,4-8,11,13-15,17-18 1,10 - - 5
28 0-1,3,5-6,8,10,12 2 - - 5
29 0-1,4,6-7,9-10,12-17,19-21 2-3,11 - - 12-17,19,21
30 0,2-10,13-16 1,12 - - 2-9,13-15
31 0,2,4-9,11-13,15 3 - 16
32 0-5,7 - 6 - 3,5
33 0-1,3-8,10-11,14-17,19 2 12 - 15
34 0-3,6-12,16-17 5
35 0,6-7,9,11,13-16 1-2 5,8,12
36 1,3-4,8-10,12-16 2
37 0,3-8,12-13,15-19 2
38 3-8,10-14 2 - - 11
39 0-1,3-8,10-11,13-22 2,12
40 0-2,4-12,14 3
41 0-1,3-21 2
42 0,47-48 1-46
43 0-3,5-18 4
44 0-1,3-13,15-20,23-24,26,30-37 2,25
45 0-8,10-18,22 9,19-21`.split('\n');
const fs=require('fs');
let src=fs.readFileSync('IMPLEMENTATION-CHECKLIST.md','utf8').split('## Acceptance criteria by section')[1];
const groups=[...src.matchAll(/<summary>(\d+)\. (.*?)<\/summary>([\s\S]*?)<\/details>/g)].map(([,num,name,body])=>({num:+num,name,lines:body.split(/\r?\n/).map(l=>l.trim()).filter(l=>l && !l.startsWith('#'))}));

const assert=require('node:assert/strict');
assert.equal(groups.length,45);
function decode(code,n){
 const result=new Set();
 if(code && code!=='-')for(const part of code.split(',')){
   const [a,b=a]=part.split('-').map(Number);
   assert(a>=0 && b>=a && b<n,part+' out of '+n);
   for(let j=a;j<=b;j++)result.add(j);
 }
 return result;
}
const totals={Met:0,Open:0,External:0,Deferred:0,Context:0};
const list=[],fresh=[],priorities={P0:[],P1:[],P2:[]};
for(const {num,name,lines} of groups){
 const [id,...codes]=marks[num-1].split(' ');
 assert.equal(Number(id),num);
 const [met,x,defer,ext,added]=Array.from({length:5},(_,i)=>decode(codes[i],lines.length));
 const priority=[5,6,28,29,33,37,38].includes(num)?'P0':[4,7,10,19,32,35,36,41,42,43,44].includes(num)?'P2':'P1';
 const body=[],remaining=[];
 lines.forEach((line,i)=>{
   assert([met,x,defer,ext].filter(set=>set.has(i)).length<=1);
   const status=met.has(i)?'Met':x.has(i)?'Context':defer.has(i)?'Deferred':ext.has(i)?'External':'Open';
   const key=num+'.'+String(i+1).padStart(2,'0');
   if(added.has(i)){assert(met.has(i),key);fresh.push(key);}
   if(status==='Open')remaining.push(key);
   totals[status]++;
   body.push('| '+key+' | '+status+(added.has(i)?' ★':'')+' | '+line.replace(/\|/g,'\\|')+' |');
 });
 if(remaining.length)priorities[priority].push('- '+name+' · '+remaining.join(', '));
 list.push('## '+num+'. '+name+'\n\n'+met.size+' / '+(lines.length-x.size)+' met\n\n| ID | Status | Source requirement |\n|---|---|---|\n'+body.join('\n'));
}
const {Met,Open,External,Deferred,Context}=totals;
const total=Met+Open+External+Deferred;
const rate=(100*Met/total).toFixed(2);
const summary=Met+' of '+total+' criteria met ('+rate+'%). '+Open+' open, '+Deferred+' intentionally deferred and '+External+' externally dependent.';
const overview=['# Clareon acceptance evidence · 12.13 historical baseline',summary,
'Current 13.5.1 reassessment • 671 of 854 (78.57%). Eight additional criteria are supported at prototype scope. See [the evidence for each change](CONNECTED-EVIDENCE.md) and [the separate Hybrid checklist](HYBRID-ACCEPTANCE.md). The following status tables are frozen historical marks.',
'Additional prototype criteria • 5.10, 7.05, 7.10, 7.15, 7.21, 19.24, 30.12, 37.15.',
'See [AI optimisation evidence](AI-OPTIMISATION-EVIDENCE.md) for 13.1 and [Hybrid criteria and test evidence](HYBRID-EVIDENCE.md) for 13.0. The historical marks, original criteria and denominator below are unchanged.',
'Each numbered ID corresponds to one nonblank body line in an original checklist section, ignoring Markdown headings. The suffix starts at 01. A compound line must pass as a whole. Concrete list entries and numbered demonstration steps count individually. '+Context+' context lines are visible but excluded. These include examples that only illustrate a preceding rule, list introductions, branding signoffs and section 42’s repeated roadmap. The executable demonstration sequence in section 41 is scored.',
'The numerator counts only Met. Open includes partial work and unverified requirements. Open, Deferred and External receive zero credit and stay in the denominator. This is a scope count, not an estimate of engineering effort. Section labels are a separate assessment. For example, section 18 has an optional externally dependent draft action while its local work remains partial.',
'★ marks '+fresh.length+' specific original requirements newly satisfied in this cycle. Other improvements to already met or broader unfinished requirements are documented in the checklist. The section evidence and limitations apply to each row. These are engineering assessments of source, tests and supplied evidence, not a claim of an independent test per row. Run node tests/acceptance.cjs to reproduce the totals.',
'## New in this cycle',fresh.join(', '),'## Remaining local requirements by priority',...Object.entries(priorities).map(([p,rows])=>'### '+p+' · '+({P0:'Data protection and consequential decisions',P1:'Business workflows and integration',P2:'Platform, distribution and evaluation'})[p]+'\n\n'+rows.join('\n'))];
const report=[...overview,...list].join('\n\n')+'\n';
// Compare the complete frozen original report. Never replace newer release evidence.
const evidence=fs.readFileSync('ACCEPTANCE-EVIDENCE.md','utf8').replaceAll('\r\n','\n');
const header='# Clareon acceptance evidence · 12.13 historical baseline';
assert(evidence.includes(header));
assert.equal(evidence.slice(evidence.indexOf(header)).trimEnd(),report.trimEnd());
console.log(summary,'Context',Context,'New',fresh.length);