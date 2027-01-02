import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {battleCpu} from '../tools/battle-placement-source.mjs';
import {input,ROOT} from '../tools/source.mjs';
import {convertTiles,makeMapAssets} from '../tools/map-assets.mjs';
import {cannonReference,cannonResources} from '../tools/battle-opening-source.mjs';
import {encounterEntryOriginal} from '../tools/encounter-entry-source.mjs';
import {npcOriginal} from '../tools/dialogue-source.mjs';
import {cabinRoute,earthRoom,fireRoom,labyrinthPaths,towerPaths,worldDoors,mirrorRooms} from '../tools/story-field-source.mjs';
import {fieldOam} from '../tools/exploration-pixels.mjs';
import {fireWarpAssets,travelTables,vehicleHeader,vehiclePose,worldSlot,bindWorld,vehicleGraphics,worldRegion} from '../tools/world-source.mjs';
import {gbcPoses} from '../tools/exploration-assets.mjs';
import {risingBoss} from '../tools/battle-boss-cells.mjs';
import {tailAssets} from '../tools/battle-entry-tail-source.mjs';
import {stateAssets,segment,sourceInitialState,sourceSeal,stateCpu} from '../tools/state-source.mjs';
import {shareWorldDescriptors} from '../tools/encounter-screen-assets.mjs';
import {journeyCatalog} from '../tools/encounter-catalog.mjs';
import {statusVideoOracle} from '../tools/battle-status-video.mjs';
import {terrainAssets,terrainApply,terrainColor} from '../tools/battle-terrain.mjs';
import {entryAssets} from '../tools/battle-entry-source.mjs';
import {residentEnemy,storyPlacement} from '../tools/battle-resident-bg.mjs';
import {initializedBattle} from '../tools/battle-transition-source.mjs';
import {physicalRng} from '../tools/battle-physical-source.mjs';
import {reinforcementAssets} from '../tools/reinforcement-source.mjs';
import {magicAssets,magicResidentAssets} from '../tools/battle-magic-assets.mjs';
import {magicSource} from '../tools/battle-magic-source.mjs';
import {blizzardAssets} from '../tools/live-command-assets.mjs';
import {deathMachine,deathOwnership,deathPixelVisible,deathSourceVisible,sourceCoordinate} from '../tools/battle-death-resources.mjs';
const {data}=await input();

test('C6DF checks both airship approach tiles while C148 waits for arrival before event 17',()=>{
 const world=worldRegion(data,sourceInitialState(data));
 const approach=(x,y,vehicle,upgrade,rock=1)=>{
  const c=stateCpu(data),m=c.m;
  m[0x27]=x-6;m[0x28]=y-7;m[0x42]=m[0x46]=vehicle;
  m[0x6020]=rock;m[0x6022]=upgrade<<4;m[0x33]=c.a=2;
  m[0x7700+x]=world.cells[y*256+x];m.set(world.collision,0x400);
  c.call(0xc4fc);return c;
 };
 for(const y of [54,55])for(const v of [0,5])for(const upgrade of [0,1]){
  const c=approach(82,y,v,upgrade),m=c.m,eligible=v===5&&upgrade===1;
  assert.deepEqual([m[0x45],m[0x6c],m[0x602f],m[0x34]],[129,+eligible,v?4:0,world.travel[v][1]]);
  if(!eligible)continue;
  const pc=data.readUInt16LE(0x58610+17*2);
  for(let n=0;n<16/world.travel[v][1];n++){
   assert.equal(m[0x72]+256*m[0x73],pc);
   assert.equal(m[0x7f49],0);
   c.call(0xc389);segment(c,0xc148,0xc153);
  }
  assert.deepEqual([m[0x27]+7,m[0x28]+7,m[0x34],m[0x7f49],m[0x72]+256*m[0x73]],[82,y,0,144,pc+2]);
 }
 for(const v of [0,5]){
  const blocked=approach(81,54,v,1).m;
  assert.deepEqual([blocked[0x34],blocked[0x44],blocked[0xf5]],[0,0,v?0:1]);
  assert.equal(approach(81,54,v,1,0).m[0x34],world.travel[v][1]);
 }
 const tile=world.cells[66*256+86],gate=world.collision[tile*2+1];
 assert.deepEqual([tile,gate,world.gates[gate]],[122,20,31]);
});
test('D537 world sprite uses resident BDE0 boulder CHR, D8F4 ends the spin on draw 64',()=>{
 const state=sourceInitialState(data);state[32]=1;
 const parts=vehiclePose(data,15,1,0);
 assert.equal(parts.length,4);
 const base=16+11*8192+0x1e80;
 assert.deepEqual(vehicleGraphics(data,state).boulder,convertTiles(data.subarray(base,base+64)));
 for(const y of [54,55])for(const clock of [0,1,4,5]){
  const f=Buffer.alloc(80),empty=Buffer.alloc(192);
  f[4]=2;f[73]=clock;f[79]=5;
  const shot={state:state.toString('hex'),guest:'00'.repeat(12),world:1,origin:[75,y-7]};
  const {oam}=fieldOam(data,{},f,empty,empty,shot);
  const flight=vehiclePose(data,5,2,clock>>2).concat(clock&1?vehiclePose(data,8,1,0):[]);
  const coords=(row,x,y)=>row.flatMap(([dx,dy,t,a])=>[y+dy+16,x+dx+8,t,a]);
  const full=Buffer.alloc(160);
  full.set([...coords(flight,72,64),...coords(parts,56,64+16*(54-y))]);
  assert.deepEqual(oam,full);
 }
 const c=stateCpu(data),m=c.m;
 m[0x602f]=68;m[0x33]=2;
 for(let i=1;i<=64;i++){
  c.y=0;m[38]=0;m[0xf0]=128+i;c.call(0xd8d3);
  assert.equal(m[0x602f],i===64?4:68);
  const dir=data[0x7dd12+((m[0xf0]>>3)&3)],expected=stateCpu(data);
  expected.m[0x33]=dir;expected.call(0xd8d3);
  assert.deepEqual(m.slice(512,528),expected.m.slice(512,528));
  assert.equal(m[0x33],2);
 }
});


