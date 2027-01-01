import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {sourceInitialState,sourceSeal,sourceValid,stateAssets} from '../tools/state-source.mjs';
import {fieldJobAssets,sourceEquip,sourceJobChange,sourceMenuClear,sourceUnequip} from '../tools/field-jobs-source.mjs';
import {livePartyAssets,livePartyOriginal} from '../tools/live-party-source.mjs';
import {jobLeaveReference} from '../tools/battle-job-leave-source.mjs';
import {victoryHeader,victoryReference} from '../tools/battle-victory-source.mjs';

const {data}=await input(),initial=sourceInitialState(data,0);
const position=[0,0,41,47];
function weapon(job){
 const s=Buffer.from(initial);s[256]=job;s.fill(0,512,519);s[224]=1;
 for(let id=1;id<0x57;id++){
  s[192]=id;
  if(sourceEquip(data,s,0,3,0).result===1)return id;
 }
 throw Error('Missing legal weapon for job '+job);
}

// One state owner throughout both victories, including a trial with one
// missing CP. Each application of BB49 earns 1 CP and counts slot 0.
function journey(old,mode,weaponId){
 const actor=(old+mode)%4,c=256+actor*64,e=c+256,to=old?0:2;
 const archive=e+16+2*old,dest=e+16+2*to;
 let s=Buffer.from(initial);
 s[33]=31;s[c]=old;s[c+1]=39;s[c+2]=16;s.fill(0,e,e+7);s[e+15]=actor&1;
 const d=sourceJobChange(data,s,actor,to).costs[to];
 assert.ok(d>=4&&d<96);
 s[27]=[d-1,d-1,d-3,0][mode];
 s.set([[d-3,99],[d-2,1],[d-2,99],[d,99]][mode],c+16);
 s.set([71,59],archive); // deliberately stale, until 96BA
 s.set([mode===3?d:1,99],dest);
 s[e+3]=weaponId;s[e+4]=1;
 const start=Buffer.from(s),steps=[];
 const close=()=>record('X',sourceJobChange(data,s,actor).state);
 function record(op,state,arg=0,result=0,price=0){
  s=state;steps.push({op,arg,expected:Buffer.concat([Buffer.from([result,price]),s])});
 }
 function win(){
  const {state,records}=livePartyOriginal(data,s),uses=Buffer.alloc(16);
  uses[4*actor]=1;
  const reward=victoryReference(data,{state,records,ids:[2,0,0,0],counts:[1,0,0,0],uses,rng:Buffer.alloc(259)});
  assert.equal(reward.state[27],s[27]+1);
  record('V',jobLeaveReference(data,{state:reward.state,records,battle:36}).state);
 }
 function menu(job,confirm,code){
  const r=sourceJobChange(data,s,actor,job,confirm);
  assert.equal(r.check,code);
  if(!confirm||code!==0x70)assert.equal(r.state[27],s[27]);
  else assert.equal(r.state[27],s[27]-r.costs[job]);
  record(confirm?'A':'B',r.state,job,r.check,r.costs[job]);
  if(confirm&&code===0x70){
   // ABEB sets a temporary pose until the next top-level A (A5C9)
   // or B (A64E); A654 must not discard a persistent status bit.
   assert.equal(s[c+2],17);
   record('C',sourceMenuClear(data,s));
   assert.equal(s[c+2],16);
  }
  return r.costs[job];
 }
 function remove(){
  const r=sourceUnequip(data,s,actor);
  assert.equal(r.result,0x6e);record('U',r.state,0,r.result);
 }
 function seal(){
  record('S',sourceSeal(data,s,position));
  assert.ok(sourceValid(data,s));
 }
 win();
 assert.deepEqual([...s.subarray(archive,archive+2)],[71,59]);
 const cost=menu(to,true,0x71); // equipped, even when CP is short
 assert.deepEqual(s.subarray(archive,archive+2),s.subarray(c+16,c+18));
 close();remove();
 if(mode===2){
  assert.equal(s[27],cost-1);menu(to,true,0x72);close();win();
  assert.equal(s[27],cost);
 }
 const earned=Buffer.from(s.subarray(c+16,c+18));
 assert.equal(menu(to,false,0x70),cost);
 assert.equal(menu(to,true,0x70),cost);
 assert.deepEqual(s.subarray(c+16,c+18),s.subarray(dest,dest+2));
 assert.deepEqual(s.subarray(archive,archive+2),earned);
 const equip=sourceEquip(data,s,actor,3,0);
 record('E',equip.state,0,equip.result);
 if(equip.result===1){menu(old,true,0x71);close();remove();}
 else assert.equal(equip.result,0x6f);
 win();seal();
 const second=Buffer.from(s.subarray(c+16,c+18));
 assert.deepEqual([...second],[mode===3?d+1:2,0]);
 const price=menu(old,true,0x70);
 assert.equal(price,Math.max(0,d-earned[0]));
 if(mode!==3)assert.equal(s[27],0);
 assert.deepEqual(s.subarray(dest,dest+2),second);
 assert.deepEqual(s.subarray(c+16,c+18),earned);
 assert.equal(s[c],old);
 seal();
 return {start,steps,actor,accepted:equip.result===1};
}

function* scenarios(){
 for(let old=0;old<22;old++){
  const id=weapon(old);
  for(let mode=0;mode<4;mode++)yield journey(old,mode,id);
 }
}

