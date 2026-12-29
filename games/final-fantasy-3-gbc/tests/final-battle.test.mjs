import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {ROOT,input} from '../tools/source.mjs';
import {battleCpu} from '../tools/battle-placement-source.mjs';
import {segment} from '../tools/state-source.mjs';
import {pairedCatalog,finalBattles} from '../tools/encounter-catalog.mjs';
import {formationRecords,monsterRecords} from '../tools/battle-resource-contracts.mjs';
import {sourceEnd} from '../tools/battle-command-source.mjs';
import {initializedBattle} from '../tools/battle-transition-source.mjs';
import {Driver6502} from '../tools/driver6502.mjs';
import {offset} from '../tools/render-budget-source.mjs';
import {statusVideoOracle} from '../tools/battle-status-video.mjs';
import {residentEnemy,storyPlacement} from '../tools/battle-resident-bg.mjs';
import {hitFlashAssets} from '../tools/battle-hit-assets.mjs';
import {risingBoss} from '../tools/battle-boss-cells.mjs';
import {cloudProjection,finalHeader} from '../tools/battle-final-assets.mjs';

const {data}=await input();
test('central 182 group, both Cloud routes, 9E31 regeneration and 811C outcomes',()=>{
 const {maps,groups,terrainByFormation}=pairedCatalog(data),sites=finalBattles(data);
 const m=maps.find(m=>m.world===3&&m.map===216);
 assert.deepEqual([m.group,m.background],[182,86]);
 const slots=groups.find(g=>g.page===256&&g.id===m.group).slots;
 assert.deepEqual(slots,[356,356,357,357,356,355,355,354]);
 for(const f of slots)assert.equal(terrainByFormation[f],86);
 assert.deepEqual(sites.map(s=>[s.event,s.index,s.formation,s.monster]),[
  [101,71,376,229],[102,3,400,230],[102,5,400,230],[102,7,400,230]]);
 const formations=formationRecords(data),monsters=monsterRecords(data);
 assert.equal(formations[357].monsters[0],199);
 assert.equal(monsters[199].hp,4960);
 for(const s of sites){
  assert.deepEqual([s.map,s.trigger,s.background,s.resumeOffset-s.offset],[217,71,87,2]);
  const f=formations[s.formation],foe=monsters[s.monster],final=s.formation===376;
  assert.deepEqual([f.flags,f.monsters[0],foe.hp,foe.specialRate],[192,s.monster,final?45000:65000,final?100:99]);
  assert.deepEqual([...new Set(foe.script)],[66]);
  const c=battleCpu(data,0x1a),base=0x7675;
  c.m[0x7acb]=128;c.m.set([s.operand,1],0x7ced);
  c.m.set([0x34,1,foe.hp&255,foe.hp>>8],base+3);
  segment(c,0x9de4,0x9e5f);
  assert.deepEqual([...c.m.subarray(base+3,base+5)],[0x34,final?1:foe.hp>>8]);
  assert.deepEqual(sourceEnd(data,s.formation,64).map(e=>e.request),final?[1,5,7,8,9]:[1,2,3,4,5,7,8,9]);
  assert.deepEqual(sourceEnd(data,s.formation,128).map(e=>e.request),[1,2,3,7,8,10]);
 }
});