test('C0CD camera and C6A1 terrain retain actual gates and wrapped rows in both worlds',()=>{
 for(const [world,x,y,slot,gateY,id]of [[0,37,23,1,23,107],[3,196,49,3,48,181],[3,196,45,3,46,185]]){
  const battery=Buffer.alloc(8192),s=sourceInitialState(data);
  s[46]=world?63:1;
  const sealed=sourceSeal(data,s,[world,0,x-7,y-7]);sealed.copy(battery,slot*1024);
  const {region:r,state}=worldSlot(data,battery,slot);
  assert.deepEqual(state,sealed);assert.deepEqual([r.x,r.y],[x,y]);
  const c=stateCpu(data);c.banks=[58,59,62,63];c.m.set(state,0x6000);c.m[0x78]=world;c.call(0x8f43);
  for(const row of [255,0,63,64,127,128,191,192,gateY]){
   c.m[0x2c]=row;c.m[0x30]=1;c.call(0xcc47);
   assert.deepEqual(r.cells.subarray(row*256,row*256+256),Buffer.from(c.m.subarray(0x7100,0x7200)));
  }
  const tile=r.cells[gateY*256+x];
  assert.equal(r.collision[tile*2]&129,128);assert.equal(r.gates[r.collision[tile*2+1]],id);
  if(world){
   const exit=data[0x401b+16*(id+256)]&63;
   assert.deepEqual([r.exits[exit],r.exits[exit+64]],[x,y]);
  }
 }
});
test('8AD2 all wrapped chart centres fit packed dots plus the four position sprites',()=>{
 for(const world of [0,3]){
  const b=Buffer.alloc(8192);
  sourceSeal(data,sourceInitialState(data),[world,0,0,0]).copy(b,1024);
  const {region:r}=worldSlot(data,b,1),dots=[];
  const lut=16+58*8192+128;
  r.cells.forEach((tile,i)=>{
   if(data[lut+tile+(world&&tile>=64?64:0)]&16)dots.push([i&255,i>>8]);
  });
  let max=0,peak=0,raw=0;
  const seen=new Uint32Array(224),lines=new Uint8Array(14);
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
   const stamp=1+x+y*256;
   let used=0,n=0;
   lines.fill(0);
   for(const [a,b]of dots){
    const dx=(a-x)&255,dy=(b-y)&255;
    if(dx>=128||dy>=112)continue;
    n++;
    const tile=(dy>>3)*16+(dx>>3);
    if(seen[tile]===stamp)continue;
    seen[tile]=stamp;used++;
    const row=dy>>3;
    peak=Math.max(peak,++lines[row]+(row>=6&&row<=8?2:0));
   }
   max=Math.max(max,used+4);raw=Math.max(raw,n);
  }
  assert.deepEqual([raw,max,peak],world?[51,18,6]:[39,27,6]);
  assert.ok(raw<=60&&max<=40&&peak<=10);
 }
});
test('Only the paired engine can resume flooded saves. Reject invalid rides, worlds and SRAM',async()=>{
 const b=Buffer.alloc(8192),s=sourceInitialState(data);
 for(const [world,vehicle,flag]of [[3,8,0],[3,0,128],[1,0,0],[4,6,0]]){
  s[17]=flag;sourceSeal(data,s,[world,vehicle,0,0]).copy(b,1024);
  assert.throws(()=>worldSlot(data,b,1),/Vehicle/);
 }
 sourceSeal(data,s,[2,4,0,0]).copy(b,1024);
 const {state,region}=worldSlot(data,b,1);
 assert.equal(region.world,2);assert.equal(state[15],4);
 await assert.rejects(bindWorld(data,b,1,{write:false}),/paired engine/);
 b[1300]^=1;assert.throws(()=>worldSlot(data,b,1),/AE97/);
 assert.throws(()=>worldSlot(data,b,0),/slot/);
});
test('Entrance groups, separate lower row and every masked terrain pixel',()=>{
 const maps=journeyCatalog(data,true);
 assert.deepEqual(maps.formations,[35,36,38,39,37,326,327,328,329,330,339,340,341,342,343,344,385,348,386,349,387,351,331,332,333,334,335,494]);
 for(const id of [38,39])assert.equal(storyPlacement(id,[2,0,0,0],true).bottom,2);
 const masks=entryAssets(data).tables.find(t=>t.name==='masks').bytes;
 for(const [formation,counts,terrain]of [[35,[1,1,0,0],9],[326,[2,0,0,0],84],[331,[4,0,0,0],85],[332,[4,0,0,0],85],[333,[2,2,0,0],85],[334,[4,0,0,0],85],[335,[2,0,0,0],85],...[0,1,2,3,4,5,7].map(t=>[60,[2,0,0,0],t])]){
  const p=statusVideoOracle(data,{formation,counts,terrain,partyStatus:[0,0,0,0],back:false});
  const a=terrainAssets(p,true),bytes=Buffer.alloc(256);
  assert.equal(a.map.every((t,i)=>t>=8*(i/20|0)&&t<8+8*(i/20|0)),true);
  for(let m=0;m<masks.length;m+=8){
   const src=a.source.map((v,i)=>v&masks[m+(i&7)]);
   for(let r=0;r<4;r++)terrainApply(a,bytes,r,src.subarray(r*64,r*64+64));
   for(let y=0;y<11;y++)for(let x=0;x<160;x++){
    const sx=Math.floor(x*256/160),at=p.initialPpu[0x2020+32*(y>>3)+(sx>>3)]*16-1536+(y&7),bit=7-(sx&7);
    const color=((src[at]>>bit)&1)|(((src[at+8]>>bit)&1)<<1);
    const pal=a.attributes[(y>>3)*20+(x>>3)]&3;
    assert.equal(terrainColor(a,bytes,p.bgPalette,x,y),p.bgPalette.readUInt16LE(8*pal+color*2));
   }
  }
 }
});

test('BC68, BCE6 and BD2C select the source slot on the correct page',()=>{
 for(const [world,x,y,group] of [[0,37,24,60],[3,196,49,103],[3,159,57,91]]){
  const catalog=journeyCatalog(data,true,world),row=catalog.groups.find(g=>g.id===group);
  const c=stateCpu(data);c.banks=[46,61,62,63];
  c.m[0x78]=world;c.m[0x27]=x-7;c.m[0x28]=y-7;
  const seen=new Set();
  for(let i=0;i<256;i++){
   c.m[0xf5]=i;c.m[0xf6]=0;c.m[0xf7]=i;c.call(0xbc68);
   assert.equal(c.m[0xf7],(i+(data[0x7fe10+((i+1)&255)]<5))&255);
   c.m[0xf5]=60;c.m[0xf6]=0;c.m[0xf7]=i;c.call(0xbc68);
   const slot=data[0x7bd88+(data[0x7fe10+((i+1)&255)]&63)];
   seen.add(slot);assert.equal(c.m[0x6a]+(world?256:0),row.slots[slot]);
  }
  assert.equal(seen.size,8);
 }
});
test('AF77/B936 uses the first vacant slot, or message 68 with no new record',()=>{
 for(const [formation,terrain] of [[327,84],[340,79]])for(let i=1;i<=6;i++){
  const {record}=reinforcementAssets(data,formation);
  const {m}=initializedBattle(data,{formation,counts:[1,0,0,0],back:false,terrain,rows:[0,0,0,0]});
  const c=m.c,b=c.m;c.banks=[52,53,62,63];b[0x7cf6]=26;c.call(0x8213);
  b.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
  b.set(physicalRng(data),0x7be3);b.set([17,0,239],21);
  b[0x7ac2]=0;b[0x7acb]=128;b.fill(255,0x78da,0x78ee);b.fill(255,0x7e4f,0x7e6f);
  b.fill(1,0x7db0,0x7daf+i);b.fill(1,0x7da8,0x7da7+i);b.fill(128,0x7ec5,0x7ecc);
  b.set([144,0,72,128,128],0x7675+44);
  const before=Buffer.from(b.subarray(0x76b5,0x7875));
  c.call(0x9de4);
  assert.equal(b[0x7ec2],20);assert.equal(b[0x7e99],i<6?1:255);
  assert.equal(b[0x78da],i<6?255:68);assert.equal(b[22],i<6?3:1);
  if(i<6){record.copy(before,(i-1)*64);before[(i-1)*64+44]=128+i;}
  assert.deepEqual(Buffer.from(b.subarray(0x76b5,0x7875)),before);
 }
});

test('342 Breakga uses BC2B entry 7 and the original normal impact on either side',()=>{
 const p=data.subarray(16+48*8192+0x18c0+8*8);
 assert.deepEqual([p[3],p[4],p[6]],[64,4,7]);
 const resident=magicResidentAssets(data).records[8];
 assert.deepEqual([resident.frames,resident.bytes],[1,0]);
 for(const profile of [0,2])for(const mask of [0,128,64,32,16]){
  const {frames,sounds}=magicSource(data,{formation:342,spell:8,enemySpecial:p[6],mask,profile});
  assert.deepEqual(frames.map(f=>f.pc),mask?[0xac40,0xb7ad,0xb7ad,0xb7ad,0xb7ad,0xb70e,0xbb12]:[0xac40,0xbb12]);
  assert.deepEqual(sounds,mask?[255,154]:[255]);
 }
});

