import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {restartSource,resumeSource,slotArt} from '../tools/battle-restart-source.mjs';
import {sourceSeal} from '../tools/state-source.mjs';
import {nativePartyTiles} from '../tools/battle-party-oam-source.mjs';

const {data}=await input();
function slot(n){
 const b=Buffer.alloc(1024);
 b[16]=n;b[20]=n*10;
 for(let j=0;j<4;j++){
  b[256+64*j]=n*4+j;
  b[257+64*j]=n*10+j;
  b.writeUInt16LE(n*1000+j,268+64*j);
  b.writeUInt16LE(9999,270+64*j);
 }
 return sourceSeal(data,b,[n===1?0:3,0,30+n,33+n]);
}
test('AE97 holes keep their original index. BA96 loads the selected 1 KiB only',()=>{
 const slots=Buffer.concat([slot(1),slot(2),slot(3)]),copy=Buffer.from(slots);
 for(let i=1;i<=3;i++){
  const expected=slot(i);expected[16]=7;
  assert.deepEqual(resumeSource(data,slots,i,7),expected);
 }
 assert.deepEqual(slots,copy);
 slots[1200]^=1;
 const s=restartSource(data,slots);
 assert.equal(s.valid,5);
 assert.deepEqual(s.poses.map(o=>o.length),[96,0,96]);
 assert.equal(resumeSource(data,slots,2,0),null);
 assert.equal(resumeSource(data,slots,4,5),null);
});
test('E15C selects death before stone, then toad and mini. 8241 uses member colors',()=>{
 const {slot_chr:art,slot_color:colors}=slotArt(data),slots=Buffer.alloc(3072);
 for(let i=0;i<3;i++){
  const state=Buffer.alloc(1024);
  for(let j=0;j<4;j++){
   state[256+64*j]=i?8:0;
   state[258+64*j]=[0,0,0,0,224,104,40,8,128,64,32,0][4*i+j];
  }
  sourceSeal(data,state,[3,0,10,10]).copy(slots,1024*i);
 }
 const {poses,ppu}=restartSource(data,slots);
 for(const [i,id] of [0,0,0,0,44,30,45,46,44,30,45,8].entries()){
  const offset=0x1600+i*96;
  assert.deepEqual(art.subarray(id*96,id*96+96),nativePartyTiles(ppu.subarray(offset,offset+96)));
  const color=[colors[0],colors[22],colors[23],colors[24],3,3,2,colors[8],3,3,2,colors[8]][i];
  assert.equal(poses[i>>2][(i&3)*24+2],color);
 }
});

import {newGameSource} from '../tools/battle-restart-source.mjs';
import {openingRoom} from '../tools/story-field-source.mjs';
import {sourceInitialState} from '../tools/state-source.mjs';
test('BA84 new game and BA94 empty slot initialize the same four members before E1DC',()=>{
 for(const [row,speed,mask] of [[3,5,7],[0,0,3],[1,7,5],[2,3,6]]){
  const initial=sourceInitialState(data);initial[16]=speed;
  assert.deepEqual(newGameSource(data,row,speed,mask),initial);
 }
 assert.throws(()=>newGameSource(data,1,6,7),/blank slot/);
});
test('E890 resolves the start tile and FA changes the terrain before B70F',()=>{
 const r=openingRoom(data);
 assert.deepEqual([r.x,r.y,r.npc,r.event,r.map,r.index,r.formation,r.background],[15,7,23,48,181,44,0,8]);
 assert.deepEqual([...data.subarray(r.resumeOffset-2,r.resumeOffset+4)],[247,0,252,16,241,8]);
});

