import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,sourceInitialState} from '../tools/state-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';
import {goldorRoom,goldorFloors} from '../tools/encounter-catalog.mjs';
import {worldDoors} from '../tools/story-field-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {placement,sourceObjects} from '../tools/object-assets.mjs';
import {auditVault,auditManorMagic} from '../tools/goldor-audit.mjs';
import {originalTreasure} from '../tools/treasure-source.mjs';
import {eventTextHeader} from '../tools/battle-victory-source.mjs';

import {magicSource} from '../tools/battle-magic-source.mjs';
import {deathMachine} from '../tools/battle-death-resources.mjs';
import {statusVideoOracle} from '../tools/battle-status-video.mjs';
import {risingBoss} from '../tools/battle-boss-cells.mjs';
import {residentEnemy,storyPlacement} from '../tools/battle-resident-bg.mjs';
import {partyOamInput,runPartyOam,v6PartyOam} from '../tools/battle-party-oam-source.mjs';

const {data,local}=await input();
const {groups}=makeMapAssets(data,{verify:false});
const commands=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
const run=(state,ops)=>scriptState(data,{fieldWorld:3},state,ops);
function select(table,id,skip=0){
 const c=stateCpu(data),p=0x50010+data.readUInt16LE(table+2*id);
 c.m.set(data.subarray(p+skip,p+64),0x7b00);
 c.call(0x9319);
 return c.m[0x6c];
}
test('The surface mansion has a treasure hall and four distinct locked rooms',()=>{
 const doors=worldDoors(data,true).filter(([w,m])=>w===3&&goldorFloors.includes(m));
 assert.deepEqual(goldorFloors,[91,92,93,94,95,96,97,98,99]);
 assert.deepEqual(doors.filter(d=>d[1]===91).map(d=>d[4]),[96,92,93,94,95]);
 for(const [src,dst] of [[93,99],[99,97],[97,98]])assert.ok(doors.some(d=>d[1]===src&&d[4]===dst));
 // EB16 compares the door pseudo-object before 9319 processes the key.
 assert.equal(data[0x50010+data.readUInt16LE(0x58840)],223);
 assert.equal(select(0x58840,0,1),178);
 const bag=sourceInitialState(data);
 bag[192]=152;bag[224]=2;
 const open=run(bag,commands(178));
 bag[224]--;bag[33]|=64;
 assert.deepEqual(open,bag);
});
test('918A and EA3D preserve all twelve independent treasure bits and stack counts',()=>{
 const take=(state,x)=>originalTreasure(data,state,3,96,x,22,groups);
 let state=sourceInitialState(data);
 for(let x=24;x>=13;x--){
  const result=take(state,x);
  assert.deepEqual([result.text,result.item,result.battle],[345,x===24?3:38,null]);
  state=result.state;
 }
 for(let x=13;x<=24;x++)assert.equal(take(state,x),null);
 for(const [id,count]of [[3,1],[38,11]]){
  const slot=state.subarray(192,224).indexOf(id);
  assert.ok(slot>=0);
  assert.equal(state[224+slot],count);
 }
});
test('9319 selects Goldor and the key separately and F7 resumes at C7',()=>{
 const {map,npc,formation,index,offset,resumeOffset,monster,background}=goldorRoom(data);
 assert.deepEqual([map,npc,formation,index,monster,background],[98,37,360,1,212,19]);
 const actors=placement(data,groups.properties[256+map][4]).data;
 assert.deepEqual([0,1,2,4,5,6].map(i=>actors[i]),[37,5,7,38,5,4]);
 assert.equal(select(0x58410,37),155);
 assert.equal(select(0x58410,38),156);
 assert.equal(resumeOffset,offset+2);
 assert.deepEqual([...data.subarray(offset-2,resumeOffset+1)],[240,0,247,104,199]);
 const cues=id=>commands(id).filter(t=>t.op===248).map(t=>t.operand);
 assert.deepEqual(cues(155),[61,188,255]);
 assert.deepEqual(cues(156),[23,127,2]);
});
test('B9B1 exposes the key, B999 on pickup releases both C2D0 and C4D7',()=>{
 const start=sourceInitialState(data);
 start[32]|=48;
 const won=run(start,commands(155).slice(goldorRoom(data).index+1));
 const expected=Buffer.from(start);
 expected[164]=(expected[164]&~160)|64;
 expected[165]&=254;expected[40]|=2;
 assert.deepEqual(won,expected);
 const free=run(won,commands(156));
 expected[164]&=~64;expected[32]&=~32;
 assert.deepEqual(free,expected);
 // Stop at the two branch exits before entering flight graphics or a
 // whole movement cycle. Use the untouched NES bank and state each time.
 function branch(state,x,entry,blocked,allowed){
  const c=stateCpu(data);
  c.m.set(state,0x6000);c.m[0x78]=3;c.m[0x42]=3;c.m[0x82]=x;c.pc=entry;
  for(let i=0;i<32;i++){
   if(c.pc===blocked||c.pc===allowed)return c.pc===allowed;
   c.step();
  }
  assert.fail('Unexpected Enterprise dispatch');
 }
 for(const s of [start,won,free]){
  assert.equal(branch(s,169,0xc2b7,0xc2cf,0xc35c),s===free);
  assert.equal(branch(s,165,0xc4b8,0xc4e6,0xc4ef),s===free);
  assert.equal(branch(s,166,0xc4b8,0xc4e6,0xc4ef),true);
 }
});
test('B2FD and E494 swap the crystal for the key at the same position',()=>{
 function facing(state){
  const {part1,part2}=sourceObjects(data,{groups},3,98,state.subarray(128,192));
  const c=stateCpu(data);
  c.m.set(part1,0x7000);c.m.set(part2,0x7100);
  c.m[0x84]=5;c.m[0x85]=4;c.call(0xe494);
  return (c.p&1)?c.m[0x7000+c.x]:0;
 }
 const start=sourceInitialState(data),won=run(start,commands(155));
 assert.equal(facing(start),40);
 assert.equal(select(0x58410,40),1);
 assert.equal(facing(won),38);
 assert.equal(facing(run(won,commands(156))),0);
});
// Only pairs with two transparent NES patterns can be omitted by the CHR builder.
function spellPeaks(waits,rows){
 const peak=[0,0,0,0];
 for(const {raw,chr,y,props,target} of waits){
  const top=Math.max(0,Math.min(96,y-(props&32?24:12)-33-4*target));
  const lines=new Uint8Array(144);
  function pair(s){for(let l=s;l<s+16;l++)lines[l]++;}
  for(const s of rows)pair(s);
  const ink=i=>{
   const tile=raw[4*i+1];
   return tile&&chr.subarray(16*tile,16*tile+16).some(Boolean);
  };
  for(let i=0;i<3;i++)for(let x=0;x<6;x++){
   const k=i*12+x;
   if(ink(k)||ink(k+6))pair(top+i*16);
  }
  peak[target]=Math.max(peak[target],...lines);
 }
 return peak;
}
test('B68D spell 28 and four manor enemies fit in ten OBJ per line after moving blank halves',()=>{
 // Inspect the original wait frames and use the same resident layout builder
 // as the cartridge. A blank half of an 8x16 OBJ also consumes a scanline slot.
 for(const back of [false,true]){
  const options={formation:289,counts:[4,0,0,0],terrain:19,back,jobs:[2,4,7,8],rows:[0,1,0,1]};
  const {m,p}=deathMachine(data,options);
  const {objects}=residentEnemy(p);
  const input=partyOamInput(m.c),party=v6PartyOam(runPartyOam(m.c,input),back);
  const palettes=[...input.subarray(12,16)];
  assert.deepEqual(palettes,[1,1,0,2]);
  // The third actor uses the first singleton palette. Keep the head and
  // body together, plus the exposed first head and all four pairs of feet.
  const rows=objects.map(({y})=>y===40?y-8:y);
  for(let i=0;i<24;i++){
   const y=party[4*i]-16;
   const head=i%6<2,foot=i%6>=4;
   if(foot||head&&(i<6||(party[4*i+3]&7)===palettes[2]))rows.push(i<6?y-8:y);
  }
  assert.equal(rows.length,18);
  const {frames}=magicSource(data,{...options,profile:back?2:0,spell:28,mask:240});
  const waits=frames.filter(f=>f.pc===0xb7ad);
  assert.equal(waits.length,4*6*4);
  const boots=party[4*(6+4)]-16;
  assert.equal(boots,50);
  assert.deepEqual(spellPeaks(waits,rows),[7,11,11,9]);
  assert.deepEqual(spellPeaks(waits,rows.map(y=>y===boots?y-8:y)),[7,9,9,9]);
 }
});