test('Doga clone party Quake and Drain follow B954/B48D on hits and skip on misses',()=>{
 for(const spell of [7,9])for(const hit of [0,128]){
  const {m}=initializedBattle(data,{formation:340,counts:[2,0,0,0],terrain:79,rows:[0,1,0,1]});
  m.call(0xb469);m.call(0xb304);m.call(0xafd8);
  const c=m.c,b=c.m,step=c.step.bind(c),waits=[];
  c.banks=[50,51,62,63];b[0x7cf6]=25;b[0x7e88]=spell;
  b[0x7e9a]=b[0x7e89]=b[0x7e99]=128;b[0x7e9b]=hit;b[0x52]=b[0xcc]=b[0xc9]=0;
  c.step=function(){
   if(c.pc===0xf8c5)waits.push({x:[...b.slice(0xc0,0xc4)],step:b[0xb6],distance:b[0x7e26]});
   step();
  };
  m.call(spell===9?0xb48d:0xb954);
  assert.equal(waits.length,!hit?1:spell===7?65:34);
  if(!hit)continue;
  if(spell===7)waits.slice(1).forEach(({x},i)=>assert.deepEqual(x,waits[0].x.map(v=>v+((i&2)?0:1))));
  else waits.slice(2).forEach(({step,distance},i)=>assert.deepEqual([step,distance],[i,128-4*i]));
 }
});

