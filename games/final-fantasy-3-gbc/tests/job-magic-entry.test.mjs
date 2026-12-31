import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {battleCpu} from '../tools/battle-placement-source.mjs';
import {segment,sourceInitialState,stateAssets} from '../tools/state-source.mjs';
import {fieldJobAssets,sourceJobChange,sourceMenuClear} from '../tools/field-jobs-source.mjs';
import {equipmentProperties} from '../tools/battle-equipment-source.mjs';
import {livePartyOriginal} from '../tools/live-party-source.mjs';
import {selectionTables,targetEnvironment,sourceAutoTargets,sourceTarget} from '../tools/battle-select-source.mjs';
import {learnedSpellAssets} from '../tools/live-command-assets.mjs';
import {originalSpellMenu} from '../tools/job-magic-entry-source.mjs';
import {Q,commandCastAssets,commandCastSeed,sourceCommandCast} from '../tools/battle-command-cast-source.mjs';
import {sourceItemUse} from '../tools/battle-item-use-source.mjs';
import {sourceInventory} from '../tools/battle-items-source.mjs';
import {C} from '../tools/battle-status-cast-source.mjs';
import {sharedCalls} from '../tools/rpg-catalog.mjs';
import {physicalRng} from '../tools/battle-physical-source.mjs';

const {data}=await input();
function change(state,actor,to){
 const next=sourceJobChange(data,state,actor,to);
 assert.equal(next.check,0x70);
 return sourceMenuClear(data,next.state);
}
function prepare(actor,old,mask,status,empty){
 const p=256+64*actor;
 let s=sourceInitialState(data,0);
 s[27]=255;s[33]=31;s[p+1]=98;s.fill(0,p+256,p+263);
 s=change(s,actor,old);s[27]=255;
 for(let l=0;l<8;l++)s[p+48+2*l]=empty?0:s[p+49+2*l];
 s.fill(mask,p+263,p+271);s[p+2]=status;
 return s;
}
function reference(state,actor,flags=0){
 const {records}=livePartyOriginal(data,state);
 return originalSpellMenu(data,state,records,actor,flags);
}
test('B646, B74A and B877 separate sealed magic, wrong job, no MP and unlearned slots',()=>{
 const mage=prepare(1,4,1,0,false);
 const page=reference(mage,1);
 assert.equal(page.rows.at(-1).slots[0].valid,true);
 assert.equal(page.rows.at(-1).slots[1],null);
 assert.equal(reference(mage,1,64).blocked,'battle');
 // B88D is a distinct Mini-specific ban in the original; it is not a
 // class denial and must not replace the spell-school icon.
 const mini=prepare(0,3,32,0,false);
 assert.deepEqual([0,16].map(flags=>{
  const slot=reference(mini,0,flags).rows.at(-2).slots[0];
  return [slot.id,slot.allowed,slot.valid];
 }),[[47,true,true],[47,true,false]]);
 const white=change(mage,1,3),denied=reference(white,1).rows.at(-1);
 assert.ok(denied.mp>0&&!denied.slots[0].allowed);
 const fighter=change(white,1,1);
 assert.equal(reference(fighter,1).blocked,'job');
 const back=change(fighter,1,4),row=reference(back,1).rows.at(-1);
 assert.ok(row.max>0&&row.mp===0&&row.slots[0].allowed&&!row.slots[0].valid);
 assert.deepEqual(back.subarray(583,591),mage.subarray(583,591));
});

