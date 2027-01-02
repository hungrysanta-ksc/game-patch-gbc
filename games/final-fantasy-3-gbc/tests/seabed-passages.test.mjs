import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,segment,sourceInitialState,sourceSeal,sourceValid} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {worldDoors} from '../tools/story-field-source.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {originalTreasure} from '../tools/treasure-source.mjs';
import {npcOriginal} from '../tools/dialogue-source.mjs';
import {prepareTimeTest} from '../tools/boss-preparation.mjs';
import {timeRoute} from '../tools/time-route.mjs';
import {odinRoom} from '../tools/encounter-catalog.mjs';

const {data}=await input(),{groups:g}=makeMapAssets(data,{verify:false});
function room(id,x,y){
 const index=256+id,c=stateCpu(data),m=c.m;
 c.banks=[58,59,62,63];m[0x78]=4;m[0x42]=m[0x46]=6;m[0x48]=id;
 m.set(g.properties[index],0x780);m.set(g.layout[g.selection[index][0]],0x7400);
 m.fill(255,0x6040,0x6080);c.call(0x918a);
 m[0x84]=x;m[0x85]=y;m[0x33]=8;return c;
}

const commands=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
const stateAfter=(s,ops)=>scriptState(data,{fieldWorld:4},s,ops);
test('918A and E2AF follow actual seabed stairs, five locks and parent returns',()=>{
 const rows=worldDoors(data,true).filter(r=>r[0]===4);
 for(const [map,x,y,to,ex,ey] of [
  [130,4,31,127,4,18],[127,4,8,128,4,9],[127,18,8,129,27,9],[127,18,18,125,3,31],
  [129,30,5,132,9,3],[132,3,22,126,28,31],[132,15,22,131,27,31],
  [134,19,27,135,28,2],[227,15,3,228,14,13],[228,5,6,34,17,11]
 ]){
  const c=room(map,x,y),m=c.m,locked=map===127||map===132;
  if(locked){
   c.call(0xea3d);c.call(0xe39e);
   assert.deepEqual([m[0x76],c.p&1,m[0xab]],[3,1,0]);
   m[0x6100]=8;c.call(0xea3d);
   assert.deepEqual([m[0x76],m[0x6021]],[122,64]);
   // EAB0 detects the door without a real NPC. Skip item selection.
   const key=room(map,x,y);
   segment(key,0xeab0,0xead7);assert.equal(key.a,223);
   key.m[0xa0]=key.a;key.a=0x98;segment(key,0xeaec,0xeb1b);key.step();
   assert.equal(key.pc,0xeb1d);key.call(0x92ee);assert.equal(key.m[0x6c],178);
   const s=Buffer.alloc(1024);s[192]=0x98;s[224]=1;
   const result=stateAfter(s,commands(178));
   assert.deepEqual([result[33],result[192],result[224]],[64,0,0]);
  }
  c.call(0xe39e);
  assert.deepEqual([c.p&1,m[0xab],m[0x7f49]],[0,128,locked?146:map===130?131:0],String(map));
  segment(c,0xe38b,0xe393);assert.equal(m[0x6021],0);
  m[0x29]=x-7;m[0x2a]=y-6;
  const parent=[m[0x48],m[0x29],m[0x2a]];
  segment(c,0xe2a1,0xe2aa);segment(c,0xe2af,0xe2b9);
  assert.equal(m[0x48],to);
  assert.ok(rows.some(r=>r.join()===[4,map,x,y,to].join()));
  const child=room(to,ex,ey);child.call(0xe39e);assert.equal(child.m[0xab],64,String(to));
  m[0x29]=ex-7;m[0x2a]=ey-7;segment(c,0xe2bc,0xe2cb);
  assert.deepEqual([m[0x48],m[0x29],m[0x2a]],parent);
 }
});

test('EA3D opens the four isolated chests exactly once across layouts and the three behind the passage',()=>{
 let state=Buffer.alloc(1024);state.fill(255,96,128);
 for(const [map,x,y,id,item] of [
  [125,8,26,65,132],[126,23,26,66,94],[128,3,4,67,148],[128,5,4,68,34],
  [132,27,28,70,149],[132,27,29,71,149],[132,27,30,72,72]
 ]){
  const open=(s,target=map)=>originalTreasure(data,s,4,target,x,y,g);
  const full=Buffer.from(state);full.fill(1,192,256);
  const refused=open(full);
  assert.equal(refused.text,0x150);assert.ok(refused.state.equals(full));
  const found=open(state);
  assert.deepEqual([found.item,found.text,found.sound,found.tile,found.battle],[item,0x159,63,125,null]);
  state=found.state;
  assert.equal(state[96+(id>>3)]&(1<<(id&7)),0);
  for(const roomId of id<=66?[123,124,125,126]:id<=68?[128,129,130,131]:[132])assert.equal(open(state,roomId),null);
 }
 assert.equal(state[224+state.subarray(192,224).indexOf(149)],2);
});

function actor(map,state,slot){
 const c=room(map,0,0);c.banks=[58,59,62,63];c.m.set(state,0x6000);c.call(0xb2fd);
 const at=0x7000+slot*16;
 return [c.m[at],c.m[at+2],c.m[at+3]];
}