if(process.env.FF3_HOST_CC)test('B2D6 to B30B Drain publishes both numbers before HP caps, including undead',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-drain-'));
 try{
  const table=physicalRng(data),cases=[],answers=[],power=data[16+48*8192+0x18c0+9*8+2];
  for(const undead of [0,128])for(const hp of [1,300,998])for(const defense of [0,21,255])for(const hits of [1,4,20]){
   const c=battleCpu(data,0x18),b=c.m;
   b.set(table,0x7be3);b.set([17,hp&255,239],0x15);
   b.set([0x75,0x76,0x75,0x75],0x6e);b[0x7402]=power;b[0x7c]=hits;b[0x2a]=1;
   const a=b.subarray(0x7675,0x76b5),t=b.subarray(0x7575,0x75b5);
   for(const q of [a,t])q.set([hp&255,hp>>8,231,3],3);
   a[44]=130;a[46]=9;t[18]=undead;t[21]=defense;b[0x62]=4;
   cases.push(Buffer.from([power,hits,hp&255,...a,...t]));
   segment(c,0xb2d6,0xb30b);
   answers.push(Buffer.from([a[3],a[4],t[3],t[4],b[120],b[121],b[0x7e63],b[0x7e64],b[22]]));
  }
  await fs.writeFile(path.join(dir,'state-assets.h'),stateAssets(data).header);
  await fs.writeFile(path.join(dir,'test.c'),`
#include "battle-fight.h"
#include <stdio.h>
int main(void){
 FF3BattleRng r={{${[...table]}},{17,0,239}};
 Ff3Fight f={0};uint8_t p[131],n[32],*a=p+3,*t=a+64;
 FILE *in=fopen("cases.bin","rb"),*out=fopen("answers.bin","wb");
 if(!in||!out)return 1;
 while(fread(p,1,sizeof p,in)==sizeof p){
  r.counter[1]=p[2];
  ff3_drain_spell(&r,&f,a,t,p[0],p[1],1,n);
  fwrite(a+3,1,2,out);fwrite(t+3,1,2,out);fwrite(f.target_number,1,2,out);fwrite(n+20,1,2,out);fputc(r.counter[1],out);
 }
 return fclose(out);
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'drain.exe':'drain';
  const files=['test.c',...['battle-fight','battle-physical','battle-ailment','game-state'].map(s=>ROOT+'/src/'+s+'.c')];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/DSTATE_HOST','/DFF3_WORLD','/I.','/I'+ROOT+'/src',...files,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-DFF3_WORLD','-I.','-I'+ROOT+'/src',...files,'-o',exe];
  await fs.writeFile(path.join(dir,'cases.bin'),Buffer.concat(cases));
  for(const [cmd,argv] of [[cc,args],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+r.stderr);
  }
  const bytes=await fs.readFile(path.join(dir,'answers.bin'));
  assert.equal(bytes.length,9*answers.length);
  for(const [i,a] of answers.entries())assert.deepEqual(bytes.subarray(9*i,9*i+9),a,'Drain case '+i);
 }finally{await fs.rm(dir,{recursive:true});}
});

test('BB61 snow preserves every source dot across both patterns and directions',()=>{
 const tiles=magicAssets(data).records[58],ice=blizzardAssets(data,tiles);
 const poses=magicSource(data,{spell:58,enemySpecial:17,mask:240,profile:0}).frames.filter(f=>f.pc===0xbb94);
 assert.deepEqual([ice.ice_a.length/4,ice.ice_b.length/4,Math.max(...ice.ice_lines)],[29,30,6]);
 for(const back of [false,true])for(const [i,oam] of [[0,ice.ice_a],[4,ice.ice_b]]){
  const src=Buffer.alloc(160*144),dst=Buffer.alloc(src.length);
  function draw(bytes,at,h,x,y,pixels){
   for(let row=0;row<h;row++)for(let k=0;k<8;k++){
    const v=((bytes[at+row*2]>>(7-k))&1)|(((bytes[at+row*2+1]>>(7-k))&1)<<1);
    if(!v)continue;
    const px=back?159-x-k:x+k;
    assert.ok(px>=0&&px<160&&row+y>=0&&row+y<144);
    const address=160*(y+row)+px;
    assert.equal(pixels[address],0);pixels[address]=v;
   }
  }
  for(let j=0;j<160;j+=4){
   const [y,t,,x]=poses[i].raw.subarray(j,j+4);
   draw(tiles,(t-73)*16,8,x-88,y-24,src);
  }
  for(let j=0;j<oam.length;j+=4)draw(ice.ice_tiles,oam[j+2]*16,16,oam[j+1]-8,oam[j]-16,dst);
  assert.deepEqual(dst,src);
 }
});

test('B959 publishes one through six enemies without changing previously visible pixels',()=>{
 for(const [formation,start,terrain] of [[327,1,84],[340,1,79],[340,2,79]])for(const back of [false,true]){
  const o={formation,counts:[start,0,0,0],terrain,back};
  const {owner,base}=deathOwnership(data,{...o,reserve:true});
  for(let count=start;count<=6;count++){
   const {m,p}=deathMachine(data,o),c=m.c,mask=256-(256>>count);
   c.m.fill(1,0x7daf+start,0x7daf+count);
   c.a=mask;segment(c,0xb959,0xb985);
   c.a=0xa0;c.x=0x20;m.call(0xba4a);
   p.initialPpu=Buffer.from(m.ppu.bytes);
   const actual=residentEnemy(p);
   assert.equal(c.m[0x7dd2],count);
   for(let i=0;i<owner.length;i++){
    const j=(i/160|0)*448+i%160;
    assert.equal(actual.words[j],(owner[i]&mask)?base.words[j]:0);
   }
  }
 }
});

test('B93A replaces a dead starting caller before B96F, then BB0A wipes the new occupant',()=>{
 for(const back of [false,true])for(const replaced of [0,1]){
  const o={formation:340,counts:[2,0,0,0],terrain:79,back},mask=128>>replaced;
  const a=deathOwnership(data,{...o,reserve:true,replaced});
  if(replaced===1){
   const single=deathOwnership(data,{...o,counts:[1,0,0,0],reserve:true});
   assert.deepEqual(a.owner,single.owner);
   assert.deepEqual(a.sourceY,single.sourceY);
   assert.deepEqual(a.base.words,single.base.words);
  }
  for(const kind of [1,2,3]){
   const {m,p}=deathMachine(data,o),c=m.c;
   c.a=mask;m.call(0xbb0a);
   assert.equal(c.m[0x7da7+replaced],255);
   c.a=mask;c.x=kind;segment(c,0xb93a,0xb985);
   c.a=160;c.x=32;m.call(0xba4a);
   assert.equal(c.m[0x7da7+replaced],kind);
   assert.equal(c.m[0x7dd2],2);
   p.initialPpu=Buffer.from(m.ppu.bytes);p.replaced=replaced;
   const actual=residentEnemy(p);
   for(let i=0;i<a.owner.length;i++){
    const j=(i/160|0)*448+i%160;
    assert.equal(actual.words[j],(a.owner[i]&192)?a.base.words[j]:0);
   }
   // Observe the second BB0A on the same CPU and PPU after B93A.
   const step=c.step.bind(c);let frames=0;
   c.step=function(){
    if(this.pc===0xbcb1){
     frames++;
     const frame={ppu:m.ppu.bytes,oam:m.physicalOam};
     for(let i=0;i<a.owner.length;i++)if(a.owner[i]&192){
      const sx=sourceCoordinate(a.p,i%160,0)[0],sy=a.sourceY[i];
      const cursor=this.m[0x7342+2*((sy-48)>>3)]&31;
      assert.equal(deathSourceVisible(frame,sx,sy),a.owner[i]!==mask||deathPixelVisible(back,cursor,a.glyphs,sx,sy));
     }
    }
    step();
   };
   c.a=mask;m.call(0xbb0a);
   assert.equal(frames,37);
   assert.equal(c.m[0x7dd2],1);
  }
 }
});

test('918D numbers identical doors in scan order and E2AF indexes the right destination',()=>{
 assert.deepEqual(worldDoors(data),[[0,107,0,30,108],[0,108,1,15,109],
  [0,109,3,1,149],[0,109,22,4,110],[0,109,10,23,149],[0,110,3,1,149],[0,110,22,4,110],[0,110,10,23,149],
  [3,181,2,3,182],[3,181,15,25,219],[3,182,30,3,183],[3,182,29,30,148],[3,148,2,3,182],[3,148,15,25,219],
  [3,183,0,3,149],[3,183,31,3,184],[3,149,30,3,183],[3,149,29,30,148],
  [3,184,0,3,150],[3,184,2,23,186],[3,150,0,3,149],[3,150,31,3,184],
  [3,186,16,29,151],[3,185,16,29,151],[3,151,0,3,150],[3,151,2,23,186],
  [3,187,15,3,188],[3,187,15,17,74],[3,188,15,23,189],[3,189,15,4,190],[3,189,21,24,193],
  [3,190,15,15,191],[3,190,9,22,192],[3,191,15,4,195],[3,192,15,4,190],[3,192,21,24,193],
  [3,193,15,15,191],[3,193,9,22,192],[3,195,15,23,196],[3,196,15,14,203],
  [3,156,15,3,188],[3,156,15,17,74],[3,231,15,29,232],
  [3,232,9,16,233],[3,232,23,16,234],[3,232,9,31,235],[3,232,23,31,236],
  [3,233,9,31,2],[3,233,23,31,3],[3,234,9,31,2],[3,234,23,31,3],
  [3,235,7,31,237],[3,236,7,31,237],[3,74,14,20,156],[3,75,14,20,156]]);
 const surface=journeyCatalog(data,true,3),floating=journeyCatalog(data,true,0);
 assert.ok(!floating.maps.some(m=>m.map===149));
 for(const [map,x,y,group] of [[149,29,3,154],[150,30,3,155],[184,1,3,157],[186,16,26,157],[185,16,5,157],[151,2,24,156]]){
  const p=0x4010+(256+map)*16,r=surface.maps.find(m=>m.map===map);
  assert.deepEqual([data[p]&31,data[p+1]&31,r.world,r.group,r.background],[x,y,3,group,84]);
 }
 assert.deepEqual(surface.groups.find(g=>g.id===157).slots,[329,330,330,330,329,329,328,328]);
 assert.deepEqual(surface.groups.find(g=>g.id===156).slots,[328,328,329,329,329,328,330,330]);
});

test('Eureka BDB9 uses groups 159..161 by entrance and E2BC restores the parent landing',()=>{
 const {groups:g}=makeMapAssets(data,{verify:false}),surface=journeyCatalog(data,true,3);
 const groups=[[331,331,332,332,331,332,331,332],[332,333,333,333,331,334,334,334],[333,334,334,333,332,331,335,335]];
 for(const [i,slots] of groups.entries())assert.deepEqual(surface.groups.find(g=>g.id===159+i).slots,slots);
 assert.deepEqual(surface.chests,[{index:488,cell:610,id:238,formation:494}]);
 assert.equal(surface.terrainByFormation[494],85);
 for(const [map,group] of [[231,159],[232,159],[233,159],[234,160],[235,160],[236,161]]){
  const slots=groups[group-159];
  const index=256+map,p=g.properties[index],tiles=g.layout[g.selection[index][0]],col=g.collision[p[0]>>5];
  const row=surface.maps.find(r=>r.map===map),c=stateCpu(data),m=c.m;
  assert.deepEqual([row.world,row.group,row.background,data[0x73e10+index],p[10]],[3,group,85,10,39]);
  m[0x78]=3;m[0x48]=map;m[0xf8]=10;
  for(let i=0;i<256;i++){
   m[0xf7]=i;m[0xab]=0;m[0xf5]=i;m[0xf6]=0;m[0x6c]=1;c.call(0xbdb9);
   assert.deepEqual([m[0xf5],m[0xf7],m[0xab]],[i,i,0]);
   m[0x6c]=0;c.call(0xbdb9);
   const roll=data[16+63*8192+0x1e00+((i+1)&255)];
   assert.equal(m[0xab],roll<10?32:0);
   c.banks=[46,61,62,63];m[0xf7]=i;c.a=group;c.call(0xbd4d);
   assert.equal(m[0x6a]+256,slots[data[16+61*8192+0x1d78+(roll&63)]]);
  }
  if(map===235){
   // The chest is straight ahead at (9,14). The adjacent floor is
   // visible but not reachable from the elevated western entrance.
   for(const [x,blocked] of [[9,0],[10,1],[8,1]]){
    m[0xab]=32;c.a=col[2*tiles[13*32+x]];c.call(0xe3b4);
    assert.deepEqual([c.p&1,m[0xa5],m[0xab]],[blocked,1,blocked?0:32]);
   }
  }
  if(map>232){
   const [x,y,sx,sy,exitY]=[[9,16,3,4,5],[23,16,17,4,5],[9,31,9,2,2],[23,31,23,2,2]][map-233];
   const at=tiles[exitY*32+sx]*2;
   assert.deepEqual([p[0]&31,p[1]&31,col[at]&128,col[at+1]],[sx,sy,128,0]);
   c.banks=[58,59,62,63];m.set(g.properties[488],0x780);m.set(g.layout[g.selection[488][0]],0x7400);
   m[0x48]=232;c.call(0x918a);m[0x29]=x-7;m[0x2a]=y-7;
   m[0x45]=m[0x500+m[0x7400+y*32+x]];
   assert.equal(m[0x45],(map<235?80:64)+map-233);
   // E3D0 dispatches type 5 through E69B before E695. Stairs skip
   // the open-door tile and its sound. Type 0 only pops the parent.
   m[0x33]=8;m[0x7f49]=m[0x0d]=m[0xab]=0;c.call(0xe3d0);
   assert.deepEqual([m[0xab],m[0x7f49],m[0x0d]],[128,map<235?131:0,map<235?126:0]);
   segment(c,0xe2a1,0xe2ac);segment(c,0xe2af,0xe2b9);assert.equal(m[0x48],map);
   m[0x45]=col[at+1];c.call(0xe3d0);assert.equal(m[0xab],64);
   m[0x29]=sx-7;m[0x2a]=exitY-7;segment(c,0xe2bc,0xe2cb);
   assert.deepEqual([m[0x48],m[0x29]+7,m[0x2a]+7,m[0xa5]],[232,x,y,0]);
  }else if(map===232){
   const at=tiles[2*32+16]*2;
   assert.deepEqual([p[0]&31,p[1]&31,col[at]&128,col[at+1]],[16,2,128,0]);
  }else{
   c.banks=[58,59,62,63];m.set(p,0x780);m.set(tiles,0x7400);c.call(0x918a);
   m[0x29]=8;m[0x2a]=22;m[0x45]=m[0x500+m[0x7400+29*32+15]];
   segment(c,0xe2a1,0xe2ac);assert.equal(c.a,0x93);
   segment(c,0xe2af,0xe2b9);assert.equal(m[0x48],232);
   m[0x29]=9;m[0x2a]=59;segment(c,0xe2bc,0xe2cb);
   assert.deepEqual([m[0x48],m[0x29]+7,m[0x2a]+7,m[0xa5]],[231,15,29,0]);
  }
 }
});

test('E8DB conditional audio, 92EE Eureka key and D219 mirror scripts',()=>{
 const {steps,maps,songs}=mirrorRooms(data);
 assert.deepEqual(steps,[[74,14,9,64,94],[75,14,9,64,94],[203,9,7,65,95],[231,15,4,77,108]]);
 assert.deepEqual(maps,[74,75,156,203,73,231,83,154,155,26,0,204]);
 const c=stateCpu(data),m=c.m;c.banks=[60,61,62,63];
 function record(base,i){
  const p=0x50010+data.readUInt16LE(base+i*2);
  m.set(data.subarray(p,p+64),0x7b00);
 }
 for(const set of [0,255]){
  m.fill(set,0x6020,0x6030);record(0x58840,157-152);
  assert.equal(m[0x7b00],152);c.call(0x92ee);assert.equal(m[0x6c],set?183:103);
  for(const [i,[flag,yes,no]] of songs.entries()){
   record(0x58880,i);c.call(0x9319);
   assert.equal(m[0x6c],!!set===!!(flag&128)?yes:no);
  }
 }
});
test('terrain directory preserves profile order, tile base and bank in ROM0',()=>{
 const rows=['{a,128,4}','{a,128,4}','{a,129,4}','{a,128,5}','{a,128,4}'];
 const header='#define TERRAIN_PROFILES 5\nstatic const TerrainAsset terrain_assets[]={'+rows.join(',')+'};';
 const result=shareWorldDescriptors(header,'TerrainAsset');
 const assets=result.match(/terrain_assets\[\]=\{(.+)\};/)[1].match(/\{[^{}]+\}/g);
 assert.deepEqual(assets,[rows[0],rows[2],rows[3]]);
 const indices=result.match(/terrain_index\[\]=\{([\d,]+)\}/)[1].split(',');
 assert.deepEqual(indices.map(i=>assets[i]),rows);
 assert.throws(()=>shareWorldDescriptors(header.replace('PROFILES 5','PROFILES 4'),'TerrainAsset'),/Terrain directory/);
});

test('EAEC surface key selector, 92EE event, 8533 flags and E2DA return',()=>{
 const {groups:g}=makeMapAssets(data,{verify:false}),c=stateCpu(data),m=c.m;
 const {up,out,fromEureka}=towerPaths(data);
 assert.deepEqual(fromEureka.map(a=>a.map),[156,188,189,193,192,190,191,195,196]);
 assert.deepEqual(fromEureka.map(a=>a.path),['D'+up[0].slice(8),...up.slice(1)]);
 assert.deepEqual(up.map(s=>s.length),[68,110,58,92,48,28,104,70,10]);
 assert.equal(out.length,69);
 const maps=journeyCatalog(data,true,3).maps;
 c.banks=[60,61,62,63];
 const matches=[];
 for(let item=152;item<176;item++){
  const p=0x50010+data.readUInt16LE(0x58840+2*(item-152));
  if(data[p]!==4)continue;
  m.set(data.subarray(p,p+64),0x7b00);c.call(0x92ee);
  matches.push([item,m[0x6c]]);
 }
 assert.deepEqual(matches,[[163,105]]);
 c.banks=[58,59,62,63];m[0x78]=3;
 for(const [id,group] of [[156,167],[187,167],[188,168],[189,169],[190,170],[191,171],[192,171],[193,171],[195,172],[196,173]]){
  const i=256+id,p=g.properties[i],t=g.layout[g.selection[i][0]],col=g.collision[p[0]>>5];
  const row=maps.find(v=>v.map===id);
  assert.deepEqual([row.group,row.background,data[0x73e10+i]],[group,79,10]);
  m[0x48]=id;c.call(0x8533);
  assert.equal(m[0x53]&64,64);
  if(id!==187&&id!==156){
   const stair=t[(p[0]&31)+32*(p[1]&31)];
   assert.deepEqual([col[stair*2]&128,col[stair*2+1]],[128,0]);
  }
 }
 c.banks=[58,59,62,63];m.set(g.properties[443],0x780);m.set(g.layout[g.selection[443][0]],0x7400);
 c.call(0x918a);segment(c,0xe2da,0xe2f5);
 assert.deepEqual([m[0x27]+7,m[0x28]+7],[196,44]);
});

test('E3B4 permits both labyrinth routes and E2DA lands on the north side',()=>{
 for(const chests of [false,true]){
  const paths=labyrinthPaths(data,chests);
  assert.deepEqual(paths.map(s=>s.length),[107,14,chests?12:0,16,32,107]);
 }
 const c=stateCpu(data),{groups:g}=makeMapAssets(data,{verify:false}),i=256+186;
 c.banks=[58,59,62,63];c.m[0x78]=3;
 c.m.set(g.properties[i],0x780);c.m.set(g.layout[g.selection[i][0]],0x7400);
 c.call(0x918a);assert.equal(c.m[0x730],10);segment(c,0xe2da,0xe2f5);
 assert.deepEqual([c.m[0x27]+7,c.m[0x28]+7],[196,45]);
});

test('C6AD, CD7E, A006 and BC68 apply to each saved vehicle, including the air flag',()=>{
 for(const world of [0,3]){
  const tables=travelTables(data,world),catalog=journeyCatalog(data,true,world);
  for(const [v,[mask,speed,landing,song,sound,rate,group]] of tables.entries()){
   const c=stateCpu(data),m=c.m;
   m[0x42]=m[0x46]=v;m[0x78]=world;
   for(let tile=0;tile<64;tile++){
    m[0x44]=tile;c.call(0xc6ab);
    assert.equal(c.p&1,+( (tile&mask)===mask ));
    if(v>=4){c.a=tile;c.y=v;segment(c,0xc7d5,0xc7d8);assert.equal(c.a,tile&landing);}
   }
   c.call(0xcd7e);assert.equal(m[0x34],Math.min(speed,4));c.call(0xcd7e);assert.equal(m[0x34],speed);
   c.banks[1]=59;c.call(0xa006);assert.deepEqual([m[0x7f43],m[0x7f49]],[song,sound]);
   c.banks=[46,61,62,63];m[0x27]=world?189:30;m[0x28]=world?42:17;
   for(const flag of [0,1]){
    let battles=0;
    m[0x602f]=flag;
    const enabled=!!rate&&(v<4||!!flag);
    for(let i=0;i<256;i++){
     m[0xf5]=i;m[0xf6]=0;m[0xf7]=i;m[0x44]=64;c.call(0xbc68);
     assert.equal(m[0xf5],(i+Number(enabled))&255);
     if(m[0xf7]===i)continue;
     battles++;
     const row=catalog.groups.find(r=>r.id===(v?group:world?103:60));
     const pick=data[0x7bd88+(data[0x7fe10+((i+1)&255)]&63)];
     assert.equal(m[0x6a]+(world?256:0),row.slots[pick]);
    }
    assert.equal(battles,enabled?rate:0);
   }
  }
 }
});

test('AE5C resumes a mounted party and D8D3 keeps full direction and phase parts',()=>{
 assert.match(vehicleHeader(data),/vehicle_index/);
 const b=Buffer.alloc(8192),s=sourceInitialState(data);
 for(let v=1;v<=7;v++){
  sourceSeal(data,s,[3,v,189,42]).copy(b,1024);
  const {state,region:r}=worldSlot(data,b,1);
  assert.equal(state[15],v);assert.equal(r.vehicles.length,2560);
  // Independent PRG cross-check of the original PPU transfer ranges.
  const bank=16+11*8192,alt=state[32]&1?0xf80:state[32]&64?0xe00:0xc80;
  assert.deepEqual(r.vehicles,convertTiles(Buffer.concat([data.subarray(bank+0x800,bank+0xc80),
   data.subarray(bank+alt,bank+alt+384),data.subarray(bank+0x1a80,bank+0x1e80)])));
  for(const dir of [1,2,4,8])for(const phase of [0,1]){
   const parts=vehiclePose(data,v,dir,phase);
   assert.ok(parts.length>=4&&parts.length<=20);
   assert.ok(parts.every(([,,t,a])=>t>=32&&t<192&&(a&15)===12));
  }
 }
});

test('A9CE can select the scratch actor before B936 chooses a free slot',()=>{
 const {m}=initializedBattle(data,{formation:327,counts:[1,0,0,0],back:false,terrain:84,rows:[0,0,0,0]});
 const c=m.c,b=c.m;c.banks=[48,49,62,63];b.set(physicalRng(data),0x7be3);
 b.set([0x75,0x76],0x24);b[0x16]=22;b[0x62]=0;b[0x63]=128;c.call(0xa9ce);
 assert.deepEqual([b[0x22],b[0x16],b[0x7675+47],b[0x7675+48]],[12,23,data[0x7fd3c],128]);
});

test('A732 and 9177 accept an Une clone scratch target after its caller dies',async()=>{
 const {turnSeed,sourceTurn,PLAN}=await import('../tools/battle-turn-source.mjs');
 const {motionRngTable}=await import('../tools/battle-motion-sprites.mjs');
 const {R}=await import('../tools/battle-result-source.mjs');
 const state=turnSeed(),table=motionRngTable(data,0);
 for(let i=4;i<12;i++)state[i*64+1]=128;
 state.fill(255,R.types,R.types+8);state[R.types+1]=1;
 state.set(reinforcementAssets(data,327).record,5*64);
 state.set([1,0,169,23,23,23],PLAN);
 const counters=[77,182,65],expected=sourceTurn(data,state,counters,table);
 assert.deepEqual([...expected.state.subarray(366,369)],[12,data[0x7fd3c],128]);
 assert.deepEqual([...expected.counters],[77,197,65]);
 // 7ECD remembers previously visible monster types. Slot 2 never appeared.
 const c=battleCpu(data,0x1a),m=c.m;
 c.banks=[52,53,62,63];m[0x7cf6]=26;c.call(0x8213);
 m.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 m.set(table,0x7be3);m.set(expected.counters,21);
 m.set(expected.state.subarray(0,768),0x7575);m.set(state.subarray(R.types,R.types+8),0x7da7);
 m.set([0,1,255,255,255,255,255,255],0x7ecd);m.set(state.subarray(PLAN+2,PLAN+6),0x7d6b);
 m[0x7ac2]=0;m[0x7acb]=129;m.fill(255,0x78da,0x78ee);m.fill(255,0x7e4f,0x7e6f);c.call(0x9de4);
 assert.deepEqual([m[0x78d7],m[0x78d8],m[0x7e99],m[0x7e9b],m[0x7e6a]],[140,130,0,0,255]);
 segment(c,0x9177,0x91cb);assert.equal(c.a,255);
 if(!process.env.FF3_HOST_CC)return;
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-scratch-'));
 try{
  const {animationAssets}=await import('../tools/battle-animation-source.mjs');
  await fs.writeFile(path.join(dir,'state-assets.h'),stateAssets(data).header);
  await fs.writeFile(path.join(dir,'battle-animation-assets.h'),animationAssets(data).header);
  await fs.writeFile(path.join(dir,'test.c'),`
#include "battle-turn.h"
#include <string.h>
int main(void){
 Ff3BattleResult s;
 Ff3EnemyPlan p;
 FF3BattleRng rng={{${[...table]}},{${counters}}};
 const uint8_t initial[]={${[...state]}},want[]={${[...expected.state.subarray(0,768)]}},end[]={${[...expected.counters]}};
 memcpy(&s,initial,sizeof s);memcpy(&p,initial+${PLAN},sizeof p);
 if(!ff3_turn_enemies(&s,&rng,&p))return 1;
 return memcmp(s.records,want,sizeof want)||memcmp(rng.counter,end,3);
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'scratch.exe':'scratch';
  const files=['test.c',...['battle-turn','battle-ailment','game-state'].map(s=>ROOT+'/src/'+s+'.c')];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/DSTATE_HOST','/DFF3_WORLD','/I.','/I'+ROOT+'/src',...files,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-DFF3_WORLD','-I.','-I'+ROOT+'/src',...files,'-o',exe];
  for(const [cmd,argv]of [[cc,args],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+r.stderr);
  }
 }finally{await fs.rm(dir,{recursive:true});}
});