// FF is both the empty slot and C8 + the level-one summon. B8DF sets a
// separate actor bit for 9C88 to distinguish them. Re-entry clears just
// that bit. Leave an earlier reservation in place throughout the check.
function alias(actor){
 const c=battleCpu(data,0x1a),m=c.m,other=128>>((actor+3)%4);
 m.set([0x75,0x75],0x5b);m[0x52]=actor;m[0x5f]=actor*64;m[0x7be1]=other;
 c.push(55);segment(c,0xb8d1,0xb8ee);
 const cmd=m[0x78cf+actor],action=m[0x7575+actor*64+46],bits=m[0x7be1];
 assert.equal(cmd,255);assert.equal(action,255);assert.equal(bits,other|(128>>actor));
 m[0x52]=actor;m[0x1a]=m[0x1b]=m[0x7ce8]=0;
 segment(c,0x9c10,0x9c1d);assert.equal(c.a,cmd);
 segment(c,0x986f,0x987e);assert.equal(m[0x7be1],other);
 segment(c,0x9c10,0x9c95);
 return Buffer.from(actor<3?[cmd,action,bits,other]:[cmd,action,bits]);
}
test('B8DF and 9C88 distinguish spell 55 from an empty selection until cancellation',()=>{
 for(let actor=0;actor<4;actor++)alias(actor);
});

// B9F0 checks only stone/death, including an otherwise active jumper.
function automatic(mask){
 const records=Buffer.alloc(768);
 for(let i=0;i<8;i++){
  records[257+64*i]=(mask&(128>>i))?0:i%2?128:64;
  records[258+64*i]=1;
 }
 return sourceAutoTargets(data,records);
}
// Drive left and right past the edge, then confirm. Single-only commands
// must reject the group cursor. Exercise both directions of back attack.
function directions(flags,back){
 const e=targetEnvironment(data,0,255,back),start=sourceTarget(data,e,Buffer.alloc(11),flags,{begin:true});
 return Buffer.concat([start,...[64,128].map(key=>{
  let s=start;
  for(let i=0;i<6;i++)s=sourceTarget(data,e,s,key);
  return sourceTarget(data,e,s,1);
 })]);
}

// Each learned mask covers at most three slots. Combined they visit all
// seven spell bits on each level and the empty positions beside summons.
function menus(){
 const runs=[],valid=new Set(),denied=new Set(),auto=automatic(0x9f);
 const paths=Array.from({length:8},(_,i)=>directions(i&3,i>=4));
 for(let job=0;job<22;job++)for(const [k,mask] of [7,56,64,7].entries()){
  const actor=(job+k)%4,old=job===20?18:20;
  const start=prepare(actor,old,mask,[16,32,8,0][k],k===3);
  let s=start;
  const output=[];
  for(const to of [job,old]){
   s=change(s,actor,to);
   const q=reference(s,actor),p=256+actor*64;
   output.push(...q.commands,...s.subarray(p+48,p+64),...s.subarray(p+263,p+271),q.rows.length);
   for(const {level,mp,max,slots} of q.rows){
    output.push(level,mp,max);
    for(const x of slots)output.push(!x?255:x.id|(x.allowed?0:128));
    for(const x of slots){
     const mode=x?.mode??0;
     if(mode)valid.add(x.id);
     if(x&&!x.allowed)denied.add(x.id);
     output.push(mode,mode?x.id:255,mode===6?x.target:0);
     if(mode===9)output.push(...auto);
     if(mode===6)output.push(...paths[x.target+(actor%2)*4]);
    }
   }
  }
  runs.push({actor,job,start,expected:Buffer.from(output)});
 }
 assert.equal(valid.size,56,'every spell must reach its target or reserve path');
 assert.equal(denied.size,56,'every spell must encounter a wrong-job case');
 return runs;
}

