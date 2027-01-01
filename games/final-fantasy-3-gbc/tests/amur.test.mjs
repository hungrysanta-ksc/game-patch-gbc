import {R,resultSeed,sourceResult} from '../tools/battle-result-source.mjs';
import {turnSeed,sourceTurn} from '../tools/battle-turn-source.mjs';
import {motionRngTable} from '../tools/battle-motion-sprites.mjs';
import {wipePosted,meleeShadows,meleeWipeCost,paletteTiming,phaseCosts,verifyFade,displaySerials,auditSewerConfusion,selectionTiming,selectionProbe,wipeTimeline,splitSewerFrames,meleeHolds,victoryTiming,timingDelta,battleCalls,producerCosts,effectCosts,waitTickets,consumedWaits,castIntervals,wipeLookahead,wipeDmaLatency} from '../tools/battle-cadence.mjs';
import {sewerBusyPose,sewerNpcPose,sewerPreviousFrame,sewerPageClock} from '../tools/division-route.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {sourceObjects} from '../tools/object-assets.mjs';
import {ariaSelection} from '../tools/aria-audit.mjs';
import {amurScriptWalk} from '../tools/campaign-resume.mjs';
import {amurChargeEdges,amurColumnLease,amurFreezeBoundary,amurLodging,amurTile,amurEvent} from '../tools/amur-audit.mjs';

const {data}=await input(),maps=makeMapAssets(data,{verify:false}),g=maps.groups;
function party(){
 const p=Buffer.alloc(1024);
 p[8]=3;p[40]=8;p.fill(255,160,192);p.writeUIntLE(400,28,3);
 for(let n=0;n<4;n++){
  const i=256+64*n;
  p[i+2]=[2,128,64,0][n];p[i+12]=[50,0,44,100][n];p[i+14]=120;p[i+49]=10;
 }
 return p;
}

test('melee wipe clocks include setup and tail but exclude the neighbouring commands',()=>{
 const row=['wipe',7,8388608,140448*80-6000,3000,2000,1000,1000,8,3,12,80];
 const steps=[[0,3,2,3,7,1,0,4,13,10,10],[3,77,2,3,7,1,0,4,13,10,10],
  [80,2,2,3,7,1,0,4,13,10,255],[82,90,2,3,8,1,0,4,13,10,10]];
 const cost=meleeWipeCost([row],steps,7);
 assert.equal(cost.frames,80);
 assert.equal(cost.descriptors,12);
 assert.equal(cost.transferMs,0.2);
 assert.throws(()=>meleeWipeCost([row],steps.slice(1),7));
 assert.throws(()=>meleeWipeCost([row,row],steps,7));
 assert.throws(()=>meleeWipeCost([row],steps,8));
});

test('8E27 bills live Amur guests and D4/D5/E8 do not revive or unstone',()=>{
 const p=party(),{fee,state:s}=amurLodging(data,p);
 assert.equal(fee,100);
 assert.equal(s.readUIntLE(28,3),300);
 assert.deepEqual([256,320,384,448].map(i=>[s[i+2],s[i+12],s[i+48]]),
  [[0,120,10],[128,0,10],[64,44,10],[0,120,10]]);
 p[322]=p[386]=0;p[332]=1;
 assert.equal(amurLodging(data,p).fee,200);
 p.writeUIntLE(199,28,3);
 assert.throws(()=>amurLodging(data,p),/funds/);
});

test('D219 retains the last direction at FE for the inn, Jill and Delilah',()=>{
 for(const [id,map,x,y,expected] of [
  [175,5,7,5,[7,11,20,0,255]],
  [153,79,26,20,[28,12,20,0,255]],
  [82,90,4,12,[6,9,7,1,250]]
 ]){
  const a=amurScriptWalk(data,g,id,map,x,y);
  assert.deepEqual([a.x,a.y,a.steps,a.blocked,a.command.op],expected);
 }
});

test('E3F1 blocks eleven of the 21 D219 attempts before the sewer F7',()=>{
 const p=party(),field=Buffer.alloc(80);
 field[6]=1;field[24]=86;
 const actors=state=>sourceObjects(data,maps,3,86,state.subarray(128,192),0);
 const before=actors(p);
 const a=amurScriptWalk(data,g,81,86,9,3,{...before,field});
 assert.deepEqual([a.x,a.y,a.steps,a.blocked,a.command.op,a.command.operand],[15,3,10,11,247,145]);
 const after=actors(amurEvent(data,p,81));
 const ids=t=>[...t.part1].filter((_,i)=>!(i%16));
 assert.deepEqual(ids(before),[30,31,32,33,...Array(8).fill(34)]);
 assert.deepEqual(ids(after),[30,31,32,33,...Array(8).fill(0)]);
});