test('B68D spell 36 on the journey back fits with a fallen fourth member',()=>{
 for(const back of [false,true]){
  const options={formation:260,counts:[1,0,0,0],terrain:0,back,jobs:[2,4,7,6],rows:[0,1,0,1],partyStatus:[0,0,0,128]};
  const {m,p}=deathMachine(data,options);
  const {objects}=residentEnemy(p);
  assert.deepEqual(objects.map(o=>o.y),[40,40,40,48,56,64]);
  const party=v6PartyOam(runPartyOam(m.c,partyOamInput(m.c)),back);
  const rows=[];
  for(let i=0;i<24;i++){
   const y=party[4*i]-16;
   if(y<16||y>=96||i%6>=4)rows.push(y);
  }
  const {frames}=magicSource(data,{...options,profile:back?2:0,spell:36,mask:240});
  const waits=frames.filter(f=>f.pc===0xb7ad);
  assert.equal(waits.length,96);
  const before=spellPeaks(waits,rows.concat(objects.map(o=>o.y)));
  const after=spellPeaks(waits,rows.map(y=>y<32?y-8:y).concat(objects.map((o,i)=>i<2?o.y-8:o.y)));
  assert.ok(before[1]>10&&Math.max(...after)<=10,JSON.stringify({before,after}));
 }
});
test('B909 and BEA4 preserve the fourteen Goldor blocks in both orientations',()=>{
 const {formation,background:terrain}=goldorRoom(data),counts=[1,0,0,0];
 for(const back of [false,true]){
  const p=statusVideoOracle(data,{formation,counts,terrain,back,bossVideo:true,partyStatus:[0,0,0,0]});
  const {dx,dy,bottom}=storyPlacement(formation,counts,back);
  assert.equal(p.tailSeed[66]&31,11);
  assert.ok(p.initialPpu.subarray(0x700,0x1000).every(v=>!v));
  p.enemyXOffset=dx;p.enemyYOffsets=[dy,bottom];p.initialPpu=p.extra.at(-1).ppu;p.frames=[];
  const bg=residentEnemy(p),rise=risingBoss(data,p,bg);
  assert.ok(!bg.objects.length&&bg.patterns.length<=128*16);
  assert.deepEqual([rise.raw.length,rise.index.length,rise.hashes.length,rise.fallHashes.length],[14*64,15,112,112]);
  assert.notEqual(rise.fallHashes[0],rise.fallHashes.at(-1));
 }
});
test('Every door and Goldor dialogue has exactly one packed entry',async()=>{
 const header=await eventTextHeader(local.text,true,data,true);
 for(const id of [259,103,378,814,194,195,818,819,820])
  assert.equal(header.match(new RegExp('{'+id+',[0-9]+,[1-9][0-9]*}','g'))?.length,1,'Text '+id);
});

