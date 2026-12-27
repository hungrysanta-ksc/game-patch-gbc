import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {stateAssets} from '../tools/state-source.mjs';

import {terrainJobHeader,sourceTerrainJob} from '../tools/battle-terrain-job-source.mjs';
import {commandCastAssets} from '../tools/battle-command-cast-source.mjs';
import {R} from '../tools/battle-result-source.mjs';
import {commandCase} from '../tools/battle-command-source.mjs';
import {fightSeed} from '../tools/battle-fight-source.mjs';
import {physicalRng} from '../tools/battle-physical-source.mjs';

const {data}=await input(),table=physicalRng(data);
function row(background,a=0,map=107,flags=0){
 const q=commandCase(fightSeed({actor:a}),11);
 q.s[R.flags]=flags;q.s[64*a+47]=q.s[64*a+48]=0;
 q.background=background;q.map=map;
 return q;
}
const exec=q=>sourceTerrainJob(data,q,table);
test('AAC3 selects the map nibble by world, except $12 and outdoor terrain',()=>{
 assert.equal(exec(row(8)).spell,80);
 assert.equal(exec(row(8,0,183,8)).spell,82);
 for(const b of [0,1,2,3,4,5,6,7,18]){
  const x=exec(row(b));
  assert.equal(x.spell,b===18?85:80+b);
  assert.equal(x.selected[1],[0,5,7,18].includes(b)?192:128);
 }
});
test('AA7C recoil on boss immunity, AAA6 distinguishes borrow and exact zero',()=>{
 for(const hp of [24,25,26]){
  const q=row(1,3,107,128);
  q.s.writeUInt16LE(hp,195);q.s.writeUInt16LE(100,197);
  const x=exec(q);
  assert.equal(x.kind,3);assert.equal(x.numbers.readUInt16LE(22),25);
  assert.equal(x.s[R.actorStatus+6],hp<25?128:0);
  assert.equal(x.s.readUInt16LE(195),Math.max(hp-25,0));
 }
});
function* cases(){
 for(let a=0;a<4;a++){
  for(const b of [0,1,2,3,4,5,6,7,18])for(const status of [0,4,16,32])for(const cursor of [0,10,25,79,127,255]){
   const q=row(b,a,107,cursor===0?128:0);
   q.s[64*a+1]=status;q.counters[1]=cursor;
   if(cursor===10)q.s[257]=128;
   if(cursor===25)q.s[258]=1;
   yield q;
  }
  for(const map of [107,108,109,110,149,151,156,181,183,184,186,187,231,233,234,235,236])
   for(const world of [0,8])yield row(8,a,map,world);
  for(const hp of [24,25,26]){
   const q=row(1,a,107,128);
   q.s.writeUInt16LE(hp,64*a+3);q.s.writeUInt16LE(100,64*a+5);yield q;
  }
 }
}

if(process.env.FF3_HOST_CC)test('AA22 and AA5D match C across four actors, backgrounds, maps, ailments, recoil, counters and both numeral pages',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-terrain-'));
 try{
  const input=[],answers=[];
  for(const q of cases()){
   const x=exec(q);
   input.push(q.s,Buffer.from([...q.counters,q.background,q.map]));
   answers.push(Buffer.concat([x.selected,x.s,x.call,x.counters,x.messages,x.numbers,Buffer.from([x.kind,x.spell])]));
  }
  await fs.writeFile(path.join(dir,'cases.bin'),Buffer.concat(input));
  await fs.writeFile(path.join(dir,'battle-terrain-job-assets.h'),terrainJobHeader(data));
  await fs.writeFile(path.join(dir,'command-cast-assets.h'),commandCastAssets(data).header);
  await fs.writeFile(path.join(dir,'state-assets.h'),stateAssets(data).header);
  await fs.writeFile(path.join(dir,'test.c'),`
#include "battle-terrain-job.h"
#include <stdio.h>
uint8_t scene_background,terrain_map;
int main(void){
 FF3BattleRng rng={{${[...table]}},{0}};
 Ff3BattleResult s;Ff3Fight f;Ff3BattleCommand call;Ff3StatusCast v;
 uint8_t *selected;
 FILE *in=fopen("cases.bin","rb"),*out=fopen("answers.bin","wb");
 if(!in||!out)return 1;
 while(fread(&s,1,sizeof s,in)==sizeof s){
  if(fread(rng.counter,1,3,in)!=3)return 2;
  scene_background=fgetc(in);terrain_map=fgetc(in);
  selected=s.records[s.actor]+47;
  if(!ff3_terrain_select(&s,&rng,selected))return 3;
  fwrite(selected,1,2,out);
  if(!ff3_terrain_execute(&s,&rng,&f,&call,&v,NULL))return 4;
  fwrite(&s,1,sizeof s,out);fwrite(&call,1,sizeof call,out);
  fwrite(rng.counter,1,3,out);fwrite(v.messages,1,20,out);
  fwrite(v.numbers,1,32,out);fputc(v.message_kind,out);fputc(v.spell,out);
 }
 return fclose(out);
}`);
  const cc=process.env.FF3_HOST_CC,exe=process.platform==='win32'?'terrain.exe':'terrain';
  const files=['test.c',...['battle-terrain-job','battle-status-cast','battle-physical','battle-ailment','game-state'].map(s=>ROOT+'/src/'+s+'.c')];
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/std:c11','/DSTATE_HOST','/DFF3_PAIRED','/I.','/I'+ROOT+'/src',...files,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-DFF3_PAIRED','-I.','-I'+ROOT+'/src',...files,'-o',exe];
  for(const [cmd,argv] of [[cc,args],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,argv,{cwd:dir,encoding:'utf8'});
   if(r.error)throw r.error;
   assert.equal(r.status,0,r.stdout+r.stderr);
  }
  const bytes=await fs.readFile(path.join(dir,'answers.bin')),size=answers[0].length;
  assert.equal(bytes.length,size*answers.length);
  for(const [i,a] of answers.entries()){
   const actual=bytes.subarray(i*size,i*size+size),j=a.findIndex((v,n)=>v!==actual[n]);
   assert.equal(j,-1,'case '+i+' byte '+j+' expected '+a[j]+' got '+actual[j]);
  }
  t.diagnostic(answers.length+' original executions, '+bytes.length+' compared bytes');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
