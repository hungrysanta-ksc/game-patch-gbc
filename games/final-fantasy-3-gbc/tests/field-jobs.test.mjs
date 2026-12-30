import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {input,ROOT} from '../tools/source.mjs';
import {fieldMenuHeader} from '../tools/field-menu-source.mjs';
import {sourceInitialState,stateCpu,stateAssets} from '../tools/state-source.mjs';
import {equipmentProperties} from '../tools/battle-equipment-source.mjs';
import {rewardTables} from '../tools/battle-victory-source.mjs';
import {livePartyOriginal} from '../tools/live-party-source.mjs';
import {sourceSpellEligibility} from '../tools/battle-item-use-source.mjs';
import {sourceFieldScroll,sourceFieldCast,fieldJobAssets,sourceEquip,sourceMedicine,sourceJobChange,sourceUnequip} from '../tools/field-jobs-source.mjs';

test('014A list, 9698 OAM, menu cache and 91A3 cursor wrap at every reachable unlock',async()=>{
 const {data,local}=await input();
 const header=await fieldMenuHeader(data,local.text);
 assert.ok(header.includes('field_menu_characters[]'));
 const cpu=stateCpu(data);
 // Enter immediately after 9175 has read the D-pad. The native cursor
 // is an OAM byte offset and the two-column stride is eight bytes.
 for(const n of [6,10,17,20,22])for(let i=0;i<n;i++){
  for(const [dir,step] of [[1,1],[2,-1],[4,2],[8,-2]]){
   cpu.m[6]=8;cpu.m[0x78f0]=4*i;cpu.m[0x78f1]=4*n;cpu.a=dir;cpu.call(0x91a8);
   assert.equal(cpu.m[0x78f0],4*((i+n+step)%n));
  }
 }
});

test('A61B/A631 and F38A gate entry independently from list length',async()=>{
 const {data}=await input(),s=sourceInitialState(data,0);
 for(let f=0;f<32;f++){
  s[33]=f|224;
  const n=sourceJobChange(data,s,0).count;
  assert.equal(n,!f?0:!(f&1)?1:!(f&2)?6:!(f&4)?10:!(f&8)?17:!(f&16)?20:22);
 }
 for(const status of [64,128,192,255]){
  s[258]=status;
  const r=sourceJobChange(data,s,0,3);
  assert.equal(r.count,0);assert.deepEqual(r.state,s);
  assert.equal(sourceUnequip(data,s,0).result,0x6e);
 }
 s[258]=16;s[272]=17;s[273]=39;
 assert.equal(sourceJobChange(data,s,0,0).check,0);
 const cancel=sourceJobChange(data,s,0);
 assert.deepEqual([...cancel.state.subarray(528,530)],[17,39]);
 assert.equal(cancel.state[256],0);
});

test('9D9B removes left, right, arms, body, head and stops at a full bag',async()=>{
 const {data}=await input(),s=sourceInitialState(data,0);
 s.set([0x62,0x72,0x88,0x4a,1,0x4f,37],512);
 const all=sourceUnequip(data,s,0);
 assert.equal(all.result,0x6e);
 assert.deepEqual([...all.state.subarray(192,197)],[0x4f,0x4a,0x88,0x72,0x62]);
 assert.deepEqual([...all.state.subarray(224,229)],[37,1,1,1,1]);
 assert.equal(sourceUnequip(data,all.state,0).result,0);
 s.fill(21,192,224);s.fill(1,224,256);
 const fail=sourceUnequip(data,s,0);
 assert.equal(fail.result,0x6b);assert.deepEqual(fail.state,s);
 s[192]=s[224]=0;s[223]=0x4f;s[255]=85;
 const partial=sourceUnequip(data,s,0);
 assert.equal(partial.result,0x6b);assert.equal(partial.state[255],99);
 assert.equal(partial.state[192],0x4a);
 assert.deepEqual([...partial.state.subarray(512,519)],[0x62,0x72,0x88,0,0,0,0]);
});

