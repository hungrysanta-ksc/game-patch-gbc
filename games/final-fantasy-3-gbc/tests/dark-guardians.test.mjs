import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {darkFloors,darkGuardians,pairedCatalog} from '../tools/encounter-catalog.mjs';
import {sourceEnd} from '../tools/battle-command-source.mjs';
import {formationRecords,monsterRecords} from '../tools/battle-resource-contracts.mjs';
import {rewardTables} from '../tools/battle-victory-source.mjs';
import {statusVideoOracle} from '../tools/battle-status-video.mjs';
import {storyPlacement,residentEnemy} from '../tools/battle-resident-bg.mjs';
import {hitFlashAssets} from '../tools/battle-hit-assets.mjs';
import {risingBoss} from '../tools/battle-boss-cells.mjs';
import {slashPlan,summonProgram} from '../tools/summon-program.mjs';
import {guardianPlanes} from '../tools/summit-planes.mjs';
import {initializedBattle} from '../tools/battle-transition-source.mjs';
import {sourceInitialState,stateAssets} from '../tools/state-source.mjs';
import {animationAssets} from '../tools/battle-animation-source.mjs';
import {physicalRng} from '../tools/battle-physical-source.mjs';
import {R,RESULT_BYTES} from '../tools/battle-result-source.mjs';
import {PLAN,sourceTurn,turnSeed} from '../tools/battle-turn-source.mjs';

const {data}=await input(),sites=darkGuardians(data);
test('Four crystal floor triggers, ordinary groups and F5A1 chest battles have distinct owners',()=>{
 const {maps,groups,chests,terrainByFormation}=pairedCatalog(data),all=formationRecords(data);
 for(const [i,id] of darkFloors.entries()){
  const m=maps.find(m=>m.world===3&&m.map===id);
  assert.deepEqual([m.group,m.background],[177+i,86]);
  const row=groups.find(q=>q.page===256&&q.id===m.group);
  assert.equal(row.slots.length,8);
  for(const f of row.slots)assert.equal(terrainByFormation[f],86);
 }
 assert.deepEqual(chests.filter(t=>darkFloors.includes(t.index-256)).map(t=>[t.index-256,t.formation]),
  [[206,496],[210,497],[211,498],[212,495]]);
 for(let id=495;id<=498;id++)assert.deepEqual([all[id].monsters[0],all[id].flags],[156,128]);
 const monsters=monsterRecords(data),rows=rewardTables(data).victory_rows;
 for(const [i,s] of sites.entries()){
  const f=all[s.formation],m=monsters[s.monster],a=6*m.id;
  assert.deepEqual([s.map,s.npc,s.event,s.operand,s.formation,s.resumeOffset-s.offset,s.background],
   [220+i,67+i,97+i,116+i,372+i,2,79]);
  assert.deepEqual([f.monsters[0],f.flags,m.hp,m.specialRate],[225+i,192,[23000,29000,32000,35000][i],i===1?0:99]);
  assert.deepEqual([rows.readUInt16LE(a),rows.readUInt16LE(a+2),rows[a+4],rows[a+5]],
   [6000+i*1000,[6400,6800,7000,7200][i],[70,75,75,80][i],0]);
  assert.deepEqual(sourceEnd(data,s.formation,64).map(s=>s.request),[1,2,3,4,5,7,8,9]);
  assert.deepEqual(sourceEnd(data,s.formation,128).map(s=>s.request),[1,2,3,7,8,10]);
 }
});