test('Campaign vault checks every captured reward, cue and final spent bit',()=>{
 const q={storyShots:[]},sounds=new Map();
 let state=sourceInitialState(data);
 const save=label=>q.storyShots.push({label,state:state.toString('hex')});
 for(let x=13;x<=24;x++){
  save('box-'+x);
  const take=originalTreasure(data,state,3,96,x,22,groups);
  q.storyShots.push({label:'loot-'+x+'-text-0',text:take.text});
  sounds.set('box-'+x,'7/'+take.sound);
  state=take.state;save('opened-'+x);
 }
 save('vault-done');
 const replay=()=>auditVault(data,q,key=>sounds.get(key));
 assert.deepEqual(replay(),[...Array(11).fill(38),3]);
 const final=q.storyShots.at(-1);
 final.state=q.storyShots[0].state;
 assert.throws(replay,/Spent chest 13/);
 final.state=state.toString('hex');
 sounds.set('box-24','');
 assert.throws(replay,/EA3D chest 24/);
});

test('90D8 keeps both columns of a confused caster apart from the standing front rank in 291',()=>{
 for(const back of [false,true]){
  const options={formation:291,counts:[4,0,0,0],terrain:19,back,jobs:[8,8,1,5],rows:[0,0,0,0]};
  const {m,p}=deathMachine(data,options);
  assert.equal(residentEnemy(p).objects.length,6);
  const pose=partyOamInput(m.c);
  pose[2]=176;pose[3]=192;
  const page=v6PartyOam(runPartyOam(m.c,pose),back);
  const columns=actor=>[...page.subarray(24*actor,24*(actor+1))].filter((_,i)=>i%4===1);
  assert.deepEqual(columns(2),back?[64,56,64,56,64,56]:[104,112,104,112,104,112]);
  assert.deepEqual(columns(3),back?[48,40,48,40,48,40]:[120,128,120,128,120,128]);
 }
});

test('Manor magic counts the physical 8x16 page, including transparent halves',()=>{
 const trace='manor-magic:1:20:8\nmanor-magic:2:31:10';
 assert.deepEqual(auditManorMagic(trace),{pages:2,advanced:1,objects:31,peak:10});
 for(const bad of ['2:41:9','2:39:11'])assert.throws(()=>auditManorMagic(trace+'\nmanor-magic:'+bad),/hardware limits/);
});