test('918A and 9319 retire only the consumed trigger and grant shoes outside the bag',()=>{
 const p=party(),jill=amurEvent(data,p,153),rescue=amurEvent(data,jill,81),shoes=amurEvent(data,rescue,82);
 const a=amurTile(data,g,86,10,3),b=amurTile(data,g,90,4,11);
 assert.deepEqual([a,b],[52,53]);
 assert.throws(()=>amurTile(data,g,86,9,3),/event tile/);
 assert.deepEqual([p,jill].map(s=>ariaSelection(data,s,'npc',23)),[153,4]);
 const events=s=>[a,b,15].map(id=>ariaSelection(data,s,'tile',id));
 assert.deepEqual([jill,rescue,shoes].map(events),[[81,82,35],[0,82,35],[0,0,0]]);
 assert.equal(shoes[37]^rescue[37],4);
 assert.deepEqual(shoes.subarray(192),p.subarray(192));
});

test('Charge boundary detects five distinct RGB values on either side and ignores FX and feet',()=>{
 const vram=Buffer.alloc(16384),oam=Buffer.alloc(160),bgPalette=Buffer.alloc(64),objPalette=Buffer.alloc(64);
 const screen={vram,oam,bgPalette,objPalette,lcdc:0x93};
 // Background tile zero has all four colors on line zero. Party tile
 // one covers only an outer pixel on line six, across the next BG cell.
 vram.set([0x60,0x30]);vram[16+12]=0x80;
 for(let n=0;n<4;n++)bgPalette.writeUInt16LE(n,n*2);
 objPalette.writeUInt16LE(4,2);
 for(const x of [24,128]){
  oam.set([82,x+8,1,x===24?32:0]);
  const a=amurFreezeBoundary(screen);
  assert.deepEqual(a.conflicts,[{x,y:72,colors:5}]);
  assert.equal(a.needsProtection,true);
  objPalette.writeUInt16LE(3,2);
  assert.equal(amurFreezeBoundary(screen).needsProtection,false);
  objPalette.writeUInt16LE(4,2);
  oam.set([82,x+8,1,3,90,x+8,1,0]);
  assert.equal(amurFreezeBoundary(screen).cells,0);
 }
});

test('B0E6 edge rows replaced in HBlank must survive on both LCD frames',()=>{
 const page=lcdc=>({lcdc,vram:Buffer.alloc(16384),oam:Buffer.alloc(160),objPalette:Buffer.alloc(64)});
 const hand=page(0x93),charge=page(0x93),lease=page(0x87);
 hand.oam.set([74,136,29,0,82,136,31,0,98,136,43,0]);
 charge.oam.set([98,120,67,0,74,136,29,0]);
 lease.oam.set([74,136,74,0]);
 const lcd=Buffer.alloc(160*144*3);
 for(const s of [charge,lease])s.objPalette.writeUInt16LE(2,2);
 for(let i=0;i<2;i++){
  charge.vram[(29+i*2)*16]=lease.vram[(74+i)*16]=128;
  lcd.set([13,0,3],3*((58+8*i)*160+128));
 }
 const edges=amurChargeEdges(hand,charge);
 assert.throws(()=>amurColumnLease(edges,lease,lcd),/HBlank charge LCD/);
 assert.equal(amurColumnLease(edges,lease,lcd,lcd).dots,2);
 const missing=Buffer.from(lcd);missing[3*(66*160+128)]=0;
 for(const pair of [[lcd,missing],[missing,lcd]])
  assert.throws(()=>amurColumnLease(edges,lease,...pair),/dot missing/);
 charge.oam[6]=30;
 assert.throws(()=>amurChargeEdges(hand,charge),/Unexpected charge/);
});

test('8x16 edge lease preserves both rows through a vertical flip and rejects one lost dot',()=>{
 const plane=lcdc=>({lcdc,vram:Buffer.alloc(16384),oam:Buffer.alloc(160),objPalette:Buffer.alloc(64)});
 const a=plane(0x93),b=plane(0x87);
 a.oam.set([74,136,29,0,82,136,31,0]);
 a.vram[29*16]=128;a.vram[31*16+1]=64;
 b.oam.set([74,136,74,64]);
 b.vram[75*16+14]=128;b.vram[74*16+15]=64;
 for(const s of [a,b])s.objPalette.set([0,0,2,0,3,0]);
 assert.deepEqual(amurColumnLease(a,b),{dots:2,before:2,paired:1,objects:1,peak:1});
 b.vram[74*16+15]=0;
 assert.throws(()=>amurColumnLease(a,b),/Front rank pixels/);
});

test('sewer captures keep the measured publication clock across a busy page flip',()=>{
 const f=Buffer.alloc(80);
 f[23]=3;f[24]=86;f[46]=192;f[73]=112;f[64]=1;f.writeUInt16LE(6204,34);
 const first=Buffer.alloc(160).toString('hex'),second=Buffer.alloc(48).toString('hex');
 const samples=Array.from({length:39},(_,tick)=>{
  const p=Buffer.from(f);
  if(tick<37)p.writeUInt16LE(6202,34);
  if(tick===37)p[64]=0;
  return {tick,first,second,field:p.toString('hex'),clock:tick<37?108:tick===37?110:112};
 });
 const s={label:'rescue',oamClock:112,field:f.toString('hex'),flight:{first,second,samples}};
 assert.equal(sewerPageClock(s),110);
 samples[37].second='01'+second.slice(2);
 assert.throws(()=>sewerPageClock(s),/Changed sewer publication/);
 samples[37].field=samples[36].field;
 assert.equal(sewerPageClock(s),112);
 samples.pop();
 assert.throws(()=>sewerPageClock(s),/Sewer capture sequence/);
});