test('B6F4 cancels both events before any text, battle, disappearance or progress flags if full',()=>{
 for(const [id,item] of [[87,165],[89,162]])for(const stacked of [false,true]){
  const c=room(id===87?34:131,0,0),m=c.m;c.banks=[58,59,62,63];
  m[0x6c]=id;m[0x71]=item;m[0x60b9]=255;
  if(stacked){m[0x60c0]=item;m[0x60e0]=99;}else m.fill(1,0x60c0,0x6100);
  const s=Buffer.from(m.subarray(0x6000,0x6400));c.call(0xb6f4);
  assert.deepEqual([m[0x6c],m[0x76],m[0xab]],[0,144,0]);
  assert.ok(s.equals(m.subarray(0x6000,0x6400)));
 }
});

test('B2FD and D219 resolve the lute, full song wait and one-shot state',()=>{
 const s=Buffer.alloc(1024);s[185]=255;
 assert.deepEqual(actor(131,s,0),[207,27,25]);
 const {event}=npcOriginal(data,4,207,s.subarray(32,64));assert.equal(event,89);
 const ops=commands(event);
 assert.deepEqual(ops.filter(o=>o.op===0xf1).map(o=>o.operand),[64,147]);
 assert.deepEqual(ops.filter(o=>o.op===0xf8).map(o=>o.operand),[4,23,15]);
 assert.deepEqual(ops.filter(o=>o.op===0xfc).map(o=>o.operand),[240,240,240,240,240,192]);
 assert.equal(ops.find(o=>o.op===0xfe).operand,4);
 const result=stateAfter(s,ops);
 assert.deepEqual([result[192],result[224],result[185],result[41]],[162,1,127,2]);
 assert.equal(actor(131,result,0)[0],0);
});

test('B70F reserves a slot before Odin and B6F4 replaces it with the summon only after victory',()=>{
 const s=Buffer.alloc(1024);s[185]=255;s[173]=8;
 assert.deepEqual(actor(34,s,1),[205,17,9]);
 assert.deepEqual(actor(34,s,0),[107,22,11]);
 const guard=npcOriginal(data,4,107,s.subarray(32,64));
 assert.deepEqual([guard.event,768+guard.dialogue[0]],[1,909]);
 const {event}=npcOriginal(data,4,205,s.subarray(32,64));assert.equal(event,87);
 const site=odinRoom(data),ops=commands(event),op=ops[site.index];
 const c=room(34,17,9);c.banks=[58,59,62,63];c.m[0x71]=op.operand;c.call(0xb70f);
 assert.deepEqual([op.op,c.m[0xab],c.m[0x44],256+c.m[0x6a]],[247,32,64,site.formation]);
 assert.deepEqual(ops.filter(o=>o.op===0xf1).map(o=>o.operand),[62,145]);
 assert.deepEqual(ops.filter(o=>o.op===0xf8).map(o=>o.operand),[23,126]);
 const before=stateAfter(s,ops.slice(0,site.index));
 assert.deepEqual([before[192],before[224],before[185],before[38]],[165,1,223,0]);
 const after=stateAfter(before,ops.slice(site.index+1));
 assert.deepEqual([after[192],after[224],after[185],after[38]],[220,1,223,1]);
 assert.equal(actor(34,after,1)[0],0);
});

test('One continuous Time Temple itinerary covers every branch and returns through the same gate',()=>{
 const state=sourceInitialState(data);
 const {approach,depths}=timeRoute(data,state);
 assert.equal(96+approach.split('R').length-approach.split('L').length,43);
 assert.equal(228+approach.split('D').length-approach.split('U').length,146);
 assert.deepEqual([...new Set(depths.map(d=>d.map))].sort((a,b)=>a-b),Array.from({length:11},(_,i)=>122+i));
 assert.equal(new Set(depths.filter(d=>d.action==='chest').map(d=>[d.map,d.x,d.y].join())).size,10);
 assert.equal(depths.filter(d=>d.action==='lock').length,8);
 assert.equal(depths.filter(d=>d.action==='lute').length,1);
 assert.equal(depths.filter(d=>d.next===131&&d.action==='lock').length,2);
 assert.equal(depths.filter(d=>d.next===255).length,1);
 assert.equal(depths.at(-1).next,255);
});
test('Time Temple recovery allowance is confined to existing stacks in an isolated copy',()=>{
 const raw=sourceInitialState(data),position=[3,0,119,185];
 raw[11]=0;raw[20]=26;raw[32]=192;
 raw.fill(0,192,256);raw.set([168,169],195);raw.set([1,2],227);
 for(const [i,job]of [11,8,8,3].entries())raw[256+64*i]=job;
 const state=sourceSeal(data,raw,position),battery=Buffer.alloc(32768,0xa4);
 state.copy(battery);
 const original=Buffer.from(battery),after=prepareTimeTest(data,{slot:1,position,state,battery});
 assert.deepEqual(original,battery);
 assert.deepEqual(original.subarray(0,1024),state);
 assert.ok(sourceValid(data,after.state,1));
 assert.deepEqual([...after.state.subarray(227,229)],[99,99]);
 assert.ok(after.battery.every((v,i)=>[26,227,228].includes(i)||original[i]===v));
 assert.throws(()=>prepareTimeTest(data,after),/Prior recovery/);
});
