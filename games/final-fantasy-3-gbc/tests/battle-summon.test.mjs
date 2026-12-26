import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {summonProgram,spillBands} from '../tools/summon-program.mjs';
import {summonReference} from '../tools/battle-command-cast-source.mjs';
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
test('Special escape and instant KO refuse bosses',async()=>{
 const {data}=await input();
 for(const [level,job,counter]of [[0,15,0],[5,20,0],[7,15,73]]){
  const r=summonReference(data,level,job,counter,{boss:true});
  assert.equal(r.result,0);assert.equal(r.failed,1);assert.equal(r.message,59);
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