test('previous sewer LCD needs both complete DMA bands across a single flip',()=>{
 function frame(page,dma){
  const field=Buffer.alloc(80);field[46]=page;field[34]=page===192?71:70;
  const first=Buffer.alloc(160,page).toString('hex'),second=Buffer.alloc(48,page+1).toString('hex');
  return {first,second,field:field.toString('hex'),clock:page===192?178:174,dma,ly:127,
   physical:Buffer.concat([Buffer.alloc(112,dma),Buffer.alloc(48,dma+1)]).toString('hex'),
   split:dma===220?'3070022c':'0070022c'};
 }
 const a=frame(220,220),p=frame(192,220),t=frame(192,192);
 const run=(b,last)=>sewerPreviousFrame({flight:{samples:[a,b,p,last]},screen:{oam:t.physical}});
 assert.equal(run(a,t).oamClock,174);
 assert.equal(run(a,t).oam,p.physical);
 assert.equal(run({...a,second:t.second},t),undefined);
 assert.equal(run(a,{...t,split:a.split}),undefined);
 assert.equal(run(a,{...t,ly:144}),undefined);
 assert.equal(run({...a,physical:t.physical},t),undefined);
 // Camera Y 1008 puts the first STAT transfer at line 93. The
 // producer clock advances while the previous page is still live.
 const early=(r,physical,busy)=>{
  const field=Buffer.from(r.field,'hex');
  field.writeUInt16LE(1008,42);field[64]=busy;
  return {...r,physical,field:field.toString('hex'),ly:85,split:r.split.slice(0,6)+'00'};
 };
 const older=early({...a,clock:173},a.first,0),upper=early(a,a.first,1);
 const flip=early(p,a.first,0),next=early(t,t.first,1);
 const before=(u,v)=>sewerPreviousFrame({flight:{samples:[older,upper,u,flip,v]},screen:{oam:t.first}});
 assert.equal(before(upper,next).oamClock,173);
 const atomic=p=>sewerPreviousFrame({flight:{samples:[older,upper,upper,p,next]},screen:{oam:t.first}});
 assert.equal(atomic(upper).oamClock,173);
 assert.equal(atomic({...upper,second:next.second}),undefined);
 assert.equal(atomic({...upper,field:flip.field}),undefined);
 assert.equal(before({...upper,ly:93},next),undefined);
 assert.equal(before({...upper,physical:t.first},next),undefined);
 assert.equal(before(upper,{...next,split:'00700204'}),undefined);
});

test('401 audio comparison ignores duplicate flushes but retains repeated target sounds',()=>{
 const audio=[{frame:1,consumed:'10000000'},{frame:6,consumed:'20000000'}];
 const calls='journey-call:8,16,7,28 journey-call:9,19,7,28 journey-call:10,32,2,7';
 assert.deepEqual(battleCalls(audio,calls+' '+calls,1,6),[[7,28],[7,28]]);
 assert.deepEqual(battleCalls(audio,'journey-call:9,19,7,28 '+calls,1,6),[[7,28],[7,28]]);
 assert.throws(()=>battleCalls(audio,calls.replace('8,16','8,22'),1,6));
 assert.throws(()=>battleCalls(audio,calls+' journey-call:9,20,7,28',1,6));
 assert.throws(()=>battleCalls(audio,calls.replace('9,19','11,19'),1,6));
 assert.throws(()=>battleCalls(audio,calls,1,5));
});

test('melee holds require complete countdowns even across two messages',()=>{
 const events=Array.from({length:32},(_,i)=>[100+i,2,7+i,16-i%16,i+1]);
 assert.equal(meleeHolds(events,16),32);
 assert.throws(()=>meleeHolds(events.slice(1),16));
 events[10][3]=16;
 assert.throws(()=>meleeHolds(events,16));
 events[10][3]=6;events[16][4]=1;
 assert.throws(()=>meleeHolds(events,16));
});

test('401 isolates input-sensitive victory message waits from action waits and inactive time',()=>{
 const wait={turn:7,active:1,kind:2,op:10,length:8};
 assert.deepEqual(victoryTiming([{...wait,turn:2},wait,{...wait,kind:1,op:9,length:20},{...wait,kind:3,op:9,length:5},
  {...wait,active:0,length:3},{...wait,length:2}]),{total:38,messageWait:10,button:5,other:23});
});

test('401 stage deltas expose shifted time without double counting the wipe',()=>{
 const frames={magic:330,numbers:48,commit:317,wipeOwner:310,delay:17,script:806};
 const after={...frames,magic:316,numbers:50,commit:324,wipeOwner:317,script:801};
 assert.deepEqual(timingDelta({frames,battle:2600},{frames:after,battle:2599}),
  {magic:-14,numbers:2,wipe:7,status:0,delay:0,remaining:0,script:-5,outsideScript:4,battle:-1});
 assert.throws(()=>timingDelta({frames,battle:2600},{frames:{...after,commit:300},battle:2599}));
});

