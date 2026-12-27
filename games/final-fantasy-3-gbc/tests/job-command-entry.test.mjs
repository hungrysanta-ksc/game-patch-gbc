import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {sourceInitialState,stateAssets} from '../tools/state-source.mjs';
import {fieldJobAssets,sourceJobChange,sourceMenuClear} from '../tools/field-jobs-source.mjs';
import {livePartyAssets} from '../tools/live-party-source.mjs';
import {battleCpu} from '../tools/battle-placement-source.mjs';
import {selectionTables,sourceTarget,targetEnvironment} from '../tools/battle-select-source.mjs';
import {terrainJobHeader} from '../tools/battle-terrain-job-source.mjs';

const {data}=await input(),tables=selectionTables(data),initial=sourceInitialState(data,0);
const control=[targetEnvironment(data,0),targetEnvironment(data,0,255,true)];

// 9A69 reads ($57),Y after AB8F and A654. Keep the table, selected
// slot and actual dispatch in one CPU, including A848 vs A9AB targeting.
function route(s,actor,slot,back){
 const c=battleCpu(data,0x1a),m=c.m;
 m.set(s,0x6000);m.set([0,0x61,0,0x62,0x75,0x75],0x57);
 m[0x5f]=actor*64;m[0x52]=actor;m[0x78ba]=back?0x88:0;
 m[0x7ce3]=0; // AAC3 grass, AA44 targets all without RNG
 function until(start,...stops){
  c.pc=start;
  for(let i=0;i<500;i++){if(stops.includes(c.pc))return c.pc;c.step();}
  throw Error('Unexpected command path at '+c.pc.toString(16));
 }
 until(0x9a69,0x9a98);
 const shown=Buffer.from(m.subarray(0x7400,0x7404));
 m[0x23]=slot;
 const stop=until(0x99c6,0xa850,0xa9b1,0x99fd,0xadaf,0xb646);
 const manual=stop===0xa850||stop===0xa9b1;
 const cmd=m[0x78cf+actor],keys=Array(slot).fill(32).concat(1);
 const off=0x7575+actor*64+46;
 let cancelled=255;
 if(manual){
  const env=control[back],begin=()=>sourceTarget(data,env,Buffer.alloc(11),0,{begin:true});
  // Confirm that B does not advance and the next command starts at the
  // top. 9949 calls 8966 even if a nonzero slot had opened the target.
  keys.push(2);
  m.set(sourceTarget(data,env,begin(),2).subarray(7,9),0xb4);
  until(stop+3,0x99fd);assert.equal(m[0x52],actor);
  assert.deepEqual([...m.subarray(off,off+3)],[0,0,0]);
  until(0x9949,0x8987);cancelled=m[0x23];assert.equal(cancelled,0);
  keys.push(...Array(slot).fill(32),1);m[0x23]=slot;
  until(0x99c6,stop);
  let t=begin();
  if(actor&1){
   const toward=back?64:128;
   t=sourceTarget(data,env,t,toward);assert.ok(t[1]&240);keys.push(toward);
  }
  keys.push(1);m.set(sourceTarget(data,env,t,1).subarray(7,9),0xb4);
  if(until(stop+3,0x99fd,stop)===stop){
   // Jump rejects a friendly target and reopens the selector.
   assert.equal(cmd,8);keys.push(1);
   m.set(sourceTarget(data,env,begin(),1).subarray(7,9),0xb4);
   until(stop+3,0x99fd);
  }
 }
 const last=stop===0xadaf?5:stop===0xb646?9:actor===3?3:1;
 const expected=Buffer.from([...shown,cmd,m[0x7ac3+actor],...m.subarray(off,off+3),m[0x52],cancelled,last]);
 return {expected,keys,manual};
}