test('35 uses B51F full HP message, fourfold damage, death and BB38 flash',()=>{
 for(const hp of [143,142,41]){
 const {m}=initializedBattle(data,{formation:35,back:false,terrain:0,rows:[0,0,0,0]});
 const c=m.c,b=c.m;c.banks=[52,53,62,63];b[0x7cf6]=26;c.call(0x8213);
 b.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 b.set(physicalRng(data),0x7be3);b.set([17,0,239],21);
 b[0x7ac2]=0;b[0x7acb]=128;b.fill(255,0x78da,0x78ee);b.fill(255,0x7e4f,0x7e6f);
 b.set([144,0,67,128,0],0x7675+44);
 b.set([0,0,hp,0,143,0],0x7675+1);b.set([0,0,244,1,244,1],0x7575+1);
 for(let i=0;i<4;i++)b[0x7575+44+i*64]=i;
 c.call(0x9de4);
 const full=hp===143;
 assert.deepEqual([b[0x78d7],b[0x78d8],b[0x78da],b[0x7e99],b[0x7e9b]],full?[255,255,68,0,128]:[195,0,255,128,128]);
 assert.equal(b[0x7676],full?0:128);
 assert.equal(b[0x7e4f]|b[0x7e50]<<8,full?65535:hp*4);
 assert.equal(b[0x7578]|b[0x7579]<<8,full?500:Math.max(0,500-hp*4));
 assert.equal(b[0xe0],hp===142?128:0);
 }
 for(const mask of [0,128]){
  const {frames,sounds}=magicSource(data,{spell:67,enemySpecial:12,mask,profile:0});
  assert.equal(frames.filter(f=>f.pc===0x8785&&f.ink===22).length,mask?8:0);
  assert.equal(sounds.length,mask?1:0);
 }
});

