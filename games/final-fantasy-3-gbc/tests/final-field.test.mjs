import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ROOT,input} from '../tools/source.mjs';
import {sourceInitialState,segment} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {summitTrigger,runSummitEvent} from '../tools/tower-mirror-source.mjs';
import {storyHeader,towerPaths} from '../tools/story-field-source.mjs';
import {finalBattles} from '../tools/encounter-catalog.mjs';
import {finalTrace,finalReunion} from '../tools/final-source.mjs';
import {eventTextHeader} from '../tools/battle-victory-source.mjs';
import {fireWarpAssets} from '../tools/world-source.mjs';
import {sleepPalette} from '../tools/ur-town.mjs';
import {saroniaHeader} from '../tools/saronia-source.mjs';

const {data,local}=await input(),{groups:g}=makeMapAssets(data,{verify:false});
const records=finalBattles(data),state=sourceInitialState(data);
state[8]=3;state[34]|=4; // F2 12 during event 50
const room=s=>summitTrigger(data,g,s,217,16,7);
const song=s=>{
 const c=room(s);
 c.banks=[60,61,62,63];c.call(0xe8ce);
 return [c.m[0x7f42],c.m[0x71]];
};

test('205 central door, 216 bridge and both 217 E39E choices use their own encounter rates',()=>{
 const h=storyHeader(data,true,true);
 const rows=k=>[...h.split(k+'[][')[1].split(';')[0].matchAll(/\{([\d,]+)\}/g)].map(m=>m[1].split(',').map(Number));
 assert.deepEqual(rows('story_maps').filter(([w,id])=>w===3&&[216,217].includes(id)).map(r=>r.slice(0,3)),[[3,216,10],[3,217,0]]);
 assert.deepEqual(rows('story_doors').filter(([w,id,,,to])=>w===3&&(id===216||to===216)),[[3,205,16,6,216],[3,216,15,2,217]]);
 assert.deepEqual(rows('mirror_steps').filter(([id])=>id===217),[[217,16,7,71,101],[217,16,7,71,102]]);
 assert.deepEqual(rows('story_maps').filter(([w,id])=>w===3&&id===254).map(r=>r.slice(0,3)),[[3,254,0]]);
 const route=towerPaths(data,true,true).finale;
 for(const [id,moves,end] of [[205,route.hub,[16,6]],[216,route.bridge,[15,2]],[217,route.approach,[16,7]]]){
  const p=g.properties[256+id];let x=p[0]&31,y=p[1]&31;
  for(const d of moves){x+=(d==='R')-(d==='L');y+=(d==='D')-(d==='U');}
  assert.deepEqual([x,y],end);
 }
});
test('9319 selects 101 by guardian F7 switches, independently of the four warrior conversations',async t=>{
 const expected=[];
 for(let fights=0;fights<16;fights++)for(let talks=0;talks<16;talks++){
  const s=Buffer.from(state);
  s[39]=(s[39]&135)|(fights<<3);s[43]=(s[43]&135)|(talks<<3);
  const {m}=room(s);
  const event=fights===15?101:102;
  assert.equal(m[0x72]+256*m[0x73],data.readUInt16LE(0x58610+2*event));
  expected.push(event);
 }
 const cc=process.env.FF3_HOST_CC;
 if(!cc)return;
 // Test the actual selector with the two reads for trigger 71. No
 // change to a running save or to the encounter chosen by the game.
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-final-selector-'));
 try{
  const offset=0x880+2*71,ptr=data.readUInt16LE(0x58010+offset),at=ptr-0x8000;
  await fs.mkdir(path.join(dir,'gb'));
  await fs.writeFile(path.join(dir,'gb/gb.h'),'#include <stdint.h>\n#define NONBANKED\n#define BANKED\n');
  await fs.writeFile(path.join(dir,'gate.c'),`#include <stdio.h>
#include "npc-dialogue.c"
uint8_t text_visible;
void ff3_text_close(void){}
uint8_t ff3_text_open_source(uint16_t id){return 0;}
uint8_t ff3_asset_open(uint8_t kind,uint16_t id,FF3Asset *out){return kind==FF3_DIALOGUE_SOURCE&&!id;}
uint8_t ff3_asset_read(const FF3Asset *asset,uint16_t offset,void *out,uint16_t n){
 const uint8_t ptr[]={${ptr&255},${ptr>>8}},row[]={${[...data.subarray(0x58010+at,0x58010+at+64)]}};
 if(offset==${offset}&&n==2)memcpy(out,ptr,n);
 else if(offset==${at}&&n==64)memcpy(out,row,n);
 else return 0;
 return 1;
}
int main(void){
 uint8_t party[1024]={0};
 for(int i=0;i<256;i++){
  party[39]=(i>>4)<<3;party[43]=(i&15)<<3;
  if(!select_record(3,71,party,0x880))return 1;
  putchar(npc_event);
 }
 return 0;
}`);
  const exe=path.join(dir,'gate.exe'),src=ROOT+'/src';
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/I.','/I'+src,'gate.c','/Fe:'+exe]:
   ['-std=c11','-I.','-I'+src,'gate.c','-o',exe];
  const build=spawnSync(cc,args,{cwd:dir,encoding:'utf8'});
  assert.equal(build.status,0,build.stdout+build.stderr);
  const run=spawnSync(exe,[],{cwd:dir});
  assert.equal(run.status,0);assert.deepEqual(run.stdout,Buffer.from(expected));
  t.diagnostic('256 guardian/conversation combinations through GBC select_record and NES 9319');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
test('Sealed 400 suspends at its first F7, retaining every distinct D219 fallback address',()=>{
 const q=finalTrace(data,g,state);
 assert.equal(q.gate,102);assert.equal(q.formation,400);assert.deepEqual(q.state,state);
 assert.deepEqual(q.pages.map(p=>p.id),[88,89]);assert.deepEqual(q.actors,[[0,181,16,5,181]]);
 assert.equal(q.pc,records[1].resumeOffset-0x58010);
 // Static continuations only. No simulated win is applied to the party.
 const calls=[],flow=runSummitEvent(data,g,room(state),102,(pc,id)=>{calls.push([pc,id]);});
 assert.deepEqual(calls,records.slice(1).map(r=>[r.resumeOffset-0x58010,400]));
 assert.deepEqual(flow.pages.map(p=>p.id),[88,89,92,92,92]);
});
test('D219 summons four warriors, conceals B5, clears song switch 12 and resumes at AF3B',()=>{
 const s=Buffer.from(state);s[39]|=120;
 const q=finalTrace(data,g,s),boss=[[0,181,16,5,181]],warriors=[[14,3],[18,3],[14,7],[18,7]].map(([x,y],i)=>[i+1,180,x,y,180]);
 assert.equal(q.gate,101);assert.equal(q.formation,376);
 assert.deepEqual(q.pages.map(p=>p.id),[88,89,90,91]);
 assert.deepEqual(q.pages.map(p=>p.actors),[boss,boss,boss.concat(warriors),boss]);
 assert.deepEqual(q.actors,[]);
 assert.deepEqual(q.audio,[...Array(4).fill([7,89]),[2,63],...Array(8).fill([[7,89],[7,88]]).flat()]);
 assert.deepEqual(song(s),[1,62]);
 const expected=Buffer.from(s);expected[34]&=~4;expected[182]&=~32;
 assert.deepEqual(q.state,expected);assert.deepEqual(song(q.state),[4,127]);
 assert.equal(q.pc,0x2f3b);assert.equal(q.pc,records[0].resumeOffset-0x58010);
 const c=room(q.state);c.banks=[46,47,62,63];
 segment(c,0xbfb2,0xbfb7);expected[16]=8;
 assert.deepEqual(Buffer.from(c.m.subarray(0x6000,0x6400)),expected);
});
test('A230 uses the live B5 graphic and palette through all 112 frames, D2 uses map 217 colours',()=>{
 const w=fireWarpAssets(data,8,true),normal=fireWarpAssets(data);
 assert.equal(w.tiles.length,11*256);assert.equal(w.index.length,9);assert.equal(w.oam.length,112);
 assert.notDeepEqual(w.tiles.subarray(0,normal.tiles.length),normal.tiles);
 for(const [frame,page] of w.oam.entries()){
  for(let i=16;i<page.length&&page[i];i+=4){
   assert.equal(page[i+3],9);
   assert.ok(frame<103?page[i+2]<16:page[i+2]>=16&&page[i+2]<192);
  }
 }
 const {cuts,bytes}=sleepPalette(data,473),source=saroniaHeader(data);
 assert.deepEqual(cuts,[8,16]);
 assert.deepEqual(source.match(/cloud_palette\[\]=\{(.*?)\}/)[1].split(',').map(Number),[...bytes.subarray(0,32*cuts[0])]);
});
test('After F5 AF, FA FE keeps D219 alive for the five reunions and stops before mounting',async()=>{
 const s=Buffer.from(state);s[181]&=127;s[16]=8;
 const f=finalReunion(data,g,s);
 const actors=[[7,168,6,16,168],[8,165,6,17,165],[9,166,8,16,166],[10,167,8,17,167],[11,163,7,17,163]];
 assert.deepEqual(f.pages,[{id:236,pc:0x2f73,map:254,hidden:0,actors}]);
 assert.deepEqual(f.position,[7,16]);assert.deepEqual(f.actors,actors);
 assert.deepEqual(f.audio,[[7,19],[2,33]]);assert.equal(f.pc,0x2f75);
 assert.deepEqual([...data.subarray(0x58010+f.pc,0x58013+f.pc)],[203,249,32]);
 const header=await eventTextHeader(local.text,true,data,true);
 for(const id of [88,89,90,91,92,236])
  assert.equal([...header.matchAll(new RegExp('\\{'+id+',\\d+,\\d+\\}','g'))].length,1);
});
