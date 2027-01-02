import {auditRestores} from '../tools/dark-route.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {input,hash} from '../tools/source.mjs';
import {stateCpu,sourceInitialState,sourceSeal,segment} from '../tools/state-source.mjs';
import {towerSupplies} from '../tools/earth-route.mjs';
import {sourceMedicine} from '../tools/field-jobs-source.mjs';
import {eurekaTour} from '../tools/verify-eureka.mjs';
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

test('Return from Scylla visits all four other pedestals and leaves the shop by the south stair',()=>{
 const s=Buffer.from(initial);
 const tour=eurekaTour(data,s);
 assert.deepEqual(s,initial);
 assert.deepEqual(tour.map(t=>t.map),[240,241,240,240,239,239,238,238,237,237,236,232,231]);
 assert.deepEqual(tour.filter(t=>t.challenge).map(({challenge:h})=>[h.formation,h.script,h.reward]),
  [[369,109,56],[367,169,54],[366,168,55],[365,167,64]]);
 assert.deepEqual(tour.filter(t=>t.facilities).map(t=>t.map),[240]);
 const starts=[[9,7],[30,5],[14,4],[19,7],[12,15],[26,27],[15,25],[29,14],[3,30],[21,18],[7,31],[23,31],[15,29]];
 const ends=tour.map(({path},i)=>{
  let [x,y]=starts[i];
  assert.match(path,/^[UDLR]+$/);
  for(const k of path){x+=(k==='R')-(k==='L');y+=(k==='D')-(k==='U');}
  return [x,y];
 });
 assert.deepEqual(ends,[[14,4],[9,21],[19,7],[14,25],[26,27],[14,2],[29,14],[15,3],[21,18],[3,3],[23,2],[16,2],[15,5]]);
});

test('Tour supplies occupy only blank slots and leave the original battery untouched',()=>{
 const position=[3,0,189,38],s=Buffer.from(initial);
 s[20]=31;s.fill(0,192,256);s.set([157,163],192);s.set([1,1],224);
 for(let i=0;i<4;i++)s.set([14,49,0],256+64*i);
 const make=()=>{
  const state=sourceSeal(data,s,position),battery=Buffer.alloc(32768,0x5a);
  state.copy(battery);
  return {position,state,battery,slot:1};
 };
 const prev=make(),old=Buffer.from(prev.battery),base=towerSupplies(data,prev,53);
 const run=towerSupplies(data,prev,53,true);
 assert.deepEqual(prev.battery,old);
 assert.equal(run.preparation.prepared,hash(run.battery));
 assert.deepEqual([...run.state.subarray(214,217)],[170,171,174]);
 assert.deepEqual([...run.state.subarray(246,249)],[99,99,99]);
 assert.ok(run.battery.every((v,i)=>[26,215,216,247,248].includes(i)||v===base.battery[i]));
 const trained=towerSupplies(data,prev,53,true,true);
 const skill=[570,634,698,762];
 assert.ok(skill.every(i=>trained.state[i]===98&&run.state[i]===0));
 assert.ok(trained.battery.every((v,i)=>i===26||skill.includes(i)||v===run.battery[i]));
 assert.deepEqual(prev.battery,old);
 assert.throws(()=>towerSupplies(data,prev,53,false,true),/Unused Ninja skill slot/);
 s[570]=1;
 assert.throws(()=>towerSupplies(data,make(),53,true,true),/Unused Ninja skill slot/);
 s[570]=0;
 s[215]=56;s[247]=1;
 assert.throws(()=>towerSupplies(data,make(),53,true),/Space for field remedies/);
});

test('A033 revival leaves Toad and Blind for their own items',()=>{
 const party=Buffer.from(initial);
 party[322]=128|32|4;party.writeUInt16LE(0,332);
 party.set([169,171,174],192);party.set([2,2,2],224);
 let m=party;
 for(const [slot,status] of [[0,36],[1,4],[2,0]]){
  const result=sourceMedicine(data,m,1,slot,0,0);
  assert.equal(result.result,1);
  m=result.state;
  assert.equal(m[322],status);
  assert.equal(m.readUInt16LE(332),1);
  assert.equal(m[224+slot],1);
 }
});

test('repeated Hi-Potions after the same encounter check each individual A033 result',()=>{
 const q={entries:[{frames:1}],storyShots:[]};
 let state=Buffer.from(initial),field=Buffer.alloc(80);
 state[192]=167;state[224]=3;state[322]=0;
 state.writeUInt16LE(1,332);state.writeUInt16LE(4000,334);
 function capture(kind){
  q.storyShots.push({frames:q.storyShots.length+2,label:kind+'-1-1-167',state:state.toString('hex'),field:field.toString('hex')});
 }
 for(let i=0;i<2;i++){
  capture('use');
  const use=sourceMedicine(data,state,1,0,...field.subarray(14,16));
  assert.equal(use.result,1);
  state=use.state;field.set(use.rng,14);
  capture('used');
 }
 auditRestores(data,q,[167]);
 q.storyShots[3].state=q.storyShots[1].state;
 assert.throws(()=>auditRestores(data,q,[167]),/A033/);
});