test('401 cost attribution isolates the caster and counts overlapping audio once',()=>{
 const frame=140448,frames={magic:1,wipeOwner:1};
 const row=name=>[name,6,8388608,frame/4,frame/4,frame/4,frame/4,2000,9,2,1,1];
 const good=[row('magic'),row('wipe')];
 const instrumented=[...good,row('numbers')];
 assert.equal(effectCosts(instrumented,6,{...frames,numbers:1}).numbers.frames,1);
 assert.throws(()=>effectCosts(instrumented,6,{...frames,numbers:2}));
 instrumented[2][1]=5;
 assert.throws(()=>effectCosts(instrumented,6,{...frames,numbers:1}));
 const r=effectCosts([...good,['magic',1]],6,frames);
 assert.equal(r.magic.audioMs,r.magic.transferMs);
 assert.equal(r.wipe.audioDuringWaitMs,0.2);
 // Subtract exact clocks before rounding each interval to tenths of a ms.
 assert.equal(r.magic.audioOutsideWaitMs,3.9);
 const pending=good.map(x=>[...x]);pending[0][7]=frame/4;
 assert.equal(effectCosts(pending,6,frames).magic.audioOutsideWaitMs,0);
 for(const field of [3,7,11]){
  const bad=good.map(x=>[...x]);bad[0][field]+=frame;
  assert.throws(()=>effectCosts(bad,6,frames));
 }
 assert.throws(()=>effectCosts(good.slice(1),6,frames));
 assert.equal(effectCosts([],6,frames),undefined);
});

test('0A needs all consecutive wait tickets even when an LCD sample repeats',()=>{
 const row=(id,n=1)=>[10,n,2,3,6,1,id,2,10];
 assert.equal(waitTickets([row(255,2),row(0)],2),2);
 assert.throws(()=>waitTickets([row(5,2)],2));
 assert.throws(()=>waitTickets([row(5),row(7)],2));
 assert.throws(()=>waitTickets([row(5),row(5)],2));
});

test('0A acknowledgements cover a skipped LCD sample, never a missing deadline',()=>{
 const step=(frame,id)=>[frame,1,2,3,4,1,id,2,10];
 const action=[step(9,254),step(10,254),step(11,0)];
 const events=[[10,4,254,3,1],[11,4,255,2,2],[11,4,0,1,3]];
 assert.equal(consumedWaits(action,3,events),3);
 assert.throws(()=>consumedWaits(action,3,events.slice(1)));
 assert.throws(()=>consumedWaits(action,3,[]));
 for(const k of [0,2,3,4]){
  const bad=events.map(r=>r.slice());bad[1][k]+=2;
  assert.throws(()=>consumedWaits(action,3,bad));
 }
 assert.throws(()=>consumedWaits([step(9,253),step(11,0)],3,events));
});

import {sewerDmaPrefix} from '../tools/exploration-pixels.mjs';
test('sewer split in a quad requires the exact VBlank source, cursor and suffix',()=>{
 const upper=Buffer.alloc(160,1),lower=Buffer.alloc(48,2),field=Buffer.alloc(80);
 field[46]=220;
 const sample={field:field.toString('hex'),first:upper.toString('hex'),second:lower.toString('hex'),
  ly:144,dma:220,split:'3070022c'};
 const accepts=(o,patch={},prior=sample)=>sewerDmaPrefix(upper,lower,o,
  [prior,{...sample,physical:o.toString('hex'),...patch}]);
 for(let i=112;i<=160;i++)assert.ok(accepts(Buffer.concat([upper.subarray(0,i),lower.subarray(i-112)])));
 const partial=Buffer.concat([upper.subarray(0,113),lower.subarray(1)]);
 const late={...sample,ly:145,physical:partial.toString('hex')};
 assert.ok(accepts(partial,{ly:145},late));
 for(const bad of [{dma:192},{ly:144},{physical:'00'+late.physical.slice(2)}])
  assert.ok(!accepts(partial,{ly:145},{...late,...bad}));
 for(const bad of [{ly:143},{ly:146},{dma:192},{split:'30700228'},{physical:''}])assert.ok(!accepts(partial,bad));
 assert.ok(!accepts(partial,{}, {...sample,second:''}));
 for(const k of [0,111,112,113,159]){
  const corrupted=Buffer.from(partial);corrupted[k]=3;
  assert.ok(!accepts(corrupted));
 }
});

test('13 to 0A LCD boundary requires the old serial followed by every actual acknowledgement',()=>{
 const rows=[[7,2,2,3,4,1,255,4,13],[9,1,2,3,4,1,255,2,10],[10,1,2,3,4,1,0,2,10],[11,1,2,3,4,1,1,2,10]];
 const events=[[10,4,0,2,1],[11,4,1,1,2]];
 assert.equal(consumedWaits(rows,2,events),2);
 for(const [i,k]of [[0,8],[0,6],[1,1],[1,0],[2,6]]){
  const bad=rows.map(r=>r.slice());bad[i][k]++;
  assert.throws(()=>consumedWaits(bad,2,events));
 }
 assert.throws(()=>consumedWaits(rows,2,events.slice(1)));
});

