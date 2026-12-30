import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {decodeEvent} from '../tools/registry-core.mjs';
import {input} from '../tools/source.mjs';
import {sourceInitialState,stateCpu} from '../tools/state-source.mjs';
import {worldRegion} from '../tools/world-source.mjs';
import {canaanSteps} from '../tools/story-field-source.mjs';
import {auditCidParty} from '../tools/campaign-resume.mjs';
import {canaanEvent} from '../tools/canaan-audit.mjs';

const {data}=await input();
function atForge(){
 const s=sourceInitialState(data);
 s[0]=1;s[1]=92;s[2]=59;s[3]=0;s[11]=2;
 s[32]|=1;s[34]=(s[34]&~16)|12;s[37]&=~64;
 return s;
}

test('92F3 reads the smith dialogue suffix and changes only switch 14 once',()=>{
 const state=atForge(),out=canaanEvent(data,state,'smith');
 assert.equal(out.event,119);
 assert.deepEqual(out.lines,[565,566]);
 assert.deepEqual(out.calls,['2-50','4-126','2-23','4-126']);
 state[34]|=16;
 assert.deepEqual(out.state,state);
 const again=canaanEvent(data,out.state,'smith');
 assert.equal(again.event,3);assert.deepEqual(again.lines,[567]);
 assert.deepEqual(again.calls,[]);assert.deepEqual(again.state,out.state);
});

test('C603 blocks one coordinate, separate from the two C911 trigger tiles',()=>{
 const s=atForge(),region=worldRegion(data,s);
 const property=(x,y)=>region.collision[region.cells[y*256+x]*2+1];
 assert.equal(property(82,54),129);assert.equal(property(82,55),129);
 assert.equal(property(86,66),20);
 const c=stateCpu(data),m=c.m;
 for(const world of [0,3])for(const present of [0,1])
  for(const [x,y] of [[81,54],[82,54],[82,55],[81,55]]){
   m[0x78]=world;m[0x6020]=present;m[0x82]=x;m[0x83]=y;c.call(0xc603);
   assert.equal(!!(c.p&1),!world&&!!present&&x===81&&y===54);
  }
});

test('9274 replaces stale switches before 9319 tests the upgrade and aircraft',()=>{
 for(const upgraded of [false,true])for(let v=0;v<8;v++){
  const s=atForge();if(upgraded)s[34]|=16;
  s[47]=0x3c; // all four aircraft bits left over from a previous contact
  const out=canaanEvent(data,s,'rock',v),hit=upgraded&&v===5;
  assert.equal(out.event,hit?17:0);
  assert.equal(out.vehicle,hit?0:v);
  assert.equal(out.state[47]&60,[0,0,0,0,8,4,16,32][v]);
  assert.deepEqual(out.calls,hit?['7-16','2-30']:[]);
  assert.equal(out.state[32]&1,hit?0:1);
  assert.deepEqual([...out.state.subarray(0,4)],hit?[1,80,80,0]:[1,92,59,0]);
  if(hit){
   assert.equal(out.state[47]&64,0);
   const foot=canaanEvent(data,out.state,'rock',out.vehicle);
   assert.equal(foot.event,0);assert.deepEqual(foot.calls,[]);
   assert.equal(foot.state[47]&60,0);
   // 9319 alone never checks the boulder bit. 9ACC removed the actual
   // vehicle and 9274 clears FA at the second contact.
   assert.equal(canaanEvent(data,out.state,'rock',5).event,17);
  }
 }
});

test('918A resolves Canaan at the north step and 2E suppresses repeat departure',()=>{
 assert.deepEqual(canaanSteps(data),[[31,16,28,27,52]]);
 const s=atForge(),out=canaanEvent(data,s,'leave');
 assert.equal(out.event,52);assert.deepEqual(out.lines,[16]);
 assert.deepEqual(out.calls,['2-43','4-126']);
 s[11]=0;s[37]|=64;
 assert.deepEqual(out.state,s);
 const again=canaanEvent(data,out.state,'leave');
 assert.equal(again.event,0);assert.deepEqual(again.lines,[]);
 assert.deepEqual(again.calls,[]);assert.deepEqual(again.state,out.state);
});

test('Djinn victory keeps an unused lightning item exactly when its cast did not play',async()=>{
 const {auditDjinnItems}=await import('../tools/ur-town.mjs');
 const bag=(wind,lightning)=>{
  const b=Buffer.alloc(1024);b.set([178,179],192);b.set([wind,lightning],224);return b;
 };
 const used=bag(0,0),kept=bag(0,1),initial=bag(2,1);
 const wind={op:7,arg:28},bolt={op:7,arg:67};
 const early=[wind,{op:7,arg:65},wind],all=[wind,bolt,wind];
 assert.deepEqual(auditDjinnItems(data,initial,used,used,all),[2,1]);
 assert.deepEqual(auditDjinnItems(data,initial,kept,kept,early),[2,0]);
 assert.throws(()=>auditDjinnItems(data,initial,used,used,early),/balance/);
 assert.throws(()=>auditDjinnItems(data,initial,used,kept,all),/balance/);
 assert.throws(()=>auditDjinnItems(data,initial,kept,kept,all),/balance/);
 assert.throws(()=>auditDjinnItems(data,initial,kept,kept,[wind]),/cast count/);
});

