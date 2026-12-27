import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {battleCpu} from '../tools/battle-placement-source.mjs';
import {physicalRng} from '../tools/battle-physical-source.mjs';
import {Q,COMMAND_CAST_BYTES,commandCastAssets,sourceCommandCast} from '../tools/battle-command-cast-source.mjs';
import {animationAssets} from '../tools/battle-animation-source.mjs';
import {stateAssets} from '../tools/state-source.mjs';
import {R,RESULT_BYTES,sourceResult} from '../tools/battle-result-source.mjs';
import {PLAN,turnSeed,sourceTurn} from '../tools/battle-turn-source.mjs';

const {data}=await input(),table=physicalRng(data),spells=new Map(),specialUsers=new Map(),reactions=[],{properties}=commandCastAssets(data).t;
// A4F6 fills a real monster slot including the odds byte at +37 and script.
// Multi-spell tables use the boss cursor policy in these branch probes.
// For single-spell tables leave A732's random slot selection intact.
// No injected selection, effect, or continuation RNG follows the initial state.
for(let id=0;id<256;id++){
 const c=battleCpu(data,0x18);
 c.m[0x7d6b]=id;c.m.set(table,0x7be3);c.a=c.y=0;c.call(0xa4f6);
 const record=Buffer.from(c.m.subarray(0x7675,0x76b5));
 if(record[56]===79)reactions.push(id);
 if(record[55])for(const code of record.subarray(56)){
  const spell=code&127;
  if(spell>=56){
   if(!specialUsers.has(spell))specialUsers.set(spell,new Set());
   specialUsers.get(spell).add(id);
  }
  if(spell!==72)spells.set(spell,{id,code,record});
 }
}
test('A4F6 distinguishes scripted attacks, zero-chance reaction records and item effects',()=>{
 const {itemSpells}=commandCastAssets(data).t;
 assert.deepEqual([...specialUsers].map(([id,users])=>[id,users.size]).sort(([a],[b])=>a-b),
  [[56,1],[57,7],[58,3],[59,6],[61,1],[62,1],[65,1],[66,2],[67,3],[68,6],[69,6],[70,5],[71,1],[72,2],[74,1],[78,3]]);
 assert.deepEqual(reactions,[137,138,143,145,146,147,148]);
 assert.deepEqual([...itemSpells.subarray(14,17)],[63,63,64]);
});
function* scenarios(){
 for(const [spell,{id,code,record}] of spells)for(const state of ['normal','confused','scratch','reflect',...(spell===78?['full']:[])]){
  const b=turnSeed(),confused=state==='confused'||state==='scratch';
  b.set(record,256);b[R.flags]=record.subarray(56).every(n=>n===code)?0:129;b[PLAN+1]=record.subarray(56).indexOf(code)+1;b[PLAN+2]=id;
  b[258]=confused?32:0;b[R.actor]=4;
  // Keep a second monster for confused attacks and supportive spells.
  b[322]=128;b[R.remaining]=2;
  for(let i=2;i<8;i++){b[257+i*64]=128;b[R.types+i]=255;}
  if(state==='full'){b.fill(0,R.types,R.types+6);b[R.remaining]=6;for(let i=2;i<6;i++)b[257+i*64]=0;}
  if(state==='reflect')for(let i=0;i<4;i++)b[38+i*64]=1;
  const all=!!(properties[spell*8+5]&64);
  if(state==='scratch'&&all)continue;
  let found=false;
  for(let h=0;h<256;h++){
   const rng=[17,h,239],turn=sourceTurn(data,b,rng,table),mask=turn.state[303];
   if(!(turn.state[300]&16))continue;
   // A9CE can choose slot 12. FD20 then reads $3D at X=8.
   if(state==='scratch'?mask!==0x3d:mask===0x3d)continue;
   assert.equal(turn.state[302],spell);
   assert.equal(!!(turn.state[304]&128),confused||[12,19,26,38,78].includes(spell));
   const inCast=Buffer.alloc(COMMAND_CAST_BYTES);
   inCast.set(turn.state.subarray(0,RESULT_BYTES));inCast[Q.level]=255;
   const cast=sourceCommandCast(data,inCast,turn.counters,table),tag=[spell,id,state,h].join('/');
   assert.equal(cast.ok,1,tag);
   if(state==='full'||(spell===67&&cast.state[Q.cast+48]===68))assert.equal(cast.state[Q.command+6],255,tag);
   else assert.equal(cast.state[Q.command+6],spell|128,tag);
   assert.equal(cast.state[Q.command+3],128|((turn.state[304]&128)>>1),tag);
   if(state==='scratch'&&spell!==78)assert.equal(cast.state[Q.command+4],0,tag);
   const finish=sourceResult(data,cast.state.subarray(0,RESULT_BYTES),0,cast.counters,table);
   yield {tag,input:Buffer.concat([b.subarray(0,RESULT_BYTES),b.subarray(PLAN),Buffer.from(rng)]),
    expected:Buffer.concat([turn.state.subarray(0,RESULT_BYTES),turn.state.subarray(PLAN),turn.counters,
     cast.state,cast.counters,finish.state])};
   found=true;break;
  }
  assert.ok(found,'No roll for '+[id,spell,state]);
 }
}
const cases=[...scenarios()];
test('A4F6 monster scripts feed A732 and 9DE4 even when confusion redirects ordinary spells',()=>{
 assert.deepEqual([...spells.keys()].sort((a,b)=>a-b),[0,1,2,3,7,8,9,12,14,19,21,26,28,29,30,31,33,35,36,37,38,42,43,44,46,49,50,51,56,57,58,59,61,62,65,66,67,68,69,70,71,74,78]);
 assert.equal(cases.length,162);
});

