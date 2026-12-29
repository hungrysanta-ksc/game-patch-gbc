import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,sourceInitialState,segment} from '../tools/state-source.mjs';
import {worldDoors} from '../tools/story-field-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {pairedCatalog,ruinsFloors} from '../tools/encounter-catalog.mjs';
import {urAssets,ruinShops} from '../tools/ur-town.mjs';
import {offset} from '../tools/render-budget-source.mjs';
import {statusVideoOracle} from '../tools/battle-status-video.mjs';
import {battleCpu} from '../tools/battle-placement-source.mjs';
import {terrainAssets} from '../tools/battle-terrain.mjs';

const {data}=await input();
test('A02A marks every formation in the last two occupied rooms as inescapable',()=>{
 for(const id of [316,317,318,320,321]){
  const c=battleCpu(data);
  c.m[0x7ced]=id&255;c.m[0x7cee]=id>>8;segment(c,0xa02a,0xa0b7);
  assert.equal(c.m[0x7d68]&128,128,'formation '+id);
 }
});

test('C4FC, C1CE and E803 enter the two original surface gates on foot',()=>{
 const state=sourceInitialState(data);state[8]=3;state[15]=0;state[32]|=192;
 for(const [x,y,gate,map,col,row,rate,music] of [[44,124,11,62,15,28,0,38],[45,63,12,164,9,8,10,29]]){
  const c=stateCpu(data),m=c.m;
  c.banks=[58,59,62,63];m.set(state,0x6000);m[0x78]=3;
  m[0x42]=m[0x46]=0;m[0x27]=x-7;m[0x28]=y-6;
  c.call(0x8f43);m[0x2c]=y;m[0x30]=6;c.call(0xcc47);c.a=8;
  segment(c,0xc4fc,0xc4ef);
  assert.deepEqual([m[0x82],m[0x83],m[0x44]&192,m[0x45]],[x,y,128,gate]);
  m[0x28]--;segment(c,0xc1e4,0xc1c0);segment(c,0xc1c3,0xc1d9);
  c.a=0;c.call(0xe803);segment(c,0xe8a5,0xe8bb);c.call(0xe8ce);
  assert.deepEqual([m[0x78],m[0x48],m[0x29]+7,m[0x2a]+7,m[0xf8],m[0x7f43]],[3,map,col,row,rate,music]);
 }
});

test('E2AF selects the right stair in each half of the shared layout',()=>{
 const doors=worldDoors(data,true),{groups:g}=makeMapAssets(data,{verify:false});
 for(const [id,x,y,next] of [[164,11,26,165],[165,10,28,167],[167,29,4,172],[172,29,7,173],
  [173,0,31,177],[177,0,23,178],[178,31,21,179],[179,1,20,180],
  [165,6,13,11],[165,8,13,9],[165,10,13,12]]){
  const i=256+id,c=stateCpu(data),m=c.m;
  c.banks=[58,59,62,63];m[0x78]=3;m[0x48]=id;
  m.set(g.properties[i],0x780);m.set(g.layout[g.selection[i][0]],0x7400);
  c.call(0x918a);m[0x84]=x;m[0x85]=y;m[0x33]=8;c.call(0xe39e);
  assert.equal(m[0xab],128,'entry '+id);
  segment(c,0xe2af,0xe2b9);assert.equal(m[0x48],next);
  assert.ok(doors.some(d=>d.join()===[3,id,x,y,next].join()));
 }
 const {shops,beds}=urAssets(data,ruinShops);
 assert.deepEqual(shops.map(s=>[s.map-224,s.id,s.type]),[[9,231,7],[11,227,9],[12,238,8]]);
 assert.equal(beds.length,4);assert.ok(beds.every(b=>b[3]===36&&b[4]===62));
});

test('BDB9 keeps group 143 weights while 8538 changes the background on 177 and 178',()=>{
 const catalog=pairedCatalog(data),slots=catalog.groups.find(g=>g.page===256&&g.id===143).slots;
 assert.deepEqual(slots,[316,316,317,317,318,318,320,321]);
 const rng=offset(63,0xfe00),pick=offset(61,0xbd78);
 for(const map of [137,...ruinsFloors]){
  const bg=stateCpu(data),c=stateCpu(data),m=c.m;
  bg.banks=[58,57,62,63];c.banks[0]=46;
  m[0x78]=bg.m[0x78]=3;m[0x48]=bg.m[0x48]=map;
  bg.call(0x8538);segment(bg,0xe8aa,0xe8bb);segment(c,0xbdc9,0xbdd2);
  const room=catalog.maps.find(t=>t.world===3&&t.map===map);
  assert.deepEqual([c.a,bg.m[0x6b],bg.m[0xf8]],[143,map===137?12:11,10]);
  assert.deepEqual([room.group,room.background],[c.a,bg.m[0x6b]]);
  m[0xf8]=bg.m[0xf8];
  const step=data.subarray(rng,rng+256).findIndex(v=>v<m[0xf8]);
  for(let i=0;i<256;i++){
   m[0xab]=m[0xf6]=m[0x6c]=0;m[0xf5]=step-1;m[0xf7]=i;c.call(0xbdb9);
   const j=(i+1)&255;
   assert.deepEqual([m[0xab],m[0xf7],256+m[0x6a]],[32,j,slots[data[pick+(data[rng+j]&63)]]]);
  }
 }
 const view=terrain=>statusVideoOracle(data,{formation:60,counts:[2,0,0,0],terrain,back:false,partyStatus:[0,0,0,0]});
 const a=view(11),b=view(12),x=terrainAssets(a,true),y=terrainAssets(b,true);
 for(const k of ['map','attributes','bindings','luts','spans'])assert.deepEqual(x[k],y[k]);
 assert.ok(!x.source.equals(y.source)||!a.bgPalette.subarray(16,24).equals(b.bgPalette.subarray(16,24)));
});