test('B469 selects two rising and two static guardians; A738 still fits every Odin flash',async()=>{
 const odin=summonProgram(data,16,'paired').body,planes=[[],[]];
 for(const [i,formation] of [372,373,374,375,350].entries())for(const back of [false,true]){
  const counts=[i===4?2:1,0,0,0],terrain=i===4?86:79,chunks=[9,0,0,13,0][i];
  const p=statusVideoOracle(data,{formation,counts,back,terrain,bossVideo:!!chunks});
  assert.equal(p.extra.filter(f=>f.tail?.[67]===1).length,8*chunks);
  assert.equal(p.tailSeed[64],[9,7,6,9,7][i]);
  const {dx,dy}=storyPlacement(formation,counts,back);
  p.enemyXOffset=dx;p.enemyYOffsets=[dy,dy];
  if(chunks){p.initialPpu=p.extra.at(-1).ppu;p.frames=[];}
  const bg=residentEnemy(p),hit=hitFlashAssets(data,p,bg);
  assert.ok(bg.objects.length<=2&&bg.patterns.length<=2048);
  for(let slot=0;slot<8;slot++)if(p.tailSeed[51+slot]!==255)
   assert.equal(slashPlan(hit.objects.subarray(64*slot,64*(slot+1)),odin).length,10);
  if(chunks){
   assert.equal(bg.objects.length,0);
   const r=risingBoss(data,p,bg,planes.flat().at(-1)?.luts);
   assert.deepEqual([r.raw.length,r.hashes.length,r.fallHashes.length],[64*chunks,8*chunks,8*chunks]);
   planes[+(i===3)].push(r);
  }
 }
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-guardian-'));
 try{
  const file=await guardianPlanes(dir,planes),source=await fs.readFile(file,'utf8');
  assert.equal(planes[1][1].luts.length,19*256);
  assert.equal((source.match(/const uint8_t guardian_luts/g)??[]).length,1);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

// A400 loads the real 64-byte records including the otherwise dormant
// script on the second guardian. Check every odds roll and all 8 cursor
// positions. The physical fallback must leave the cursor unchanged.
test('A732 crystal actions, target masks, cursor and RNG counters',async t=>{
 const table=physicalRng(data),partyState=sourceInitialState(data),cc=process.env.FF3_HOST_CC;
 const inputs=[],outputs=[];
 for(const {formation,background:terrain,monster} of sites){
  const {m}=initializedBattle(data,{formation,terrain,back:false,rows:[0,1,0,1],partyState});
  const mem=m.c.m,b=turnSeed();
  b.set(mem.subarray(0x7675,0x7875),256);b.set(mem.subarray(0x7da7,0x7daf),R.types);
  b[R.flags]=(mem[0x7d68]>>7)|((mem[0x7d68]&64)<<1)|((formation>>8)<<3);
  b.set([255,1,...mem.subarray(0x7d6b,0x7d6f)],PLAN);
  assert.equal(b[PLAN+2],monster);
  for(let j=0;j<8;j++){
   b[PLAN+1]=j+1;
   const choices=new Set();
   for(let seed=0;seed<256;seed++){
    const rng=Buffer.from([17,seed,239]),{state,ok,counters}=sourceTurn(data,b,rng,table);
    assert.equal(ok,1);
    const cast=!!(state[300]&16);
    assert.equal(state[302],cast?b[312+j]:4);
    assert.equal(state[PLAN+1],cast?(j+1)%8+1:j+1);
    choices.add(cast);
    if(cc){
     inputs.push(b.subarray(0,RESULT_BYTES),Buffer.from(b.subarray(PLAN)),rng);
     outputs.push(state.subarray(0,RESULT_BYTES),state.subarray(PLAN),counters);
    }
   }
   assert.deepEqual(choices,new Set(formation===373?[false]:[false,true]));
  }
 }
 if(!cc)return;
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-guardian-ai-'));
 try{
  await fs.writeFile(path.join(dir,'turns.bin'),Buffer.concat(inputs));
  await fs.writeFile(path.join(dir,'state-assets.h'),stateAssets(data).header);
  await fs.writeFile(path.join(dir,'battle-animation-assets.h'),animationAssets(data).header);
  await fs.writeFile(path.join(dir,'probe.c'),`
#include "battle-turn.h"
#include <stdio.h>
int main(void){
 Ff3BattleResult s;Ff3EnemyPlan plan;
 FF3BattleRng rng={{${[...table]}},{0}};
 FILE*in=fopen("turns.bin","rb"),*out=fopen("out.bin","wb");
 if(!in||!out)return 1;
 while(fread(&s,1,sizeof s,in)==sizeof s){
  if(fread(&plan,1,sizeof plan,in)!=sizeof plan||fread(rng.counter,1,3,in)!=3)return 2;
  if(!ff3_turn_enemies(&s,&rng,&plan))return 3;
  fwrite(&s,1,sizeof s,out);fwrite(&plan,1,sizeof plan,out);fwrite(rng.counter,1,3,out);
 }
 return fclose(out);
}`);
  const exe=process.platform==='win32'?'guardian.exe':'guardian';
  const files=['probe.c',...['battle-turn','battle-ailment','game-state'].map(s=>ROOT+'/src/'+s+'.c')];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/DSTATE_HOST','/DFF3_WORLD','/I.','/I'+ROOT+'/src',...files,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-DFF3_WORLD','-I.','-I'+ROOT+'/src',...files,'-o',exe];
  for(const [cmd,argv] of [[cc,args],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+r.stderr);
  }
  const actual=await fs.readFile(path.join(dir,'out.bin')),expected=Buffer.concat(outputs);
  assert.equal(actual.length,expected.length);
  assert.equal(expected.findIndex((v,i)=>v!==actual[i]),-1);
  t.diagnostic('8,192 guardian turns, '+actual.length+' compared bytes');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