test('AE23 checks minimum level, gear and CP in that order before confirmation',async()=>{
 const {data}=await input(),s=sourceInitialState(data,0);
 s[33]=31;
 assert.equal(sourceJobChange(data,s,0,21).check,0x3a);
 s[257]=98;
 assert.equal(sourceJobChange(data,s,0,21).check,0x71);
 const {state}=sourceUnequip(data,s,0);
 const denied=sourceJobChange(data,state,0,21);
 assert.equal(denied.check,0x72);
 state[27]=denied.costs[21];
 const decline=sourceJobChange(data,state,0,21,false);
 assert.equal(decline.check,0x70);assert.deepEqual(decline.state,state);
 assert.equal(sourceJobChange(data,state,0,21).state[27],0);
});

test('AB8F keeps HP and learned spells, restores skill, clamps MP, supplies 34/9D06',async()=>{
 const {data}=await input(),s=sourceUnequip(data,sourceInitialState(data,0),2).state;
 const tables=rewardTables(data),assets=fieldJobAssets(data);
 const rows=assets.provenance.filter(r=>r.consumer==='3D/AC47');
 assert.equal(rows.length,22);
 assert.deepEqual(Buffer.concat(rows.map(r=>data.subarray(r.offset,r.offset+r.bytes))),tables.victory_growth);
 const c=s.subarray(384,448),e=s.subarray(640,704);
 s[33]=31;s[27]=255;c[1]=98;c[2]=16;c[16]=13;c[17]=47;
 e[22]=7;e[23]=66;e[15]|=1;
 for(let i=0;i<8;i++)c[48+2*i]=i&1?3:99;
 for(let job=1;job<22;job++){
  const r=sourceJobChange(data,s,2,job),n=r.state.subarray(384,448);
  assert.equal(r.check,0x70);assert.equal(n[0],job);assert.equal(n[2],17);
  assert.equal(r.state[27],255-r.costs[job]);
  assert.deepEqual(n.subarray(3,16),c.subarray(3,16));
  assert.deepEqual(r.state.subarray(768),s.subarray(768));
  assert.equal(r.state[655]&1,1);
  for(let i=48;i<64;i+=2)assert.equal(n[i],Math.min(c[i],n[i+1]));
  const next=livePartyOriginal(data,r.state).records.subarray(128,192);
  assert.equal(next[1],16);assert.equal(next[15],n[16]);
  assert.deepEqual(next.subarray(18,38),n.subarray(28,48));
  if(job===3){assert.equal(r.costs[job],1);assert.deepEqual([...n.subarray(16,18)],[7,66]);}
  const back=sourceJobChange(data,r.state,2,0);
  assert.deepEqual([...back.state.subarray(400,402)],[13,47]);
 }
});

