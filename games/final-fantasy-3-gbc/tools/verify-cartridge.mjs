// Join two independently replayed route audits only when they describe
// the exact same cartridge, not merely two executables of equal size.
import fs from 'node:fs/promises';
import {input,ROOT,hash,check} from './source.mjs';
import {jobBanks,jobProof,jobStatusProof,jobGrowthProof,jobChangeProof,jobEntryProof,ordinaryProof} from './battle-job-proof.mjs';
import {mixedProof,specialProof} from './mixed-magic.mjs';
import {bindPair,pairedPages} from './world-source.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {verifyProfilePool,checkSweep} from './verify-profile-pool.mjs';
import {cartridgeInventory} from './cartridge-inventory.mjs';
import {cartridgeDirectory,localProfile} from './cartridge-directory.mjs';

const {data}=await input(),[one,slot,two,other]=process.argv.slice(2);
const args=[[await fs.readFile(one),Number(slot)],[await fs.readFile(two),Number(other)]];
const base=ROOT+'/build/scene-paired',json=async file=>JSON.parse(await fs.readFile(base+'/'+file+'.json'));
const trial=cartridgeDirectory(cartridgeInventory(data));
const paired=await readRegion(ROOT,'paired'),{stats,keys}=paired;
const pool=verifyProfilePool(paired,await Promise.all(['world','surface'].map(n=>readRegion(ROOT,n))));
check(!stats.staleSources.length,'Relink the paired engine after source edits');
const [a,b]=await Promise.all([bindPair(data,...args.flat()),bindPair(data,...args.reverse().flat())]);
check(a.bytes.equals(b.bytes),'Slot order affected the bound image');
const romSha256=hash(a.bytes),runs=[],pages=new Set();
for(const [id,c0,c1,c2,c3,back]of keys){
 const address=localProfile(trial.packed,id,[c0,c1,c2,c3],back);
 check(address,'Linked formation omitted from the PC directory');
 pages.add(address[0]);
}
const image=await fs.readFile(base+'/ff3-scene-layout.gbc'),reserved=new Set();
for(const {region:r,slot,file}of [a,b]){
 const start=pairedPages[r.world],off=start*16384;
 for(let i=start;i<start+5;i++)reserved.add(i);
 check(a.bytes.subarray(off,off+65536).equals(r.cells),'CC47 rows changed in binding');
 const path='route-'+r.world+'/',reports=await json(path+'verified');
 check(hash(await fs.readFile(base+'/'+path+file.split('/').at(-1)))===romSha256,'Stale route image');
 check(reports.length===2&&reports.every((q,i)=>q.pass===i&&q.world===r.world&&q.slot===slot&&q.romSha256===romSha256&&
  q.id===(r.world?181:107)&&q.targets===pool.targets&&q.profiles===keys.length&&q.effects>0&&q.apuWrites>0&&q.timerSpreadMs<0.5)&&
  reports[0].encounters.length&&reports[0].encounters.every(id=>(id>=256)===!!r.world),'Incomplete route '+r.world);
 const recovery=await json(path+'result2');
 check(recovery.done&&recovery.boots===1&&recovery.romSha256===romSha256,'Missing recovery boot');
 const total=k=>reports.reduce((sum,q)=>sum+q[k],0);
 runs.push({world:r.world,slot,dungeon:reports[0].id,encounters:reports[0].encounters,
  frames:total('frames'),pixels:total('pixels'),effects:total('effects'),apuWrites:total('apuWrites'),
  maxSpreadMs:Math.max(...reports.map(q=>q.timerSpreadMs)),recoveryFrames:recovery.frames});
}
check(reserved.size===10&&a.bytes.every((v,i)=>v===image[i]||i===334||i===335||reserved.has(i>>14)),'Unexpected edits outside rows, regional data or global checksum');
const remaining={};
for(const i of [7,10,29,31,44,55,65,72,77,119,124,195,197,199,218,...jobBanks])remaining[i]=16384-a.symbols['l__CODE_'+i];
const freeBanks=Array.from({length:255},(_,i)=>i+1).filter(i=>!reserved.has(i)&&!a.symbols['l__CODE_'+i]&&
 a.bytes.subarray(i*16384,(i+1)*16384).every(v=>v===255));
