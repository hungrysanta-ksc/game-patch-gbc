import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu} from '../tools/state-source.mjs';
import {urAssets,sleepPalette,townHeader,sasuneEventState} from '../tools/ur-town.mjs';
const {data}=await input(),{shops,beds}=urAssets(data);
test('Ur E9D3 shop pointers, free bed selectors and both palette passes',()=>{
 assert.deepEqual(shops.map(s=>[s.map,s.id,s.type,s.list.length]),[[3,243,10,1],[4,238,8,5],[5,231,7,5],[8,227,9,3]]);
 assert.deepEqual(beds,[8,9].flatMap(map=>[7,9].map(x=>[map,x,8,36,62])));
 const {bytes,cuts}=sleepPalette(data,8);
 assert.deepEqual(cuts,[9,18]);assert.equal(bytes.length,32*cuts[1]);
 assert.deepEqual(bytes,sleepPalette(data,9).bytes);
});
test('B281 and B248 round the complete transaction in the original order',()=>{
 const c=stateCpu(data),m=c.m;c.banks=[60,61,62,63];
 for(const {list} of shops)for(const item of list){
  const price=data.readUInt16LE(0x21e10+item*2);
  m[0x7ba8]=price;m[0x7bb0]=price>>8;m[0x7bb8]=0;
  for(const [i,count] of [1,4,10].entries()){
   m[0x64]=i;c.call(0xb281);
   const total=count*price;
   assert.equal(m[0x7b90]+256*m[0x7b98]+65536*m[0x7ba0],total-((total*[0,26,51][i]>>8)&65535));
  }
  for(const n of [1,4,99]){
   m[0x8e]=0;m[0x60c0]=item;m[0x60e0]=n;m[0x64]=+(n>1);c.call(0xb248);
   assert.equal(m[0x61]+256*m[0x62]+65536*m[0x63],Math.floor(price*n/2));
  }
 }
});

import {summonProgram} from '../tools/summon-program.mjs';
test('Odin retains every visible tile, palette, sound and duration on the six-enemy plane',()=>{
 const a=summonProgram(data,16,'paired'),b=summonProgram(data,16,'ur');
 const cells=p=>p.body.flatMap(([y,x,id,pal])=>[0,1].flatMap(bottom=>{
  const glyph=p.patterns[(id-16)/2].subarray(16*bottom,16*bottom+16);
  return glyph.some(Boolean)?[[x,y+bottom*8,pal,glyph.toString('hex')].join('/')]:[];
 })).sort();
 assert.equal(b.body.length,34);assert.deepEqual(cells(b),cells(a));
 assert.equal(b.frames,a.frames);assert.equal(b.sounds,a.sounds);
 assert.deepEqual(b.palettes,a.palettes);
});

import {kazusAssets,kazusMaps,shopMasks} from '../tools/ur-town.mjs';
import {worldDoors} from '../tools/story-field-source.mjs';
test('E6C6 desert selector requires the rumor and an unclaimed ship',()=>{
 const c=stateCpu(data),m=c.m,at=0x50010+data.readUInt16LE(0x58890);
 for(const heard of [0,1])for(const claimed of [0,1]){
  m.set(data.subarray(at,at+64),0x7b00);m[0x602a]=heard;m[0x6027]=claimed<<7;m[0x6c]=0;
  c.call(0x9319);assert.equal(m[0x6c],heard&&!claimed?16:0);
 }
 const {steps,poses}=kazusAssets(data);
 assert.deepEqual(steps[0],[10,8,28,26,51]);
 assert.equal(steps.filter(v=>v[3]===36&&v[4]===62).length,4);
 assert.deepEqual(worldDoors(data,true).filter(([w,m])=>!w&&m===10).map(v=>v[4]),[101,14,12,11,15,16,17]);
 assert.ok(kazusMaps.every(m=>!data[0x73e10+m]));
 for(const sand of [0,56])for(const rotor of [40,96])for(let rise=0;rise<16;rise++){
  const lines=new Uint8Array(144);
  for(let i=0;i<14;i++){
   const y=i<10?poses[sand+i*4]:poses[rotor+(i-10)*4]-rise;
   for(let k=y-16;k<y-8;k++)lines[k]++;
  }
  assert.ok(Math.max(...lines)<=10);
 }
});
test('Ur D113 availability for every stock item and every job',()=>{
 const masks=shopMasks(data,shops),c=stateCpu(data);
 for(const [i,shop] of shops.entries())for(const [k,id] of shop.list.entries()){
  for(let job=0;job<22;job++){
   const actor=job%4;c.banks=[52,53,62,63];c.x=actor*64;c.m[0x6100+c.x]=job;
   c.a=id;c.call(0x8009);
   assert.equal(!!(masks[i*24+k*3+(job>>3)]&(1<<(job&7))),!c.a);
  }
 }
});

test('92F3 Cid changes his reply after F2 3F, not merely after F2 50',()=>{
 const c=stateCpu(data),m=c.m,at=0x50010+data.readUInt16LE(0x58210+2*44);
 for(const heard of [0,1])for(const acquired of [0,1]){
  m.set(data.subarray(at,at+64),0x7b00);m[0x602a]=heard;m[0x6027]=acquired<<7;
  c.call(0x9319);
  assert.equal(m[0x6c],acquired?2:191);
  assert.equal(512+data[at+(acquired?6:5)],acquired?549:562);
 }
});

test('Kazus step 26 stays inactive until the later guest event',()=>{
 const c=stateCpu(data),m=c.m,at=0x50010+data.readUInt16LE(0x58890+2*26);
 for(const [bits,event] of [[0,0],[4,51],[8,0],[12,0]]){
  m.set(data.subarray(at,at+64),0x7b00);m[0x6022]=bits;m[0x6c]=255;
  c.call(0x9319);
  assert.equal(m[0x6c],event);
 }
});