test('A resumed Djinn battle accounts for earlier B3 use and an unspent B2 after victory',async()=>{
 const {auditDjinnItems}=await import('../tools/ur-town.mjs');
 const before=Buffer.alloc(1024),after=Buffer.alloc(1024);
 // Deliberately move the surviving stack on field return.
 before[196]=178;before[228]=2;after[194]=178;after[226]=1;
 const cue={op:7,arg:28},run={campaign:true};
 assert.deepEqual(auditDjinnItems(data,before,after,after,[cue],run),[1,0]);
 assert.throws(()=>auditDjinnItems(data,before,after,after,[cue]),/cast count/);
 assert.throws(()=>auditDjinnItems(data,before,after,after,[cue,{op:7,arg:67}],run),/cast count/);
 assert.throws(()=>auditDjinnItems(data,before,after,before,[cue],run),/balance/);
 assert.throws(()=>auditDjinnItems(data,before,before,after,[cue],run),/balance/);
});

test('Town preflight accepts every original Sara, Djinn, canoe and Cid command',async()=>{
 const sequences=[120,50,192,51].map(id=>[id,decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands]);
 const seal=sequences[1][1],battle=seal.findIndex(c=>c.op===0xf7);
 assert.equal(seal[battle].operand,78);
 assert.equal(seal.slice(battle+1).filter(c=>c.op===0xf4).length,23);
 assert.equal(seal.slice(battle+1).filter(c=>c.op===0xf5).length,13);
 const cc=process.env.FF3_HOST_CC;
 if(!cc)return;
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-seal-'));
 try{
  const src=await fs.readFile(new URL('../src/town.c',import.meta.url),'utf8');
  const start=src.indexOf('uint8_t ff3_town_accept('),end=src.indexOf('\n}',start);
  assert.ok(start>0&&end>start);
  const exe=process.platform==='win32'?'seal.exe':'seal';
  await fs.writeFile(path.join(dir,'seal.c'),`#include <stdint.h>
#include <stdio.h>
#define BANKED
static uint8_t npc_world,npc_event;
${src.slice(start,end+2)}
int main(void){
 int e,op;
 while((e=getchar())!=EOF){
  op=getchar();if(op==EOF)return 2;
  npc_event=(uint8_t)e;putchar(ff3_town_accept((uint8_t)op)?'1':'0');
 }
 return 0;
}`);
  const args=/^cl(\.exe)?$/i.test(path.basename(cc))?['/nologo','/Fe:'+exe,'seal.c']:['seal.c','-o',exe];
  const build=spawnSync(cc,args,{cwd:dir,encoding:'utf8'});
  assert.equal(build.status,0,String(build.error||build.stdout+build.stderr));
  const rows=sequences.flatMap(([e,list])=>list.map(({op})=>[e,op]));
  const result=spawnSync(path.resolve(dir,exe),[],{cwd:dir,input:Buffer.from([...rows.flat(),51,0xf4])});
  assert.equal(result.status,0);
  assert.equal(result.stdout.toString(),'1'.repeat(rows.length)+'0');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('An intact event alone cannot hide a reset between the forge and Canaan',()=>{
 const labels=['cid-walk','smith-gate','smith-text-0','smith-done','smith-repeat-done',
  'kazus-upgraded','boulder-near','boulder-burst','boulder-gone','boulder-crossed',
  'canaan','cid-left','cid-absent'];
 const state=atForge(),field=Buffer.alloc(80);
 const storyShots=labels.map((label,i)=>{
  if(label==='smith-done')state[34]|=16;
  if(label==='cid-left')state[11]=0;
  if(label==='boulder-crossed'){field[24]=255;field[28]++;}
  return {label,frames:i+1,field:field.toString('hex'),state:state.toString('hex')};
 });
 const q={storyShots,shots:[],commands:[{after:field.toString('hex')}]};
 assert.equal(auditCidParty(data,q).steps,1);
 const original=storyShots[5].state;
 for(const offset of [11,27,28,192,224,259,268,496,512,711]){
  const bad=Buffer.from(original,'hex');bad[offset]^=1;
  storyShots[5].state=bad.toString('hex');
  assert.throws(()=>auditCidParty(data,q),/Cid (guest|party)/);
 }
 storyShots[5].state=original;
 assert.throws(()=>auditCidParty(data,{...q,commands:[]}),/Missing Cid step/);
});