test('D666 exposes the parked rotor from the Nautilus and shares the lower three rows on foot',()=>{
 const header=vehicleHeader(data,true);
 const offsets=header.match(/vehicle_index\[\]=\{([^}]+)\}/)[1].split(',').map(Number);
 const bytes=header.match(/vehicle_parts\[\]=\{([^}]+)\}/)[1].split(',').map(Number);
 const pose=id=>{
  const p=offsets[id];
  return Array.from({length:bytes[p]},(_,i)=>{
   const q=p+1+4*i;
   return [bytes[q]<<24>>24,bytes[q+1]<<24>>24,bytes[q+2],bytes[q+3]];
  });
 };
 let maxLine=0,maxObjects=0;
 for(const phase of [0,1])for(const odd of [0,1])for(let ride=0;ride<=7;ride++){
  const c=stateCpu(data),m=c.m;
  m[0x42]=ride;m[0xf0]=phase*16+odd;m[0x6004]=1;m[0x6005]=m[0x6006]=7;
  c.call(0xd666);
  const original=[];
  for(let at=512;at<512+m[38];at+=4){
   const [y,t,a,x]=m.subarray(at,at+4);
   if(y<240)original.push([x-112,y-111,t-64,12|((a&192)>>1)|((a&32)<<2)]);
  }
  const body=pose(59+phase);
  assert.equal(body.length,16);
  const parked=ride===7?[]:body.slice(ride<4?4:0).concat(odd?pose(61):[]);
  assert.deepEqual(parked,original);
  if(ride<4||ride===7)continue;
  // Sweep both propeller phases and every relative scanline. No
  // horizontal clipping, even when both craft and shadows coincide.
  for(let i=0;i<8;i++){
   const flying=pose((ride-1)*8+i).concat(odd?pose(56):[]);
   maxObjects=Math.max(maxObjects,parked.length+flying.length);
   for(let dy=-96;dy<=96;dy++){
    const line=new Uint8Array(144);
    for(const [parts,shift] of [[flying,0],[parked,dy]])for(const [,y] of parts){
     const start=64+shift+y;
     for(let row=Math.max(0,start);row<Math.min(144,start+8);row++)
      maxLine=Math.max(maxLine,++line[row]);
    }
   }
  }
 }
 assert.deepEqual([maxObjects,maxLine],[26,6]);
});

