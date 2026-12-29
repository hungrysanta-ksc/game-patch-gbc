import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,sourceInitialState,segment} from '../tools/state-source.mjs';
import {sourceJobChange} from '../tools/field-jobs-source.mjs';
import {earthRoom,worldDoors} from '../tools/story-field-source.mjs';
import {elderRoom,lowerEureka,pairedCatalog} from '../tools/encounter-catalog.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {offset} from '../tools/render-budget-source.mjs';
import {originalFormation} from '../tools/battle-placement-source.mjs';
import {deathOwnership} from '../tools/battle-death-resources.mjs';
import {hitFlashAssets} from '../tools/battle-hit-assets.mjs';
import {slashPlan,summonProgram} from '../tools/summon-program.mjs';
import {residentEnemy,storyPlacement} from '../tools/battle-resident-bg.mjs';
import {risingBoss} from '../tools/battle-boss-cells.mjs';
import {statusVideoOracle} from '../tools/battle-status-video.mjs';

const {data}=await input(),initial=sourceInitialState(data,0);
initial[8]=3;initial[33]|=7;
const state=m=>Buffer.from(m.subarray(0x6000,0x6400));
const pc=m=>m[0x72]+256*m[0x73];
const actors=m=>Array.from({length:12},(_,i)=>m[0x7000+i*16]);
const count=s=>sourceJobChange(data,s,0).count;
function room(id,s){
 const c=stateCpu(data),m=c.m;
 m.set(s,0x6000);m[0x78]=3;m[0x48]=id;
 m.set(data.subarray(0x5010+16*id,0x5020+16*id),0x780);
 c.banks=[58,59,62,63];c.call(0xb2fd);
 return c;
}
function floor(s){
 const c=room(219,s),m=c.m;
 const at=0x50010+data.readUInt16LE(0x58890+2*62);
 m.set(data.subarray(at,at+64),0x7b00);
 c.banks=[60,61,62,63];c.call(0x9319);
 if(m[0x6c])c.call(0xc72c);
 return c;
}
function talk(s,id){
 const c=room(id===138?219:240,s);
 assert.ok(actors(c.m).includes(id));
 c.a=id;c.x=0x84;c.call(0xea04);
 c.banks=[60,61,62,63];c.call(0x92f3);c.call(0xc72c);
 return c;
}
// Follow D219 through the actual script. D1 and E2 enter the PPU
// wait loop. Stop after D261 advances those commands, leaving their
// frame and audio checks to the emulator. The active character and
// permanent switches belong to separate NES updates.
function step(c){
 const m=c.m;
 m[0x76]=m[0xab]=0;
 const next=m[0x17]?m[0x70]:data[0x50010+pc(m)];
 if(next===0xd1||next===0xe2)segment(c,0xd219,0xd26d);
 else c.call(0xd219);
 c.banks=[58,59,62,63];
 for(let i=0;i<192;i+=16)if(m[0x7000+i]){c.x=i;segment(c,0xb17c,0xb1ee);}
 m[0xf0]++;c.banks=[60,61,62,63];
}
function finish(c,inspect){
 for(let i=0;c.m[0x6c];i++){
  assert.ok(i<400);
  step(c);inspect(c.m,i);
 }
 return state(c.m);
}
function earth(){
 const texts=[],battles=[],c=floor(initial);
 assert.equal(pc(c.m),0xac39);
 const won=finish(c,m=>{
  if(m[0x76])texts.push(m[0x76]);
  if(m[0xab]===32)battles.push([256+m[0x6a],pc(m),m[0x6027]&4,m[0x60b3]&2]);
 });
 assert.deepEqual(battles,[[364,earthRoom(data).resumeOffset-0x50010,4,0]]);
 assert.equal(floor(won).m[0x6c],0);
 assert.equal(count(won),17);
 const jobs=finish(talk(won,138),m=>{
  if(m[0x76]){texts.push(m[0x76]);assert.equal(m[0x6021]&8,0);}
 });
 assert.deepEqual(texts,[66,67,79]);
 assert.equal(jobs[33],15);assert.equal(count(jobs),20);
 return jobs;
}

