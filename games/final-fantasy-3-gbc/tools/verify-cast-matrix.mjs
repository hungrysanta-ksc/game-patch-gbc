import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import {ROOT,check} from './source.mjs';

// Run serially so that VerifyDungeon builds never share an active obj directory.
// Each child creates its own native core, home, input trace and screenshot index.
const run=promisify(execFile),cases=[];
const lifecycle=process.argv.includes('--spell-lifecycle');
const args=process.argv.slice(2).filter(arg=>arg!=='--spell-lifecycle');
const groupArgs=args.filter(s=>s.startsWith('--group='));
check(groupArgs.length<=(lifecycle?0:1)&&args.every(arg=>arg==='--reuse'||/^--group=(35|45)$/.test(arg)),'Usage: verify-cast-matrix.mjs [--group=35|45|--spell-lifecycle] [--reuse]');
const group=Number(groupArgs[0]?.slice(8)??0);
let romSha256,coreSha256;
const scenarios=lifecycle?[
 {name:'loss',actor:1,flags:['--group=35','--reflect'],mask:254,remaining:6},
 {name:'ko',actor:1,flags:['--group=35','--reflect','--caster-ko'],mask:255,remaining:7},
 {name:'empty',actor:1,flags:['--group=35','--lost-single'],mask:0,remaining:7},
 {name:'combined',actor:1,flags:['--group=35','--reflect','--caster-ko','--lost-target'],mask:254,remaining:6}
]:Array.from({length:4},(_,actor)=>({actor,name:String(actor+1),flags:[]}));
for(const back of [false,true])for(const scenario of scenarios){
 const {name,actor}=scenario,position=(back?'back':'front')+'-'+name;
 console.log('Checking '+position);
 const flags=['--cast','--caster='+(actor+1),...(back?['--back']:[]),...scenario.flags,...args];
 const {stdout}=await run(process.execPath,['tools/verify-stone-dense.mjs',...flags],{cwd:ROOT});
 const r=JSON.parse(stdout),c=r.runs[0];
 romSha256??=r.romSha256;
 coreSha256??=r.coreSha256;
 check(r.romSha256===romSha256&&r.coreSha256===coreSha256,'Same cartridge and native core');
 check(r.runs.length===1&&c.actor===actor&&c.back===back,'Distinct caster and side');
 if(lifecycle){
  check(c.spell===35&&c.mask===scenario.mask&&c.remaining===scenario.remaining&&c.mp.join()==='3,2','Reserved spell cost and survivors');
  check(c.chargePeak<=10&&c.peak<=10&&c.numbers===(name==='empty'?0:64)&&c.death===(name==='empty'?0:74),'Complete presentation');
  if(name==='empty')check(!c.magic&&c.preparation===56&&!c.digitCount,'No target substitution');
  else check(c.reflect&&c.allyDigits&&c.digitCount&&c.partyKO===(name==='loss'?null:actor),'Both numeral pages and expected KO');
 }else check(c.mask===255&&c.spell===(group||37)&&(group?c.chargePeak<=10&&c.spellSounds===9&&c.numbers===32&&c.death===74&&c.remaining===7&&c.mp.join()==='3,2':c.spellSounds===8),'Complete eight-target body');
 cases.push({position,...c,screens:r.screens,audioTicks:r.audioTicks,sounds:r.sounds,apuWrites:r.bus[6],
  uninitialized:r.uninitialized,timerDriftRangeUs:r.timerDriftRangeUs,stackFree:r.stack.untouched});
}
const sum=key=>cases.reduce((n,c)=>n+c[key],0);
const totals=Object.fromEntries(['screens','magic','numbers','death','audioTicks','sounds','spellSounds','apuWrites'].map(k=>[k,sum(k)]));
const report={romSha256,coreSha256,totals,cases};
await fs.writeFile(ROOT+'/evidence/cast-matrix'+(lifecycle?'-lifecycle':group?'-'+group:'')+'.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(totals));