import {altarSteps} from '../tools/story-field-source.mjs';
import {altarRoute,springSource} from '../tools/altar-cave.mjs';
import {pairedCatalog} from '../tools/encounter-catalog.mjs';
test('Altar layouts keep distinct groups, both hints, seven boxes and two spring contacts',()=>{
 const catalog=pairedCatalog(data),route=altarRoute(data);
 assert.deepEqual([181,115].map(id=>catalog.maps.find(m=>!m.world&&m.map===id).group),[0,1]);
 assert.deepEqual(altarSteps(data),[[181,3,6,22,13],[115,25,8,76,10]]);
 assert.deepEqual(route.filter(r=>r.kind==='stairs').map(r=>r.map),[181,115,148,115]);
 assert.equal(route.filter(r=>r.kind==='box').length,7);
 assert.deepEqual(route.filter(r=>r.kind==='spring').map(r=>[r.x,r.y]),[[28,8],[29,7],[28,8]]);
});
test('Spring E9 00 preserves status. B881 skips KO and stone, B862 refills even their MP',()=>{
 const state=sourceInitialState(data),statuses=[128,64,2,40];
 for(let i=0;i<4;i++){
  const p=256+i*64;state[p+2]=statuses[i];state.writeUInt16LE(i?7:0,p+12);state.writeUInt16LE(300+i,p+14);
  for(let j=0;j<8;j++){state[p+48+2*j]=0;state[p+49+2*j]=j+1;}
 }
 const actual=springSource(data,state),expected=Buffer.from(state);
 assert.deepEqual(actual.texts,[513,614]);assert.deepEqual(actual.sounds,[80,9]);
 assert.deepEqual(actual.ops,[240,248,239,226,226,248,233,212,213,240,255]);
 for(let i=0;i<4;i++){
  const p=256+64*i;
  if(i>=2)expected.writeUInt16LE(300+i,p+12);
  for(let j=0;j<8;j++)expected[p+48+2*j]=j+1;
 }
 assert.deepEqual(actual.state,expected);
});

import {windRoom} from '../tools/story-field-source.mjs';
import {windSelector} from '../tools/altar-cave.mjs';
import {prologueData} from '../tools/wind-prologue.mjs';
test('9319 keeps the turtle, first crystal and exit independent until the gift',()=>{
 const r=windRoom(data),s=sourceInitialState(data);
 assert.deepEqual([r.map,r.x,r.y,r.trigger,r.formation,r.background],[148,6,14,24,77,15]);
 const select=()=>[24,4,46].map(id=>windSelector(data,s,id));
 assert.deepEqual(select(),[49,75,186]);
 s[37]|=32;
 assert.deepEqual(select(),[0,75,186]);
 s[33]|=1;
 assert.deepEqual(select(),[0,197,187]);
 assert.deepEqual([data[0x89e],data[0x8de]],[95,34]);
});
test('A326 uses the original crystal dictionary, sparkle and title plus nine pages',async()=>{
 const p=await prologueData(data,(await input()).local.text);
 assert.deepEqual([p.crystal.length,p.poses.length,p.sparkle.length,p.colors.length],[80*16,3*120,8*4,5*40]);
 assert.equal(p.pages.length,10*192);
 for(let i=0;i<10;i++)assert.ok(p.pages.subarray(i*192,i*192+192).some(Boolean));
 assert.ok(p.pages.every(id=>16*id<p.letters.length));
});

test('Rock convergence keeps every original opaque pixel for both OAM orders',async()=>{
 const {rockPairs}=await import('../tools/wind-prologue.mjs');
 const pairs=rockPairs(data),base=0x1c010+data[0x1413]*256;
 const color=(a,b,x)=>((a>>(7-x))&1)|(((b>>(7-x))&1)<<1);
 for(let v=0;v<8;v++)for(let y=0;y<24;y++)for(let x=0;x<16;x++){
  function dot(row){
   if(row<0||row>=16)return 0;
   const at=base+(v>>1)*64+(row>>3)*32+(x>>3)*16+(row&7);
   return color(data[at],data[at+8],x&7);
  }
  const at=v*96+(y>>3)*32+(x>>3)*16+(y&7)*2;
  assert.equal(color(pairs[at],pairs[at+1],x&7),dot(y-(v&1))||dot(y-1+(v&1)));
 }
});