test('AB8F to 9A69 and 99C6 uses the new job in all four positions and both orientations',async t=>{
 const inputs=[],answers=[],cmds=new Set();
 let cancels=0;
 for(let job=0;job<22;job++)for(let actor=0;actor<4;actor++){
  const s=Buffer.from(initial);
  s[33]=31;s[27]=255;
  for(let i=0;i<4;i++){
   const p=256+64*i;
   s[p]=job===16?8:16;s[p+1]=39;s[p+2]=i<actor?128:0;
   s.fill(0,p+256,p+263);
   if(i<actor)s.writeUInt16LE(0,p+12); // 986F skips KO predecessors
  }
  const changed=sourceJobChange(data,s,actor,job);
  assert.equal(changed.check,0x70);
  const next=sourceMenuClear(data,changed.state);
  inputs.push(Buffer.from([actor,job]),s);answers.push(next);
  for(const back of [0,1])for(let slot=0;slot<4;slot++){
   const {expected,keys,manual}=route(next,actor,slot,back);
   assert.equal(expected[4],expected[slot]);
   assert.equal(expected[5],slot);
   if(expected[4]<20)assert.equal(expected[6],expected[4]);
   if(manual)cancels++;
   cmds.add(expected[4]);inputs.push(Buffer.from([keys.length,...keys]));answers.push(expected);
  }
 }
 assert.equal(cancels,208);
 assert.deepEqual([...cmds].sort((a,b)=>a-b),[4,5,6,7,8,11,12,13,14,15,16,17,18,20,21]);
 t.diagnostic('88 changes, 704 dispatches, '+cancels+' cancellations and re-selections');
 if(!process.env.FF3_HOST_CC)return;
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-first-command-'));
 const file=n=>path.join(dir,n);
 try{
  const read=n=>fs.readFile(ROOT+'/src/'+n+'.c','utf8').then(s=>s.replaceAll('\r\n','\n'));
  const menu=await read('battle-live-menu'),field=await read('field-menu');
  const select=(s,begin,end)=>{
   const a=s.indexOf(begin),b=s.indexOf(end,a+1);assert.ok(a>=0&&b>a,begin);return s.slice(a,b);
  };
  const pose=field.match(/^static (?:uint8_t \*member|void clear_pose)\([^)]*\)\s*\{[^}]*\}/gm);
  assert.equal(pose.length,2);
  await fs.writeFile(file('steps.bin'),Buffer.concat(inputs));
  await fs.writeFile(file('field-job-assets.h'),fieldJobAssets(data).header);
  await fs.writeFile(file('state-assets.h'),stateAssets(data).header);
  await fs.writeFile(file('battle-select-tables.h'),tables.header);
  await fs.writeFile(file('battle-terrain-job-assets.h'),terrainJobHeader(data));
  // Use the live command and manual-target branches. Simulate WRAM copies
  // and the display sink, stop at the inventory and spell list boundaries.
  await fs.writeFile(file('test.c'),`#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include "field-jobs.h"
#include "battle-equipment.h"
#include "battle-ailment.h"
#include "battle-collection.h"
#include "battle-select.h"
#include "battle-terrain-job.h"
#include "battle-terrain-job-assets.h"
#include "inventory.h"
const uint8_t equipment_properties[]={${[...livePartyAssets(data).equipment_properties]}};
static const uint8_t live_menu_jobs[]={${[...tables.tables.ff3_job_commands]}};
static const uint8_t targets[2][25]={{${[...control[0]]}},{${[...control[1]]}}};
static uint8_t ff3_game_state[1024],shown[4],menu_error,menu_enabled;
uint8_t scene_background,terrain_map;
#define state ff3_game_state
${pose.join('\n')}
#undef state
${select(await read('battle-command-cast'),'uint8_t ff3_command_reservations','/* 34/9FD6')}
${select(await read('battle-terrain-job'),'static uint8_t terrain_id','uint8_t ff3_terrain_execute')}
static Ff3BattleResult battle;
static Ff3Party party;
static Ff3Fight fight;
static Ff3TargetEnv target;
#define ui (&party)
#define env (&target)
static int collect(uint8_t op,uint8_t cmd,uint8_t b,uint8_t d){
 uint8_t args[]={cmd,b,d};FF3BattleRng rng={0};
 if(op==4&&cmd==11&&!ff3_terrain_select(&battle,&rng,args+1))exit(4);
 if(!ff3_collection(&battle,&fight,ff3_game_state+192,ui,op,args))exit(5);
 return 1;
}
static int move(int at,void*p,int n,int write){
 if(at==819&&n==1&&!write){*(uint8_t*)p=0;return 1;}
 if(at<1440||at+n>1440+sizeof(party))exit(6);
 if(write)memcpy((uint8_t*)ui+(at-1440),p,n);
 return 1;
}
static int ff3_live_ui_menu(uint8_t*commands,uint8_t*q,int open,uint8_t*records){
 if(open)memcpy(shown,commands,4);
 return 1;
}
#define ff3_party_copy(bank,src,dst,size) memcpy(dst,src,size)
#define step(actor,dir) ((void)0)
#define hp_records() ((void)0)
#define environment() ((void)0)
#define choose_row(m,a,k) exit(7)
#define ff3_party_refresh_present() ((void)0)
#define ff3_live_item_open() 1
#define ff3_live_items_open(actor) 1
#define spell_page(a,b,c) 1
#define ff3_live_ui_restore() exit(8)
#define item_finish(m,a,k) 0
static struct {uint8_t targets[4];} status_state;
static uint8_t native_argument,native_request;
${select(menu,'static void show(void)','static void environment(')}
${select(menu,'typedef struct {Ff3Target target;','extern Ff3EntryTail')}
static Menu m;
static void button(uint8_t key){
 uint8_t actor=ui->actor,cmd,commands[4],i,raw;
${select(menu,' if(menu_enabled==1){key&=', ' }else if(menu_enabled==10)')}
${select(menu,' }else{\n  environment();ff3_target_input(', ' done:move(1504,')}
 done:return;
}
int main(void){
 FILE *in=fopen("steps.bin","rb"),*out=fopen("answers.bin","wb");
 int actor,job,back,slot,i,n,key,cancel;
 if(!in||!out)return 1;
 /* 991E / 993F first turn, then 80CF clears surprise but keeps rows. */
 for(back=0;back<2;back++){
  memset(&battle,0,sizeof battle);memset(ui,0,sizeof *ui);ui->phase=255;
  battle.first=128|(back<<3);battle.records[4][46]=4;
  collect(6,0,0,0);show();
  if(menu_enabled!=3||ui->phase!=FF3_COLLECTION_CONFIRMED||battle.records[4][46]!=4)return 20;
  for(i=0;i<4;i++)if(battle.records[i][46]||ui->slot[i]!=255)return 21;
  battle.first&=8;ui->phase=255;collect(6,0,0,0);
  if(ui->phase!=FF3_PARTY_SELECT||ui->actor!=0)return 22;
 }
 while((actor=fgetc(in))>=0){
  job=fgetc(in);
  if(fread(ff3_game_state,1,1024,in)!=1024)return 2;
  if(!ff3_jobs_open(ff3_game_state,actor)||!ff3_jobs_apply(ff3_game_state,actor,job))return 3;
  clear_pose();fwrite(ff3_game_state,1,1024,out);
  for(back=0;back<=1;back++)for(slot=0;slot<4;slot++){
   memset(&m,0,sizeof m);memset(ui,0,sizeof *ui);memset(&battle,0,sizeof battle);memset(&fight,0,sizeof fight);
   memcpy(env,targets[back],25);
   for(i=0;i<4;i++)ff3_ailment_enter(battle.records[i],ff3_game_state+256+i*64);
   memset(shown,255,4);ui->phase=255;menu_enabled=1;collect(6,0,0,0);show();fwrite(shown,1,4,out);
   if(ui->actor!=actor)return 9;
   n=fgetc(in);if(n<1)return 12;cancel=255;
   while(n-->0){
    key=fgetc(in);if(key<0||ui->actor!=actor)return 13;button(key);
    if(menu_error)return 10;
    if(key==2){
     if(ui->actor!=actor||ui->command[actor]!=255||menu_enabled!=1||ui->selected[actor])return 11;
     cancel=m.row;
     if(cancel){fprintf(stderr,"job %d actor %d back %d slot %d after B row %d\\n",job,actor,back,slot,cancel);return 14;}
    }
   }
   fputc(ui->command[actor],out);fputc(ui->slot[actor],out);fwrite(battle.records[actor]+46,1,3,out);
   fputc(ui->actor,out);fputc(cancel,out);fputc(menu_enabled,out);
  }
 }
 return fclose(in)||fclose(out);
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'entry.exe':'entry';
  const files=['test.c',...['game-state','field-jobs','battle-equipment-stats','battle-select','battle-party',
   'battle-collection','battle-ailment','inventory'].map(n=>ROOT+'/src/'+n+'.c')];
  const flags=/^cl(\.exe)?$/i.test(path.basename(cc))?
   ['/nologo','/std:c11','/DSTATE_HOST','/DFF3_PAIRED','/I.','/I'+ROOT+'/src',...files,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-DFF3_PAIRED','-I.','-I'+ROOT+'/src',...files,'-o',exe];
  execFileSync(cc,flags,{cwd:dir,stdio:'inherit'});execFileSync(file(exe),[],{cwd:dir});
  const result=await fs.readFile(file('answers.bin'));
  let pos=0;
  for(const [i,expected] of answers.entries()){
   const at=expected.findIndex((v,j)=>result[pos+j]!==v);
   assert.equal(at,-1,'job '+Math.floor(i/36)+' actor '+Math.floor(i/9)%4+' step '+i%9+
    ' byte '+at+' got '+result[pos+at]+' expected '+expected[at]);
   pos+=expected.length;
  }
  assert.equal(result.length,pos);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
