import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {originalTreasure,treasureCatalog} from '../tools/treasure-source.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';
import {ariaSelection,ariaEventState} from '../tools/aria-audit.mjs';
import {stateCpu,segment} from '../tools/state-source.mjs';
import {worldDoors,restoredPatterns,waterReveal} from '../tools/story-field-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {packEventText} from '../tools/battle-victory-source.mjs';
import {sourceColumn,sourceRow} from '../tools/battle-resident-bg.mjs';
import {urAssets} from '../tools/ur-town.mjs';
import {deathOwnership,deathCells} from '../tools/battle-death-resources.mjs';
import {krakenRoom,sewerRescue} from '../tools/encounter-catalog.mjs';
import {attributePatches} from '../tools/profile-pool.mjs';

import {commandCase,sourceCommand} from '../tools/battle-command-source.mjs';
import {fightSeed} from '../tools/battle-fight-source.mjs';
import {animationReference,animationSeed} from '../tools/battle-animation-source.mjs';

const {data}=await input();
test('A229 last hit wakes the target before the 8411 party refresh comparison',()=>{
 // A hit may tick down the duration without changing the rendered pose.
 for(const [before,after,owners] of [[0x90,0x88,[255]],[0x88,0,[7,255]],[0x48,0,[7,255]]]){
  const fight=fightSeed({actor:130,target:0});
  fight[66]=before;
  const row=commandCase(fight),old=row.s[2],result=sourceCommand(data,row);
  assert.equal(result.ok,1);
  assert.equal(result.s[2],after);
  const frame=animationSeed(22,{flags:128,dead:[0,128,128,128,128,128,128,128],
   previous:[(old&224)>>2],status:[(after&224)>>2]});
  assert.deepEqual(animationReference(data,frame).map(t=>t[102]),owners);
 }
});
const commands=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
test('E968 uses only the displayed Thief and E6A8 checks the one-step latch',()=>{
 const {groups:g}=makeMapAssets(data,{verify:false});
 const doors=worldDoors(data,true).filter(([world,id])=>world===3&&id>=91&&id<=99);
 assert.deepEqual(doors.filter(r=>r[1]===91).map(r=>r.slice(2)),
  [[12,3,96],[4,14,92],[20,14,93],[4,23,94],[20,23,95]]);
 assert.deepEqual(doors.filter(r=>[93,99,97].includes(r[1])).map(r=>r.slice(1)),
  [[93,24,3,99],[97,1,3,98],[99,27,3,97]]);
 for(const [,,x,y,to] of doors.filter(r=>r[1]===91&&r[4]!==96)){
  for(const lead of [0,64,128,192]){
   const c=stateCpu(data),m=c.m;
   c.banks=[58,59,62,63];m[0x78]=3;
   m.set(g.properties[347],0x780);m.set(g.layout[g.selection[347][0]],0x7400);
   c.call(0x918a);
   m[0x84]=x;m[0x85]=y;m[0x33]=8;
   m[0x600e]=lead;m[0x61c0]=8;m[0x6021]=7;
   c.call(0xea3d);
   const unlocked=lead===192;
   assert.equal(m[0x76],unlocked?122:3);
   assert.equal(m[0x6021],unlocked?71:7);
   c.call(0xe6a8);
   assert.equal(c.p&1,unlocked?0:1);
   assert.equal(m[0x7f49],unlocked?146:0);
   if(unlocked){
    assert.equal(m[0xd],126);
    assert.equal(m[0xab],128);
    segment(c,0xe38b,0xe393);assert.equal(m[0x6021],7);
    segment(c,0xe2af,0xe2b9);assert.equal(m[0x48],to);
   }
  }
 }
});
test('EB16 accepts item 98 for synthetic DF, then consumes one key through event 178',()=>{
 const keys=[];
 for(let i=0;i<24;i++){
  const p=0x50010+data.readUInt16LE(0x58840+2*i);
  if(data[p]===223)keys.push(i+152);
 }
 assert.deepEqual(keys,[152]);
 const c=stateCpu(data),p=0x50010+data.readUInt16LE(0x58840);
 c.m.set(data.subarray(p+1,p+64),0x7b00);c.call(0x9319);
 assert.equal(c.m[0x6c],178);
 assert.deepEqual(commands(178).map(t=>[t.op,t.operand??0]),[[231,152],[242,14],[241,103],[255,0]]);
 for(const count of [1,2]){
  const state=Buffer.alloc(1024);state[33]=7;state[194]=152;state[226]=count;
  const after=scriptState(data,{fieldWorld:3},state,commands(178));
  assert.deepEqual([after[33],after[194],after[226]],[71,count===1?0:152,count-1]);
 }
});
test('Goldor room 96 shares eleven items in one stack without using switch 221',()=>{
 const {groups:g}=makeMapAssets(data,{verify:false});
 const {offsets,cells,ids}=treasureCatalog(data);
 const lo=offsets[352],hi=offsets[353];
 assert.deepEqual(ids.slice(lo,hi),[211,212,213,214,215,216,217,218,219,220,222,223]);
 let state=Buffer.alloc(1024);state.fill(255,96,128);
 for(let i=hi-1;i>=lo;i--){
  const x=cells[i]&31,y=cells[i]>>5;
  const chest=originalTreasure(data,state,3,96,x,y,g);
  assert.deepEqual([x,y,chest.item,chest.text,chest.sound,chest.tile,chest.battle],
   [13+i-lo,22,i===hi-1?3:38,345,63,125,null]);
  state=chest.state;
  assert.equal(originalTreasure(data,state,3,96,x,y,g),null);
 }
 assert.deepEqual([state[192],state[224],state[193],state[225],state[123]],[3,1,38,11,32]);
});
test('EB16 matches the bedside object before 9319 reads conditions',()=>{
 const state=Buffer.alloc(1024),items=[];
 const select=(kind,id)=>ariaSelection(data,state,kind,id);
 for(let i=0;i<256;i++)if(select('offer',i)===150)items.push(i);
 assert.deepEqual(items,[166,167,168,169,175]);
 assert.equal(commands(150).some(t=>t.op===0xe7),false);
 assert.deepEqual(commands(150).filter(t=>[0xee,0xf5,0xf2].includes(t.op)).map(t=>t.operand),[5,115,2,51]);
 for(const joined of [0,1]){
  state[38]=joined<<3;
  assert.equal(select('npc',3),joined?151:198);
  assert.equal(select('npc',1),joined?2:1);
 }
 for(const [flags,id] of [[0,78],[128,77],[192,0]]){
  state[41]=flags;
  assert.equal(select('tile',48),id);
 }
 for(const [flags,id] of [[0,79],[32,0]]){
  state[33]=flags;
  assert.equal(select('tile',49),id);
 }
 assert.equal(commands(78).filter(t=>t.op===194).length,2);
 assert.ok(commands(151).some(t=>t.op===242&&t.operand===79));
 assert.ok(commands(77).some(t=>t.op===242&&t.operand===78));
});
test('Aria keeps the offered item, separates both springs and opens the seal only after the shard',()=>{
 const before=Buffer.alloc(1024);
 before.fill(255,160,192);
 before[193]=175;before[225]=1;
 before[258]=130;before[270]=99;before[305]=5;
 before[322]=64;before[332]=10;before[334]=75;before[369]=3;
 const use=(s,kind,id)=>ariaEventState(data,s,ariaSelection(data,s,kind,id));
 const joined=use(before,'offer',before[193]);
 assert.deepEqual([joined[11],joined[38],joined[160],joined[174]],[5,8,251,247]);
 assert.ok(joined.subarray(192).equals(before.subarray(192)));
 const revived=use(joined,'npc',192),rested=use(revived,'npc',193);
 const stats=s=>[s[258],s[268],s[304],s[322],s[332],s[368]];
 assert.deepEqual(stats(revived),[2,1,0,0,10,0]);
 assert.deepEqual(stats(rested),[2,99,5,0,75,3]);
 const rejected=use(rested,'tile',48);
 assert.deepEqual([rejected[41],rejected[47]],[0,64]); // F2 7E, not F2 4E.
 const shard=use(rested,'npc',3),opened=use(shard,'tile',48);
 assert.deepEqual([shard[160],shard[41],opened[41],opened[11]],[243,128,192,5]);
 assert.equal(ariaSelection(data,opened,'tile',48),0);
});
test('9319 applies independent Amur door, rescue and shoe conditions',()=>{
 const c=stateCpu(data);
 function select(table,id){
  const p=0x50010+data.readUInt16LE(table+2*id);
  c.m.set(data.subarray(p,p+64),0x7b00);
  c.call(0x9319);
  return c.m[0x6c];
 }
 for(let flags=0;flags<8;flags++){
  c.m[0x6028]=(flags&1?4:0)|(flags&2?128:0);
  c.m[0x6025]=flags&4?4:0;
  assert.equal(select(0x58410,23),flags&1?4:153);
  assert.equal(select(0x58890,52),flags&2?0:81);
  assert.equal(select(0x58890,53),flags&4?0:82);
  assert.equal(select(0x58890,15),flags&4?0:35);
 }
 const sequence=id=>commands(id).filter(t=>[0xf2,0xf7,0xfa,0xfb,0xd8].includes(t.op)).map(t=>[t.op,t.operand??0]);
 assert.deepEqual(sequence(81),[[247,145],[242,71]]);
 assert.deepEqual(sequence(82),[[242,42],[250,0]]);
 assert.deepEqual(sequence(35),[[251,31],[242,126],[242,126],[242,126],[216,0]]);
});
test('Amur uses the surface shop page and the sewer F7 continuation',()=>{
 const shops=urAssets(data,[258,259,261]).shops;
 assert.deepEqual(shops.map(({type,list})=>[type,list.length]),[[7,5],[8,8],[9,8]]);
 const {event,formation,map,npc,index,offset,resumeOffset}=sewerRescue(data);
 assert.deepEqual([event,formation,map,npc,index,resumeOffset-offset],[81,401,86,52,18,2]);
 assert.equal(data[resumeOffset],0x49);
});
test('Sewer death cells preserve all owners on both attack sides',()=>{
 for(const [formation,count] of [[286,4],[289,4],[401,8]])for(const back of [true,false]){
  const a=deathOwnership(data,{formation,counts:[count,0,0,0],back});
  const masks=deathCells(a).flatMap(c=>c.parts.map(p=>p.owner));
  assert.equal(masks.reduce((a,b)=>a|b,0),256-(256>>count));
 }
});
test('Water altar separates guest departure, F7, overworld replacement and job grant',()=>{
 const sequence=commands(79).filter(t=>[0xee,0xf7,0xd9,0xf2,0xde,0xf9,0xfb].includes(t.op));
 assert.deepEqual(sequence.map(t=>[t.op,t.operand??0]),[
  [238,0],[247,103],[217,0],[242,13],[222,0],[249,24],[251,29],[242,10]
 ]);
 const c=stateCpu(data);
 c.banks=[58,59,62,63];
 c.m[0x78]=c.m[0x6008]=2;c.m[0x6020]=18;c.m[0x6021]=3;c.m[0x6011]=4;
 c.call(0xb5ba);c.call(0xb5ef);
 assert.deepEqual([...c.m.slice(0x6000,0x6004)],[1,169,184,3]);
 assert.deepEqual([0x78,0x6008,0x6020,0x6021,0x6011].map(i=>c.m[i]),[3,2,50,3,132]);
});
test('F7 selects Kraken and both nametables use the same palette seams',()=>{
 const {formation,monster,background}=krakenRoom(data);
 assert.deepEqual([formation,monster,background],[359,211,15]);
 for(const back of [false,true]){
  const p={formation,back},x=i=>back?167-i:i-8;
  const columns=Array.from({length:42},(_,i)=>sourceColumn(p,x(42+i)));
  assert.equal(new Set(columns).size,42);
  assert.deepEqual(columns.map((v,i)=>sourceColumn(p,x(266+i))-v),Array(42).fill(back?-256:256));
  const rows=Array.from({length:42},(_,i)=>sourceRow(p,x(42),14+i));
  assert.equal(new Set(rows).size,42);
  assert.deepEqual([rows[0],rows[14],rows[30],rows[41]],[64,80,96,111]);
 }
});
test('939B reveals the whole restored graphics page in 512 strided writes',()=>{
 const {masks,tiles}=waterReveal(data),page=Buffer.alloc(4096,tiles);
 const src=Buffer.concat([data.subarray(0x14c10,0x15410),data.subarray(0x15c10,0x16410)]);
 let frame=0;
 for(const actual of restoredPatterns(data)){
  if(frame){
   const n=frame-1,row=n>>2&15,mask=masks[(n>>6)*8+(row&7)];
   for(let i=(n&3)*1024+row*2,j=0;j<32;j++,i+=32)for(let b=0;b<2;b++){
    const at=(i&~15)+(row&7)+8*b;
    page[i+b]=(src[at]&mask)|(tiles[(i+b)&63]&~mask);
   }
  }
  assert.ok(actual.equals(page),'VRAM update '+frame++);
 }
 assert.equal(frame,513);
});
test('918A and E2AF resolve the flooded room page separately',()=>{
 assert.deepEqual(worldDoors(data,true).filter(d=>d[0]===2).map(d=>d.slice(1)),[
  [63,10,11,64],[64,18,5,65],[65,18,5,2],[66,5,2,163],[67,7,18,69],[67,22,23,81],[69,3,23,70],[70,20,23,71],[71,12,18,218],[81,3,10,82],[82,7,18,69],[82,22,23,81]
 ]);
});
test('event dictionary handles raw josa operands, cache splits and bank rollover',()=>{
 const words=[...Array(31).fill(1),0x81ff,0x7f00,1786,0x8200,...Array.from({length:512},(_,i)=>0x8000+i),0];
 const rows=[[3,words],[1,words],[2,[...Array(12000).fill(1),0]],[4,[...Array(6000).fill(2),0]]];
 const {book,pages,index}=packEventText(rows);
 const blob=pages.flat();
 assert.equal(index[0][1],index[2][1]);
 assert.ok(pages.every(p=>p.length>0));
 for(const [id,offset,n] of index){
  const out=[];
  for(let i=offset;i<offset+n;){
   const h=blob[i++];
   if(h<240)out.push(book[h]);
   else if(h===255)out.push(blob[i++]|blob[i++]<<8);
   else{const v=(h&15)*256+blob[i++];out.push(v>=1024?v+0x7c00:v);}
  }
  assert.deepEqual(out,rows.find(r=>r[0]===id)[1]);
 }
 assert.throws(()=>packEventText([[1,[65536]]]),/Event word/);
 assert.throws(()=>packEventText([[3,words],[3,words]]),/Duplicate/);
});
test('A738 slot offsets retain holes and all changed palette bytes',()=>{
 const normal=Buffer.alloc(64,3),states=Buffer.alloc(512,3);
 states[0]=0;states[63]=255;states[511]=0;
 const patch=attributePatches(normal,states);
 for(let slot=0;slot<8;slot++){
  let p=patch[slot],n=patch[p++];const row=Buffer.from(normal);
  while(n--)row[patch[p++]]=patch[p++];
  assert.deepEqual(row,states.subarray(slot*64,slot*64+64));
 }
});