if(process.env.FF3_HOST_CC)test('C agrees at enemy reservation, command, and 9369 status commit',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-ai-spells-'));
 try{
  const rows=cases;
  await fs.writeFile(path.join(dir,'cases.bin'),Buffer.concat(rows.map(r=>r.input)));
  await fs.writeFile(path.join(dir,'command-cast-assets.h'),commandCastAssets(data).header);
  await fs.writeFile(path.join(dir,'battle-animation-assets.h'),animationAssets(data).header);
  await fs.writeFile(path.join(dir,'state-assets.h'),stateAssets(data).header);
  // No reinforcement command uses the reserved graphics here.
  await fs.writeFile(path.join(dir,'world-extra.h'),'extern const uint8_t *reserve_record;\n');
  await fs.writeFile(path.join(dir,'test.c'),`
#include "battle-command-cast.h"
#include "battle-turn.h"
#include <stdio.h>
#include <string.h>
const uint8_t *reserve_record;
volatile uint16_t scene_formation;
int main(void){
 FF3BattleRng rng={{${[...table]}},{0}};
 Ff3Fight f;Ff3EnemyPlan plan;
 struct {Ff3BattleResult s;Ff3StatusCast cast;Ff3BattleCommand cmd;uint8_t bag[64],level,running,op,party[256];} x;
 FILE *in=fopen("cases.bin","rb"),*out=fopen("answers.bin","wb");
 if(!in||!out)return 1;
 while(fread(&x.s,1,sizeof x.s,in)==sizeof x.s){
  if(fread(&plan,1,sizeof plan,in)!=sizeof plan||fread(rng.counter,1,3,in)!=3)return 2;
  if(!ff3_turn_enemies(&x.s,&rng,&plan))return 3;
  fwrite(&x.s,1,sizeof x.s,out);fwrite(&plan,1,sizeof plan,out);fwrite(rng.counter,1,3,out);
  memset((uint8_t*)&x+sizeof x.s,0,sizeof x-sizeof x.s);x.level=255;
  if(!ff3_command_cast(&x.s,&rng,&f,&x.cmd,&x.cast,x.bag,x.level,x.party))return 4;
  fwrite(&x,1,sizeof x,out);fwrite(rng.counter,1,3,out);
  if(!ff3_result_status(&x.s,0,0))return 5;
  fwrite(&x.s,1,sizeof x.s,out);
 }
 return fclose(out);
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'ai.exe':'ai';
  const files=['test.c',...['battle-turn','battle-command-cast','battle-result','battle-status-cast','battle-fight','battle-physical','battle-ailment','game-state','inventory'].map(s=>ROOT+'/src/'+s+'.c')];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/DSTATE_HOST','/DFF3_PAIRED','/DFF3_WORLD','/I.','/I'+ROOT+'/src',...files,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-DFF3_PAIRED','-DFF3_WORLD','-I.','-I'+ROOT+'/src',...files,'-o',exe];
  for(const [cmd,argv] of [[cc,args],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+r.stderr);
  }
  const bytes=await fs.readFile(path.join(dir,'answers.bin')),size=rows[0].expected.length,errors=[];
  assert.equal(bytes.length,size*rows.length);
  for(const [i,{expected,tag}] of rows.entries()){
   const actual=bytes.subarray(i*size,i*size+size),j=expected.findIndex((v,n)=>v!==actual[n]);
   if(j>=0)errors.push(tag+' byte '+j+' expected '+expected[j]+' got '+actual[j]);
  }
  assert.equal(errors.length,0,errors.slice(0,20).join('\n'));
  t.diagnostic(rows.length+' enemy turns, '+bytes.length+' compared bytes');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
