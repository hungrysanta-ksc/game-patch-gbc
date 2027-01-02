import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,sourceInitialState,segment,sourceSeal,sourceValid} from '../tools/state-source.mjs';
import {prepareGarudaTest} from '../tools/boss-preparation.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {placement} from '../tools/object-assets.mjs';
import {worldDoors} from '../tools/story-field-source.mjs';
import {magicSource} from '../tools/battle-magic-source.mjs';
import {risingBoss} from '../tools/battle-boss-cells.mjs';
import {statusVideoOracle} from '../tools/battle-status-video.mjs';
import {residentEnemy,storyPlacement} from '../tools/battle-resident-bg.mjs';
import {saroniaBattles} from '../tools/encounter-catalog.mjs';
import {eventBattleRecords,formationRecords} from '../tools/battle-resource-contracts.mjs';
import {eventTextHeader} from '../tools/battle-victory-source.mjs';
import {sleepPalette} from '../tools/ur-town.mjs';
import {saroniaHeader} from '../tools/saronia-source.mjs';

const {data,local}=await input();
const {groups}=makeMapAssets(data,{verify:false});
const commands=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
const run=(state,ops)=>scriptState(data,{fieldWorld:3},state,ops);
const initial=sourceInitialState(data),joined=run(initial,commands(83));
const castle=commands(158),garuda=eventBattleRecords(data).calls.find(c=>c.event===158);
function guard(state,id){
 const c=stateCpu(data),p=0x50010+data.readUInt16LE(0x58410+2*id);
 c.m.set(state,0x6000);c.m.set(data.subarray(p,p+64),0x7b00);
 c.call(0x9319);
 return c.m[0x6c];
}
test('9319 gates the middle guard on the tavern switch rather than the guest sprite',()=>{
 const actors=placement(data,groups.properties[278][4]).data;
 assert.deepEqual([actors[0],actors[4],actors[5],actors[6],actors[8]],[99,100,15,28,99]);
 const guestOnly=Buffer.from(initial);guestOnly[11]=6;
 assert.equal(guard(guestOnly,100),1);
 assert.equal(guard(joined,100),158);
 assert.equal(guard(joined,99),1);
 assert.equal(joined[38]&16,16);
 // D247 skips A067 on the FE frame, so E377 still sees the previous
 // direction in $20. Include that extra tile in both of the walks.
 for(const [op,pad,count] of [[195,8,15],[192,1,4]]){
  const c=stateCpu(data),m=c.m;
  const pc=castle.find(t=>t.op===op&&data[t.offset+1]===254).offset-0x50010;
  m[0x72]=pc&255;m[0x73]=pc>>8;m[0x6c]=158;
  for(let i=0;i<count;i++){c.call(0xd219);assert.equal(m[0x20],pad);}
  c.call(0xd219);assert.notEqual(m[0x20],pad);
 }
 assert.ok(worldDoors(data,true).some(([w,m,x,y,target])=>w===3&&m===22&&x===15&&y===14&&target===23));
});
test('F7 resumes at actor 2 hide, using room 23 terrain and the surface formation',()=>{
 const {index,offset,resumeOffset,candidates,operand}=garuda;
 assert.deepEqual([index,operand,candidates[1],castle[index].offset],[104,105,361,offset]);
 assert.deepEqual([resumeOffset,castle[index+1].op],[offset+2,0x29]);
 assert.deepEqual([278,279].map(id=>data[0x73c10+id]),[0,13]);
 const site=saroniaBattles(data).find(c=>c.event===158);
 assert.deepEqual([site.index,site.map,site.npc,site.background,site.formation,site.monster,site.resumeOffset],
  [index,22,100,13,candidates[1],213,resumeOffset]);
 const {monsters,countRanges}=formationRecords(data)[candidates[1]];
 assert.deepEqual(monsters,[213,255,255,255]);
 assert.deepEqual(countRanges,[17,0,0,0]);
 assert.deepEqual(castle.filter(c=>c.op===248).map(c=>c.operand),[127,61,127,19,127,24,5]);
});
test('B6A6, A5AA and B999 dismiss Alus, open the gate and retire the guard only on the victory tail',()=>{
 const before=Buffer.from(joined);before[11]=6;before[172]&=~32;
 assert.deepEqual(run(before,castle.slice(0,garuda.index)),before);
 const tail=castle.slice(garuda.index+1),leave=tail.findIndex(c=>c.op===0xee);
 assert.deepEqual(tail.slice(leave,leave+2).map(c=>[c.op,c.operand]),[[238,0],[239,14]]);
 const c=stateCpu(data),m=c.m;c.banks=[58,59,62,63];m[0x78]=3;
 m.set(before,0x6000);m[0x71]=tail[leave].operand;c.call(0xb6a6);
 segment(c,0xa5aa,0xa5b6);
 assert.deepEqual([c.x,c.y],[74,3]);
 assert.ok(!groups.layout[groups.selection[279][0]].includes(c.x));
 const done=run(Buffer.from(m.subarray(0x6000,0x6400)),tail);
 const expected=Buffer.from(before);expected[11]=0;expected[46]|=32;expected[37]|=8;
 expected[172]=(expected[172]&~16)|32;expected[165]&=~4;expected[168]&=~64;
 assert.deepEqual(done,expected);
 assert.equal(guard(done,99),2);
});
test('E8CE resolves the conditional song without replacing the active script',()=>{
 for(const [id,event] of [[76,83],[22,158],[23,158]]){
  const song=groups.properties[256+id][10];
  assert.equal(song,133);
  for(const [flag,track] of [[0,46],[8,5]]){
   const c=stateCpu(data),m=c.m;
   m[0x4d]=song;m[0x6025]=flag;m[0x6c]=event;
   segment(c,0xe8ce,0xe8fd);
   assert.deepEqual([m[0x6c],m[0x70],m[0x71]],[event,248,track]);
  }
 }
});
test('D2/D3 share the bedroom palette and each dialogue has a unique Korean binding',async()=>{
 const {cuts,bytes}=sleepPalette(data,279),palette=saroniaHeader(data);
 assert.deepEqual(cuts,[10,20]);
 assert.deepEqual(castle.filter(t=>t.op===210||t.op===211).map(t=>t.op),[210,211,210,211]);
 assert.ok(palette.includes('CASTLE_STEPS 10u'));
 assert.deepEqual(palette.match(/\{(.*)\}/)[1].split(',').map(Number),Array.from(bytes));
 const header=await eventTextHeader(local.text,true,data,true);
 const ids=castle.filter(t=>t.op===241).map(t=>t.operand);
 assert.deepEqual(ids,[150,151,152,153,154,155,156,157]);
 for(const id of [865,866,867,890,891,892,893,896,...ids])
  assert.equal(header.match(new RegExp('{'+id+',[0-9]+,[1-9][0-9]*}','g'))?.length,1,'Text '+id);
});