// Check dispatch after a real job change. Keep the original enemy fixture.
// 9F33 spends MP before AF77 can report silence or toad. A101 selects
// a summon variant from the new job and the current RNG cursor.
function casts(){
 const runs=[];
 for(const job of [4,15,19,20])for(const counter of [0,73,130])for(const status of [0,16,32]){
  const actor=(job+counter)%4,at=64*actor,level=2;
  const id=job===4?35:41;
  const s=change(prepare(actor,job===20?18:20,id===35?1:64,status,false),actor,job);
  const {records}=livePartyOriginal(data,s);
  assert.equal(originalSpellMenu(data,s,records,actor).rows.find(x=>x.level===3).slots[0].valid,true);
  const b=commandCastSeed(data,id,{actor,enemy:id===35,mask:id===35?128:0});
  b.set(s.subarray(256,512),Q.party);b[Q.level]=level;
  b.set(records.subarray(at,at+44),at);
  const counters=[17,counter,239],r=sourceCommandCast(data,b,counters);
  assert.equal(r.ok,1);assert.equal(r.state[at+9],b[at+9]-1);
  runs.push({job,status,initial:b,counters,expected:Buffer.concat([r.state,r.counters])});
 }
 return runs;
}

// A fighter without MP can still cast from the bag. Reserve the only
// sword at B5C6 and return it at 8374 before running the real 9DE4.
function flameSwordCasts(){
 const actor=3,at=actor*64,runs=[],jobs=[];
 const {spell}=sharedCalls(data).find(x=>x.id===43);
 assert.equal(spell,49);
 for(let job=0;job<22;job++){
  const use=sourceItemUse(data,43,job);
  if(!use.valid)continue;
  jobs.push(job);
  const party=change(prepare(actor,4,0,0,false),actor,job),{records}=livePartyOriginal(data,party);
  for(const mask of [128,255])for(const counter of [0,73]){
   const b=commandCastSeed(data,spell,{actor,enemy:true,mask,item:use.item}),counters=[17,counter,239];
   b.set(party.subarray(256,512),Q.party);b.set(records.subarray(at,at+44),at);
   b[Q.bag+32]=1;b[Q.level]=255;
   if(mask===255)b[at+48]|=64;
   b[at+44]=actor;b[at+46]=0;
   const bag=Buffer.alloc(72);bag.set(b.subarray(Q.bag,Q.bag+64));
   const held=sourceInventory(data,bag,3,Buffer.of(0,actor)).state;
   const reserved=Buffer.from(b);reserved[Q.operation]=1;
   reserved.set(held.subarray(0,64),Q.bag);reserved[at+63]=held[64];
   reserved[at+44]|=use.actionFlags;reserved[at+46]=use.item;
   const ready=sourceCommandCast(data,reserved,counters);
   assert.equal(ready.ok,1);ready.state[Q.operation]=0;
   const r=sourceCommandCast(data,ready.state,ready.counters),v=r.state.subarray(Q.cast);
   assert.equal(r.ok,1);
   assert.deepEqual([...v.subarray(C.spell,C.hit)],[49,1,43,1,mask]);
   assert.equal(v[C.hit]!==0,counter===73);
   if(v[C.hit])assert.equal(v.readUInt16LE(C.numbers),b.readUInt16LE(259)-r.state.readUInt16LE(259));
   assert.deepEqual(r.state.subarray(Q.bag,Q.bag+64),bag.subarray(0,64));
   assert.deepEqual(r.state.subarray(at+7,at+15),b.subarray(at+7,at+15));
   runs.push({job,status:'sword '+mask+'/'+counter,initial:b,counters,
    expected:Buffer.concat([held.subarray(0,65),r.state,r.counters])});
  }
 }
 assert.deepEqual(jobs,[1,7,21]);
 return runs;
}