test('8876 adds all four shadow cells to the parked and flying Invincible',()=>{
 const shadow=vehiclePose(data,12,1,0);
 assert.equal(shadow.length,4);
 for(const d of [1,2,4,8])for(let phase=0;phase<2;phase++){
  const c=stateCpu(data),m=c.m;
  m[0x33]=d;m[0xf0]=phase*4+1;c.y=m[0x42]=7;c.call(0xd8d3);
  const all=vehiclePose(data,7,d,phase).concat(shadow);
  assert.equal(all.length*4,m[38]);
  all.forEach(([x,y,t,a],i)=>{
   const [py,tile,flags,px]=m.slice(512+i*4,516+i*4);
   assert.deepEqual([x,y,t,a],[px-112,py-111,tile-64,12|((flags&192)>>1)|((flags&32)<<2)]);
  });
 }
});

test('C292 terrain and 9319 switches gate the Invincible ladder and helm',()=>{
 const {id,stairs}=cabinRoute(data);
 assert.deepEqual([id,...stairs],[180,18,11,61]);
 const c=stateCpu(data),at=0x50010+data.readUInt16LE(0x58890+stairs[2]*2);
 c.banks=[60,61,62,63];c.m.set(data.subarray(at,at+64),0x7b00);
 for(const unlocked of [false,true]){
  c.m[0x6028]=unlocked?16:0;
  for(let a=0;a<256;a++){
   c.m[0x602b]=0x55;c.a=a;c.call(0xc295);c.call(0x9319);
   assert.equal(c.m[0x602b],0x55|((a&129)?128:0));
   assert.equal(c.m[0x6c],unlocked&&!(a&129)?91:0);
  }
  const flags=c.m.subarray(0x6020,0x6030);
  assert.equal(npcOriginal(data,3,141,flags).event,unlocked?163:162);
  assert.equal(npcOriginal(data,0,141,flags).event,163);
 }
});

test('87BE, A487 and 84C9 keep every Invincible target, draw and separate random stream',()=>{
 const art=cannonResources(data),party=Buffer.alloc(1024);
 assert.deepEqual([art.tiles.length,art.angle.length,art.shapes.length],[384,32,208]);
 for(const [id,seed]of [[268,255],[269,1],[270,2]]){
  const entry=encounterEntryOriginal(data,id,seed,party,7),ref=cannonReference(data,entry,party);
  assert.equal(ref.frames,96);assert.equal(ref.objects,960);
  const n=entry.counts.reduce((a,b)=>a+b,0);
  assert.deepEqual([...ref.after],[(entry.rng[1]+34)&255,(entry.rng[2]+n)&255,entry.rng[3]]);
  for(let i=0;i<16;i++){
   const v=ref.numbers.readUInt16LE(i*2);
   if(i<n)assert.ok(v>=250&&v<=312);
   else assert.equal(v,65535);
  }
 }
});

test('Fire room 9319 distinguishes warp, battle and later healing, and never shares the surface 149 state',()=>{
 const room=fireRoom(data),c=stateCpu(data),m=c.m;
 assert.deepEqual([room.map,room.formation,room.monster,room.fieldSong,room.background],[149,82,209,54,15]);
 assert.deepEqual(room.steps,[[6,5,47,188],[6,15,43,71]]);
 for(const [,,id,event] of room.steps){
  const at=0x50010+data.readUInt16LE(0x58890+2*id);
  m.set(data.subarray(at,at+64),0x7b00);
  for(const done of [false,true])for(const jobs of [false,true]){
   m[0x6023]=done?64:0;m[0x6021]=jobs?2:0;c.call(0x9319);
   assert.equal(m[0x6c],id===43&&done?0:event);
   const npc=npcOriginal(data,0,180,m.subarray(0x6020,0x6030));
   assert.deepEqual([npc.event,npc.dialogue[0]],[jobs?197:76,0x49]);
  }
 }
 c.banks=[58,59,62,63];m[0x78]=0;m[0x7010]=160;m[0x6094]=1;
 m[0x70]=0x19;c.call(0xacd1);
 assert.deepEqual([m[0x7010],m[0x6094]],[0,1]);
 m[0x71]=data[room.resumeOffset-1];c.call(0xb70f);
 assert.deepEqual([m[0x6a],m[0xab],m[0x44]],[82,32,64]);
 const pc=room.resumeOffset;
 for(let i=pc;i<pc+6;i+=2){
  m[0x71]=data[i+1];c.call(data[i]===0xf5?0xb6ef:0xb6ea);
 }
 assert.deepEqual([m[0x6094],m[0x6097],m[0x6093],data[pc+6]],[0,128,128,255]);
 m[0x71]=15;c.call(0xb750);
 assert.deepEqual([m[0x730],m[0xab],m[0x45]],[15,192,0]);
 segment(c,0xe2da,0xe2f5);
 assert.deepEqual([m[0x27]+7,m[0x28]+7],[37,23]);
});