test('Titan consumes the floor switch before F7, crystal contact unlocks three jobs and later restores the party',()=>{
 const s=earth(),c=talk(s,138),m=c.m;
 assert.equal(pc(m),0xbe3a);
 step(c);assert.equal(m[0x76],7);
 const party=[0x6100,0x6140,0x6180,0x61c0];
 for(const [i,a]of party.entries()){
  m[a+2]=[22,255,66,0][i];
  m[a+12]=9;m[a+13]=0;m[a+14]=99;m[a+15]=0;
  for(let j=48;j<64;j+=2){m[a+j]=0;m[a+j+1]=j;}
 }
 // E8 E8 / D4 / D5 after the three E2 flashes.
 c.banks=[58,59,62,63];m[0x71]=0xe8;
 c.call(0xb7b0);c.call(0xb881);c.call(0xb862);
 assert.deepEqual(party.map(a=>[m[a+2],m[a+12]]),[[0,99],[232,9],[64,9],[0,99]]);
 for(const a of party)for(let j=48;j<64;j+=2)assert.equal(m[a+j],m[a+j+1]);
 assert.equal(m[0x6021],15);
});

test('Eureka reserves the staff space before the fight and publishes the final titles only after the fanfare',()=>{
 const s=earth(),site=elderRoom(data),c=talk(s,site.npc),log=[];
 assert.deepEqual([site.npc,site.map,pc(c.m),...actors(c.m).slice(0,2)],[157,240,0xb1e1,157,158]);
 const after=finish(c,(m,i)=>{
  if(m[0xab]===32)assert.deepEqual([256+m[0x6a],pc(m)],[site.formation,site.resumeOffset-0x50010]);
  if([0,1,2,70,71,72,268,269,270].includes(i))
   log.push([m[0x76],m[0xab],m[0x7000],m[0x60b3]&32,m[0x6021],m[0x60c0]]);
 });
 assert.deepEqual(log,[
  [0,0,157,32,15,165],[99,0,157,32,15,165],[0,32,157,32,15,165],
  [0,0,0,32,15,165],[0,0,0,0,15,165],[100,0,0,0,15,165],
  [0,0,0,0,31,165],[0,0,0,0,31,0],[0,0,0,0,31,20]
 ]);
 assert.equal(pc(c.m),0xb1fd);
 assert.equal(count(after),22);assert.equal(after[224],1);
 assert.deepEqual(actors(room(240,after).m).slice(0,2),[0,158]);
 // F38A stops at a missing Earth bit even if switch 12 is already set.
 after[33]&=~8;assert.equal(count(after),17);
});

test('B6F4 rejects a full inventory before either the challenge or the unlock',()=>{
 for(const stacked of [false,true]){
  const s=Buffer.from(initial);s[33]=15;
  if(stacked){s[192]=165;s[224]=99;}else s.fill(1,192,256);
  const c=talk(s,157),m=c.m;
  step(c);
  assert.deepEqual([m[0x6c],m[0x76],m[0xab],...actors(m).slice(0,2)],[0,144,0,157,158]);
  assert.deepEqual(state(m),s);
 }
});

test('E3B4 can reach the lower Eureka stairs from the eastern landing and walk up to the staff',()=>{
 const {groups:g}=makeMapAssets(data,{verify:false}),doors=worldDoors(data,true);
 // 235 and 236 share a layout. Only 236 connects to the descent.
 for(const [map,x,y,next] of [[235,7,31,237],[236,7,31,237],[237,3,30,238],
  [238,15,25,239],[239,12,15,240],[240,9,6,0]]){
  const c=room(map,initial),m=c.m,p=g.properties[256+map],col=g.collision[p[0]>>5];
  const tiles=g.layout[g.selection[256+map][0]];
  c.banks=[58,59,62,63];m.set(p,0x780);m.set(tiles,0x7400);c.call(0x918a);
  const seen=new Set([(p[1]&31)*32+(p[0]&31)]);
  let adjacent=false;
  for(const key of seen){
   const cell=key&1023;
   for(const j of [cell-32,cell+32,cell-1,cell+1]){
    if(j<0||j>=1024||Math.abs(j%32-cell%32)>1)continue;
    if(j===32*y+x){adjacent=true;continue;}
    const flags=col[2*tiles[j]];if(flags&128)continue;
    m[0xa5]=key>>10;c.a=m[0x44]=flags;c.call(0xe3b4);
    if(!(c.p&1))seen.add(j+(m[0xa5]<<10));
   }
  }
  assert.equal(adjacent,map!==235,'E3B4 '+map);
  if(!next){
   assert.deepEqual([m[0x7000],m[0x7004],m[0x7005]],[157,x,y]);
   continue;
  }
  if(!adjacent)continue;
  m[0x84]=x;m[0x85]=y;m[0x33]=8;c.call(0xe39e);
  assert.equal(m[0xab],128);
  segment(c,0xe2af,0xe2b9);assert.equal(m[0x48],next);
  assert.ok(doors.some(d=>d.join()===[3,map,x,y,next].join()));
 }
});