test('B0E6 and B31B preserve every paired and locked page in both rows',()=>{
 for(const advance of [8,16]){
  const opt={advance,charge:44,flight:11,hold:10};
  const hashes=Array.from({length:advance+66},(_,i)=>i<advance?i:
   i<advance+44?advance+((i-advance)>>1):Math.min(i,advance+55));
  const times=hashes.map((_,i)=>i*2);
  assert.deepEqual(castIntervals(hashes,times,opt),{...opt,chargeLCD:88,launchLCD:24,holdLCD:20});
  for(const i of [advance+1,advance+43,advance+56,advance+65]){
   const bad=hashes.slice();bad[i]++;
   assert.throws(()=>castIntervals(bad,times,opt));
  }
  assert.throws(()=>castIntervals(hashes.slice(1),times.slice(1),opt));
  times[advance]=times[advance-1];
  assert.throws(()=>castIntervals(hashes,times,opt));
 }
});

test('BCB1 private cursor is built behind the second presentation, never the displayed page',()=>{
 // First full build at 1, then two hidden builds at 2 and 4, across counter wrap.
 const pages=[65534,65535,0,0,1].flatMap((n,i)=>[0,1].map(j=>[10*i+j,i,'',0,n]));
 const log=[[10,1,1,0,1,3],[31,3,3,1,0,8]];
 const seeded=[[0,0,0,1,1,1],...log];
 assert.deepEqual(wipeLookahead(seeded,pages,3),{prepared:3,pending:2});
 assert.throws(()=>wipeLookahead([[0,0,0,0,1,1],...log],pages,3));
 assert.throws(()=>wipeLookahead([[0,0,0,1,1,2],...log],pages,3));
 assert.deepEqual(wipeLookahead(log,pages,3),{prepared:2,pending:1});
 for(const k of [0,1,2,3,4,5]){
  const bad=log.map(e=>e.slice());bad[1][k]++;
  assert.throws(()=>wipeLookahead(bad,pages,3));
 }
 assert.throws(()=>wipeLookahead(log.slice(1),pages,3));
});

test('Complete producer calls separate VM, sweep, idle and return costs',()=>{
 const row='pace-producer:wipe,8388608,1,4194304,2,3,2097152,1,4,1048576,2,1048576,1,3';
 assert.deepEqual(producerCosts(row+'\n'+row).wipe,{vm:1,vmMs:500,vmWrites:2,
  other:3,otherMs:83.333,otherWrites:1,idle:4,idlePerPacketMs:31.25,batches:2,
  requests:1,peak:3,tailPerPacketMs:31.25,packetMs:250});
 for(const bad of [row.slice(0,-1),row.replace(',4194304,2,',',4194304,24,'),
  row.replace('8388608','0'),row.slice(0,-1)+'1',row+'\n'+row.slice(0,-1)+'2'])
  assert.throws(()=>producerCosts(bad));
});

test('stationary sewer recovery must reproduce both object tables after the published pose',()=>{
 const field=Buffer.alloc(80),a=Buffer.alloc(192),b=Buffer.alloc(192);
 field[23]=3;field[24]=86;field[73]=255;
 // Leave the AF97 cursor on empty slots. One NPC is already in motion.
 a[0]=30;a[6]=3;a[8]=1;a[12]=1;
 const sample=()=>({field:field.toString('hex'),part1:a.toString('hex'),part2:b.toString('hex')});
 const base=sample();
 field[66]=1;field[73]=0;a[6]=5;
 const end={...sample(),clock:255};
 const pose=sewerNpcPose(data,g,end,[base]);
 assert.equal(Buffer.from(pose.part1,'hex')[6],4);
 assert.equal(sewerNpcPose(data,g,{...end,clock:254},[base]),undefined);
 a[6]=6;
 assert.equal(sewerNpcPose(data,g,{...end,...sample()},[base]),undefined);
 a[6]=5;b[3]=1;
 assert.equal(sewerNpcPose(data,g,{...end,...sample()},[base]),undefined);
 field[0]=1;
 assert.equal(sewerNpcPose(data,g,{...end,...sample()},[base]),undefined);
});

test('two-tick sewer catch-up requires complete publications on both sides',()=>{
 const field=Buffer.alloc(80),a=Buffer.alloc(192),b=Buffer.alloc(192);
 field[23]=3;field[24]=86;
 a[0]=30;a[8]=1;a[12]=1;
 const sample=(clock,tick,busy,x)=>{
  field[73]=tick;field[66]=busy;a[6]=x;
  return {clock,field:field.toString('hex'),part1:a.toString('hex'),part2:b.toString('hex')};
 };
 const base=sample(254,254,0,3),p=sample(255,1,1,6),next=sample(1,1,0,6);
 const pose=sewerNpcPose(data,g,p,[base],next);
 assert.equal(Buffer.from(pose.part1,'hex')[6],4);
 assert.equal(sewerNpcPose(data,g,p,[base]),undefined);
 assert.equal(sewerNpcPose(data,g,p,[{...base,clock:253}],next),undefined);
 assert.equal(sewerNpcPose(data,g,p,[base],sample(1,1,1,6)),undefined);
 assert.equal(sewerNpcPose(data,g,p,[base],sample(1,1,0,7)),undefined);
 b[2]=1;
 assert.equal(sewerNpcPose(data,g,p,[base],sample(1,1,0,6)),undefined);
});

