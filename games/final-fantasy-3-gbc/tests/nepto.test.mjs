import {test} from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {treasureCatalog} from '../tools/treasure-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {partyEntryOracle} from '../tools/battle-party-oam-source.mjs';
import {originalFormation} from '../tools/battle-placement-source.mjs';
import {residentEnemy,storyPlacement} from '../tools/battle-resident-bg.mjs';
import {miniWandPage} from '../tools/live-command-assets.mjs';
import {magicSource} from '../tools/battle-magic-source.mjs';
import {offset} from '../tools/render-budget-source.mjs';
import {springParty} from '../tools/tozus-audit.mjs';
import {lodge} from '../tools/vikings-audit.mjs';
import {eventState,selector} from '../tools/shrine-audit.mjs';
import {auditSaveHistory} from '../tools/campaign-resume.mjs';
import {sourceSeal,stateCpu} from '../tools/state-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {urAssets,sleepPalette} from '../tools/ur-town.mjs';
import {worldDoors,neptoSteps} from '../tools/story-field-source.mjs';
import {pairedCatalog,neptoSea,ratRoom} from '../tools/encounter-catalog.mjs';

const {data:r}=await input();
const record=(table,id)=>{
 const at=0x50010+r.readUInt16LE(table+2*id);
 return r.subarray(at,at+64);
};
test('Both Viking approaches resolve the same facilities and the source Nepto stairs',()=>{
 const doors=worldDoors(r,true).filter(d=>!d[0]);
 for(const [id,x,y,next] of [[51,28,3,54],[160,28,3,163],[52,1,27,53],[161,1,27,162],
  [97,1,4,98],[97,9,4,99],[99,30,5,100],[97,11,25,184]])
  assert.ok(doors.some(d=>d.slice(1).join()===[id,x,y,next].join()));
 const {shops,beds}=urAssets(r,[54]);
 assert.deepEqual(shops.map(s=>[s.id,s.type,...s.list]),[[227,9,166,174,175],[234,10,249,250,251,242,243,244]]);
 assert.equal(beds.length,4);
 assert.deepEqual(sleepPalette(r,54).bytes,sleepPalette(r,163).bytes);
 assert.deepEqual([...record(0x58210,224).subarray(0,2)],[2,175]);
 for(const id of [96,184])assert.deepEqual(neptoSteps(r,id),[[id,7,5,37,63]]);
 const c=pairedCatalog(r);
 assert.deepEqual(c.maps.filter(m=>!m.world&&m.map>=97&&m.map<=100).map(m=>m.map),[97,98,99,100]);
 for(let f=16;f<=21;f++)assert.ok(c.formations.includes(f));
});

test('Return entrances preserve room tiles, NPC placements and already opened chests',()=>{
 const {groups:g}=makeMapAssets(r,{verify:false});
 const {offsets,cells,ids,items}=treasureCatalog(r);
 const loot=m=>Array.from({length:offsets[m+1]-offsets[m]},(_,i)=>{
  const p=i+offsets[m];return [cells[p],ids[p],items[ids[p]]];
 });
 for(const [a,b] of [[51,160],[52,161],[53,162],[54,163],[96,184],[98,99]]){
  assert.deepEqual(g.layout[g.selection[a][0]],g.layout[g.selection[b][0]]);
  assert.equal(g.properties[a][4],g.properties[b][4]);
  assert.deepEqual(loot(a),loot(b));
 }
 assert.deepEqual(loot(98).map(t=>t[1]),[88,89,90]);
});
test('9319 distinguishes all-Mini, the collected eye and its return from boarding',()=>{
 const cpu=stateCpu(r),m=cpu.m;cpu.banks=[60,61,62,63];
 const select=(table,id)=>{
  m.set(record(table,id),0x7b00);cpu.call(0x9319);return m[0x6c];
 };
 for(let n=0;n<8;n++){
  const restored=n&1,eye=n&2,mini=n&4;
  m[0x6023]=restored;m[0x602a]=eye<<1;m[0x602e]=mini<<5;
  assert.equal(select(0x58890,37),!eye&&mini?63:eye&&!restored?203:0);
  assert.equal(select(0x58890,6),restored?0:22);
  assert.equal(select(0x58210,99),restored?2:1);
 }
});
test('F7 returns to F4 before the eye is offered, with separate bag and switch commands',()=>{
 const sea=neptoSea(r);
 assert.deepEqual([sea.formation,sea.index,sea.npc,sea.monster],[87,1,6,114]);
 const rat=ratRoom(r);
 const script=id=>decodeEvent(r,r.readUInt16LE(0x58610+2*id)).commands;
 assert.equal(rat.formation,79);
 assert.equal(script(128)[rat.index+1].offset,rat.resumeOffset);
 const items=id=>script(id).filter(c=>[231,242,244,245,246,247].includes(c.op)).map(c=>[c.op,c.operand]);
 assert.deepEqual(items(128),[[245,105],[247,79],[244,106]]);
 assert.deepEqual(items(129),[[246,155],[245,106],[242,82]]);
 assert.deepEqual(items(176),[[246,160],[231,155],[245,104],[244,204],[242,24]]);
});