// Optional differential uses the same C translation units as the GBC build.
// All assets, binaries and complete save snapshots live in a private temp dir.
if(process.env.FF3_HOST_CC)test('field-jobs C vs 6502, every ordered pair and growth level',async t=>{
 const {data}=await input(),initial=sourceInitialState(data,0);
 const root=await fs.realpath(os.tmpdir()),dir=await fs.mkdtemp(path.join(root,'ff3-jobs-'));
 const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
 const exe=process.platform==='win32'?'jobs.exe':'jobs';
 const run=(program,args)=>{
  const r=spawnSync(program,args,{cwd:dir,encoding:'utf8'});
  if(r.error)throw r.error;
  assert.equal(r.status,0,r.stdout+r.stderr);
 };
 try{
  await fs.writeFile(path.join(dir,'state-assets.h'),stateAssets(data).header);
  await fs.writeFile(path.join(dir,'field-job-assets.h'),fieldJobAssets(data).header);
  await fs.writeFile(path.join(dir,'test.c'),`
#include <stdio.h>
#include "field-jobs.h"
const uint8_t equipment_properties[]={${[...equipmentProperties(data).bytes]}};
int main(void){
 FILE *in=fopen("cases.bin","rb"),*out=fopen("result.bin","wb");
 uint8_t s[1024],args[4],result[24],a,j,i;
 if(!in||!out)return 1;
 while(fread(args,1,4,in)==4){
  if(fread(s,1,sizeof s,in)!=sizeof s)return 2;
  a=args[1];j=args[2];
  for(i=0;i<24;i++)result[i]=0;
  if(args[0]==2)result[1]=ff3_field_equip(s,a,j,args[3]);
  else if(args[0]==3){
   FF3FieldRng rng={j,args[3]};
   result[1]=ff3_field_medicine(s,a,17,&rng);
   result[2]=rng.index;result[3]=rng.direction;
  }
  else if(args[0]==4){
   FF3FieldRng rng={s[0],s[1]};
   result[1]=ff3_field_cast(s,a,j,args[3],&rng);
   result[2]=rng.index;result[3]=rng.direction;
  }
  else if(args[0]==5)ff3_field_book(s+256+64*a,result);
  else if(args[0]==6)result[1]=ff3_field_allowed(s+256+64*a,j,args[3],j==254);
  else if(args[0]==7)result[1]=ff3_field_learn(s,a,17);
  else if(args[0]==8)result[1]=ff3_field_unlearn(s,a,j);
  else if(args[0]==9)result[1]=ff3_field_exchange(s+256+64*a,s+256+64*j);
  else if(args[0])result[1]=ff3_jobs_unequip(s,a,j);
  else if((result[0]=ff3_jobs_open(s,a))!=0){
   if(result[0]!=ff3_jobs_count(s)||result[0]>22)return 3;
   for(i=0;i<result[0];i++)result[2+i]=ff3_jobs_cost(s,a,i);
   if(j==255)ff3_jobs_close(s,a);
   else{
    result[1]=ff3_jobs_check(s,a,j);
    if(args[3]&&ff3_jobs_apply(s,a,j)!=(result[1]==0x70))return 4;
   }
  }
  fwrite(result,1,sizeof result,out);
  fwrite(s,1,sizeof s,out);
 }
 return fclose(in)||fclose(out);
}`);
  const files=['test.c',ROOT+'/src/game-state.c',ROOT+'/src/field-jobs.c',ROOT+'/src/battle-equipment-stats.c'];
  run(cc,msvc?['/nologo','/std:c11','/DSTATE_HOST','/I.','/I'+ROOT+'/src',...files,'/Fe:'+exe]:
   ['-std=c11','-DSTATE_HOST','-I.','-I'+ROOT+'/src',...files,'-o',exe]);
  const cases=[],answers=[];
  function add(s,a,j,unequip=0,yes=1){
   const r=unequip?sourceUnequip(data,s,a,j):sourceJobChange(data,s,a,j===255?null:j,yes);
   const h=Buffer.alloc(24);
   if(!unequip){h[0]=r.count;h.set(r.costs,2);}
   h[1]=unequip?r.result:r.check;
   cases.push(Buffer.from([unequip,a,j,yes]),s);
   answers.push(Buffer.concat([h,r.state]));
  }
  const seed=(a,old,level)=>{
   const s=Buffer.from(initial),c=256+a*64,e=c+256;
   s[27]=255;s[33]=31;s[c]=old;s[c+1]=level;s[c+2]=level&63;
   s[c+16]=level;s[c+17]=42;
   for(let i=0;i<8;i++)s[c+48+i*2]=i%2?99:i;
   s.fill(0,e,e+7);s[e+15]=a&1;
   for(let j=0;j<22;j++){s[e+16+j*2]=(j+level)%19;s[e+17+j*2]=2*j;}
   return s;
  };
  for(let job=0;job<22;job++){
   for(let old=0;old<22;old++)add(seed(old%4,old,98),old%4,job);
   for(let l=0;l<99;l++)add(seed(l%4,(job+1)%22,l),l%4,job);
  }
  for(let f=0;f<32;f++){
   const s=seed(f%4,1,65);s[33]=224+f;add(s,f%4,255);
  }
  for(let a=0;a<4;a++){
   const c=256+64*a,e=c+256;
   for(const status of [0,64,128,192]){
    const s=seed(a,0,98);s[c+2]=status;add(s,a,4,0,0);
   }
   for(const cp of [0,1,2,7,8,255]){
    const s=seed(a,0,98);s[27]=cp;add(s,a,3);
   }
   for(const slot of [0,1,2,3,5,255])for(let fill=0;fill<5;fill++){
    const s=seed(a,0,98);
    s.set([0x62,0x72,0x88,0x4a,1,0x4f,37],e);
    if(fill){s.fill(21,192,224);s.fill(1,224,256);}
    if(fill===2||fill===3)s[192]=s[224]=0;
    if(fill>=3){s[223]=0x4f;s[255]=90;}
    add(s,a,slot,1);add(s,a,4);
   }
  }
  function compare(s,args,r){
   const h=Buffer.alloc(24);h[1]=r.result;if(r.rng)h.set(r.rng,2);
   cases.push(Buffer.from(args),s);answers.push(Buffer.concat([h,r.state]));
  }
  for(let id=1;id<152;id++)for(let job=0;job<22;job++){
   const a=job%4,s=seed(a,job,42),slot=id<98?(job&1?3:5):id<114?0:id<139?1:2;
   s[192+11]=id;s[224+11]=31;
   compare(s,[2,a,slot,11],sourceEquip(data,s,a,slot,11));
  }
  for(const id of [32,70,74,79,98,114,139])for(const other of [0,32,70,74,79])for(const slot of [0,1,2,3,5]){
   const s=seed(1,21,19);s[223]=id;s[255]=3;
   if(slot>2&&other)s.set([other,1],576+(slot^6));
   compare(s,[2,1,slot,31],sourceEquip(data,s,1,slot,31));
  }
  for(let id=166;id<=175;id++)for(let v=0;v<256;v++){
   const a=v%4,s=seed(a,1,67),c=256+a*64;
   s[209]=id;s[241]=v&1?99:1;s[c+2]=v;
   s.writeUInt16LE(v*3,c+12);s.writeUInt16LE(800,c+14);
   const idx=v===0?255:v,dir=v&1?128:0;
   compare(s,[3,a,idx,dir],sourceMedicine(data,s,a,17,idx,dir));
  }
  // A level-six Red Mage can cast Cure in Mini. The town blocks
  // another transformation, not the entire magic grid.
  for(const flags of [0,data[0x73c10+43]]){
   const s=seed(3,5,5);
   for(let k=0;k<4;k++){
    s[258+64*k]=8;
    s.writeUInt16LE(12,268+64*k);s.writeUInt16LE(96,270+64*k);
   }
   s[496]=7;s[498]=1;s[711]=8;s[712]=32;
   compare(s,[6,3,252,flags],{state:s,result:1});
   compare(s,[6,3,247,flags],{state:s,result:flags?119:1});
   for(const target of [1,4]){
    const healed=sourceFieldCast(data,s,3,252,target,s[0],s[1]);
    assert.equal(healed.state[496],6);
    assert.ok(healed.state.readUInt16LE(332)>12);
    assert.equal(healed.state[450],8);
    compare(s,[4,3,252,target],healed);
   }
  }
  const fieldIds=[204,210,211,216,218,224,225,238,239,240,246,247,252,253,254];
  for(const id of fieldIds.filter(i=>![216,239,254].includes(i))){
   for(let v=0;v<128;v++)for(let target=0;target<([204,211].includes(id)?4:5);target++){
    const a=v&3,s=seed(a,20,v%99);
    s[0]=v*17;s[1]=v&1?128:0;
    for(let k=0;k<4;k++){
     const c=256+64*k;
     s[c+2]=k===a?0:(v*23+37*k)&255;
     s.writeUInt16LE(s[c+2]&128?0:5*v,c+12);s.writeUInt16LE(3000,c+14);
     s[c+27]=v%100;s.fill(19,c+48,c+64);
    }
    compare(s,[4,a,id,target],sourceFieldCast(data,s,a,id,target,s[0],s[1]));
   }
  }
  for(let j=0;j<22;j++)for(let id=200;id<=255;id++){
   const a=j%4,s=seed(a,j,32),c=256+64*a;
   s[c+2]=0;s.fill(10,c+48,c+64);s.fill(127,c+263,c+271);
   const ok=fieldIds.includes(id)&&sourceSpellEligibility(data,id-200,j);
   compare(s,[6,a,id,0],{state:s,result:+!!ok});
   if(ok){
    const deny=[246,247].includes(id)?119:[216,239].includes(id)?120:1;
    if(id===216||id===239)compare(s,[6,a,id,data[0x73c10+443]],{state:s,result:120});
    compare(s,[6,a,id,96],{state:s,result:deny});
    compare(s,[6,a,id,128],{state:s,result:121});
   }
  }
  for(let value=0;value<128;value++){
   const s=seed(2,3,22),cpu=stateCpu(data);
   s.fill(value,647,655);cpu.m.set(s,0x6000);cpu.m[127]=128;cpu.call(0xa2b4);
   cases.push(Buffer.from([5,2,0,0]),s);
   answers.push(Buffer.concat([cpu.m.subarray(0x7c00,0x7c18),s]));
  }
  for(let id=200;id<=255;id++){
   const s=seed(1,3,22),k=583+7-Math.floor((id-200)/7),bit=1<<((id-200)%7);
   s[209]=id;s[241]=1;s[k]=0;
   const learned=sourceFieldScroll(data,s,1,17);
   assert.equal(learned.result,1);compare(s,[7,1,id,0],learned);
   for(const qty of [0,23,99,255]){
    const back=Buffer.from(learned.state);
    if(qty===255){back.fill(1,192,224);back.fill(1,224,256);}
    else if(qty){back[223]=id;back[255]=qty;}
    compare(back,[8,1,id,0],sourceFieldScroll(data,back,1,17,id));
   }
   for(const mask of [bit,bit<8?56:7]){
    const blocked=Buffer.from(s);blocked[k]=mask;
    compare(blocked,[7,1,id,0],sourceFieldScroll(data,blocked,1,17));
   }
  }
  for(let status=0;status<256;status++){
   const s=seed(1,6,32);s[386]=status;s.fill(3,583,591);s.fill(16,647,655);
   const cpu=stateCpu(data);cpu.m.set(s,0x6000);cpu.m[127]=128;cpu.m[10]=64;
   cpu.pc=0x96fb;
   for(let i=0;i<200&&!([0x9701,0x970b].includes(cpu.pc));i++)cpu.step();
   const ok=cpu.pc===0x970b;
   assert.ok(ok||cpu.pc===0x9701);
   if(ok){
    cpu.y=64;cpu.pc=0x9716;
    for(let i=0;i<200&&cpu.pc!==0x9730;i++)cpu.step();
    assert.equal(cpu.pc,0x9730);
   }
   compare(s,[9,1,2,0],{state:cpu.m.subarray(0x6000,0x6400),result:+ok});
  }
  await fs.writeFile(path.join(dir,'cases.bin'),Buffer.concat(cases));
  run(path.join(dir,exe),[]);
  const bytes=await fs.readFile(path.join(dir,'result.bin'));
  assert.equal(bytes.length,1048*answers.length);
  for(const [k,answer] of answers.entries()){
   const actual=bytes.subarray(1048*k,1048*(k+1));
   const n=answer.findIndex((b,i)=>b!==actual[i]);
   assert.equal(n,-1,`case ${k}, args ${[...cases[k*2]]}, offset ${n-24}, got ${actual[n]}, expected ${answer[n]}`);
  }
  t.diagnostic(answers.length+' complete 1024-byte state comparisons');
 }finally{
  assert.equal(path.dirname(await fs.realpath(dir)),root);
  await fs.rm(dir,{recursive:true});
 }
});
