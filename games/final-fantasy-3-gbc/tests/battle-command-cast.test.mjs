import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {Q,commandCastCases,commandCastSeed,sourceCommandCast,commandCastAssets} from '../tools/battle-command-cast-source.mjs';
import {C} from '../tools/battle-status-cast-source.mjs';
import {R,sourceResult} from '../tools/battle-result-source.mjs';
test('Kill uses separately truncated level terms, resistance and boss guards before status commit',async()=>{
 const {data}=await input();
 for(const level of [3,4,7,99])for(const boss of [false,true]){
  const b=commandCastSeed(data,22,{item:187,enemy:true,mask:255});
  const cutoff=(level>>1)+(level>>2);
  b[48]=192;b[0]=level;b[R.flags]=boss?128:0;
  for(let i=0;i<8;i++){
   const v=b.subarray(256+64*i);
   v[0]=cutoff-(i%2===0?1:0);v[1]=v[2]=v[19]=0;v[36]=i===2?128:0;
   v.writeUInt16LE(9999,3);v.writeUInt16LE(9999,5);
  }
  const r=sourceCommandCast(data,b),s=r.state;
  assert.equal(r.ok,1);assert.equal(s[Q.cast+C.hit],boss?0:138);
  assert.equal(s[Q.command+7],boss?255:10);
  assert.equal(s[Q.bag+32],2);
  assert.ok(s.subarray(Q.cast+C.numbers,Q.cast+C.numbers+32).every(n=>n===255));
  for(let i=0;i<8;i++){
   const hit=!boss&&[0,4,6].includes(i);
   assert.equal(s.readUInt16LE(259+64*i),hit?0:9999);
   assert.equal(s[R.targetStatus+i*2],hit?128:0);
  }
 }
});
test('A3BB filters only selected slots and charges an empty cast without redirecting',async()=>{
 const {data}=await input();
 for(const item of [22,179,183,187])for(const lost of [0,64,128,256]){
  const b=commandCastSeed(data,item===183?7:item===187?22:37,{item,enemy:true,mask:192});
  b[48]|=64;b[257]=128;b.writeUInt16LE(lost,321);
  const r=sourceCommandCast(data,b);
  assert.equal(r.ok,1);assert.equal(r.state[Q.cast+C.mask],lost?0:64);
  assert.equal(r.state[Q.bag+32],item<87?3:2);
  assert.equal(r.state.readUInt16LE(Q.cast+C.numbers),65535);
  if(lost){
   assert.deepEqual([...r.counters],[17,0,239]);
   assert.equal(r.state[Q.cast+C.hit],0);
   assert.ok(r.state.subarray(Q.cast+C.numbers,Q.cast+C.numbers+32).every(n=>n===255));
  }
 }
});
test('shared item callers keep their own multipliers, names, filters and costs',async()=>{
 const {data}=await input();
 for(const item of [4,184,193,194,195,20]){
  const enemy=item!==20,mask=enemy?255:240;
  const b=commandCastSeed(data,enemy?32:52,{item,mask,enemy});
  b[48]|=64;
  for(let i=0;i<12;i++){b.writeUInt16LE(5,i*64+3);b.writeUInt16LE(200,i*64+5);b[i*64+19]=0;}
  const first=(enemy?4:0)*64;
  b[first+65]=64;b[first+129]=128;b[first+194]=1;
  const r=sourceCommandCast(data,b),s=r.state;
  assert.equal(r.ok,1);assert.equal(s[Q.cast+C.mask],mask&143);
  assert.equal(s[Q.command+6],item);assert.equal(s[Q.cast+C.itemHits],item<87?1:3);
  assert.equal(s[Q.bag+32],item<87?3:2);
  if(item===4||item===184)assert.equal(s[Q.cast+C.spell],32);
  if(!enemy){
   assert.equal(s[Q.cast+C.spell],52);assert.ok(s.readUInt16LE(3)>5);
   assert.equal(s.readUInt16LE(Q.cast+C.numbers),0x8000|(s.readUInt16LE(3)-5));
   for(const n of [1,2,3])assert.equal(s.readUInt16LE(n*64+3),5);
  }
 }
});
test('original Elixir reads each target maximum MP from canonical party without curing status or rolling RNG',async()=>{
 const {data}=await input();for(const actor of [0,1,2,3])for(const target of [0,1,2,3]){
  const b=commandCastSeed(data,64,{item:168,actor,mask:128>>target}),at=target*64;
  b[actor*64+1]=48;b[at+1]=2;b[at+2]=6;b.writeUInt16LE(7,at+3);b.writeUInt16LE(9999,at+5);b.fill(255,at+7,at+15);
  const r=sourceCommandCast(data,b);assert.equal(r.ok,1);assert.equal(r.state.readUInt16LE(at+3),9999);
  assert.deepEqual([...r.state.subarray(at+7,at+15)],Array.from({length:8},(_,n)=>b[Q.party+target*64+49+n*2]));
  assert.deepEqual(r.state.subarray(at+1,at+3),b.subarray(at+1,at+3));assert.deepEqual(r.state.subarray(Q.party),b.subarray(Q.party));
  assert.ok(r.state.subarray(Q.cast+C.numbers,Q.cast+C.numbers+32).every(n=>n===255));assert.equal(r.state[Q.bag+32],2);assert.deepEqual([...r.counters],[17,0,239]);
 }
});
test('Elixir retains original dead, stone and jumping filters and one consumption for a mixed mask',async()=>{
 const {data}=await input(),b=commandCastSeed(data,64,{item:168,mask:240});b[65]=64;b[129]=128;b[194]=1;b.fill(0,7,15);b[Q.bag+32]=1;
 const r=sourceCommandCast(data,b);assert.equal(r.ok,1);assert.equal(r.state[Q.cast+C.mask],128);assert.equal(r.state[Q.bag],0);assert.equal(r.state[Q.bag+32],0);
 for(const at of [64,128,192])assert.deepEqual(r.state.subarray(at+3,at+15),b.subarray(at+3,at+15));
 for(const status of [64,128]){const x=commandCastSeed(data,64,{item:168});x[65]=status;const q=sourceCommandCast(data,x);assert.equal(q.state[Q.cast+C.mask],0);assert.equal(q.state[Q.bag+32],2);assert.deepEqual(q.state.subarray(67,79),x.subarray(67,79));}
 const enemy=commandCastSeed(data,64,{item:168,enemy:true}),q=sourceCommandCast(data,enemy);assert.equal(q.ok,0);assert.deepEqual(q.state,enemy);
});
test('original potion multipliers share one restorative RNG draw and display effective healing',async()=>{
 const {data}=await input();for(const [item,healed]of [[166,90],[167,360]]){
  const b=commandCastSeed(data,63,{item});b.writeUInt16LE(10,67);b.writeUInt16LE(2000,69);
  const r=sourceCommandCast(data,b);assert.equal(r.ok,1);assert.equal(r.state.readUInt16LE(67),10+healed);assert.equal(r.state.readUInt16LE(Q.cast+C.numbers+2),0x8000|healed);assert.deepEqual([...r.counters],[17,1,239]);
  b.writeUInt16LE(20,69);const capped=sourceCommandCast(data,b);assert.equal(capped.state.readUInt16LE(67),20);assert.equal(capped.state.readUInt16LE(Q.cast+C.numbers+2),0x800a);assert.equal(capped.state[Q.bag+32],2);
 }
});
test('excluded potion targets consume once without healing RNG; holy weakness converts restorative power into damage',async()=>{
 const {data}=await input();for(const status of [64,128]){const b=commandCastSeed(data,63,{item:166});b[65]=status;const r=sourceCommandCast(data,b);assert.equal(r.ok,1);assert.equal(r.state[Q.bag+32],2);assert.equal(r.state[Q.cast+C.mask],0);assert.deepEqual([...r.counters],[17,0,239]);}
 const b=commandCastSeed(data,63,{item:166});b[82]=128;b[83]=0;const r=sourceCommandCast(data,b);
 assert.equal(r.ok,1);assert.equal(r.state[Q.cast+C.messageKind],1);assert.equal(r.state[Q.bag+32],2);
 assert.ok(r.state.readUInt16LE(67)<b.readUInt16LE(67));assert.ok(r.state.readUInt16LE(Q.cast+C.numbers+2)<0x8000);
});
test('original selected level, not spell properties, owns MP debit before silence/target rejection',async()=>{
 const {data}=await input();for(const silence of [0,16])for(const target of [0,128]){const b=commandCastSeed(data);b[1]=silence;b[65]=target;b[Q.level]=7;b[14]=3;
  const r=sourceCommandCast(data,b);assert.equal(r.ok,1);assert.equal(r.state[14],2);assert.equal(r.state[9],5);
  if(silence){assert.equal(r.state[Q.cast+C.effect],24);assert.equal(r.state[Q.cast+C.messages],80);assert.deepEqual([...r.counters],[17,0,239]);}}
});
test('normalized enemy spell does not debit a party MP byte',async()=>{
 const {data}=await input(),b=commandCastSeed(data,33,{actor:4});b[4*64+44]|=16;b[4*64+46]=33;b[4*64+9]=5;b[Q.level]=255;
 const r=sourceCommandCast(data,b);assert.equal(r.ok,1);assert.equal(r.state[4*64+9],5);assert.equal(r.state[9],5);
});
test('reservation confirmation returns the item once; execution consumes it once even for an excluded target',async()=>{
 const {data}=await input(),b=commandCastSeed(data,18,{item:170});b[Q.operation]=1;b[63]=170;b[Q.bag+32]=1;b[65]=128;
 const confirmed=sourceCommandCast(data,b);assert.equal(confirmed.state[Q.bag+32],2);assert.equal(confirmed.state[63],0);
 confirmed.state[Q.operation]=0;const executed=sourceCommandCast(data,confirmed.state);assert.equal(executed.state[Q.bag+32],1);assert.equal(executed.state[Q.cast+C.mask],0);
 assert.deepEqual([...executed.counters],[17,0,239]);
});
test('last consumed item clears its ID; equipped cast leaves the inventory and MP intact',async()=>{
 const {data}=await input(),b=commandCastSeed(data,18,{item:170});b[Q.bag+32]=1;const r=sourceCommandCast(data,b);assert.equal(r.state[Q.bag],0);assert.equal(r.state[Q.bag+32],0);
 const {weapons,t}=commandCastAssets(data);const id=Array.from({length:86},(_,i)=>i+1).find(i=>t.ids.includes(weapons[i*8+4]&127));assert.ok(id);
 const w=commandCastSeed(data,18,{item:id}),s=sourceCommandCast(data,w);assert.equal(s.ok,1);assert.deepEqual(s.state.subarray(Q.bag,Q.bag+64),w.subarray(Q.bag,Q.bag+64));assert.equal(s.state[9],5);
});
test('ineffective key item and boss-blocked Luck Mallet retain quantity',async()=>{
 const {data}=await input(),{t}=commandCastAssets(data),id=152+[...t.itemSpells].indexOf(127);
 for(const item of [id,173]){const b=commandCastSeed(data,18,{item});b[R.flags]=16;b[65]=64;const r=sourceCommandCast(data,b);assert.equal(r.ok,1);assert.equal(r.state[Q.bag+32],3);assert.equal(r.state[Q.cast+C.effect],24);assert.equal(r.state[Q.cast+C.mask],0);}
});
test('return prioritizes existing stack and preserves original byte wrapping',async()=>{
 const {data}=await input(),b=commandCastSeed(data);b[Q.operation]=1;b[63]=170;b[Q.bag+7]=170;b[Q.bag+39]=255;b[46]=6;b[64+46]=7;
 const r=sourceCommandCast(data,b);assert.equal(r.state[Q.bag],0);assert.equal(r.state[Q.bag+7],170);assert.equal(r.state[Q.bag+39],0);assert.equal(r.state[Q.running],2);
});
test('ordinary attacks on one or eight targets spend one MP at the selected tier',async()=>{
 const {data}=await input();
 const rows=commandCastCases(data).filter(row=>row.tag==='ordinary-learned');
 assert.equal(rows.length,30);
 for(const {state:b,counters} of rows){
  const r=sourceCommandCast(data,b,counters),level=b[Q.level];
  assert.equal(r.ok,1);assert.equal(r.state[7+level],4);
  assert.equal(r.state[Q.cast+C.spell],b[46]-200);
  assert.equal(r.state[Q.cast+C.mask],b[47]);
  assert.deepEqual(r.state.subarray(Q.bag,Q.bag+64),b.subarray(Q.bag,Q.bag+64));
 }
});
test('invalid summon reservation, non-spell command, unresolved actor and missing item fail before mutations',async()=>{
 const {data}=await input();for(const edit of [b=>b[46]=206,b=>b[46]=199,b=>b[2]=32,b=>b[Q.level]=8]){const b=commandCastSeed(data);edit(b);const r=sourceCommandCast(data,b);assert.equal(r.ok,0);assert.deepEqual(r.state,b);assert.deepEqual([...r.counters],[17,0,239]);}
 const b=commandCastSeed(data,18,{item:170});b[Q.bag]=0;assert.equal(sourceCommandCast(data,b).ok,0);
});
test('9F33 spends once before A3D7 filters KO, stone and jump from a reserved group',async()=>{
 const {data}=await input(),rows=commandCastCases(data).filter(x=>x.tag==='reserved-spell-loss');
 assert.equal(rows.length,40);
 for(const {state:b,counters} of rows){
  const r=sourceCommandCast(data,b,counters),v=r.state.subarray(Q.cast),actor=b[R.actor];
  assert.equal(r.ok,1);assert.equal(r.state[actor*64+7+b[Q.level]],2);
  let mask=255;
  for(let i=0;i<8;i++){
   const k=(4+i)*64;
   if(!(b[k+1]&192)&&!(b[k+2]&1))continue;
   mask&=~(128>>i);
   assert.equal(v.readUInt16LE(C.numbers+2*i),65535);
   assert.equal(r.state[k+38],2);assert.equal(r.reflect[1+i],0);
   assert.equal(r.state.readUInt16LE(k+3),b.readUInt16LE(k+3));
  }
  assert.equal(v[C.mask],mask);assert.equal(v[C.hit]&~mask,0);
  if(!mask){
   assert.deepEqual([...r.counters],counters);
   assert.ok(v.subarray(C.numbers,C.messages).every(n=>n===255));
  }
 }
});
test('B04C stops on lethal recoil, preserving costs, masks and both numeral pages until A458',async()=>{
 const {data}=await input(),rows=commandCastCases(data).filter(x=>x.tag==='reflect-last-hero');
 assert.equal(rows.length,32);
 for(const {state:b,counters} of rows){
  const actor=b[R.actor],at=actor*64,stop=Array.from({length:8},(_,i)=>i).find(i=>b[294+i*64]);
  const q=sourceCommandCast(data,b,counters),s=q.state,page=Q.cast+C.numbers;
  assert.equal(q.ok,1);
  assert.equal(q.reflect[0],128>>stop);
  assert.equal(q.reflect[stop+1],128>>actor);
  assert.equal(s[Q.cast+C.hit],255);
  assert.equal(s[Q.bag+32],b[Q.bag+32]-(b[at+44]&8?1:0));
  assert.equal(s[at+9],b[at+9]-(b[at+44]&8?0:1));
  assert.ok(s.readUInt16LE(page+16+actor*2)>0&&s.readUInt16LE(page+16+actor*2)<65535);
  for(let i=0;i<8;i++){
   assert.equal(s.readUInt16LE(page+2*i)===65535,i>=stop);
   if(i>stop)assert.deepEqual(s.subarray(256+64*i,320+64*i),b.subarray(256+64*i,320+64*i));
  }
  const committed=sourceResult(data,s.subarray(0,828),0,q.counters).state;
  assert.equal(committed[R.result],0);
  assert.equal(committed.readUInt16LE(at+3),0);
  assert.ok(committed[at+1]&128);
  // Synthetic outcome boundary, including simultaneous elimination.
  for(const remaining of [7,0]){
   committed[R.remaining]=remaining;
   assert.equal(sourceResult(data,committed,4,q.counters).state[R.result],128);
   const survivor=Buffer.from(committed);survivor[1+64*((actor+1)%4)]=0;
   assert.equal(sourceResult(data,survivor,4,q.counters).state[R.result],remaining?0:64);
  }
 }
});
test('Mixed group accumulates repeated returns and commits both sides without marking the reflectors dead',async()=>{
 const {data}=await input();
 const {state:b,counters}=commandCastCases(data).find(x=>x.tag==='elemental-179-reflect'&&x.state[48]===192);
 b.writeUInt16LE(1,4*64+3);
 for(let i=1;i<4;i++)b.writeUInt16LE(1,64*i+3);
 const q=sourceCommandCast(data,b,counters),numbers=Q.cast+C.numbers;
 const committed=sourceResult(data,q.state.subarray(0,828),0,q.counters).state;
 assert.deepEqual([...q.reflect],[85,0,16,0,64,0,128,0,128]);
 for(let i=0;i<8;i++){
  const k=(4+i)*64;
  assert.equal(q.state.readUInt16LE(numbers+i*2)===65535,!!(i&1));
  assert.equal(committed[k+38],0);
  assert.equal(!!(committed[R.dead+i]&128),i===0);
  if(i&1)assert.equal(committed.readUInt16LE(k+3),b.readUInt16LE(k+3));
 }
 assert.equal(q.state.readUInt16LE(numbers+16),b.readUInt16LE(3)-committed.readUInt16LE(3));
 assert.equal(q.state.readUInt16LE(numbers+20),65535);
 assert.deepEqual([0,1,2,3].map(i=>!!(committed[i*64+1]&128)),[false,true,false,true]);
});
test('AF77 rebounding hits share a numeral, while BE43 needs survival and susceptibility',async()=>{
 const {data}=await input(),rows=commandCastCases(data);
 function resolve(tag){
  const {state,counters}=rows.find(x=>x.tag==='elemental-'+tag&&x.state[R.actor]===4);
  const r=sourceCommandCast(data,state,counters);assert.equal(r.ok,1);return r;
 }
 const {state,reflect}=resolve('237-skip'),page=Q.cast+C.numbers;
 assert.deepEqual([...reflect],[240,128,128,128,128,0,0,0,0]);
 assert.ok(state.subarray(page,page+16).every(n=>n===255));
 assert.equal(state.readUInt16LE(page+16),2000-state.readUInt16LE(4*64+3));
 assert.ok(state.subarray(page+18,page+32).every(n=>n===255));
 for(const [tag,status]of [['228-normal',1024],['243-normal',2],['243-immune',0],['243-lethal',128]]){
  const {state}=resolve(tag);
  for(let i=0;i<4;i++){
   assert.equal(state.readUInt16LE(R.targetStatus+i*2),status);
   assert.ok(state.readUInt16LE(page+i*2)>0&&state.readUInt16LE(page+i*2)<10000);
  }
 }
});