test('Garuda projects all twenty B909 and BEA4 chunks without residual sprites',()=>{
 const {formation,background:terrain}=saroniaBattles(data).find(e=>e.event===158);
 const counts=[1,0,0,0];
 for(const back of [false,true]){
  const p=statusVideoOracle(data,{formation,counts,terrain,back,bossVideo:true,partyStatus:[0,0,0,0]});
  assert.equal(p.tailSeed[66]&31,2);
  assert.ok(p.initialPpu.subarray(0x700,0x1000).every(v=>!v));
  const {dx,dy,bottom}=storyPlacement(formation,counts,back);
  p.enemyXOffset=dx;p.enemyYOffsets=[dy,bottom];p.initialPpu=p.extra.at(-1).ppu;p.frames=[];
  const bg=residentEnemy(p),stream=risingBoss(data,p,bg);
  assert.equal(bg.objects.length,0);
  assert.ok(bg.patterns.length<=2048);
  assert.deepEqual([stream.raw.length,stream.index.length,stream.hashes.length,stream.fallHashes.length],[1280,21,160,160]);
  assert.equal(stream.fall.readUInt16LE(40),stream.fall.length);
  assert.notEqual(stream.fallHashes[0],stream.fallHashes.at(-1));
 }
});

test('BB68 retains the two empty waits when all four Dragoons are in the air',()=>{
 for(const [spell,cue]of [[57,193],[58,130],[59,195]]){
  const cast=mask=>magicSource(data,{profile:0,spell,enemySpecial:spell-41,mask});
  const miss=cast(0),hit=cast(240);
  assert.deepEqual([miss.sounds,miss.frames.length],[[255],2]);
  assert.deepEqual([hit.sounds,hit.frames.length],[[255,cue],66]);
 }
});

test('Saronia CP preparation re-seals only the test copy and rejects repeat grants',()=>{
 const position=[3,0,75,67],next=Buffer.from(initial);next[27]=31;
 const state=sourceSeal(data,next,position),battery=Buffer.alloc(32768,0xad);
 state.copy(battery);
 const original=Buffer.from(battery),prev={slot:1,state,battery,position};
 const grant=prepareGarudaTest(data,prev);
 assert.deepEqual(original,battery);
 assert.deepEqual(state,original.subarray(0,1024));
 assert.ok(sourceValid(data,grant.state,1));
 assert.equal(grant.state[27],100);
 assert.deepEqual(grant.battery.subarray(0,1024),grant.state);
 const changed=[];
 grant.battery.forEach((b,i)=>{if(b!==original[i])changed.push(i);});
 assert.deepEqual(changed,[26,27]);
 assert.throws(()=>prepareGarudaTest(data,grant),/CP source/);
 assert.throws(()=>prepareGarudaTest(data,{...prev,slot:2}),/CP source/);
 assert.throws(()=>prepareGarudaTest(data,{...prev,battery:grant.battery}),/CP source/);
});

test('Garuda retries advance by three with bounded supplies and no changes to stored gear or quests',()=>{
 const position=[3,0,75,67],next=Buffer.from(initial);
 for(let i=0;i<4;i++)next[257+i*64]=22;
 next[27]=31;next[209]=167;next[241]=2;
 const state=sourceSeal(data,next,position),battery=Buffer.alloc(32768);
 state.copy(battery);
 const prev={slot:1,state,battery,position};
 assert.throws(()=>prepareGarudaTest(data,prev,25),/three-level/);
 for(const level of [26,29]){
  const copy=prepareGarudaTest(data,prev,level);
  assert.ok(sourceValid(data,copy.state));
  assert.equal(copy.state[241],32);
  assert.equal(copy.state.readUIntLE(28,3),state.readUIntLE(28,3)+10000);
  assert.deepEqual(copy.state.subarray(32,224),state.subarray(32,224));
  assert.deepEqual(copy.state.subarray(512),state.subarray(512));
  assert.ok(copy.preparation.members.every(m=>m.from===23&&m.to===level));
  assert.deepEqual(copy.battery.subarray(1024),battery.subarray(1024));
 }
 assert.equal(state[241],2);
 assert.equal(state[27],31);
});