test('Viking spring revives a Mini adventurer before the inn counts living guests',()=>{
 const p=Buffer.alloc(1024);
 p[28]=80;p[322]=0x88;
 for(const i of [0,1,2,3])p.writeUInt16LE(117,270+64*i);
 assert.equal(selector(r,p,0x58210,206),148);
 assert.equal(lodge(r,p,224).fee,30);
 const revived=springParty(r,p,148);
 assert.deepEqual([revived[322],revived.readUInt16LE(332)],[8,1]);
 const stay=lodge(r,revived,224);
 assert.deepEqual([stay.fee,stay.state[322],stay.state.readUInt16LE(332)],[40,8,117]);
});
test('Rat entry stops at F7 and the Fang occupies another slot before the Eye is removed',()=>{
 const p=Buffer.alloc(1024);p[141]=2;
 const battle=eventState(r,p,128);
 assert.equal(battle[141],0);
 const returned=Buffer.from(battle);returned[141]|=4;
 assert.equal(selector(r,returned,0x58210,106),129);
 const eye=eventState(r,returned,129);
 assert.deepEqual([eye[192],eye[224],eye[141],eye[42]],[155,1,0,4]);
 assert.equal(selector(r,eye,0x58890,37),203);
 assert.equal(selector(r,eye,0x58810,3),176);
 const done=eventState(r,eye,176);
 assert.deepEqual([done[192],done[193],done[224],done[225]],[0,160,0,1]);
 for(const [table,id,a,b] of [[0x58890,37,203,0],[0x58890,6,22,0],[0x58210,99,1,2]]){
  assert.equal(selector(r,eye,table,id),a);
  assert.equal(selector(r,done,table,id),b);
 }
});

