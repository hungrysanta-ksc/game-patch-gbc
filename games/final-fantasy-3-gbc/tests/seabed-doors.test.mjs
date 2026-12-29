import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,segment} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {worldDoors} from '../tools/story-field-source.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {treasureCatalog,originalTreasure} from '../tools/treasure-source.mjs';

const {data}=await input(),{groups:g}=makeMapAssets(data,{verify:false});
function room(id,x,y){
 const index=256+id,c=stateCpu(data),m=c.m;
 c.banks=[58,59,62,63];
 m[0x78]=4;m[0x42]=m[0x46]=6;m[0x48]=id;
 m.set(g.properties[index],0x780);m.set(g.layout[g.selection[index][0]],0x7400);
 m.fill(255,0x6040,0x6080);
 c.call(0x918a);
 m[0x84]=x;m[0x85]=y;m[0x33]=8;
 return c;
}

test('E35B cycles the displayed leader indoors even when $42 retains the Nautilus',()=>{
 for(const start of [0,64,128,192])for(let missing=0;missing<15;missing++){
  const c=stateCpu(data),m=c.m;
  m[0x600e]=start;m[0x22]=1;m[0x42]=6;
  for(let i=0;i<4;i++)m[0x6102+i*64]=missing&(1<<i)?(i&1?64:128):40;
  let next=start;
  do{next=(next+64)&255;}while(missing&(1<<(next>>6)));
  const roster=Buffer.from(m.subarray(0x6100,0x6200));
  segment(c,0xe35b,0xf73d);
  assert.deepEqual([m[0x600e],m[0x22],m[0x7f49]],[next,0,151]);
  assert.ok(roster.equals(m.subarray(0x6100,0x6200)));
 }
 const c=stateCpu(data),m=c.m;
 m[0x22]=1;m[0x42]=6;c.call(0xc258);
 assert.deepEqual([m[0x600e],m[0x22],m[0x7f49]],[0,0,0]);
 m[0x22]=1;m[0x42]=0;segment(c,0xc258,0xf73d);
 assert.deepEqual([m[0x600e],m[0x22],m[0x7f49]],[64,0,151]);
});

test('E968 checks the displayed Thief, then E6A8 uses the one-step latch on either door',()=>{
 for(const x of [13,21])for(const lead of [0,64,128,192]){
  const c=room(122,x,13),m=c.m;
  m[0x600e]=lead;m[0x6140]=8;m[0x6021]=7;
  c.call(0xea3d);
  const open=lead===64;
  assert.deepEqual([m[0x76],m[0x6021]],[open?122:3,open?71:7]);
  c.call(0xe39e);
  assert.deepEqual([c.p&1,m[0xab],m[0x7f49]],open?[0,128,146]:[1,0,0]);
  if(open){
   segment(c,0xe38b,0xe393);assert.equal(m[0x6021],7);
   segment(c,0xe2af,0xe2b9);assert.equal(m[0x48],x===13?123:124);
  }
 }
});

test('EAB0 resolves both doors to DF and EB16 routes only the matching item to event 178',()=>{
 for(const x of [13,21])for(let item=0x98;item<0xb0;item++){
  const c=room(122,x,13),m=c.m;
  // Skip the interactive inventory picker between EAD7 and EAEC.
  segment(c,0xeab0,0xead7);assert.equal(c.a,223);
  m[0xa0]=c.a;c.a=item;segment(c,0xeaec,0xeb1b);c.step();
  assert.equal(c.pc,item===0x98?0xeb1d:0xeaeb);
  if(item!==0x98)continue;
  c.call(0x92ee);assert.equal(m[0x6c],178);
  const event=decodeEvent(data,data.readUInt16LE(0x58610+2*m[0x6c])).commands;
  for(const count of [1,2]){
   const state=Buffer.alloc(1024);state[33]=7;state[194]=item;state[226]=count;
   const after=scriptState(data,{fieldWorld:4},state,event);
   assert.deepEqual([after[33],after[194],after[226]],[71,count===1?0:item,count-1]);
   const walk=room(122,x,13);
   walk.m.set(after,0x6000);walk.call(0xe39e);
   assert.deepEqual([walk.p&1,walk.m[0xab],walk.m[0x7f49]],[0,128,146]);
   segment(walk,0xe38b,0xe393);assert.equal(walk.m[0x6021],7);
  }
 }
});

test('E2AF entries and E2BC returns retain the actual parent room and scroll',()=>{
 const rows=worldDoors(data,true).filter(r=>r[0]===4);
 for(const [id,x,y,to,ex,ey] of [
  [122,13,13,123,2,9],[122,21,13,124,25,9],[122,16,8,130,1,25],
  [133,4,26,134,11,12],[224,4,2,225,30,10],[225,19,2,227,15,23]
 ]){
  const c=room(id,x,y),m=c.m;
  m[0x6021]=64;
  c.call(0xe39e);assert.equal(m[0xab],128);
  m[0x29]=x-7;m[0x2a]=y-6;
  const parent=[m[0x48],m[0x29],m[0x2a]];
  segment(c,0xe2a1,0xe2aa);segment(c,0xe2af,0xe2b9);
  assert.equal(m[0x48],to);
  assert.ok(rows.some(r=>r.join()===[4,id,x,y,to].join()));
  const child=room(to,ex,ey);child.call(0xe39e);assert.equal(child.m[0xab],64);
  m[0x29]=ex-7;m[0x2a]=ey-7;
  segment(c,0xe2bc,0xe2cb);
  assert.deepEqual([m[0x48],m[0x29],m[0x2a]],parent);
 }
});

test('EA3D resolves 15 ordinary treasures and preserves unopened chests with a full bag',()=>{
 const t=treasureCatalog(data),unique=new Set();
 for(const [map,expected] of [[123,[63,64,65,66]],[124,[63,64,65,66]],[130,[67,68,69]],
   [134,[73,74,75]],[225,[]],[227,[136,137,139,140,142]]]){
  const from=t.offsets[256+map],to=t.offsets[257+map];
  assert.deepEqual(t.ids.slice(from,to),expected);
  let state=Buffer.alloc(1024);state.fill(255,96,128);
  for(let i=from;i<to;i++){
   const id=t.ids[i],at=t.cells[i],item=t.items[256+id];
   const open=(s,roomId=map)=>originalTreasure(data,s,4,roomId,at&31,at>>5,g);
   const full=Buffer.from(state);full.fill(1,192,256);
   const refused=open(full);
   assert.equal(refused.text,0x150);assert.ok(refused.state.equals(full));
   const found=open(state);
   assert.deepEqual([found.item,found.text,found.sound,found.tile,found.battle],[item,0x159,63,125,null]);
   state=found.state;unique.add(id);
   assert.ok(state.subarray(192,224).includes(item));
   assert.equal(state[96+(id>>3)]&(1<<(id&7)),0);
   assert.equal(open(state),null);
   if(map===123||map===124)assert.equal(open(state,map===123?124:123),null);
  }
 }
 assert.equal(unique.size,15);
});
