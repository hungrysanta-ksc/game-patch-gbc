import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {ROOT,input} from '../tools/source.mjs';
import {battleCpu} from '../tools/battle-placement-source.mjs';
import {segment} from '../tools/state-source.mjs';
import {eventBattleRecords,formationRecords,monsterRecords} from '../tools/battle-resource-contracts.mjs';
import {sourceEnd} from '../tools/battle-command-source.mjs';
import {statusCastTables} from '../tools/battle-status-cast-source.mjs';

const {data}=await input();
test('event 172 resumes two different F7 sites, with original hostile actions',()=>{
 const calls=eventBattleRecords(data).calls.filter(c=>c.event===172);
 assert.deepEqual(calls.map(c=>[c.index,c.candidates[1],c.resumeOffset-c.offset,c.after[0].op]),
  [[1,371,2,0xc7],[48,377,2,0xf2]]);
 const formations=formationRecords(data),monsters=monsterRecords(data),{properties}=statusCastTables(data);
 for(const {candidates:[,id]} of calls){
  const f=formations[id],m=monsters[f.monsters[0]];
  assert.deepEqual(f.countRanges,[17,0,0,0]);assert.equal(f.flags,192);
  assert.deepEqual([m.id,m.hp,m.specialRate],id===371?[224,21000,99]:[230,65000,99]);
  assert.deepEqual([...new Set(m.script)],id===371?[31,2,7,57]:[66]);
  for(const i of m.script)assert.equal(properties[i*8+4],i===66?23:i===31?13:0);
 }
 const victory=sourceEnd(data,371,64),loss=sourceEnd(data,377,128);
 assert.deepEqual(victory.map(x=>x.request),[1,5,7,8,9]); // 8306 without BB49
 assert.deepEqual(loss.map(x=>x.request),[1,2,3,7,8,9]); // no 8306, no restart
 assert.deepEqual(loss.map(x=>x.result),[128,128,128,128,0,0]);
 assert.equal(loss[2].song,19);assert.equal(loss[2].waitA,0);
});

// Stop before the status check, including the 9DE4 actor lookup. Each
// record has a different max HP. Neither neighbours nor flags may change.
function originalRecords(id,a){
 const c=battleCpu(data,0x1a),base=0x7575;
 c.m[0x7acb]=a<4?a:a+124;c.m.set([id&255,id>>8],0x7ced);
 c.m.fill(0,base,base+768);
 for(let i=0;i<12;i++)c.m.set([128,0,86,18,254,52+i],base+64*i+1);
 segment(c,0x9de4,0x9e5f);
 return Buffer.from(c.m.subarray(base,base+768));
}
if(process.env.FF3_HOST_CC)test('live turn and F7 return vs 9DE4, 811C and C058',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-xande-'));
 try{
  const command=await fs.readFile(ROOT+'/src/battle-live-command.c','utf8'),
   field=await fs.readFile(ROOT+'/src/exploration-viewer.c','utf8');
  const wipe=await fs.readFile(ROOT+'/src/battle-death-video.c','utf8');
  const disappear=wipe.slice(wipe.indexOf('static uint8_t disappear(void)'),wipe.indexOf('#endif\nuint8_t ff3_death_video')).replace('__asm halt __endasm;','');
  const actor=command.slice(command.indexOf('/* 34/9E31'),command.indexOf('/* A cure can leave')),
   resume=field.slice(field.indexOf('if(scene_event_resume&&'),field.indexOf('scene_event_resume=0;deadline()'));
  const cases=[[371,64,172,1,1],[371,128,172,1,0],[377,128,172,1,1],[377,128,172,0,0],
   [377,128,171,1,0],[121,128,172,1,0],[400,128,172,1,0],[85,2,124,1,1],[85,2,172,1,0]];
  const returns=cases.map(([f,r,event,pc,want])=>{
   const result=sourceEnd(data,f,r).at(-1).result;
   return 'dispatch('+[f,result,event,pc].join(',')+');if(scene_fault||field.mode!='+want*3+')return 3;';
  });
  await fs.writeFile(path.join(dir,'main.c'),`#include <stdio.h>
#include <string.h>
#include "battle-result.h"
#define ff3_npc_after_battle(...) 1
#include <assert.h>
static uint8_t active,party_page,party_work,command_phase=1,effect_signed,death_video_picture;
static uint8_t effect_freeze_cache_valid,resident_dead,resident_page,death_video_error;
static uint8_t party_oam1[160],party_oam0[160],animation_base[160],native_argument,native_request;
static struct {uint8_t mask;} animation_state={1};
static struct {uint8_t graphic;} status_tail;
static int chunks,frames,sounds,removals;
static int ff3_live_command_remove(int mask,int boss){removals++;return mask==1&&boss;}
static void ff3_native_service(void){native_request=0;}
static void ff3_resident_fix(void){}
static void ff3_terrain_prepare(int page){}
static void publish(int page){party_page=page;}
static int ff3_boss_chunks(int graphic){return chunks;}
static int ff3_resident_fall(int block,int picture){
 assert(block==frames/8&&picture==(frames&255));
 if(!(frames&7)){assert(native_request==7&&native_argument==60);sounds++;}
 frames++;return 1;
}
${disappear}
static void check_wipe(int size){
 chunks=size;frames=sounds=removals=resident_dead=0;
 for(int i=0;i<=size*8;i++)assert(disappear()==0);
 assert(disappear()==1&&resident_dead==1&&!active);
 assert(frames==size*8&&sounds==size&&removals==1);
}
static struct {uint8_t mode;} field;
static int scene_fault;
static void dispatch(uint16_t scene_formation,uint8_t scene_result,uint8_t scene_event_id,uint16_t scene_event_resume){
 field.mode=0;
 ${resume}
}
int main(void){
 Ff3BattleResult s,*battle_result=&s;uint8_t a,i;uint16_t scene_formation;
 check_wipe(6);check_wipe(28);check_wipe(36);
 FILE*out=fopen("records.bin","wb");if(!out)return 1;
 for(scene_formation=0;scene_formation<512;scene_formation++)for(a=0;a<12;a++){
  memset(&s,0,sizeof(s));
  for(i=0;i<12;i++){
   uint8_t*r=s.records[i];r[1]=128;r[3]=86;r[4]=18;r[5]=254;r[6]=52+i;
  }
  ${actor}
  if(fwrite(s.records,1,sizeof(s.records),out)!=sizeof(s.records))return 2;
 }
 ${returns.join('\n ')}
 return fclose(out);
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'xande.exe':'xande';
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/DSTATE_HOST','/I'+ROOT+'/src','main.c','/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-I'+ROOT+'/src','main.c','-o',exe];
  for(const [cmd,argv] of [[cc,args],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+r.stderr);
  }
  const bytes=await fs.readFile(path.join(dir,'records.bin'));
  for(let id=0;id<512;id++)for(let a=0;a<12;a++){
   const at=(id*12+a)*768;
   assert.deepEqual(bytes.subarray(at,at+768),originalRecords(id,a),'formation '+id+' actor '+a);
  }
  t.diagnostic('512 formations × 12 actors × 768 bytes, '+cases.length+' field returns');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
