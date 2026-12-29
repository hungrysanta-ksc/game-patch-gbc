import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {stateCpu,sourceInitialState,segment} from '../tools/state-source.mjs';
import {makeMapAssets} from '../tools/map-assets.mjs';
import {worldDoors} from '../tools/story-field-source.mjs';
import {scriptState} from '../tools/story-field-audit.mjs';
import {npcOriginal} from '../tools/dialogue-source.mjs';
import {decodeEvent} from '../tools/registry-core.mjs';
import {eventTextHeader} from '../tools/battle-victory-source.mjs';
import {falgabardShops,urAssets,sleepPalette,shopMasks,surfaceShopKey} from '../tools/ur-town.mjs';

const {data:r,local}=await input(),{groups:g}=makeMapAssets(r,{verify:false});
const initial=sourceInitialState(r),{shops,beds}=urAssets(r,falgabardShops);
const script=id=>decodeEvent(r,r.readUInt16LE(0x58610+2*id)).commands;
const npc=(id,s=initial)=>npcOriginal(r,3,id,s.subarray(32,64));
const run=(s,ops)=>scriptState(r,{fieldWorld:3},s,ops);
function room(id,s=initial){
 const i=256+id,c=stateCpu(r),m=c.m;
 m[0x78]=3;m[0x48]=id;m.set(s,0x6000);
 m.set(g.properties[i],0x780);m.set(g.layout[g.selection[i][0]],0x7400);
 for(const pc of [0x918a,0xb2fd]){c.banks=[58,59,62,63];c.call(pc);}
 c.banks=[58,59,62,63];return c;
}

test('E2AF follows the seven Falgabard doors and B2FD keeps the spring and counters visible',()=>{
 const c=room(49),m=c.m,rows=worldDoors(r,true).filter(([w,map])=>w===3&&map===49);
 assert.deepEqual(rows.map(row=>row[4]),[136,51,53,54,55,52,56]);
 for(const [,,x,y,to] of rows){
  m[0x45]=m[0x500+m[0x7400+y*32+x]];segment(c,0xe2af,0xe2b9);
  assert.equal(m[0x48],to);
 }
 for(const [map,ids] of [[49,[142,143,144,145,146,148,149]],[51,[147]],[52,[0,192]],
                         [53,[142,236]],[54,[142,242]],[55,[246]],[56,[142,226,213,229,187]]]){
  const {m}=room(map);assert.deepEqual(ids.map((_,i)=>m[0x7000+16*i]),ids);
 }
 const spring=npc(192);
 assert.deepEqual([spring.event,768+spring.dialogue[0]],[148,994]);
 assert.deepEqual(script(148).map(o=>o.op),[240,248,239,248,232,223,226,226,255]);
});

test('Surface shop keys avoid other villages and match all 22 job checks at 8009',()=>{
 assert.deepEqual(shops.map(({map,id,type,list})=>[map,id,type,...list]),[
  [220,236,7,47,78,86],[221,242,8,131,93],[222,246,10,235,236,237,238,239,240],[223,229,9,167,153,164]
 ]);
 const others=[0,5,9,11,12,14,15,16,20,21,35,42,43,45,46,47,58,180,208,209].map(surfaceShopKey);
 const masks=shopMasks(r,shops),c=stateCpu(r);c.banks=[52,53,62,63];
 for(const [i,shop] of shops.entries()){
  assert.equal(shop.map,surfaceShopKey(53+i));assert.ok(!others.includes(shop.map));
  for(const [j,item] of shop.list.entries())for(let job=0;job<22;job++){
   c.x=0;c.a=item;c.m[0x6100]=job;c.call(0x8009);
   assert.equal(!!(masks[24*i+3*j+(job>>3)]&(1<<(job&7))),!c.a);
  }
 }
});

test('8E27 charges up to 640 gil, and 8ED0 and the beds select their respective scripts',()=>{
 const c=stateCpu(r),m=c.m,inn=0x50010+r.readUInt16LE(0x58410+226*2);
 m.set(r.subarray(inn,inn+2),0x7b00);assert.deepEqual([...m.subarray(0x7b00,0x7b02)],[32,175]);
 for(let mask=0;mask<256;mask++){
  let price=0;
  for(let j=0;j<4;j++){
   const status=(mask>>(2*j))&3;
   m[0x6102+j*64]=8|(status<<6);
   if(!status)price+=160;
  }
  c.call(0x8e27);assert.equal(m[97]+256*m[98]+65536*m[99],price);
 }
 assert.deepEqual(beds,[6,7,8,11].map(x=>[312,x,3,36,62]));
 assert.deepEqual(sleepPalette(r,312),sleepPalette(r,8));
});

test('B6F4 reserves before battle 382 and F2 69 makes the waterfall reward one-shot',()=>{
 const {event,dialogue}=npc(147),ops=script(event),c=room(51),m=c.m;
 assert.deepEqual([event,768+dialogue[0],m[0x7002],m[0x7003]],[164,959,27,5]);
 assert.deepEqual(ops.slice(0,-1).map(({op,operand})=>[op,operand]),[
  [246,165],[240,0],[247,126],[241,127],[248,23],[252,192],[248,126],[242,69],[231,165],[246,52]
 ]);
 m[0x71]=ops[2].operand;c.call(0xb70f);
 assert.deepEqual([m[0xab],m[0x44],256+m[0x6a]],[32,64,382]);
 const s=Buffer.from(initial);s.fill(1,192,256);
 const full=room(51,s);full.m[0x6c]=event;full.m[0x71]=165;full.call(0xb6f4);
 assert.deepEqual([full.m[0x6c],full.m[0x76],full.m[0xab]],[0,144,0]);
 assert.ok(s.equals(full.m.subarray(0x6000,0x6400)));
 s[223]=s[255]=0;
 const reserved=run(s,ops.slice(0,2)),won=run(reserved,ops.slice(3));
 assert.deepEqual([reserved[223],reserved[255],npc(147,reserved).event],[165,1,164]);
 assert.deepEqual([won[223],won[255],won[40]&32,room(51,won).m[0x7000]],[52,1,32,147]);
 const repeat=npc(147,won),after=script(repeat.event);
 assert.deepEqual([repeat.event,768+repeat.dialogue[after[0].operand]],[2,961]);
 assert.ok(won.equals(run(won,after)));
});

test('F0 village, waterfall, Dark Cave and direct F1 lines are unique in the Korean index',async()=>{
 const header=await eventTextHeader(local.text,true,r,true);
 const index=header.split('event_return_index[][3]={')[1].split('};')[0];
 const suffix=[142,143,144,145,146,147,148,149,51,52,150,187,213].map(id=>768+npc(id).dialogue[0]);
 assert.deepEqual(suffix,[954,955,956,957,958,959,962,963,831,832,964,999,1004]);
 for(const id of [...suffix,961,126,127,144,227,750])assert.equal(index.split('{'+id+',').length,2,'Text '+id);
});
