import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {summonProgram,spillBands} from '../tools/summon-program.mjs';
import {R} from '../tools/battle-result-source.mjs';
import {C} from '../tools/battle-status-cast-source.mjs';
import {Q,commandCastSeed,sourceCommandCast,summonReference} from '../tools/battle-command-cast-source.mjs';
import {summonGraphics} from '../tools/battle-summon-source.mjs';
import {offset} from '../tools/render-budget-source.mjs';
import {sourceSpellEligibility} from '../tools/battle-item-use-source.mjs';

test('B953, 9FD6 and A08C use job, level and actual draws to dispatch all 24 attacks',async()=>{
 const {data}=await input(),modes=[0,0,0];
 for(let i=0;i<8;i++){
  const jobs=Array.from({length:22},(_,j)=>j).filter(j=>sourceSpellEligibility(data,55-i*7,j));
  assert.deepEqual(jobs,[15,19,20]);
  for(const [job,start,k] of [[15,0,0],[15,73,1],[19,0,2],[20,73,2]]){
   const r=summonReference(data,i,job,start),n=i*3+k;
   assert.equal(r.mp,2);assert.equal(r.index,i*16+k);assert.equal(r.attack,91+n);
   assert.equal(r.name,33+n);assert.equal(r.message,r.failed?59:120+n);
   assert.equal(r.temporary[0],130);assert.deepEqual([...r.temporary.subarray(15,18)],[130,122,126]);
   const flags=data[offset(48,0x98c0+8*r.attack)+5],mode=flags&128?0:flags&64?1:2;
   if(job!==20)modes[mode]++;
   assert.equal(r.flags,[64,192,128][mode]);assert.equal(r.mask,r.reserved);
   if(mode===2){
    assert.ok(r.mask&&!(r.mask&(r.mask-1)));
    const retry=summonReference(data,i,job,start,{excluded:r.mask});
    assert.ok(retry.mask&&!(retry.mask&r.mask));
   }else assert.equal(r.mask,mode?255:240);
  }
 }
 assert.deepEqual(modes,[4,11,9]);
});
test('Odin Reflect keeps the real caster while 9369 commits enemy slot markers through the temporary summon',async()=>{
 const {data}=await input(),level=5,a=64;
 const b=commandCastSeed(data,55-level*7,{actor:1});
 b[Q.level]=level;b[Q.party+a]=15;b[a+7+level]=3;b[a+47]=b[a+48]=0;
 b[R.flags]=137;b[R.types]=0;b[R.remaining]=1;
 for(let slot=1;slot<8;slot++){
  b[R.types+slot]=255;b[R.dead+slot]=128+slot;b[257+64*slot]=128;
 }
 const r=sourceCommandCast(data,b,[17,0,239]);
 assert.equal(r.ok,1);assert.equal(r.state[Q.cast+C.spell],106);
 assert.equal(r.state[R.actor],1);assert.equal(r.state[R.target],64);
 assert.equal(r.state[a+7+level],2);
 assert.deepEqual(r.state.subarray(R.dead+1,R.dead+8),Buffer.from([129,130,131,132,133,134,135]));
 assert.deepEqual(r.summonResult.subarray(R.dead+1,R.dead+8),Buffer.alloc(7,128));
 assert.equal(r.summonResult[R.remaining],1);
});