test('a busy post-AF97 sample needs both the busy and following clean object arrays',()=>{
 const field=Buffer.alloc(80),a=Buffer.alloc(192),b=Buffer.alloc(192);
 field[23]=3;field[24]=86;
 a[0]=30;a[8]=1;a[12]=1;
 function at(clock,tick,busy,x){
  field[73]=tick;field[66]=busy;a[6]=x;
  return {clock,field:field.toString('hex'),part1:a.toString('hex'),part2:b.toString('hex')};
 }
 const base=at(254,254,0,3),busy=at(255,0,1,5),next=at(1,1,0,6);
 const run=(p,n)=>sewerNpcPose(data,g,p,[base],n);
 assert.equal(Buffer.from(run(busy,next).part1,'hex')[6],4);
 assert.equal(run(busy,undefined),undefined);
 assert.equal(run(at(255,0,1,4),next),undefined);
 assert.equal(run(busy,at(1,1,1,6)),undefined);
 assert.equal(run(busy,at(1,1,0,5)),undefined);
 b[8]=1;
 assert.equal(run(busy,at(1,1,0,6)),undefined);
 assert.equal(run(at(255,0,1,5),next),undefined);
});

test('consecutive sewer stops confirm AF97 then B17C across clock wrap',()=>{
 const f=Buffer.alloc(80),a=Buffer.alloc(192),b=Buffer.alloc(192);
 f[23]=3;f[24]=86;
 a[0]=30;a[8]=1;a[12]=1;
 const at=(clock,tick,busy,x)=>{
  f[73]=tick;f[66]=busy;a[6]=x;
  return {clock,field:f.toString('hex'),part1:a.toString('hex'),part2:b.toString('hex')};
 };
 const base=at(253,254,0,3),busy=at(255,0,1,6),next=at(0,1,1,7);
 const run=(p,n)=>sewerNpcPose(data,g,p,[base],n);
 assert.equal(Buffer.from(run(busy,next).part1,'hex')[6],5);
 assert.equal(run(busy,undefined),undefined);
 assert.equal(run(busy,at(0,1,1,8)),undefined);
 assert.equal(run(busy,at(0,2,1,7)),undefined);
 assert.equal(Buffer.from(run(busy,at(1,2,1,8)).part1,'hex')[6],5);
 assert.equal(run(busy,at(1,2,1,7)),undefined);
 assert.equal(run(busy,at(2,3,1,9)),undefined);
 assert.equal(run(at(255,0,1,7),next),undefined);
 b[191]=1;
 assert.equal(run(busy,at(0,1,1,7)),undefined);
 assert.equal(run(at(255,0,1,6),next),undefined);
});

test('401 LCD boundaries include acquisition and field handoff without counting victory twice',()=>{
 const steps=[[0,0,0],[1,1,0],[1,3,0],[2,3,5],[2,3,11],[2,3,12],[2,3,13],[2,3,10],[7,3,9]]
  .map(([turn,menu,op],i)=>({turn,menu,op,frame:102+i*2,length:2,active:1}));
 const scope=[[100,102,120,125]];
 const {total,totals}=splitSewerFrames(scope,steps);
 assert.equal(total,25);
 assert.deepEqual(totals,{entrance:4,commands:2,transition:2,messages:2,animation:4,hold:2,status:2,result:2,handoff:5});
 assert.throws(()=>splitSewerFrames(scope,steps.slice(0,-1)));
 assert.throws(()=>splitSewerFrames(scope,steps.filter(s=>s.op!==12)));
 assert.throws(()=>splitSewerFrames([[100,102,119,125]],steps));
});

test('BCB1 separates setup, first publication, repeat and release across 37 stages',()=>{
 const frames=Array.from({length:74},(_,i)=>({picture:i>>1,gbcLcd:105+i+(i>=8?3:0)+(i>=27?2:0)}));
 const shadows=frames.map(({gbcLcd,picture})=>[gbcLcd,picture>=8?1:0,123]);
 const audit=()=>wipeTimeline(frames,100,86,shadows);
 const {stages,...time}=audit();
 assert.deepEqual(time,{setup:5,firstExtra:3,repeatExtra:2,release:2,changes:1});
 assert.equal(stages[4].extra,3);
 assert.equal(stages[13].repeat,2);
 shadows[27][2]++;
 assert.throws(audit,/Changed OAM/);
 shadows[27][2]--;
 shadows[26][0]--;
 assert.throws(audit,/OAM sample/);
 shadows.pop();
 assert.throws(audit,/Complete BCB1/);
});