// Enter through BB0A so slot removal, BEB7's test, BF93 and the real
// 7EF5 trampoline are all exercised. Use the source audio VM to close
// BF9B's fade barrier. The two raster IRQ barriers count once per frame.
function trace(){
 const {m}=initializedBattle(data,{formation:376,counts:[1,0,0,0],terrain:87,
  rows:[0,1,0,1],partyStatus:[0,0,0,0],back:false}),{c}=m,b=c.m;
 m.call(0xb469,6000000);m.call(0xb304);
 c.banks=[0x32,0x33,0x3e,0x3f];b[0x7cf6]=0x19;c.a=13;m.call(0xbf1e);
 c.banks=[0x2e,0x2f,0x3e,0x3f];b[0x7cf6]=0x17;
 const apu=new Driver6502(data);apu.call(0x8000);apu.m[0x7f43]=40;apu.m[0x7f42]=1;
 for(let i=0;i<20;i++)apu.call(0x8003);
 const step=c.step.bind(c),write=c.write.bind(c),hits=[],fade=[],lanes=[],wave=[],flashes=[];
 let frame=0,barriers=0;
 c.write=(a,v)=>{
  if(a===0x7f49||a===0x7f42){apu.m[a]=v;hits.push([frame,a,v]);}
  if(a===9&&c.banks[0]===16)flashes.push(v&1);
  if(a===0xc000&&c.banks[0]===16){wave.push([v,b[12]]);return;}
  if(a===0xe001&&c.banks[0]===16)return;
  write(a,v);
 };
 c.step=function(){
  if(c.pc===0x8b1e&&c.banks[0]===16&&!c.y)lanes.push(Buffer.from(b.subarray(0x7300,0x7320)));
  if(c.pc===0xfa87)fade.push(frame);
  if(c.pc===0xfb80){frame++;apu.call(0x8003);b[0x7f42]=apu.m[0x7f42];}
  // The VM above already handled this wait's audio call.
  if(c.pc===0xfb79||c.pc===0xfaf2){
   if(c.pc===0xfb79)barriers++;
   c.pc=((c.pop()|(c.pop()<<8))+1)&65535;return;
  }
  step();
 };
 c.a=128;m.call(0xbb0a,6000000);
 assert.deepEqual([frame,b[0x6010],b[0x7dd2],b[0x7da7],barriers],[1966,8,0,255,2818]);
 assert.deepEqual(hits,[[8,0x7f42,12],[238,0x7f49,195],[314,0x7f49,195],[340,0x7f49,195],[476,0x7f49,142]]);
 assert.deepEqual(flashes,Array.from({length:48},(_,i)=>1-(i&1)));
 assert.deepEqual(fade,Array.from({length:10},(_,i)=>1887+8*i));
 assert.equal(lanes.length,1409);
 assert.ok(m.ppu.bytes.subarray(0x700,0x1000).every(v=>!v));
 const at=offset(16,0x8a4c);
 for(const [i,row]of lanes.entries()){
  assert.deepEqual(wave[i],[102-((i+1)>>4),data[at+16+(i&7)]]);
  for(let k=0;k<16;k++){
   const tile=143-Math.min(143,(i*data[at+k])>>8);
   assert.equal(row.readUInt16LE(k*2),0x700+tile*16+k);
  }
 }
 return lanes;
}
test('BF93, 8A85, FA87 and the shared resident CHR planes',async t=>{
 const lanes=trace(),projection=[],images=[];
 for(const back of [false,true]){
  let ref;
  for(const formation of [377,376,400]){
   const counts=[1,0,0,0],terrain=formation===377?86:87;
   const p=statusVideoOracle(data,{formation,counts,terrain,back,bossVideo:true});
   const {dx,dy}=storyPlacement(formation,counts,back);
   p.enemyXOffset=dx;p.enemyYOffsets=[dy,dy];p.initialPpu=p.extra.at(-1).ppu;p.frames=[];
   const bg=residentEnemy(p);hitFlashAssets(data,p,bg);
   const r=risingBoss(data,p,bg);
   assert.deepEqual([r.hashes.length,r.fallHashes.length],[288,formation===376?0:288]);
   if(formation===377)ref=r;
   for(const key of ['raw','code','luts','updates','index','fall'])assert.deepEqual(r[key],ref[key],key);
   if(formation===376){projection.push(cloudProjection(p,bg));images.push(bg.patterns.subarray(0,118*16));}
  }
 }
 const header=finalHeader(data,projection);
 assert.equal((header.match(/cloud_plane[01]\[/g)??[]).length,2);
 if(!process.env.FF3_HOST_CC){t.diagnostic('Set FF3_HOST_CC to execute the native row selector');return;}
 await host(header,lanes,projection,images);
});

// Run the exact GBC sparse lane producer against all sixteen addresses
// written by the source CPU on each wait, including repeated writes.
async function host(header,lanes,projection,images){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-cloud-'));
 try{
  const c=await fs.readFile(ROOT+'/src/battle-final-video.c','utf8');
  const body=c.slice(c.indexOf('static uint8_t advance('),c.indexOf('/* D240..D29F'));
  await fs.writeFile(path.join(root,'probe.c'),`#include <stdint.h>
#include <stdio.h>
#include <string.h>
static uint8_t fractions[16],tiles[16],changes[96];
${header}
${body}
int main(void){
 if(!freopen("lanes.bin","wb",stdout))return 1;
 for(int side=0;side<2;side++){
  memset(tiles,144,16);
  memset(fractions,0,16);
  for(int frame=0;tiles[5];frame++){
   if(frame>=1409)return 2;
   uint8_t n=advance(side?cloud_plane1:cloud_plane0,!frame);
   if(n>96||n%3)return 3;
   putchar(n);fwrite(changes,1,n,stdout);
  }
 }
 return 0;
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'probe.exe':'probe';
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','probe.c','/Fe:'+exe]:
   ['-std=c11','probe.c','-o',exe];
  for(const [cmd,argv]of [[cc,args],[path.join(root,exe),[]]]){
   const r=spawnSync(cmd,argv,{cwd:root,encoding:'utf8'});
   if(r.error)throw r.error;assert.equal(r.status,0,r.stdout+r.stderr);
  }
  const bytes=await fs.readFile(path.join(root,'lanes.bin'));
  let at=0;
  for(const [side,table] of projection.entries()){
   const expected=Buffer.from(images[side]),actual=Buffer.from(expected);
   for(const [frame,row] of lanes.entries()){
    for(let lane=0;lane<16;lane++){
     const tile=(row.readUInt16LE(2*lane)-0x700)&0xfff0;
     const sel=table[tile+8+(lane&7)];if(sel===255)continue;
     for(let half=0;half<2;half++){
      const id=table[tile+(sel>>4)+half];if(!id)continue;
      expected[id*16+(sel&15)+(lane>>3)]&=table[tile+4+half];
     }
    }
    for(let n=bytes[at++];n;n-=3){
     const addr=bytes.readUInt16LE(at)-0x8000;
     assert.ok(addr>=16&&addr<actual.length);
     actual[addr]&=bytes[at+2];at+=3;
    }
    assert.ok(expected.equals(actual),'Plane '+side+' wait '+frame);
   }
   assert.ok(actual.every(v=>!v));
  }
  assert.equal(at,bytes.length);
 }finally{await fs.rm(root,{recursive:true,force:true});}
}
