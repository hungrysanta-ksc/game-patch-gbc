import {check} from './source.mjs';
import {fireWarpAssets} from './world-source.mjs';
import {rewardTables} from './battle-victory-source.mjs';
import {stateCpu,segment} from './state-source.mjs';
const buf=s=>Buffer.from(s,'hex');

// Shared by the historical cave save and the continuous Dwarf journey.
// The latter also recorded 81, so only its second boss owns these pages.
export function auditFire(data,actual,catalog,log,returned,landing,second=false){
 const risePattern=second?/second-rise:([0-9:,]+)/g:/world-rise:([0-9:,]+)/g;
 const fallPattern=second?/second-fall:(\d+):(\d+):([0-9:,]+)/g:/world-fall:(\d+):(\d+):([0-9:,]+)/g;
 const get=label=>actual.storyShots.find(s=>s.label===label);
 const exits=actual.shots.filter(s=>s.label==='return');
 let bossDeath;
 const entry=actual.entries.at(-1),exit=exits.at(-1),before=buf(entry.party),win=buf(exit.party);
 const room=get('fire'),post=get('fire-return'),jobs=get('jobs'),heal=get('restored'),warp=get('warp-start');
 check(buf(room.part1)[16]===160&&!(buf(room.state)[35]&64)&&!(buf(room.state)[33]&2),'Fire room original pre-battle state');
 check(actual.shots.some(s=>s.label==='fire-guard-0')&&actual.entries.filter(e=>e.formation===82).length===1&&
  entry.formation===82&&entry.terrain===15&&buf(entry.monsters)[8]===209&&exit.result===64,'One Salamander victory');
 const {reveal:expectedRise,fallHashes}=catalog.profiles.find(q=>q.profile===entry.profile);
 const rise=[...log.matchAll(risePattern)].slice(-8).flatMap(m=>m[1].split(','));
 check(rise.length===160&&expectedRise.length===160&&
  rise.every((s,i)=>s===(i+1)+':'+expectedRise[i]),'Every B909 tile and palette index '+rise.length+'/'+rise.findIndex((s,i)=>s!==(i+1)+':'+expectedRise[i]));
 // BB44 restores the party on a separate OAM publication. During
 // that handoff the last (fully erased) boss page is still visible.
 const lines=[...log.matchAll(fallPattern)];
 const seen=Number(lines.at(-1)?.[2]),batches=lines.slice(-Math.ceil(seen/20));
 check([160,161].includes(seen)&&batches.every(m=>m[1]==='1'&&Number(m[2])===seen),'One BB72 wait before BEA4');
 const fall=batches.flatMap(m=>m[3].split(','));
 check(fall.length===seen&&fallHashes?.length===160,'All BEA4 tile and palette hashes');
 const mismatch=fall.findIndex((s,i)=>{const step=Math.min(i,159);return s!==step+':'+fallHashes[step];});
 check(mismatch===-1,'BEA4 tile or palette mismatch at '+mismatch);
 bossDeath={initialWaits:1,pictures:fallHashes.length,restoredPages:seen-160};
 check((before[35]&64)&&(before[148]&1)&&!(before[151]&128)&&!(before[147]&128),'F2 sets progress before F7 without preempting F5');
 // The returned party already owns rewards, but not the visibility
 // changes. Replay both F4s and the preceding F5 from the exact F7 PC.
 const cpu=stateCpu(data),m=cpu.m,stateOf=s=>buf(s.state);
 cpu.banks=[58,59,62,63];m.set(win,0x6000);
 for(const [pc,arg] of [[0xb6ef,160],[0xb6ea,191],[0xb6ea,159]]){m[0x71]=arg;cpu.call(pc);}
 check(!buf(post.part1)[16]&&stateOf(post).equals(m.subarray(0x6000,0x6400)),'F5/F4 visibility after F7');
 const row=rewardTables(data).victory_rows.subarray(209*6,210*6);
 const eligible=[258,322,386,450].map(off=>!(win[off]&192)),xp=Math.floor(row.readUInt16LE(0)/eligible.filter(Boolean).length);
 const gain=off=>win.readUIntLE(off,3)-before.readUIntLE(off,3);
 check(gain(28)===row.readUInt16LE(2)&&eligible.every((alive,i)=>gain(259+64*i)===(alive?xp:0)),'BC29 fire rewards');
 check(!(stateOf(get('crystal'))[33]&2)&&jobs.text===31&&(stateOf(jobs)[33]&2)&&heal.text===0x249,'Fire job switch and subsequent dialogue');
 m.set(stateOf(jobs),0x6000);m[0x71]=0xe8;
 for(const pc of [0xb7b0,0xb881,0xb862])cpu.call(pc);
 check(stateOf(heal).equals(m.subarray(0x6000,0x6400)),'Fire crystal HP, MP and status masks');
 const direction=buf(warp.field)[4],ref=fireWarpAssets(data,8);
 check(direction===1&&buf(actual.warpTiles).equals(ref.tiles),'Turn upward into the original EF 0D pattern set');
 const warpFrames=auditWarpDma(actual.warpPages,ref.oam,log);
 m.set(stateOf(warp),0x6000);m[0x71]=126;cpu.call(0xb6e0);
 check(stateOf(returned).equals(m.subarray(0x6000,0x6400)),'Fire warp preserves party and sets switch 126');
 m[0x71]=15;cpu.call(0xb750);segment(cpu,0xe2da,0xe2f5);
 check(landing.join()===[m[0x27]+7,m[0x28]+7].join(),'Explicit F9 world coordinates');
 return {bossDeath,warpFrames};
}