test('Special escape and instant KO refuse bosses',async()=>{
 const {data}=await input();
 for(const [level,job,counter]of [[0,15,0],[5,20,0],[7,15,73]]){
  const r=summonReference(data,level,job,counter,{boss:true});
  assert.equal(r.result,0);assert.equal(r.failed,1);assert.equal(r.message,59);
 }
});
test('Boss status immunity and $7E93 are separate across all 24 source results',async()=>{
 const {data}=await input();
 for(let level=0;level<8;level++)for(const [job,start]of [[15,0],[15,73],[19,0]]){
  const r=summonReference(data,level,job,start,{boss:true}),n=r.attack-91;
  assert.equal(r.mp,2);
  assert.equal(!!r.failed,[0,17,22].includes(n));
  if([3,6,18].includes(n))assert.equal(r.hit,0);
  if([4,7,8,16].includes(n))assert.equal(r.hit,r.mask);
 }
});
test('Raw $2005 writes cover every wave and all four sword bands in both orientations',async()=>{
 const {data}=await input();
 for(const back of [false,true]){
  const wave=summonGraphics(data,1,0,back),blade=summonGraphics(data,5,2,back);
  assert.equal(wave.scans.length,128);
  for(const [i,line]of wave.scans.entries()){
   assert.equal(line.length,109);
   // The very first write is above the V6 enemy crop.
   const width=i<16?Math.max(0,i-1):i<112?15:127-i;
   assert.equal(Math.max(...line.slice(1)),width);
   assert.deepEqual(line.slice(1,-16),line.slice(17));
  }
  assert.equal(blade.scans.length,96);
  for(const [a,b,c,d]of blade.scans){
   assert.equal(a,c);assert.equal(b,d);assert.equal(a^b,255);
  }
  assert.deepEqual(blade.scans.slice(64),Array(32).fill(blade.scans[64]));
  assert.deepEqual(summonGraphics(data,5,2,back,null,{failed:true}).scans,[]);
 }
});
test('B050 reaches all 24 actual graphics branches and posts their sound requests',async()=>{
 const {data}=await input();
 for(let n=0;n<24;n++){
  const s=summonGraphics(data,Math.floor(n/3),n%3);
  assert.equal(s.cells,[9,16,16,29,30,54,49,50][Math.floor(n/3)]);
  assert.equal(s.resources.chr.length,16*s.cells);
  assert.equal(s.width*s.height,s.map.length);
  assert.equal(s.entry,data.readUInt16LE(offset(50,0x80da+2*n)));
  assert.equal(s.waits[0x8e63],10);
  assert.equal(s.audio[0],159);assert.ok(s.audio.slice(1).every(v=>v===(128|data[offset(47,0xafc0+n)])));
  assert.equal(s.audio.length,n===8?9:[9,15,21].includes(n)?5:2);
  assert.equal(s.irqWaits,n===3?128:n===17?384:0);
 }
});


test('32/874C rejects a failed Zantetsuken before its 16 waits, sound and IRQ',async()=>{
 const {data}=await input();
 for(const back of [false,true]){
  const miss=summonGraphics(data,5,2,back,null,{actor:2,failed:true});
  assert.equal(miss.entry,0x874c);
  assert.equal(miss.waits[0x8e63],10);
  assert.equal(miss.irqWaits,0);
  assert.deepEqual(miss.audio,[159]);
  assert.equal(miss.draws,0);
 }
});

test('B050 dictionaries cover every source cell, wait and effect request for the other seven summons',async()=>{
 const {data}=await input();
 for(let n=0;n<24;n++)if(n<12||n>=15){
  const {src,body,bytes,commands,tail,patterns,frames,highest}=summonProgram(data,n);
  const height=bytes[0]?16:8,lines=new Uint8Array(144);
  assert.ok(bytes.length<=16384&&bytes[1]<=96&&highest+6<=40);
  assert.equal(commands.reduce((sum,r)=>sum+r[0],0),10+frames);
  assert.equal(commands.slice(0,10).reduce((sum,r)=>sum+r[0],0),10,'Independent entry waits '+n);
  assert.equal(commands.reduce((sum,r)=>sum+r[6],0),src.draws);
  assert.equal(commands.reduce((sum,r)=>sum+r[5],0)+(tail.length?4:0),src.audio.length-1);
  if(height===16)spillBands.forEach((v,i)=>lines.fill(v,i*8,i*8+8));
  else for(const y of [24,24,40,48,56,80,88,88])for(let i=0;i<height;i++)lines[y+i]++;
  const actual=new Map(),expected=new Map();
  for(const [y,x,t,a]of body){
   assert.ok(y>=0&&y+height<=104);
   for(let i=0;i<height;i++)lines[y+i]++;
   for(let i=0;i<height/8;i++){
    const tile=patterns[(t-16)/(height/8)].subarray(i*16,i*16+16);
    if(!tile.some(Boolean))continue;
    const key=[y+8*i,x].join();
    assert.ok(!actual.has(key));actual.set(key,[a,tile]);
   }
  }
  const top=Math.min(...[...actual.keys()].map(k=>Number(k.split(',')[0])));
  for(const [i,v]of src.map.entries())if(v!==255){
   const key=[top+8*Math.floor(i/src.width),160-8*src.width+8*(i%src.width)].join(),at=(v&63)*16;
   expected.set(key,[v>>6,src.resources.chr.subarray(at,at+16)]);
  }
  assert.deepEqual(actual,expected,'Full body and palette '+n);
  assert.ok(Math.max(...lines)<=10);
 }
});
