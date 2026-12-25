import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import {ROOT,check} from './source.mjs';

// Run serially so that VerifyDungeon builds never share an active obj directory.
// Each child creates its own native core, home, input trace and screenshot index.
const run=promisify(execFile),cases=[];
const args=process.argv.slice(2);
check(args.every(arg=>arg==='--reuse'),'Usage: verify-cast-matrix.mjs [--reuse]');
let romSha256,coreSha256;
for(const back of [false,true])for(let actor=0;actor<4;actor++){
 const position=(back?'back':'front')+'-'+(actor+1);
 console.log('Checking '+position);
 const flags=['--cast','--caster='+(actor+1),...(back?['--back']:[]),...args];
 const {stdout}=await run(process.execPath,['tools/verify-stone-dense.mjs',...flags],{cwd:ROOT});
 const r=JSON.parse(stdout),c=r.runs[0];
 romSha256??=r.romSha256;
 coreSha256??=r.coreSha256;
 check(r.romSha256===romSha256&&r.coreSha256===coreSha256,'Same cartridge and native core');
 check(r.runs.length===1&&c.actor===actor&&c.back===back&&c.mask===255&&c.spell===37&&c.spellSounds===8,'Distinct caster and side');
 cases.push({position,...c,screens:r.screens,audioTicks:r.audioTicks,sounds:r.sounds,apuWrites:r.bus[6],
  uninitialized:r.uninitialized,timerDriftRangeUs:r.timerDriftRangeUs,stackFree:r.stack.untouched});
}
const sum=key=>cases.reduce((n,c)=>n+c[key],0);
const totals=Object.fromEntries(['screens','magic','numbers','death','audioTicks','sounds','spellSounds','apuWrites'].map(k=>[k,sum(k)]));
const report={romSha256,coreSha256,totals,cases};
await fs.writeFile(ROOT+'/evidence/cast-matrix.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(totals));
