import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {sourceInitialState,sourceSeal,sourceValid} from '../tools/state-source.mjs';
import {travelTables,vehiclePose,worldRegion,floodRows} from '../tools/world-source.mjs';
import {boundaryFade,worldBoundary} from '../tools/world-boundary-source.mjs';

const {data}=await input();
const cross=opts=>worldBoundary(data,opts);

test('C566 saves the old camera before leaving and C966 returns there without a step',()=>{
 for(const emerged of [false,true])for(const vehicle of [4,5,6,7]){
  const state=sourceInitialState(data);
  state[33]=emerged?0xff:0xdf;
  state[46]=0x3f;
  const src=sourceSeal(data,state,[0,vehicle,250,90]),original=Buffer.from(src);
  const out=cross({state:src,world:0,x:1,y:97,direction:2,vehicle});
  const world=emerged?3:2;
  assert.deepEqual(src,original);
  assert.deepEqual([out.world,out.x,out.y,out.direction,out.vehicle,out.hidden,out.move],
   [world,32,222,2,vehicle,false,true]);
  const expected=Buffer.from(original);
  expected.set([250,90],12);
  assert.deepEqual(out.state,expected);
  assert.deepEqual([out.song,out.sound],world===2&&vehicle===4?[0x2f,0xa6]:travelTables(data,3)[vehicle].slice(3,5));
  // At A908 the current world and vehicle are sealed in the original
  // slot. The saved return camera is not the current map position.
  const saved=sourceSeal(data,out.state,[out.world,out.vehicle,out.x-7,out.y-7]);
  assert.equal(sourceValid(data,saved,3),true);
  assert.deepEqual([...saved.subarray(8,14)],[world,25,215,original[11],250,90]);
  const back=cross({state:saved,world,x:32,y:223,direction:4,vehicle});
  assert.deepEqual([back.world,back.x,back.y,back.direction,back.vehicle,back.hidden,back.move],
   [0,1,97,4,vehicle,true,false]);
  assert.deepEqual(back.state,saved);
  assert.deepEqual([back.song,back.sound],travelTables(data,0)[vehicle].slice(3,5));
 }
});

test('C4FC airship exit depends on doubled tile ID on world 0, coordinates elsewhere',()=>{
 const state=sourceInitialState(data),out={state,world:0,x:1,y:97,direction:2,vehicle:7};
 const back={state,world:3,x:32,y:223,direction:4,vehicle:7};
 for(const q of [out,back]){
  for(let vehicle=0;vehicle<4;vehicle++)assert.equal(cross({...q,vehicle}),null);
  assert.equal(cross({...q,flags:16}),null);
  assert.equal(cross({...q,jump:true}),null);
 }
 for(let tile=0;tile<128;tile++){
  const result=cross({...out,tile,flags:0});
  assert.equal(!!result,tile===100);
 }
 assert.equal(cross({...back,world:4,flags:0}),null);
 assert.equal(cross({...back,x:31}),null);
 assert.equal(cross({...back,x:33}),null);
 assert.equal(cross({...back,y:222}),null);
 assert.equal(cross({...back,y:224}),null);
 for(const [x,y,direction]of [[31,224,1],[33,224,2],[32,223,4],[32,225,8]]){
  const q=cross({...back,x,y,direction});
  assert.equal(q.direction,direction);
  assert.equal(q.world,0);
 }
});

test('D469 runs palette steps every four sound updates, with a final held picture',()=>{
 const state=sourceInitialState(data);
 for(const world of [0,2,3]){
  const fadeOut=boundaryFade(data,state,world),fadeIn=boundaryFade(data,state,world,true);
  assert.equal(fadeOut.length,19);assert.equal(fadeIn.length,15);
  const full=fadeOut[0];
  for(const [i,p] of fadeOut.entries()){
   const dim=((i+1)>>2)*16;
   assert.deepEqual(p,full.map(c=>c<dim?15:c-dim));
  }
  assert.deepEqual(fadeOut.at(-1),Buffer.alloc(16,15));
  for(const [i,p] of fadeIn.entries()){
   const light=((i+1)>>2)*16;
   assert.deepEqual(p,full.map(c=>Math.min(c,(c&15)+light)));
  }
  assert.deepEqual(fadeIn.at(-1),full);
 }
});

test('Flooded CC47 rows and shared surface base restore every cell',()=>{
 const state=sourceInitialState(data);
 state[46]=0;
 const [island,flood,surface]=[0,2,3].map(w=>{state[8]=w;return worldRegion(data,state);});
 for(const k of ['graphics','palette','meta','attr','collision','vehicles','continent','vehiclePalette']){
  assert.deepEqual(flood[k],surface[k],k);
 }
 assert.deepEqual(island.graphics.subarray(0,2048),surface.graphics.subarray(0,2048));
 assert.deepEqual(island.vehicles,surface.vehicles);
 const table=floodRows(flood.cells);
 assert.equal(table.length,256+57*40);
 const restored=Buffer.alloc(65536);
 for(let y=0;y<256;y++){
  const start=256+table[y]*40;
  let x=0;
  for(let i=start;x<256;i+=2){
   assert.ok(i<start+40&&table[i]>=x);
   restored.fill(table[i+1],y*256+x,y*256+table[i]+1);
   x=table[i]+1;
  }
 }
 assert.deepEqual(restored,flood.cells);
 assert.throws(()=>floodRows(Buffer.alloc(255)),/extent/);
 assert.throws(()=>floodRows(Buffer.alloc(65536).map((_,i)=>i%2)),/row capacity/);
 assert.throws(()=>floodRows(Buffer.alloc(65536).map((_,i)=>i>>8)),/dictionary capacity/);
});
test('8887 island tiles occupy the free VBK1 page below vehicle graphics',()=>{
 for(const phase of [0,1]){
  const parts=vehiclePose(data,14,4,phase);
  const tiles=parts.map(p=>p[2]);
  assert.deepEqual(tiles.slice(0,16),Array.from({length:16},(_,i)=>i));
  // 8876 reuses vehicle shadows on alternate frames.
  assert.deepEqual(tiles.slice(16),phase?[128,129,129,128]:[]);
 }
});
