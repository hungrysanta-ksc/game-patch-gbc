import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {ariaSelection} from '../tools/aria-audit.mjs';
import {restoredPatterns} from '../tools/story-field-source.mjs';
import {sourceJobChange} from '../tools/field-jobs-source.mjs';
import {bossPages} from '../tools/shrine-audit.mjs';
import {auditWaterReveal,waterRestoration,waterInn,waterMage} from '../tools/kraken-audit.mjs';

const {data}=await input();
function flooded(){
 const p=Buffer.alloc(1024);
 p[0]=1;p[8]=2;p[17]=4;p[27]=99;p[32]=18;p[33]=3;p[41]=192;
 p.fill(255,160,192);
 for(let j=0;j<4;j++){
  const i=256+j*64;
  p[i]=8;p[i+1]=16;
  p[i+2]=[2,128,64,0][j];p[i+12]=[10,0,54,100][j];
  p[i+14]=120;p[i+49]=15;
 }
 return p;
}

test('Arc restores his job by paying capacity and equipping owned gear, with no free MP',()=>{
 const p=flooded();
 p[322]=0;p[332]=90;p[11]=5;
 p.set([115,0,98],192);p.set([1,0,1],224);
 const {party,cost}=waterMage(data,p);
 assert.equal(cost,16);
 assert.deepEqual([party[11],party[27],party[320],party[332],party[576],party[577]],[5,83,4,90,98,115]);
 assert.deepEqual([...party.subarray(368,384)],[0,15,0,6,0,5,0,4,0,2,0,0,0,0,0,0]);
 assert.equal(party.subarray(224,256).some(Boolean),false);
 p[224]=0;
 assert.throws(()=>waterMage(data,p),/owns gear 115/);
});

test('F9 consumes the reveal latch, leaves the save page intact and delays Water jobs until Amur',()=>{
 const p=flooded();
 const {state,world,x,y}=waterRestoration(data,p);
 assert.deepEqual([world,x,y],[3,171,182]);
 assert.deepEqual([...state.subarray(0,4)],[1,169,184,3]);
 assert.deepEqual([state[8],state[17],state[32],state[33]],[2,4,50,35]);
 assert.deepEqual([p,state].map(s=>ariaSelection(data,s,'tile',49)),[79,0]);
 assert.ok(state.subarray(192).equals(p.subarray(192)));
 const end=waterInn(data,state);
 assert.equal(end[33],39);
 // This party inherited a spin request from the flooded world. Only
 // the transient bit can disappear while FC80 waits on the surface.
 const spinning=Buffer.from(state);spinning[47]=0x41;
 const settled=waterInn(data,spinning);
 assert.equal(settled[47],1);
 assert.equal(spinning[47],0x41);
 settled[47]=0;
 assert.ok(settled.equals(end));
 assert.deepEqual([p,state,end].map(s=>sourceJobChange(data,s,0).count),[10,10,17]);
 assert.deepEqual([256,320,384,448].map(i=>[end[i+2],end[i+12],end[i+48]]),
  [[0,120,15],[128,0,15],[64,54,15],[0,120,15]]);
});

test('9406 accepts a mid-copy poll but rejects a lost update and a torn suffix',()=>{
 const samples=[...restoredPatterns(data)].map(b=>b.toString('hex'));
 const first=Buffer.from(samples[0],'hex'),next=Buffer.from(samples[1],'hex');
 const split=next.findIndex((n,i)=>n!==first[i])+1;
 const partial=Buffer.concat([next.subarray(0,split),first.subarray(split)]);
 const observed=[samples[0],partial.toString('hex'),...samples.slice(1)];
 assert.deepEqual(auditWaterReveal(data,observed),{samples:514,writes:512,partial:1,inferred:0});
 partial[partial.length-1]^=1;
 observed[1]=partial.toString('hex');
 assert.throws(()=>auditWaterReveal(data,observed),/Torn water/);
 samples.splice(2,1);
 assert.throws(()=>auditWaterReveal(data,samples),/Torn water|512 water/);
});

test('Kraken requires every rise and fall row and allows one extra poll of the last cleared row',()=>{
 const rows=72,entry={profile:1};
 const hashes=base=>Array.from({length:rows},(_,i)=>String(base+i));
 const reveal=hashes(1000),fallHashes=hashes(2000);
 const rise=reveal.map((hash,i)=>(i+1)+':'+hash),fall=fallHashes.map((hash,i)=>i+':'+hash);
 const lines=(tag,items)=>Array.from({length:Math.ceil(items.length/20)},
  (_,i)=>tag+items.slice(20*i,20*i+20).join()).join('\n');
 function verify(cleared,shown=rise){
  const log=lines('world-rise:',shown)+'\n'+lines('world-fall:1:'+cleared.length+':',cleared);
  return bossPages([{...entry,reveal,fallHashes}],entry,log,rows,'Kraken');
 }
 const last=fall.at(-1);
 assert.deepEqual(verify(fall),{rise:72,fall:72});
 assert.deepEqual(verify([...fall,last]),{rise:72,fall:73});
 assert.throws(()=>verify([...fall,last,last]),/Kraken removal/);
 assert.throws(()=>verify(fall.filter((_,i)=>i!==20)),/Kraken removal/);
 assert.throws(()=>verify([...fall,'71:0']),/Kraken removal/);
 assert.throws(()=>verify(fall,rise.slice(1)),/Kraken appearance/);
});
