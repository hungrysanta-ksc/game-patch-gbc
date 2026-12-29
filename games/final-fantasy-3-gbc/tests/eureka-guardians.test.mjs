import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,sourceInitialState,segment} from '../tools/state-source.mjs';
import {weaponRooms} from '../tools/encounter-catalog.mjs';

import {residentEnemy,storyPlacement} from '../tools/battle-resident-bg.mjs';
import {risingBoss} from '../tools/battle-boss-cells.mjs';
import {statusVideoOracle} from '../tools/battle-status-video.mjs';

const {data}=await input(),initial=sourceInitialState(data,0);
initial[8]=3;initial[33]|=15;
const state=m=>Buffer.from(m.subarray(0x6000,0x6400));
const pc=m=>m[0x72]+256*m[0x73];
const actors=m=>Array.from({length:12},(_,i)=>m[0x7000+i*16]);
function room(id,s){
 const c=stateCpu(data),m=c.m;
 m.set(s,0x6000);m[0x78]=3;m[0x48]=id;
 m.set(data.subarray(0x5010+16*id,0x5020+16*id),0x780);
 c.banks=[58,59,62,63];c.call(0xb2fd);
 return c;
}
function talk(s,{map,npc:id}){
 const c=room(map,s);
 assert.ok(actors(c.m).includes(id));
 c.a=id;c.x=0x84;c.call(0xea04);
 c.banks=[60,61,62,63];c.call(0x92f3);c.call(0xc72c);
 return c;
}
// Follow D219 through the actual script. D1 and E2 enter the PPU
// wait loop. Stop after D261 advances those commands, leaving their
// frame and audio checks to the emulator. The active character and
// permanent switches belong to separate NES updates.
function step(c){
 const m=c.m;
 m[0x76]=m[0xab]=0;
 const next=m[0x17]?m[0x70]:data[0x50010+pc(m)];
 if(next===0xd1||next===0xe2)segment(c,0xd219,0xd26d);
 else c.call(0xd219);
 c.banks=[58,59,62,63];
 for(let i=0;i<192;i+=16)if(m[0x7000+i]){c.x=i;segment(c,0xb17c,0xb1ee);}
 m[0xf0]++;c.banks=[60,61,62,63];
}
function finish(c,inspect){
 for(let i=0;c.m[0x6c];i++){
  assert.ok(i<400);
  step(c);inspect(c.m,i);
 }
 return state(c.m);
}
const sites=weaponRooms(data);
test('B6F4 rejects all four weapons before F7 if the reservation cannot fit',()=>{
 for(const site of sites)for(const stacked of [false,true]){
  const s=Buffer.from(initial);
  if(stacked){s[192]=165;s[224]=99;}else s.fill(1,192,256);
  const c=talk(s,site),m=c.m;
  step(c);
  assert.deepEqual([m[0x6c],m[0x76],m[0xab]],[0,144,0]);
  assert.ok(actors(m).includes(site.npc));
  assert.deepEqual(state(m),s);
 }
});

test('F7, live removal, permanent F5 and F6 follow each weapon script including Ragnarok',()=>{
 let s=initial;
 for(const [i,site]of sites.entries()){
  const c=talk(s,site),slot=actors(c.m).indexOf(site.npc),bit=1<<(site.npc&7);
  const calls=[],text=[],reward=[64,55,54,56][i];
  const after=finish(c,(m,n)=>{
   if(m[0xab]===32)calls.push([256+m[0x6a],pc(m),actors(m)[slot],m[0x60b3]&bit]);
   if(m[0x76])text.push([m[0x76],actors(m)[slot],m[0x60b3]&bit,m[0x60c0+i]]);
   if(!n)assert.deepEqual([m[0x60c0+i],m[0x60e0+i]],[165,1]);
  });
  assert.equal(site.formation,[365,366,367,369][i]);
  assert.deepEqual(calls,[[site.formation,site.resumeOffset-0x50010,site.npc,bit]]);
  assert.deepEqual(text,[[i===3?105:201+i,site.npc,bit,165],[i===3?106:232+i,0,i===3?0:bit,165]]);
  assert.equal(after[179],s[179]&~bit);
  // F2 4A / 4B mark Masamune and Excalibur after the fanfare.
  assert.equal(after[41],s[41]|[0,4,8,0][i]);
  assert.deepEqual([after[192+i],after[224+i],after[33]],[reward,1,15]);
  for(const other of sites.slice(0,i+1))assert.ok(!actors(room(other.map,after).m).includes(other.npc));
  s=after;
 }
 assert.ok(actors(room(240,s).m).includes(157));
});

test('B909 and BEA4 keep every shift for both orientations of the two rising guardians',()=>{
 for(const [i,size]of [6,9].entries())for(const back of [false,true]){
  const {formation,background:terrain}=sites[i+1],counts=[1,0,0,0];
  const p=statusVideoOracle(data,{formation,counts,back,terrain,bossVideo:true});
  const {dx,dy,bottom=dy}=storyPlacement(formation,counts,back);
  assert.equal(p.tailSeed[66]&31,[15,17][i]);
  p.enemyXOffset=dx;p.enemyYOffsets=[dy,bottom];p.initialPpu=p.extra.at(-1).ppu;p.frames=[];
  const bg=residentEnemy(p),r=risingBoss(data,p,bg);
  assert.equal(bg.objects.length,0);
  assert.deepEqual([r.raw.length,r.index.length,r.hashes.length,r.fallHashes.length],
   [size*64,size+1,size*8,size*8]);
  assert.notEqual(r.hashes[0],r.hashes.at(-1));
 }
});