test('BB49 growth survives open, refusal, cancel, actual change, second victory and return',async t=>{
 const runs=[...scenarios()],accepted=runs.filter(r=>r.accepted).length;
 assert.ok(accepted>0&&accepted<runs.length);
 t.diagnostic(runs.length+' round trips, old weapon accepted '+accepted+', rejected '+(runs.length-accepted));
 if(!process.env.FF3_HOST_CC)return;
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-job-cycle-'));
 try{
  const assets=livePartyAssets(data),exit=await fs.readFile(ROOT+'/src/battle-defeat-video.c','utf8');
  // Limit the host fixture to complete settlement helpers. The next
  // block can contain paired-only SM83 assembly and an open #ifdef.
  const settlement=exit.match(/^static void (?:settle_party|consolidate)\([^)]*\)\{[\s\S]*?^\}/gm)??[];
  assert.equal(settlement.length,2);
  const menu=await fs.readFile(ROOT+'/src/field-menu.c','utf8');
  const menuFns=menu.match(/^static (?:uint8_t \*member|void clear_pose)\([^)]*\)\s*\{[^}]*\}/gm)??[];
  assert.equal(menuFns.length,2);
  await fs.writeFile(path.join(dir,'field-job-assets.h'),fieldJobAssets(data).header);
  await fs.writeFile(path.join(dir,'state-assets.h'),stateAssets(data).header);
  await fs.writeFile(path.join(dir,'battle-victory-assets.h'),victoryHeader(data));
  await fs.writeFile(path.join(dir,'job.c'),`#include <stdio.h>
#include "battle-victory.c"
#include "battle-party.h"
#include "battle-ailment.h"
#include "battle-equipment.h"
#include "field-jobs.h"
const uint8_t equipment_properties[]={${[...assets.equipment_properties]}};
static const uint8_t mods[]={${[...assets.live_party_modifiers]}},pos[]={${position}};
static uint8_t ff3_game_state[1024];
#define state ff3_game_state
${menuFns.join('\n')}
#undef state
static struct {uint8_t map[256];} battle_workspace;
static void ff3_native_service(void){}
${settlement.join('\n')}
int main(void){
 FILE*in=fopen("steps.bin","rb"),*out=fopen("result.bin","wb");
 uint8_t *s=ff3_game_state,op[2],actor=0,opened=0;
 if(!in||!out)return 1;
 while(fread(op,1,2,in)==2){
  uint8_t a=op[1],result=0,price=0;
  if(opened&&op[0]!='A'&&op[0]!='X')return 8;
  switch(op[0]){
   case 'I':actor=a;if(fread(s,1,1024,in)!=1024)return 2;continue;
   case 'V':{
    uint8_t i,records[256],slots[4]={255,255,255,255};
    Ff3Victory v={0};FF3BattleRng rng={0};
    slots[actor]=0;ff3_party_count_slots(v.uses,slots);
    for(i=0;i<4;i++){
     uint8_t *c=s+256+i*64,*r=records+i*64;
     ff3_ailment_enter(r,c);ff3_equipment_update(c,c+256,r);
     v.status[i]=r[1];v.multiplier[i]=mods[c[0]*5+4];
    }
    v.ids[0]=2;v.counts[0]=1;
    if(!tally(&v,&rng,s))return 3;
    while(advance(&v,&rng,s)){}
    settle_party(records);consolidate();break;
   }
   case 'C':clear_pose();break;
   case 'U':result=ff3_jobs_unequip(s,actor,FF3_JOBS_ALL);break;
   case 'E':result=ff3_field_equip(s,actor,3,a);break;
   case 'S':ff3_state_seal(s,pos);if(!ff3_state_valid(s))return 4;break;
   case 'X':if(!opened)return 9;ff3_jobs_close(s,actor);opened=0;break;
   case 'A':case 'B':
    if(!opened&&!ff3_jobs_open(s,actor))return 5;
    price=ff3_jobs_cost(s,actor,a);result=ff3_jobs_check(s,actor,a);
    if(op[0]=='A'&&ff3_jobs_apply(s,actor,a)!=(result==0x70))return 6;
    opened=op[0]!='A'||result!=0x70;break;
   default:return 7;
  }
  fputc(result,out);fputc(price,out);fwrite(s,1,1024,out);
 }
 return fclose(in)||fclose(out);
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'job.exe':'job';
  const files=['job.c',...['game-state','field-jobs','battle-party','battle-equipment-stats','battle-ailment'].map(f=>ROOT+'/src/'+f+'.c')];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))
   ?['/nologo','/std:c11','/DSTATE_HOST','/I.','/I'+ROOT+'/src',...files,'/Fe:'+exe]
   :['-std=c11','-DSTATE_HOST','-I.','-I'+ROOT+'/src',...files,'-o',exe];
  execFileSync(cc,args,{cwd:dir});
  const chunks=runs.flatMap(r=>[Buffer.from(['I'.charCodeAt(0),r.actor]),r.start,...r.steps.map(s=>Buffer.from([s.op.charCodeAt(0),s.arg]))]);
  await fs.writeFile(path.join(dir,'steps.bin'),Buffer.concat(chunks));
  execFileSync(path.join(dir,exe),[],{cwd:dir});
  const results=await fs.readFile(path.join(dir,'result.bin'));
  let offset=0;
  for(const [k,run] of runs.entries())for(const {op,expected} of run.steps){
   const i=expected.findIndex((v,i)=>v!==results[offset+i]);
   assert.equal(i,-1,'journey '+k+' op '+op+' byte '+(i-2));
   offset+=expected.length;
  }
  assert.equal(offset,results.length);
  t.diagnostic(offset/1026+' host C snapshots with cost, result and 1,024 state bytes');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