export function auditWarpDma(pages,expected,log,prior){
 let warpFrames=0;
 // FF46 owns the presentation boundary. Debugger frame stops
 // independently check physical OAM but can miss a DMA between stops.
 const records=[...log.matchAll(/world-stars:(\d+):([0-9:,]+)/g)];
 const count=Number(records.at(-1)?.[1]);
 const stars=records.slice(-Math.ceil(count/20)).flatMap(m=>m[2].split(','));
 check(count>=112&&stars.length===count,'Complete warp DMA trace '+count);
 const digest=page=>page.reduce((h,b)=>(h*33+b)>>>0,0);
 const hashes=expected.map(digest);
 // EF can own the script one DMA before A20C resets the field clock.
 // Admit a single old page only with a physical sample of it.
 // Require the whole new sequence below.
 if(!stars[0].startsWith('1:')){
  const old=stars.shift(),[clock,hash]=old.split(':').map(Number);
  // Room 217 transfers eleven CHR pages before A20C resets the clock.
  // Prove every additional FF46 and corresponding LCD sample repeats
  // the exact same field page before testing the reset boundary.
  const held=stars[0]===old;
  while(stars[0]===old){
   const [a,b]=pages;
   check(prior&&a?.clock===clock&&buf(a.oam).equals(prior)&&
    Number.isInteger(a.frames)&&b?.frames===a.frames+1,'Held field DMA at warp entry');
   stars.shift();pages=pages.slice(1);
  }
  if(held&&pages[1]?.clock===clock){
   check(pages[0].clock===clock&&buf(pages[0].oam).equals(prior)&&
    pages[1].frames===pages[0].frames+1,'Field sample before first FF46');
   pages=pages.slice(1);
  }
  // The old DMA can be observed at the reset, or one frame before
  // it. In the latter case clock 1 can already show star 1, provided
  // the samples are contiguous and that next DMA is in the trace.
  const first=pages.findIndex(p=>p.clock===1);
  check(clock>1&&clock<=112&&stars[0].startsWith('1:')&&
   (first===0||first===1&&pages[0].clock===clock)&&prior&&digest(prior)===hash&&
   buf(pages[0].oam).equals(prior)&&
   (first===0||buf(pages[1].oam).equals(prior)||
    (Number.isInteger(pages[0].frames)&&pages[1].frames===pages[0].frames+1&&
     stars[0]==='1:'+hashes[0]&&buf(pages[1].oam).equals(expected[0]))),'Previous field DMA at warp entry');
 }
 const transitions=new Set();
 let last;
 for(const line of stars){
  const [clock,hash]=line.split(':').map(Number);
  if(warpFrames<112&&clock===warpFrames+1&&hash===hashes[warpFrames]){
   if(last===warpFrames+':'+hashes[warpFrames-1])transitions.add(clock);
   warpFrames++;
  }
  else check(warpFrames>0&&[warpFrames,warpFrames+1].includes(clock)&&hash===hashes[warpFrames-1],'Warp DMA '+line+' after '+warpFrames);
  last=line;
 }
 check(warpFrames===expected.length&&warpFrames===112,'All EF 0D pages '+warpFrames);
 auditWarpOam(pages,expected,log,transitions);
 return warpFrames;
}

export function auditWarpOam(pages,expected,log,transitions){
 // EF is already active while the previous field clock still owns OAM.
 // Start at the first star. Require the last physical page independently
 // of whether the debugger stopped between its DMA and the return DMA.
 const start=pages.findIndex(p=>p.clock===1);
 const observed=pages.slice(start);
 const last=[...log.matchAll(/world-last-star:([a-f0-9]{320})/g)].at(-1);
 const finalPage=last?buf(last[1]):observed.at(-1)?.clock===112?buf(observed.at(-1).oam):null;
 check(start>=0&&observed.length>=112&&finalPage?.equals(expected[111]),'Physical OAM through final warp frame');
 for(const [i,{clock,oam,frames}] of observed.entries()){
  const page=buf(oam);
  if(clock===1&&!page.equals(expected[0]))continue;
  const from=expected[clock-2],to=expected[clock-1];
  if(page.equals(to)||(from&&page.equals(from)))continue;
  // A debugger stop can land inside FF46. Both complete source DMAs
  // must already be verified in sequence. Require consecutive stops,
  // the preceding physical page and a completed next sample. Only the
  // exact new prefix followed by the old suffix is possible mid-copy.
  const before=observed[i-1],after=observed[i+1];
  // A stop on clock N-1 may itself precede its DMA. Accept N-2
  // only when the observer verified both consecutive DMA boundaries
  // and the sample below contains the exact N-1 suffix.
  const preceding=before&&buf(before.oam);
  check(transitions?.has(clock)&&Number.isInteger(frames)&&
   before?.frames===frames-1&&before.clock===clock-1&&
   (preceding.equals(from)||(clock>=3&&transitions.has(clock-1)&&preceding.equals(expected[clock-3])))&&
   after?.frames===frames+1&&[clock,clock+1].includes(after.clock)&&
   buf(after.oam).equals(expected[after.clock-1])&&page.length===160,'Warp LCD sample '+clock);
  let n=0;
  while(n<160&&page[n]===to[n])n++;
  check(n>0&&n<160&&page.subarray(n).equals(from.subarray(n)),'Warp DMA prefix '+clock);
 }
}