test('DMA to LCDC tracks both paths, page alternation and counter wrap',()=>{
 const pages=[65535,0,0,1].flatMap((n,i)=>[0,1].map(j=>[10*i+j,i,'',0,n]));
 const a=[10,1,9,152,147,0,0,0],b=[30,3,30,148,151,1,1,1];
 const audit=rows=>wipeDmaLatency(rows,pages,2);
 assert.deepEqual(audit([a,b]),{sameBlank:1,frames:1,slowest:1});
 for(const rows of [[a],[a,b,b],[a,a],[b,a]])assert.throws(()=>audit(rows));
 for(const [i,value] of [31,2,29,154,23,2,0,0].entries()){
  const bad=b.slice();bad[i]=value;assert.throws(()=>audit([a,bad]));
 }
 assert.throws(()=>audit([a,[...b.slice(0,6),0,0]]));
});
test('selection separates the hand from both movements, includes the final pose and checks every status tick',()=>{
 const rows=[];
 function draw(mode,phase){
  const tick=rows.length;
  rows.push([tick,mode,0,phase,(250+tick)%256,tick,10,5,1000,'00'.repeat(16),mode===1?'1010590310185a0318105b0318185c03':'',1,'','00000000']);
 }
 for(let i=0;i<4;i++){
  for(const phase of [1,2,2])draw(4,phase);
  draw(1,2);
  for(const phase of [1,2,2])draw(4,phase);
 }
 draw(3,2);
 const order=[[32,20,40,5,1000,'00'.repeat(20)]];
 const s=selectionTiming(rows,order);
 assert.deepEqual(s.groups.advance,{draws:12,prepareMs:120,publishMs:60});
 assert.deepEqual(s.groups.return,s.groups.advance);
 assert.equal(s.groups.cursor.draws,4);
 assert.equal(selectionTiming(rows.map(row=>[...row,'2']),order).groups.cursor.services,8);
 assert.equal(s.motion.length,24);
 assert.deepEqual([s.setupMs,s.orderMs,s.commitMs],[20,40,5]);
 assert.throws(()=>selectionTiming(rows,[]),/Incomplete/);
 const hand=rows[3][10];
 rows[3][10]=hand.slice(8);
 assert.throws(()=>selectionTiming(rows,order),/hand/);
 rows[3][10]=hand;
 rows[3][12]='1b123a03';
 assert.throws(()=>selectionTiming(rows,order),/numeral/);
 rows[3][12]='';
 rows.splice(4,1);
 assert.throws(()=>selectionTiming(rows,order),/tick/);
});
test('selection observer requires a unique linked order call in the command bank',()=>{
 const rom=Buffer.alloc(0xc000),symbols={_ff3_effect_wait:0x2345,_ff3_native_service:0x1234,_ff3_turn_order:0x15678,_ff3_live_turn_update:0x24020,___sdcc_bcall_ehl:0x321,_ff3_party_refresh_present:0x34567};
 const call=[0x1e,1,0x21,0x78,0x56,0xcd,0x21,3];
 rom.set(call,0x8040);
 assert.match(selectionProbe(rom,symbols),/bank=2,order=16453,drawBank=3,draw=17767,service=4660,wait=9029/);
 rom.set(call,0x8050);
 assert.throws(()=>selectionProbe(rom,symbols),/probe sites/);
});
test('A954 scans all party slots after the Run roll, including incapacitated members',()=>{
 for(const op of [2,3])for(const flags of [0,1])for(const slot of [0,1,2,3])
 for(const condition of [0,64,128])for(const effect of [0,1,32,40,64,128]){
  const s=resultSeed();
  s[R.flags]=flags;
  s[slot*64+1]=condition;
  s[slot*64+2]=effect;
  const r=sourceResult(data,s,op);
  const blocked=flags||effect&32;
  assert.deepEqual([r.ok,r.state[R.result],r.state[R.escape],r.state[R.message],...r.counters],
   [1,blocked?0:2,blocked?0:240,blocked?31:30,17,op===2?1:0,239]);
 }
});
test('286 replay detects missing dispatch, stale automatic target and RNG drift',()=>{
 const b=turnSeed(2),counters=Buffer.from([17,73,239]);
 b[2]=40;b[65]=128;b[129]=64;b[194]=1;
 const r=sourceTurn(data,b,counters,motionRngTable(data,0));
 assert.equal(r.ok,1);
 assert.deepEqual([...r.state.subarray(46,49)],[4,128,0]); // only self is eligible
 const entry={formation:286,party:party().toString('hex')},q={entries:[entry]};
 const snap=['auto',0,1,0,'00'+counters.toString('hex'),b.subarray(0,828).toString('hex'),'0000','0000000000',0,
  '00'+r.counters.toString('hex'),r.state.subarray(44,49).toString('hex')];
 const trace=()=>'pace-gaze:'+snap.join(',');
 assert.equal(auditSewerConfusion(data,q,trace()).confused,1);
 assert.throws(()=>auditSewerConfusion(data,q,''),/Missing 286/);
 snap[10]='0000044000';
 assert.throws(()=>auditSewerConfusion(data,q,trace()),/BF17/);
 snap[9]='00ffffff';
 assert.throws(()=>auditSewerConfusion(data,q,trace()),/RNG/);
});