import {makeMapAssets} from '../tools/map-assets.mjs';
import {makeObjectAssets,sourceObjects} from '../tools/object-assets.mjs';
import {sourceInitialState,segment} from '../tools/state-source.mjs';
import {guestArt,gbcPoses} from '../tools/exploration-assets.mjs';
import {fieldOam} from '../tools/exploration-pixels.mjs';

test('BA5D guest pages and DB58 OAM stay separate from all room slots',()=>{
 const assets=makeObjectAssets(data,makeMapAssets(data,{verify:false}),{verify:false});
 const g=assets.groups,state=sourceInitialState(data);
 for(const [id,map,count]of [[1,182,3],[1,29,11],[2,10,9]]){
  const c=stateCpu(data),m=c.m;
  m[0x600b]=state[11]=id;c.banks=[58,59,62,63];m[0x2d]=1;
  const p=g.properties[map];m.set(p,0x780);m[0x29]=1;m[0x2a]=2;
  c.call(0xba15);segment(c,0xba5d,0xbaf1);
  assert.equal(m[0x65],14);assert.equal(m[0x64],0x97+id);
  const {part1,part2}=sourceObjects(data,assets,0,map,state.subarray(128,192),0);
  assert.equal((g.placements[p[4]].length-1)/4,count);
  const f=Buffer.alloc(80);f[0]=1;f[1]=2;f[4]=4;f[13]=255;f[22]=255;f[24]=map;
  const shot={world:0,state:state.toString('hex')};
  const render=hidden=>fieldOam(data,assets,f,part1,part2,{...shot,
   guest:Buffer.from([m[0xac],m[0xad],0,0,4,0,0,hidden,0,0,0,0]).toString('hex')}).oam;
  const visible=render(0),hidden=render(64);
  assert.deepEqual(visible.subarray(0,16),hidden.subarray(0,16));
  assert.deepEqual(visible.subarray(32),hidden.subarray(16,144));
  assert.deepEqual([18,22,26,30].map(j=>visible[j]),[208,209,210,211]);
  assert.equal(visible[16],76);assert.equal(visible[17],80);
  assert.ok(visible.every((v,i)=>i%4!==2||v<208||i<32));
 }
 const poses=gbcPoses(data.subarray(0x7dc7a,0x7dcba));
 assert.ok(guestArt(data).includes('guest_poses[]={'+[...poses]+'}'));
});

test('D440 and D410 recover every room fade from the packed palette rows',()=>{
 const source=townHeader(data);
 const table=k=>Buffer.from(source.split(k+'[]={')[1].split('}')[0].split(',').map(Number));
 const colors=table('inn_colors'),rows=table('inn_palette'),steps=table('inn_steps');
 for(const map of [8,9,12,13,20,21,23,25,26,27,175,177,178,187,188,189,190]){
  const k=map>=187?4:map>=20?2:0,first=steps[k]*4,n=steps[k+1];
  const {bytes,cuts}=sleepPalette(data,map);
  assert.deepEqual(cuts,[n,n*2]);
  assert.deepEqual(bytes,Buffer.concat([...rows.subarray(first,first+n*8)].map(v=>colors.subarray(v*8,v*8+8))));
 }
});

import {sasuneSteps} from '../tools/story-field-source.mjs';
import {originalTreasure} from '../tools/treasure-source.mjs';

test('E55E debits poison for scripted steps after F7, excluding turns, stone and death',()=>{
 const state=Buffer.alloc(1024);
 for(const [i,status] of [2,2,66,130].entries()){
  const offset=256+64*i;
  state[offset+2]=status;
  state.writeUInt16LE([260,3,80,0][i],offset+12);
 }
 const hp=s=>[0,1,2,3].map(i=>s.readUInt16LE(268+64*i));
 const joined=sasuneEventState(data,120,state);
 assert.equal(joined[11],1);
 assert.deepEqual(hp(joined),[253,1,80,0]);
 const sealed=sasuneEventState(data,50,joined);
 assert.equal(sealed[11],0);
 assert.deepEqual(hp(sealed),[246,1,80,0]);
 assert.deepEqual(hp(sasuneEventState(data,51,sealed)),hp(sealed));
});

test('9319 guards Djinn and Cid on opposite sides of the ring event',()=>{
 assert.deepEqual(sasuneSteps(data).filter(s=>s[0]===106),[[106,7,23,25,50]]);
 const c=stateCpu(data),m=c.m;
 c.banks=[60,61,62,63];
 for(const flags of [0,4,8,12])for(const id of [25,26]){
  const pc=0x50010+data.readUInt16LE(0x58890+2*id);
  m.set(data.subarray(pc,pc+64),0x7b00);m[0x6022]=flags;m[0x6c]=0;
  c.call(0x9319);
  assert.equal(m[0x6c],id===25?(flags&4?0:50):(flags===4?51:0));
 }
});

test('EA3D resolves the same chest byte to gil at Sasune and an item in Sealed Cave',()=>{
 const g=makeMapAssets(data,{verify:false}).groups;
 const chest=(map,x,y)=>originalTreasure(data,sourceInitialState(data),0,map,x,y,g);
 const a=chest(27,18,23),b=chest(106,27,24);
 assert.deepEqual([a.item,b.item],[178,178]);
 assert.deepEqual([a.text,b.text],[257,345]);
 assert.equal(a.state[192],0);assert.equal(b.state[192],178);
 assert.equal(originalTreasure(data,b.state,0,106,27,24,g),null);
});
