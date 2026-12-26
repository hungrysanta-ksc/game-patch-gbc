import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import {ROOT,check} from './source.mjs';

// Run serially so that VerifyDungeon builds never share an active obj directory.
// Each child creates its own native core, home, input trace and screenshot index.
const run=promisify(execFile),cases=[];
const summons=process.argv.includes('--summons');
const lifecycle=process.argv.includes('--spell-lifecycle');
const args=process.argv.slice(2).filter(arg=>arg!=='--spell-lifecycle'&&arg!=='--summons');
const groupArgs=args.filter(s=>s.startsWith('--group='));
check(!(summons&&lifecycle)&&groupArgs.length<=(lifecycle||summons?0:1)&&args.every(arg=>arg==='--reuse'||/^--group=(35|45)$/.test(arg)),'Usage: verify-cast-matrix.mjs [--group=35|45|--spell-lifecycle|--summons] [--reuse]');
const group=Number(groupArgs[0]?.slice(8)??0);
let romSha256,coreSha256;
const scenarios=summons?[15,19,20].map(job=>({job,actor:1,name:'job-'+job,flags:['--summon='+job]})):lifecycle?[
 {name:'loss',actor:1,flags:['--group=35','--reflect'],mask:254,remaining:6},
 {name:'ko',actor:1,flags:['--group=35','--reflect','--caster-ko'],mask:255,remaining:7},
 {name:'empty',actor:1,flags:['--group=35','--lost-single'],mask:0,remaining:7},
 {name:'combined',actor:1,flags:['--group=35','--reflect','--caster-ko','--lost-target'],mask:254,remaining:6}
]:Array.from({length:4},(_,actor)=>({actor,name:String(actor+1),flags:[]}));
for(const back of [false,true])for(const scenario of scenarios){
 if(summons&&(scenario.job===19&&!back||scenario.job===20&&back))continue;
 const {name,actor}=scenario,position=(back?'back':'front')+'-'+name;
 console.log('Checking '+position);
 const flags=['--cast','--caster='+(actor+1),...(back?['--back']:[]),...scenario.flags,...args];
 const {stdout}=await run(process.execPath,['tools/verify-stone-dense.mjs',...flags],{cwd:ROOT});
 const r=JSON.parse(stdout),c=r.runs[0];
 romSha256??=r.romSha256;
 coreSha256??=r.coreSha256;
 check(r.romSha256===romSha256&&r.coreSha256===coreSha256,'Same cartridge and native core');
 check(r.runs.length===1&&c.actor===actor&&c.back===back,'Distinct caster and side');
 if(summons){
  // The controlled encounters exercise different draws. The CPU
  // oracle checks the actual branch independently of this coverage gate.
  const kind=scenario.job===15?Number(back):2;
  check(c.job===scenario.job&&c.kind===kind&&c.mp.join()==='3,2','Summon branch and MP');
  check(c.peak<=10&&c.numbers===32&&c.digitCount&&c.sounds.length===2,'Complete summon presentation');
  check(kind===2?c.mask===255&&c.damage.every(d=>d!==65535)&&c.death===74:c.digitCount===4,'All targeted numbers');
  if(scenario.job===20)check(c.digitCount===32,'Eight simultaneous four-digit numbers');
  c.summonRequests=c.sounds;
  c.spellSounds=c.sounds.length;
 }else if(lifecycle){
  check(c.spell===35&&c.mask===scenario.mask&&c.remaining===scenario.remaining&&c.mp.join()==='3,2','Reserved spell cost and survivors');
  check(c.chargePeak<=10&&c.peak<=10&&c.numbers===(name==='empty'?0:64)&&c.death===(name==='empty'?0:74),'Complete presentation');
  if(name==='empty')check(!c.magic&&c.preparation===56&&!c.digitCount,'No target substitution');
  else check(c.reflect&&c.allyDigits&&c.digitCount&&c.partyKO===(name==='loss'?null:actor),'Both numeral pages and expected KO');
 }else check(c.mask===255&&c.spell===(group||37)&&(group?c.chargePeak<=10&&c.spellSounds===9&&c.numbers===32&&c.death===74&&c.remaining===7&&c.mp.join()==='3,2':c.spellSounds===8),'Complete eight-target body');
 cases.push({position,...c,screens:r.screens,audioTicks:r.audioTicks,sounds:r.sounds,apuWrites:r.bus[6],
  uninitialized:r.uninitialized,timerDriftRangeUs:r.timerDriftRangeUs,stackFree:r.stack.untouched});
}
const sum=key=>cases.reduce((n,c)=>n+c[key],0);
const totals=Object.fromEntries(['screens',summons?'poses':'magic','numbers','death','audioTicks','sounds','spellSounds','apuWrites'].map(k=>[k,sum(k)]));
const report={romSha256,coreSha256,totals,cases};
await fs.writeFile(ROOT+'/evidence/cast-matrix'+(summons?'-summons':lifecycle?'-lifecycle':group?'-'+group:'')+'.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(totals));