test('B0E6 double wand composite preserves all 44 frames and mirrored ink at the formation 48 limit',()=>{
 const page=miniWandPage(r),frames=[];
 magicSource(r,{profile:0,spell:1,mask:128,itemActor:0,rows:[0,0,0,0],
  traceCast:f=>{if(f.pc===0xb0e6)frames.push(f);}});
 assert.equal(frames.length,44);
 for(const [i,{raw,chr}] of frames.entries()){
  const id=r[offset(0x33,0xb1d7)+(i>>2)];
  for(const top of [0,1]){
   const slot=(id===73?8:9)-2*top;
   const tile=4*(id-72)+2*top+((i>>1)&1);
   for(const mirror of [0,1])for(let y=0;y<8;y++)for(let x=0;x<8;x++){
    function pixel(j){
     const a=raw[4*j+2],at=(raw[4*j+1]-73)*16+(a&128?7-y:y);
     const b=(a&64?x:7-x)^(mirror?7:0);
     return (chr[at]>>b&1)+2*(chr[at+8]>>b&1);
    }
    const k=16*tile+2*y,b=mirror?x:7-x;
    assert.equal((page[k]>>b&1)+2*(page[k+1]>>b&1),pixel(slot)||pixel(18-4*top));
   }
  }
  assert.deepEqual([0,1,2,3,4,5].map(j=>raw[j*4+1]),[67,68,69,70,71,72]);
 }
 assert.deepEqual([...r.subarray(offset(0x33,0xb1d7),offset(0x33,0xb1d7)+11)],
  [72,73,72,73,74,75,76,77,78,78,78]);
 // Retain the physical slot gaps from A02A and all six cells of pose 8.
 let cases=0,peak=0;
 for(const formation of [47,48]){
  const {ranges}=originalFormation(r,formation,{counts:formation===47?[3,0,0,0]:[1,0,2,0]});
  const casesFor=ranges.reduce((a,{min,max})=>a.flatMap(v=>
   Array.from({length:max-min+1},(_,i)=>[...v,min+i])),[[]]);
  for(const counts of casesFor){
   const {slots}=originalFormation(r,formation,{counts});
   assert.ok(slots.slice(6).every(t=>t.monster===null));
   for(const back of [false,true]){
    const p=partyEntryOracle(r,{formation,counts,back,terrain:0});
    const {dx,dy,bottom}=storyPlacement(formation,counts,back);
    const {objects}=residentEnemy({...p,enemyXOffset:dx,enemyYOffsets:[dy,bottom]});
    for(let actor=0;actor<4;actor++)for(const {raw} of frames){
     const lines=new Uint8Array(160);
     function add(y){for(let k=0;k<8;k++)lines[y+k]++;}
     for(const o of objects)add(o.y+16);
     for(let m=0;m<4;m++)if(m!==actor)for(let j=0;j<6;j++)add(26+m*24+(j>>1)*8);
     for(let j=0;j<26;j++)if(j!==14&&j!==18)add(raw[4*j]-17+actor*24);
     peak=Math.max(peak,...lines);cases++;
    }
   }
  }
 }
 assert.deepEqual([cases,peak],[3520,10]);
});

test('9E98 and 87BE carry the inner temple Mini restriction to the command menu',()=>{
 for(const [raw,lock] of [[13,0],[45,16]]){
  const c=stateCpu(r);
  c.banks=[46,47,62,63];c.m[0x7cef]=raw;c.pc=0x9e98;
  for(let i=0;i<20&&c.pc!==0x9eac;i++)c.step();
  assert.equal(c.pc,0x9eac);
  assert.equal(c.m[0x7cef],13);
  c.banks=[52,53,62,63];c.pc=0x87be;
  for(let i=0;i<50&&c.pc!==0x87f3;i++)c.step();
  assert.equal(c.pc,0x87f3);
  assert.equal(c.m[0x7ed8]&16,lock);
 }
});

test('Repeated camp saves check earlier acknowledgments, newest backup and neighboring slots',()=>{
 const position=[0,0,74,73],field=Buffer.alloc(80),q={storyShots:[]};
 field[24]=255;
 const record=count=>{
  const p=Buffer.alloc(1024);p[20]=count;
  return sourceSeal(r,p,position);
 };
 const battery=Buffer.alloc(32768),romSha256='test';
 const previous={slot:1,state:record(98),battery,romSha256};
 previous.state.copy(battery);
 const image={romSha256,battery:Buffer.from(battery)};
 record(2).copy(image.battery);record(1).copy(image.battery,4096);
 for(const [key,before,after] of [['rest-8-',98,99],['rest-16-',99,1],['',1,2]]){
  for(const label of ['save-before','saved','save-closed'])q.storyShots.push({
   label:key+label,frames:q.storyShots.length,origin:position.slice(2),field:field.toString('hex'),world:1,
   state:record(label==='save-before'?before:after).toString('hex')
  });
 }
 const audit=()=>auditSaveHistory(r,q,image,{previous});
 assert.equal(audit().state[20],2);
 for(const at of [10,4096,1024]){
  image.battery[at]^=1;assert.throws(audit,/on-disk|Backup/);image.battery[at]^=1;
 }
 q.storyShots[1].state=q.storyShots[0].state;
 assert.throws(audit,/acknowledged/);
});