test('8538, E8AA and BDB9 keep terrain 85 and groups 162 to 165 on every lower floor',()=>{
 const rooms=pairedCatalog(data),rng=offset(63,0xfe00),pick=offset(61,0xbd78);
 const first=data.subarray(rng,rng+256).findIndex(n=>n<10),found=new Set();
 assert.deepEqual(lowerEureka,[237,238,239,240]);
 for(const [i,map] of lowerEureka.entries()){
  const c=stateCpu(data),m=c.m,bg=stateCpu(data);
  bg.banks=[58,57,62,63];c.banks[0]=46;
  bg.m[0x78]=m[0x78]=3;bg.m[0x48]=m[0x48]=map;
  bg.call(0x8538);segment(bg,0xe8aa,0xe8bb);segment(c,0xbdc9,0xbdd2);
  const {group,background}=rooms.maps.find(r=>r.world===3&&r.map===map);
  assert.deepEqual([group,background],[162+i,85]);
  assert.deepEqual([c.a,bg.m[0x6b],bg.m[0xf8]],[group,background,10]);
  const {slots}=rooms.groups.find(r=>r.page===256&&r.id===group);
  m[0xf8]=bg.m[0xf8];
  for(let n=0;n<256;n++){
   m[0xab]=m[0xf6]=m[0x6c]=0;m[0xf5]=first-1;m[0xf7]=n;c.call(0xbdb9);
   const j=n+1&255,formation=slots[data[pick+(data[rng+j]&63)]];
   assert.deepEqual([m[0xab],m[0xf7],256+m[0x6a]],[32,j,formation]);
   found.add(formation);
  }
 }
 assert.deepEqual([...found].sort(),[332,333,334,335,336,337]);
});

test('Lower Eureka and the staff guardian retain A738 flash, Odin and every B909/BEA4 shift',()=>{
 const {formation,background:terrain}=elderRoom(data),counts=[1,0,0,0];
 const body=summonProgram(data,16,'paired').body;
 let views=0,targets=0;
 function checkView(p,base,types){
  const hit=hitFlashAssets(data,p,base);
  assert.ok(base.objects.length<=8&&base.patterns.length<=3584);
  for(let i=0;i<base.words.length;i++)if(base.words[i]){
   const x=i%448;assert.ok(p.back?x>=28&&x<160:x<132);
  }
  for(let i=0;i<8;i++)if(types[i]!==255){
   assert.equal(slashPlan(hit.objects.subarray(i*64,i*64+64),body).length,10);
   targets++;
  }
  views++;
 }
 assert.deepEqual([formation,terrain],[368,85]);
 for(const id of [336,337]){
  const {ranges}=originalFormation(data,id);
  const choices=ranges.reduce((rows,{min,max})=>rows.flatMap(r=>
   Array.from({length:max-min+1},(_,i)=>r.concat(min+i))),[[]]);
  for(const n of choices)for(const back of [false,true]){
   const {p,owner,types,base}=deathOwnership(data,{formation:id,counts:n,back,terrain});
   for(let i=0;i<8;i++)if(types[i]!==255)assert.ok(owner.includes(128>>i));
   checkView(p,base,types);
  }
 }
 for(const back of [false,true]){
  const p=statusVideoOracle(data,{formation,counts,back,terrain,bossVideo:true,partyStatus:[0,0,0,0]});
  const {dx,dy,bottom=dy}=storyPlacement(formation,counts,back);
  assert.equal(p.tailSeed[66]&31,3);
  p.enemyXOffset=dx;p.enemyYOffsets=[dy,bottom];p.initialPpu=p.extra.at(-1).ppu;p.frames=[];
  const bg=residentEnemy(p),r=risingBoss(data,p,bg);
  checkView(p,bg,p.tailSeed.subarray(51,59));
  assert.deepEqual([bg.patterns.length,bg.objects.length],[1024,0]);
  assert.deepEqual([r.raw.length,r.index.length,r.hashes.length,r.fallHashes.length],[1152,19,144,144]);
  assert.notEqual(r.hashes[0],r.hashes.at(-1));
 }
 assert.deepEqual([views,targets],[8,10]);
});