const sweepRoot=ROOT+'/build/world-sweep/'+romSha256.slice(0,16);
check(a.bytes.equals(await fs.readFile(sweepRoot+'/sweep.gbc')),'Wrong sweep image');
const sweep=checkSweep(JSON.parse(await fs.readFile(sweepRoot+'/verified.json')),romSha256,paired);
// A north-exit battery and controlled enemy stats are specific to these
// two regressions. Never credit them as natural encounters or rewards.
const replacements=[];
if(process.argv.includes('--replacements'))for(const slot of [0,1]){
 const path='tower-calls'+slot+'-3/',results=await json(path+'verified'),q=results[0];
 const file=base+'/'+path+a.file.split('/').at(-1);
 check(hash(await fs.readFile(file))===romSha256&&results.length===1&&q.romSha256===romSha256&&q.replace===slot&&
  q.summons.length===1&&q.summons[0].slot===slot&&q.summons[0].remaining===2&&q.summons[0].dots>0&&
  q.frames>0&&q.effects>0&&q.apuWrites>0&&q.timerSpreadMs>=0&&q.timerSpreadMs<0.5,'Incomplete 340 replacement '+slot);
 replacements.push({slot,wait:q.wait,dots:q.summons[0].dots,frames:q.frames,effects:q.effects,apuWrites:q.apuWrites,timerSpreadMs:q.timerSpreadMs});
}
const crossings=[];
if(process.argv.includes('--crossings'))for(const world of [2,3]){
 const path='crossing-'+world+'/',q=await json(path+'verified');
 const file=base+'/'+path+a.file.split('/').at(-1);
 check(q.verified&&q.romSha256===romSha256&&hash(await fs.readFile(file))===romSha256&&
  q.world===world&&q.slot===(a.region.world?a:b).slot&&q.screens===(world===2?13:12)&&q.pixels===q.screens*160*144&&q.passes.length===3&&
  q.passes.every((v,i)=>v.pass===i&&v.frames>0&&v.apuWrites>0&&v.effects>0&&v.stackMargin>0&&v.timerSpreadMs>=0&&
   v.timerSpreadMs<0.5&&v.transfers.length===(i===2?2:1)),'Stale crossing '+world);
 const trips=q.passes.flatMap(v=>v.transfers);
 check(trips.every((t,i)=>t.from===(i%2?0:world)&&t.to===(i%2?world:0)&&t.vehicle===(world===2?4:6)&&
  t.step===!!(i%2)&&t.spans.every(n=>n>0))&&trips[2].y===trips[0].y+1,'Incomplete round trip '+world);
 crossings.push(q);
}
const jobs=process.argv.includes('--jobs')?jobProof(await json('jobs-matrix'),romSha256):undefined;
const jobStatus=process.argv.includes('--job-status')?jobStatusProof(await json('jobs-status'),romSha256):undefined;
const jobGrowth=process.argv.includes('--job-growth')?jobGrowthProof(await json('jobs-growth'),romSha256,data,await json('flee-0-0/verified')):undefined;
const jobChange=process.argv.includes('--job-change')?jobChangeProof(await json('jobs-change'),romSha256,data,{
 terrain:await json('job-growth-terrain/verified'),'row-charge':await json('job-growth-row-charge/verified')
}):undefined;
const jobEntry=process.argv.includes('--job-entry')?jobEntryProof(await json('jobs-entry'),romSha256,data):undefined;
const ordinary=process.argv.includes('--ordinary')?ordinaryProof(await json('ordinary-spells'),romSha256,data):undefined;
const mixed=process.argv.includes('--mixed')?mixedProof(await json('mixed-magic'),romSha256):undefined;
const specials=process.argv.includes('--special')?specialProof(await json('enemy-specials'),romSha256,await json('mixed-magic'),await json('enemy-split')):undefined;
const report={romSha256,stats,pool,sweep,ordinary,mixed,specials,replacements,crossings,jobs,jobStatus,jobGrowth,jobChange,jobEntry,remaining,freeBanks,hostPagesUsed:[...pages],runs,
 scope:'Two regional routes. Separate flight saves and recovery boots are counted independently. Coverage excludes full-game fit.'};
await fs.writeFile(base+'/paired-verification.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