// Compile the actual banked menu routines with an in-memory bus in place
// of WRAM bank switches. Graphics transfers are checked in the Mesen run.
async function harness(){
 const src=await fs.readFile(ROOT+'/src/battle-live-menu.c','utf8');
 function section(start,end){
  const p=src.indexOf(start),q=src.indexOf(end,p);
  assert.ok(p>=0&&q>p,start);
  return src.slice(p,q);
 }
 return `#include <stdio.h>
#include <string.h>
#include "field-jobs.h"
#include "battle-select.h"
#include "battle-select-tables.h"
#include "battle-command-cast.h"
#include "battle-collection.h"
#include "battle-ailment.h"
const uint8_t equipment_properties[]={${[...equipmentProperties(data).bytes]}};
${learnedSpellAssets(data)}
${section('typedef struct {Ff3Target target;', 'extern Ff3EntryTail')}
static uint8_t ff3_game_state[1024],menu_enabled,menu_error,native_argument,native_request;
static Ff3BattleResult battle;
static Ff3Party ui;
static Ff3Fight fight;
static const uint8_t fixture[]={${[...targetEnvironment(data,0)]}};
static Ff3TargetEnv targets;
#define env (&targets)
static void environment(void){memcpy(env,fixture,sizeof(*env));targets.back=ui.actor&1;}
static uint8_t move(uint16_t at,void*dest,uint8_t n,uint8_t write){
 if(write||at+n>sizeof(battle))return 0;
 memcpy(dest,(uint8_t*)&battle+at,n);return 1;
}
static uint8_t collect(uint8_t op,uint8_t a,uint8_t b,uint8_t c){
 uint8_t arg[]={a,b,c};
 if(!ff3_collection(&battle,&fight,ff3_game_state+192,&ui,op,arg))menu_error=2;
 return !menu_error;
}
static void step(uint8_t actor,uint8_t back){}
static void show(void){}
static void ff3_party_refresh_present(void){}
static uint8_t closed;
static void ff3_live_ui_restore(void){closed++;}
static uint8_t ff3_live_item_open(void){return 1;}
static uint8_t ff3_live_ui_spells(const uint8_t*rows,uint8_t focus){return 1;}
${section('static uint8_t spell_row(', '/* 34/9951')}
static void open_book(Menu*menu,uint8_t actor){
 Menu m=*menu;uint8_t i,raw,cmd=21;
 if(!collect(3,m.row,cmd,0))return;
 ${section('else if(cmd==21){','else if(cmd==20)')}
done:*menu=m;
}
static void monsters(uint8_t mask){
 for(uint8_t i=0;i<8;i++){
  battle.records[4+i][1]=(mask&(128>>i))?0:i%2?128:64;
  battle.records[4+i][2]=1;
 }
}
static int probe(FILE*out,uint8_t actor,uint8_t job){
 uint8_t *c=ff3_game_state+256+64*actor,*cmd=(uint8_t*)ff3_job_commands+4*job;
 uint8_t i,y,x,row[6],*r=battle.records[actor],mp[8],slot;
 Menu m={0},current;
 if(!ff3_jobs_open(ff3_game_state,actor)||!ff3_jobs_apply(ff3_game_state,actor,job))return 2;
 c[2]&=254; /* A654 on main-menu exit */
 memset(&battle,0,sizeof(battle));memset(&ui,0,sizeof(ui));
 monsters(0x9f);ff3_ailment_enter(r,c);memcpy(mp,r+7,8);
 fwrite(cmd,1,4,out);fwrite(c+48,1,16,out);fwrite(c+263,1,8,out);
 for(slot=0;slot<4&&cmd[slot]!=21;slot++);
 if(slot==4){fputc(0,out);return 0;}
 ui.actor=actor;ui.phase=FF3_PARTY_SELECT;
 battle.flags=64;menu_enabled=1;native_argument=0;m.row=slot;open_book(&m,actor);
 if(menu_error||menu_enabled!=1||m.row||native_argument!=6||ui.actor!=actor)return 3;
 battle.flags=0;m.row=slot;open_book(&m,actor);
 if(menu_error||menu_enabled!=9||m.target.ad>7||((uint8_t*)&m.target)[4]!=33)return 4;
 fputc(m.target.ad+1,out);
 for(y=0;y<=m.target.ad;y++){
  if(y)spell_key(&m,actor,32);
  if(!spell_row(actor,m.target.ad-y,row))return 5;
  fwrite(row,1,6,out);
  for(x=0;x<3;x++){
   Ff3Party previous=ui;
   current=m;menu_enabled=9;native_argument=native_request=0;
   for(i=0;i<x;i++)spell_key(&current,actor,128);
   if(((uint8_t*)&current.target)[4]!=33+36*x)return 16;
   if(row[3+x]==47&&row[1]){
    Menu trial=current;
    battle.flags=16;spell_key(&trial,actor,1);battle.flags=0;
    if(menu_error||menu_enabled!=9||native_argument!=6||native_request!=7||
       memcmp(&trial,&current,sizeof(trial))||memcmp(&ui,&previous,sizeof(ui)))return 17;
   }
   closed=native_argument=native_request=0;
   spell_key(&current,actor,1);
   if(menu_error||memcmp(mp,r+7,8))return 6;
   if(menu_enabled!=9&&(native_argument!=5||native_request!=7))return 18;
   if(menu_enabled==9){
    if(native_argument!=6||native_request!=7||memcmp(&ui,&previous,sizeof(ui)))return 7;
    fputc(0,out);fputc(255,out);fputc(0,out);
   }else if(menu_enabled==6){
    uint8_t id=current.row;
    if(closed!=(id==10||id==24||id==38||id==52))return 19;
    fputc(6,out);fputc(id,out);fputc(current.target.b3|(current.target.ae?2:0),out);
    fwrite(&current.target,1,11,out);
    for(i=0;i<2;i++){
     Ff3Target state=current.target;
     for(uint8_t k=0;k<6;k++)ff3_target_input(&state,env,i?128:64);
     ff3_target_input(&state,env,1);fwrite(&state,1,11,out);
    }
   }else{
    if(menu_enabled!=1||ui.actor!=actor+1||ui.selected[actor]||closed!=1)return 8;
    fputc(r[48]?9:1,out);fputc(r[46]-200,out);fputc(0,out);
    if(r[48])fwrite(r+47,1,2,out);else if(r[47])return 20;
    if(ui.magic!=(r[46]==255?(128>>actor):0))return 13;
    ui=previous;memset(r+46,0,3);
   }
  }
 }
 menu_enabled=9;spell_key(&m,actor,2);
 if(menu_error||menu_enabled!=1||m.row||ui.actor!=actor||memcmp(mp,r+7,8))return 9;
 return 0;
}
int main(void){
 FILE*in=fopen("steps.bin","rb"),*out=fopen("result.bin","wb");
 uint8_t actor,jobs[2],i;
 FF3BattleRng rng={{${[...physicalRng(data)]}}};
 struct {Ff3BattleResult result;Ff3StatusCast cast;Ff3BattleCommand command;uint8_t bag[64],level,running,operation,party[256];} s;
 if(!in||!out||sizeof(s)!=1231)return 1;
 for(actor=0;actor<4;actor++){
  memset(&battle,0,sizeof(battle));memset(&ui,0,sizeof(ui));
  battle.records[actor][7]=1;ui.actor=actor;ui.phase=FF3_PARTY_SELECT;
  ui.magic=128>>((actor+3)%4);
  if(!collect(3,1,21,0)||!collect(9,55,0,0)||ui.actor!=actor+1)return 14;
  fputc(ui.command[actor],out);fputc(battle.records[actor][46],out);fputc(ui.magic,out);
  /* After the last caster there is no next actor to press B. */
  if(actor<3){
   if(!collect(2,0,0,0)||ui.actor!=actor||battle.records[actor][46]||battle.records[actor][7]!=1)return 15;
   fputc(ui.magic,out);
  }
 }
 for(int mask=0;mask<256;mask++){
  Ff3Target state={0};
  monsters(mask);
  if(!auto_enemies(&state))return 21;
  fwrite(&state.b4,1,2,out);
 }
 while((actor=fgetc(in))!=255){
  jobs[0]=fgetc(in);
  if(fread(ff3_game_state,1,1024,in)!=1024)return 10;
  jobs[1]=ff3_game_state[256+64*actor];
  for(i=0;i<2;i++){int rc=probe(out,actor,jobs[i]);if(rc)return rc;}
 }
 while(fread(&s,1,sizeof(s),in)==sizeof(s)){
  if(fread(rng.counter,1,3,in)!=3)return 11;
  if(s.bag[0]==43){
   Ff3Party p={0};uint8_t *a=s.result.records[3];
   p.actor=3;p.phase=FF3_PARTY_SELECT;p.command[3]=20;
   if(!ff3_collection_item(&s.result,&fight,s.bag,NULL,&p,0,a[47],a[48]))return 22;
   fwrite(s.bag,1,64,out);fputc(a[63],out);
   if(!ff3_collection(&s.result,&fight,s.bag,&p,5,NULL))return 23;
  }
  if(!ff3_command_cast(&s.result,&rng,&fight,&s.command,&s.cast,s.bag,s.level,s.party))return 12;
  fwrite(&s,1,sizeof(s),out);fwrite(rng.counter,1,3,out);
 }
 return fclose(in)||fclose(out);
}`;
}