test('B909 and BEA4 Salamander placement, entry and death shifts match both NES directions',()=>{
 const {formation,background:terrain}=fireRoom(data),counts=[1,0,0,0];
 const boss=tailAssets(data).bosses[1];
 for(const back of [false,true]){
  const p=statusVideoOracle(data,{formation,counts,terrain,back,bossVideo:true,partyStatus:[0,0,0,0]});
  const {dx,dy,bottom}=storyPlacement(formation,counts,back);
  assert.deepEqual([dx,dy,bottom],[back?-2:2,4,4]);
  assert.ok(p.initialPpu.subarray(0x700,0x1000).every(v=>!v));
  p.enemyXOffset=dx;p.enemyYOffsets=[dy,bottom];p.initialPpu=p.extra.at(-1).ppu;p.frames=[];
  const bg=residentEnemy(p),rise=risingBoss(data,p,bg);
  assert.ok(!bg.objects.length&&bg.patterns.length<=128*16);
  assert.deepEqual([boss.chunks,rise.raw.length,rise.index.length,rise.hashes.length],[20,1280,21,160]);
  // A falling plane keeps the pixels belonging to future chunks.
  // Offsets are bytes from the start of the bank-local sparse table.
  const {fall,fallHashes}=rise;
  assert.equal(fallHashes.length,160);
  assert.deepEqual([fall.readUInt16LE(0),fall.readUInt16LE(40),fall.length],[42,654,654]);
  for(let chunk=0;chunk<20;chunk++){
   const start=fall.readUInt16LE(2*chunk),end=fall.readUInt16LE(2*chunk+2);
   const bytes=rise.index[chunk]===rise.index[chunk+1]?0:rise.code[rise.index[chunk]+1]*16;
   assert.ok(start<=end&&!(end&1));
   assert.ok(rise.index[chunk+1]-rise.index[chunk]+end-start<=640,'Shared entry and death work area');
   for(let j=start;j<end;j+=2)assert.ok(fall[j]<bytes&&fall[j+1]>0);
  }
  let blank=0;
  for(let k=0;k<352;k++){
   blank=(blank*33*33+8)>>>0;
   for(let j=0;j<16;j++)blank=(blank*33)>>>0;
  }
  assert.ok(fallHashes.slice(-8).every(h=>h===blank));
  assert.notEqual(fallHashes[0],blank);
  // risingBoss compares projected dots with B469. Independently start
  // from the unshifted ROM blocks, as ff3_entry_tail_bytes does.
  const waits=p.extra.filter(q=>q.tail?.[67]===1);
  assert.equal(waits.length,160);
  for(const [step,q] of waits.entries()){
   const chunk=step>>3,shift=7-(step&7),start=chunk*64;
   assert.equal(q.tail.readUInt16LE(69),step);
   const bytes=rise.raw.subarray(start,start+64).map((v,i)=>{
    const b=i&1?v<<shift&255:v>>shift;
    return back!==!!(boss.flags&16)?parseInt(b.toString(2).padStart(8,'0').split('').reverse().join(''),2):b;
   });
   assert.deepEqual(bytes,q.ppu.subarray(0x700+start,0x740+start));
   const at=rise.index[chunk],size=rise.index[chunk+1]-at;
   if(size){
    const [slot,n,rows]=rise.code.subarray(at,at+3);
    assert.ok(slot>=160&&slot+n<=256&&n<=16&&size<=640);
    assert.equal(size,3+16*n+3*rows);
   }
  }
  // The blank last block still owns eight waits after the final handoff.
  assert.equal(new Set(rise.hashes.slice(-8)).size,1);
  assert.equal(rise.index.at(-1),rise.code.length);
 }
});

test('EF 0D computes every star and leader pose in all four directions including dense exit frames',()=>{
 const player=data.subarray(0x7dc2a,0x7dc2a+80),actor=gbcPoses(player.subarray(16),2);
 const star=gbcPoses(data.subarray(0x7742a,0x7752a)); // 3B/B41A
 for(const direction of [1,2,4,8]){
  const {oam,tiles,index,tail,sine}=fireWarpAssets(data,direction);
  assert.deepEqual([oam.length,tiles.length,index.length],[112,112*16,9]);
  let peak=0,total=0;
  for(const [frame,expected] of oam.entries()){
   const page=Buffer.alloc(160),radius=234-frame*2;
   let n=0;
   function quad(x,y,base,pose,offset){
    for(let i=0;i<4;i++){
     const px=x+(i&1)*8,py=y+(i>>1)*8;
     if(px<=-8||px>=160||py<=-8||py>=144)continue;
     page.set([py+16,px+8,base+pose[offset+i*2],pose[offset+i*2+1]],n++*4);
    }
   }
   quad(72,61,192,actor,player[direction]);
   for(let i=0;i<(frame<103?8:2);i++){
    const angle=frame*4+i*128,a=angle&255;
    let dx=sine[a]*radius>>8,dy=sine[255-a]*radius>>8;
    if(angle&256)[dx,dy]=[dy,-dx];
    if(angle&512){dx=-dx;dy=-dy;}
    quad(72+dx,65+dy,0,star,16+(((frame+1)>>1)&8));
   }
   if(frame>=103){
    const pos=index[frame-103],count=tail[pos];
    assert.equal(pos+1+count*4,index[frame-102]??tail.length);
    page.set(tail.slice(pos+1,pos+1+count*4),4*n);n+=count;
   }
   assert.deepEqual(page,expected,'A230 direction '+direction+' frame '+frame);
   const lines=new Uint8Array(144);
   for(let j=0;j<n;j++)for(let y=page[4*j]-16;y<page[4*j]-8;y++)if(y>=0&&y<144)lines[y]++;
   peak=Math.max(peak,...lines);total=Math.max(total,n);
  }
  assert.deepEqual([total,peak],[36,10]);
 }
});

test('Earth trigger and crystal use separate event and visibility switches',()=>{
 const room=earthRoom(data),c=stateCpu(data);
 assert.deepEqual([room.x,room.y,room.trigger,room.event,room.formation,room.background],[10,16,62,92,364,15]);
 const at=0x50010+data.readUInt16LE(0x58890+2*room.trigger);
 c.m.set(data.subarray(at,at+64),0x7b00);c.banks=[60,61,62,63];
 for(const done of [false,true]){
  c.m[0x6027]=done?4:0;c.call(0x9319);
  assert.equal(c.m[0x6c],done?0:92);
  for(const jobs of [false,true]){
   c.m[0x6021]=jobs?8:0;
   const npc=npcOriginal(data,3,138,c.m.subarray(0x6020,0x6030));
   assert.equal(npc.event,jobs?197:93);
  }
 }
 const pc=room.resumeOffset-0x50010;
 c.banks=[58,59,62,63];c.m[0x71]=data[room.resumeOffset-1];c.call(0xb70f);
 assert.deepEqual([c.m[0x6a],c.m[0xab],c.m[0x44]],[108,32,64]);
 assert.equal(data[pc+0x50010],248);
});

test('A09B and A0B1 apply poison before lava only at step completion',()=>{
 for(const hp of [0,1,2,255,256,9999])for(const moving of [0,1]){
  const c=stateCpu(data);c.banks=[58,59,62,63];c.m[0x34]=moving;
  const base=[0,64,128,192].map(n=>0x6100+n);
  for(const [i,a]of base.entries()){c.m[a+2]=[0,2,66,130][i];c.m[a+12]=hp;c.m[a+13]=hp>>8;}
  c.call(0xa0b1);assert.equal(c.m[0x7f49],moving?0:150);
  c.call(0xa09b);assert.equal(c.m[0x7f49],moving?0:192);
  for(const [i,a]of base.entries()){
   assert.equal(c.m[a+12]+256*c.m[a+13],moving||hp<2?hp:Math.max(1,hp-(i===1?2:1)));
  }
  c.m[0x71]=0xe8;c.call(0xb7b0);c.call(0xb881);c.call(0xb862);
  assert.deepEqual(base.map(a=>c.m[a+2]),[0,0,64,128]);
 }
});

test('Cave and maze color seams leave BG 4..7 available for casting without dropping pixels',()=>{
 for(const formation of [37,329])for(const back of [false,true]){
  for(const size of [1,2])for(const other of formation===37?[1,2]:[0]){
   const counts=[size,other,0,0],terrain=formation===37?9:84;
   const p=statusVideoOracle(data,{formation,counts,back,terrain,partyStatus:[0,0,0,0]});
   const {dx,dy,bottom=dy}=storyPlacement(formation,counts,back);
   p.enemyXOffset=dx;p.enemyYOffsets=[dy,bottom];
   const {maps,patterns,objects,palette,words}=residentEnemy(p);
   assert.equal(palette.length,32);
   assert.ok(objects.length<=8&&maps.subarray(616).every(a=>!(a&4)));
   const actual=new Uint16Array(words.length);
   function paint(x,y,t,attr,sprite){
    for(let j=0;j<8;j++)for(let i=0;i<8;i++){
     const k=t*16+j*2,bit=7-i;
     const v=(patterns[k]>>bit&1)|((patterns[k+1]>>bit&1)<<1);
     if(!sprite||v)actual[(y+j)*448+x+i]=palette.readUInt16LE((attr&3)*8+v*2);
    }
   }
   for(let k=0;k<616;k++)paint(k%56*8,(k/56|0)*8,maps[k],maps[k+616],false);
   for(const o of [...objects].reverse())paint(o.x,o.y-16,o.tile,o.attr,true);
   assert.ok(actual.every((v,i)=>v===words[i]),'Formation '+formation+' back='+back+' sizes='+counts);
  }
 }
});
