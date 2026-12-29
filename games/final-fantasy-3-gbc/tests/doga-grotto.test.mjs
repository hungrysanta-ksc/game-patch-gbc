import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {sourceInitialState,stateCpu,segment} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {worldDoors} from '../tools/story-field-source.mjs';
import {treasureCatalog,originalTreasure} from '../tools/treasure-source.mjs';
import {grottoFloors,grottoBattles,pairedCatalog} from '../tools/encounter-catalog.mjs';
import {originalFormation} from '../tools/battle-placement-source.mjs';
import {deathOwnership} from '../tools/battle-death-resources.mjs';
import {hitFlashAssets} from '../tools/battle-hit-assets.mjs';
import {slashPlan,summonProgram} from '../tools/summon-program.mjs';
import {offset} from '../tools/render-budget-source.mjs';

const {data}=await input(),{groups:g}=makeMapAssets(data,{verify:false});
const rooms=pairedCatalog(data),duels=grottoBattles(data);
test('Grotto stairs execute E39E and E2AF with three separate entrances to one layout',()=>{
 const doors=worldDoors(data,true);
 for(const [map,x,y,next] of [[105,20,29,106],[106,19,20,115],[115,27,1,116],
  [115,4,3,118],[115,12,17,117],[116,12,12,120],[120,25,30,121]]){
  const c=stateCpu(data),m=c.m,i=256+map;
  c.banks=[58,59,62,63];m[0x78]=3;m[0x48]=map;
  m.set(g.properties[i],0x780);m.set(g.layout[g.selection[i][0]],0x7400);
  c.call(0x918a);m[0x84]=x;m[0x85]=y;m[0x33]=8;c.call(0xe39e);
  assert.equal(m[0xab],128);
  segment(c,0xe2af,0xe2b9);assert.equal(m[0x48],next);
  assert.ok(doors.some(d=>d.join()===[3,map,x,y,next].join()));
 }
 assert.equal(new Set([116,117,118].map(map=>g.selection[map+256][0])).size,1);
});
test('918A and EA3D preserve the same chest switches through all three entrances',()=>{
 const t=treasureCatalog(data),rewards=new Map(),state=sourceInitialState(data);
 state[8]=3;state[15]=0;state[32]|=192;
 for(const map of grottoFloors){
  for(let i=t.offsets[256+map];i<t.offsets[257+map];i++){
   const id=t.ids[i],cell=t.cells[i],open=s=>originalTreasure(data,s,3,map,cell&31,cell>>5,g);
   const result=open(state);
   assert.equal(result.item,t.items[id+256]);assert.equal(result.battle,null);
   assert.equal(open(result.state),null);
   if(rewards.has(id))assert.equal(open(rewards.get(id)),null);
   rewards.set(id,result.state);
  }
 }
 assert.deepEqual([...rewards.keys()],[57,58,59,60,61,62]);
});
test('Group 152 retains terrain 11 but E8AA suppresses BDB9 on the last floor',()=>{
 const rng=offset(63,0xfe00),pick=offset(61,0xbd78);
 const found=new Set();
 for(const map of grottoFloors){
  const c=stateCpu(data),m=c.m,bg=stateCpu(data);
  bg.banks=[58,57,62,63];c.banks[0]=46;
  bg.m[0x78]=m[0x78]=3;bg.m[0x48]=m[0x48]=map;
  bg.call(0x8538);segment(bg,0xe8aa,0xe8bb);segment(c,0xbdc9,0xbdd2);
  const {group,background}=rooms.maps.find(r=>r.world===3&&r.map===map);
  assert.deepEqual([c.a,bg.m[0x6b],bg.m[0xf8]],[group,11,map===121?0:10]);
  assert.equal(background,11);
  const {slots}=rooms.groups.find(r=>r.page===256&&r.id===group);
  m[0xf8]=bg.m[0xf8];
  const first=data.subarray(rng,rng+256).findIndex(n=>n<10);
  for(let i=0;i<256;i++){
   m[0xab]=m[0xf6]=m[0x6c]=0;m[0xf5]=first-1;m[0xf7]=i;c.call(0xbdb9);
   if(!m[0xf8]){assert.deepEqual([m[0xab],m[0xf7]],[0,i]);continue;}
   const j=i+1&255,formation=slots[data[pick+(data[rng+j]&63)]];
   assert.deepEqual([m[0xab],m[0xf7],256+m[0x6a]],[32,j,formation]);
   found.add(formation);
  }
 }
 assert.deepEqual([...found].sort(),[322,323,324,325]);
});
test('B70F keeps both return sites of event 106, including the second high operand',()=>{
 assert.deepEqual(duels.map(q=>[q.map,q.npc,q.index,q.formation,q.monster,q.background]),
  [[121,75,23,363,215,11],[121,75,31,384,216,11]]);
 assert.notEqual(duels[0].resumeOffset,duels[1].resumeOffset);
 for(const q of duels){
  const c=stateCpu(data),m=c.m;
  c.banks=[58,59,62,63];m[0x78]=3;m[0x71]=data[q.offset+1];c.call(0xb70f);
  assert.deepEqual([m[0xab],m[0x44],m[0x6a]+256],[32,64,q.formation]);
  assert.equal(data[q.resumeOffset],q.index===23?56:40);
  assert.equal(originalFormation(data,q.formation).slots[0].monster,q.monster);
 }
});
test('All grotto A02A placements retain A247 ownership, A738 flash and Odin spill capacity',()=>{
 const regular=summonProgram(data,16,'paired').body,coast=summonProgram(data,16,'tokkul').body;
 let views=0,targets=0;
 for(const formation of [322,323,324,325,...duels.map(q=>q.formation)]){
  const {layout,ranges}=originalFormation(data,formation);
  assert.equal(layout,3);
  const choices=ranges.reduce((rows,{min,max})=>rows.flatMap(r=>
   Array.from({length:max-min+1},(_,i)=>r.concat(min+i))),[[]]);
  for(const counts of choices)for(const back of [false,true]){
   const {p,owner,types,base}=deathOwnership(data,{formation,counts,back,terrain:11});
   const hit=hitFlashAssets(data,p,base);
   assert.ok(base.objects.length<=8&&base.patterns.length<=3584);
   for(let i=0;i<base.words.length;i++)if(base.words[i]){
    const x=i%448;assert.ok(back?x>=28&&x<160:x<132);
   }
   for(let i=0;i<8;i++)if(types[i]!==255){
    assert.ok(owner.includes(128>>i));
    const body=formation>=323&&formation<=325?coast:regular;
    assert.equal(slashPlan(hit.objects.subarray(i*64,i*64+64),body).length,10);
    targets++;
   }
   views++;
  }
 }
 assert.deepEqual([views,targets],[30,82]);
});