if(process.env.FF3_HOST_CC)test('field job change → first spell list, bag weapon cast, confirmation, MP spending and return to prior job',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-spell-entry-'));
 try{
  for(const [file,text] of Object.entries({
   'menu.c':await harness(),'field-job-assets.h':fieldJobAssets(data).header,
   'command-cast-assets.h':commandCastAssets(data).header,'state-assets.h':stateAssets(data).header,
   'battle-select-tables.h':selectionTables(data).header
  }))await fs.writeFile(path.join(dir,file),text);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'menu.exe':'menu';
  const files=['menu.c',...['game-state','field-jobs','battle-equipment-stats','battle-select','battle-party','battle-collection',
   'inventory','battle-physical','battle-ailment','battle-status-cast','battle-command-cast'].map(f=>ROOT+'/src/'+f+'.c')];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))
   ?['/nologo','/std:c11','/DSTATE_HOST','/DFF3_PAIRED','/I.','/I'+ROOT+'/src',...files,'/Fe:'+exe]
   :['-std=c11','-DSTATE_HOST','-DFF3_PAIRED','-I.','-I'+ROOT+'/src',...files,'-o',exe];
  execFileSync(cc,args,{cwd:dir,stdio:'inherit'});
  const plans=menus(),attacks=casts(),swords=flameSwordCasts();
  await fs.writeFile(path.join(dir,'steps.bin'),Buffer.concat([
   ...plans.flatMap(p=>[Buffer.from([p.actor,p.job]),p.start]),Buffer.of(255),
   ...[...attacks,...swords].flatMap(p=>[p.initial,Buffer.from(p.counters)])
  ]));
  execFileSync(path.join(dir,exe),[],{cwd:dir});
  const result=await fs.readFile(path.join(dir,'result.bin'));
  const queued=Buffer.concat([0,1,2,3].map(alias));
  assert.deepEqual(result.subarray(0,queued.length),queued,'op 9 / spell 55 and cancellation');
  let at=queued.length;
  for(let mask=0;mask<256;mask++,at+=2)
   assert.deepEqual(result.subarray(at,at+2),automatic(mask),'B9F0 available enemy mask '+mask);
  for(const {expected,job,status} of [...plans,...attacks,...swords]){
   const i=expected.findIndex((v,i)=>result[at+i]!==v);
   assert.equal(i,-1,'job '+job+' '+(status===undefined?'spell book':'cast status '+status)+' byte '+i+' got '+result[at+i]+' expected '+expected[i]);
   at+=expected.length;
  }
  assert.equal(result.length,at);
  t.diagnostic(plans.length+' spell-book round trips, '+attacks.length+' ordinary and summon dispatches, '+swords.length+' bag sword casts');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