test('busy sewer pages require both object tables and AF97 motion across wrap',()=>{
 const f=Buffer.alloc(80),a=Buffer.alloc(192),b=Buffer.alloc(192);
 f[23]=3;f[24]=86;f[66]=1;a[0]=30;a[8]=1;a[12]=1;
 const at=(clock,phase,x)=>{
  f[73]=clock+1;f[67]=phase;a[6]=x;
  return {clock,field:f.toString('hex'),part1:a.toString('hex'),part2:b.toString('hex')};
 };
 const base=at(253,0,3),run=p=>sewerBusyPose(data,g,p,base);
 assert.equal(Buffer.from(run(at(0,48,6)).part1,'hex')[6],5);
 assert.equal(run(at(0,32,6)),undefined);
 assert.equal(run(at(0,48,7)),undefined);
 b[191]=1;
 assert.equal(run(at(0,48,6)),undefined);
});

test('9056 can retire a command without an 8FF7 owner but cannot lose an active script',()=>{
 const steps=[0,1,2,3,4,4,5,6,7].map(command=>({turn:2,command,active:+[4,7].includes(command)}));
 assert.deepEqual(displaySerials(steps,[[4],[7]]),[4,7]);
 assert.throws(()=>displaySerials(steps,[[7]]),/command interval/);
 assert.throws(()=>displaySerials(steps.filter(t=>t.command!==2),[[4],[7]]),/command interval/);
 assert.throws(()=>displaySerials(steps,[[7],[4]]),/command interval/);
});
test('LCD owner costs separate reward computation, notices and transfer overlap',()=>{
 const steps=[{turn:7,active:0,length:2},{turn:7,active:1,length:3},{turn:2,active:0,length:1}];
 const rows=[['reward',1000,10,12,4,3,9,8,5,3,2],['notice',1000,15,10,2,4,5,8,3,3,3],
  ['transition',1000,8,3,1,0,1,1,1,0,1]];
 const c=phaseCosts(rows,steps);
 assert.deepEqual([c.reward.audioMs,c.reward.overlappedAudioMs,c.notice.frames,c.transition.frames],[12,9,3,1]);
 assert.throws(()=>phaseCosts(rows.slice(1),steps),/Incomplete/);
 assert.throws(()=>phaseCosts(rows.concat([rows[0]]),steps),/Invalid/);
 rows[0][6]=13;
 assert.throws(()=>phaseCosts(rows,steps),/Invalid/);
});
test('palette timing separates snapshot stalls from fade preparation',()=>{
 assert.deepEqual(paletteTiming([[61,65,68]]),{readFrames:4,prepareFrames:3});
 assert.throws(()=>paletteTiming([[62,61,64]]),/interval/);
 assert.throws(()=>paletteTiming([[61,62,60]]),/interval/);
});
test('FA5B keeps every quarter shade for all 65536 palette words including bit 15',()=>{
 const input=Buffer.alloc(128),out=Buffer.alloc(512);
 const verify=()=>verifyFade([[input.toString('hex'),out.toString('hex'),input.toString('hex')]]);
 assert.throws(()=>verifyFade([[input.toString('hex'),out.toString('hex'),'ff']]),/hardware palette/);
 for(let start=0;start<65536;start+=64){
  for(let i=0;i<128;i+=2){
   const v=start+i/2,h=(v>>1)&0x3def,q=(h>>1)&0x1ce7;
   input.writeUInt16LE(v,i);
   out.writeUInt16LE(h+q+(v&h&0x421),i);
   out.writeUInt16LE(h,128+i);
   out.writeUInt16LE(q,256+i);
  }
  assert.equal(verify(),256);
 }
 out[511]=1;
 assert.throws(verify,/Fade color/);
 assert.throws(()=>verifyFade([]),/capture/);
});
test('melee shadows allow either initial page, enforce the first dirty edge and hardware digest',()=>{
 const pages=Array.from({length:74},(_,i)=>[i+7,i>>1,0,0,i<14?65535:0]);
 const shadows=pages.map(([frame],i)=>[frame,i<14?0:1,321]);
 const reversed=shadows.map(([f,p,h])=>[f,p^1,h]);
 const reference=meleeShadows(pages,shadows);
 assert.notDeepEqual(meleeShadows(pages,reversed),reference);
 reversed.forEach(r=>r[1]^=1);
 reversed[7][2]++;
 assert.notDeepEqual(meleeShadows(pages,reversed),reference);
 for(const [i,k] of [[0,1],[13,1],[14,1],[71,1],[73,0]]){
  const bad=shadows.map(r=>r.slice());bad[i][k]^=1;
  assert.throws(()=>meleeShadows(pages,bad));
 }
});
test('pending wipe clock split excludes service and DMA, keeps prior traces readable',()=>{
 assert.equal(wipePosted([]),undefined);
 assert.deepEqual(wipePosted([[2000,40,100]]),{beforeWaitMs:20,waitLoopMs:50,totalMs:70});
 for(const bad of [[[0,1,2]],[[20,-1,3]],[[20,1]],[[20,1,2],[20,1,2]]])assert.throws(()=>wipePosted(bad));
});
