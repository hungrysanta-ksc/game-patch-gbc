import test from 'node:test';import assert from 'node:assert/strict';import {denseSchedule} from '../tools/battle-dense-oam-audit.mjs';
import {input} from '../tools/source.mjs';
import {originalSelectionView} from '../tools/battle-select-view-source.mjs';

test('32/9A69 keeps singles steady and alternates physical halves for eight enemy slots',async()=>{
 const {data}=await input(),handMasks=Array.from({length:255},(_,i)=>i+1);
 for(const back of [false,true]){
  const {pages}=originalSelectionView(data,{formation:3,counts:[2,3,3,0],back,handMasks});
  for(const mask of handMasks){
   const single=(mask&(mask-1))===0;
   assert.deepEqual(pages[mask-1],single?[mask,mask]:[mask&15,mask&240]);
  }
 }
});

function fixture(){const initial=Buffer.alloc(32);for(let i=0;i<8;i++)initial.set([24+(i>>1)*16,8+(i&1)*8,1+i,15],i*4);return {initial,records:Buffer.from([72,128,96,8,10,15,76,132,96,16,11,15,88,136,112,8,12,15,92,140,112,16,13,15])};}
test('eight physical retained slots cover twelve complete glyphs without alternating frames',()=>{const f=fixture(),r=denseSchedule(f.initial,f.records,4);assert.equal(r.logical,12);assert.equal(r.peak,2);assert.equal(r.lines.filter(n=>n===2).length,48);});
test('reject replacing a still visible glyph, late writes, numeral slots and incomplete glyphs',()=>{
 for(const change of [r=>r[0]=12,r=>r[0]=80,r=>r[1]=124,r=>r[2]=15,r=>r[4]=0,r=>r[6]=73]){const f=fixture();change(f.records);assert.throws(()=>denseSchedule(f.initial,f.records,4));}
});

// An 8x8 actor tile occupies [OAM Y - 16, OAM Y - 9]. The HBlank
// after those rows is available without relaxing the next tile's deadline.
test('menu reuse accepts Y-8 but never the old tile’s last visible row',()=>{
 const initial=Buffer.alloc(32);
 initial.set([26,136,1,0]);
 const one=Buffer.from([18,128,50,120,2,0]);
 assert.equal(denseSchedule(initial,one,1,3).logical,2);
 one[0]--;
 assert.throws(()=>denseSchedule(initial,one,1,3),/Old eight rows/);
});

// Geometry only. Four 2x3 actors and eight enemy color residuals leave
// four icon holes after two low-HP markers. A hand plus one confirmed
// numeral then requires the dense path on the second member's input.
function menuGeometry(moving=-1){
 const objects=[];
 for(let a=0;a<4;a++)if(a!==moving)for(let k=0;k<6;k++){
  objects.push([26+24*a+8*(k>>1),[136,120,136,152][a]+8*(k&1),1+6*a+k,0]);
 }
 for(const [i,y] of [48,48,56,72,72,88,88,96].entries()){
  objects.push([y,[24,40,80,24,56,24,40,80][i],25+i,1]);
 }
 return objects;
}

if(process.env.FF3_HOST_CC)test('formations 10 and 329 menu C planner preserves all objects and 144 scanlines',async()=>{
 const {default:fs}=await import('node:fs/promises'),{default:os}=await import('node:os');
 const {default:path}=await import('node:path'),{spawnSync}=await import('node:child_process');
 const src=await fs.readFile(new URL('../src/battle-dense-oam.c',import.meta.url),'utf8');
 // Compile the allocator itself. The following GB assembly ISR, HBlank
 // hardware timing and audio service belong to the separate emulator run.
 const body=src.match(/^uint8_t ff3_dense_begin\([\s\S]*?^\}/m)?.[0];
 assert.ok(body,'ff3_dense_begin definition');
 const source=await fs.readFile(new URL('../src/battle-live-menu.c',import.meta.url),'utf8');
 const header=await fs.readFile(new URL('../src/battle-live-menu.h',import.meta.url),'utf8');
 const freeze=await fs.readFile(new URL('../src/battle-effect-freeze.c',import.meta.url),'utf8');
 const policy=await fs.readFile(new URL('../src/battle-effect-freeze.h',import.meta.url),'utf8');
 const keep=freeze.match(/^static uint8_t keep\([\s\S]*?^\s*\|\|.*?;\}/m)?.[0];
 const ice=policy.match(/^#define FF3_FREEZE_(?:BLIZZARD|PRONE|SINGLE) .*$/gm).join('\n');
 assert.ok(keep&&ice,'freeze policy');
 const menuPlan=source.match(/^static uint8_t menu_plan\([\s\S]*?^\}/m)?.[0];
 const digitBudget=header.match(/^#define FF3_MENU_DIGITS .*$/m)?.[0];
 const digitCap=header.match(/^#define FF3_MENU_MAX .*$/m)?.[0];
 assert.ok(menuPlan&&digitBudget&&digitCap,'menu planner and numeral budget');
 const {deathMachine}=await import('../tools/battle-death-resources.mjs');
 const {residentEnemy}=await import('../tools/battle-resident-bg.mjs');
 const {data}=await input();
 const bg=residentEnemy(deathMachine(data,{formation:10,counts:[1,5,0,0],back:false}).p);
 const cave=[...menuGeometry().slice(0,24),...bg.objects.map((_,i)=>{
  const row=bg.residual.subarray(i*5);
  return [row[2]+16,row.readUInt16LE(0)+8,row[3],row[4]];
 })];
 assert.equal(cave.length,30);
 const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc));
 const root=await fs.realpath(os.tmpdir()),dir=await fs.mkdtemp(path.join(root,'ff3-dense-'));
 const exe=process.platform==='win32'?'dense.exe':'dense';
 const run=(program,args)=>{
  const r=spawnSync(program,args,{cwd:dir,encoding:'utf8'});
  if(r.error)throw r.error;
  assert.equal(r.status,0,r.stdout+r.stderr);
 };
 const cases=[1,2,4,4,4,4].map((mode,i)=>({mode,objects:menuGeometry(i<2?-1:i-2)}));
 // Four-line non-menu planners keep their extra release guard. These
 // nine disjoint objects give the first replacement plenty of room.
 for(const mode of [0,3])cases.push({mode,objects:Array.from({length:9},(_,i)=>[i<8?26:64,8+8*i,1+i,0])});
 try{
  await fs.writeFile(path.join(dir,'dense.c'),`
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#define BANKED
volatile uint8_t dense_state,dense_error,dense_count,dense_index;
uint8_t menu_enabled,dense_initial[32],dense_records[144],animation_lines[144];
void ff3_native_service(void){}
${body}
uint8_t animation_base[160],hand_x,encounter_counts[4]={2};
struct {uint8_t layout;} status_tail={7};
struct {uint8_t pose[4];} party_motion;
struct {uint8_t status[4];} status_state={{255,6,6,255}};
volatile uint16_t scene_formation;
${digitCap}
${digitBudget}
${menuPlan}
#define FF3_SCENE_LAYOUT
${ice}
uint8_t effect_keep_head,stone_live;
uint8_t ff3_live_stone_overlap(uint8_t x,uint8_t y){return 0;}
${keep}
// 327 after reinforcement: alternating columns, two head cells,
// four pairs of feet and an enemy residual originally need 11 slots.
// Preserve the two upper and two footer cells plus the residual in
// OBJ. A foot above a differently coloured head must stay in OBJ too.
static int blizzard(void){
 uint8_t i,n,mode,*p=animation_base+32;
 memset(animation_base,0,160);
 for(i=0;i<24;i++){
  p[i*4]=26+(i/6)*24+8*((i%6)/2);
  p[i*4+1]=136+16*((i/6)&1)+8*(i&1);
  p[i*4+2]=1+i;p[i*4+3]=i/6;
 }
 for(mode=0;mode<2;mode++){
  effect_keep_head=mode?FF3_FREEZE_BLIZZARD:1;
  for(n=1,i=0;i<24;i++)if(keep(p+4*i))n++;
  if(n!=(mode?5:11))return 0;
 }
 if(!keep(p)||!keep(p+22*4)||keep(p+4*4))return 0;
 p[6*4+1]=p[4*4+1];
 return keep(p+4*4)!=0;
}
int main(void){
 if(!blizzard())return 7;
 FILE *in=fopen("cases.bin","rb"),*out=fopen("plans.bin","wb");
 uint8_t objects[160],n,ok;
 if(!in||!out)return 1;
 {
  uint8_t page[160]={0},icons[120]={${cave.flat().join(',')}};
  scene_formation=10;encounter_counts[0]=1;encounter_counts[1]=5;menu_enabled=2;
  memcpy(page+32,icons,120);
  if(FF3_MENU_DIGITS!=6||!menu_plan(page,0)||dense_count!=20)return 8;
  if(memcmp(page+120,icons+96,8)||memcmp(page+128,dense_initial,32))return 9;
  if(fwrite(dense_initial,1,32,out)!=32||fwrite(dense_records,1,120,out)!=120)return 10;
  scene_formation=0;encounter_counts[0]=2;encounter_counts[1]=0;
 }
 while(fread(&menu_enabled,1,1,in)==1){
  if(fread(&n,1,1,in)!=1||n>32||fread(objects,4,n,in)!=n)return 2;
  dense_state=0;
  if(menu_enabled==1||menu_enabled==2){
   uint8_t page[160]={0};
   memcpy(page+32,objects,128);
   if(FF3_MENU_DIGITS!=2||!menu_plan(page,0)||dense_count!=18)return 3;
   if(memcmp(page+104,objects+96,24)||memcmp(page+128,dense_initial,32))return 4;
   if(fwrite(dense_initial,1,32,out)!=32||fwrite(dense_records,1,108,out)!=108)return 5;
   encounter_counts[0]=8;
   if(FF3_MENU_DIGITS!=8)return 6;
   encounter_counts[0]=2;
   dense_state=0;
  }
  ok=ff3_dense_begin(objects,n);
  fputc(ok,out);fputc(dense_error,out);fputc(dense_state,out);fputc(dense_count,out);
  fwrite(dense_initial,1,32,out);fwrite(dense_records,1,144,out);
 }
 return fclose(in)||fclose(out);
}`);
  run(cc,msvc?['/nologo','/std:c11','dense.c','/Fe:'+exe]:['-std=c11','dense.c','-o',exe]);
  await fs.writeFile(path.join(dir,'cases.bin'),Buffer.concat(cases.map(({mode,objects})=>
   Buffer.from([mode,objects.length,...objects.flat()]))));
  run(path.join(dir,exe),[]);
  const plans=await fs.readFile(path.join(dir,'plans.bin'));
  assert.equal(plans.length,cases.length*180+2*140+152);
  // Six targets reserve six numeral slots. Two enemy fragments are
  // resident and all other OBJ must meet the menu HBlank deadlines.
  const initial=plans.subarray(0,32),changes=plans.subarray(32,152);
  const expected=[...cave.slice(0,24),...cave.slice(26)];
  assert.equal(denseSchedule(initial,changes,20,3).logical,28);
  const projected=expected.map((_,k)=>k<8?initial.subarray(k*4,k*4+4):changes.subarray((k-8)*6+2,(k-8)*6+6));
  assert.deepEqual(projected.map(o=>o.toString('hex')).sort(),expected.map(o=>Buffer.from(o).toString('hex')).sort());
  let at=152;
  for(const [i,{mode,objects}] of cases.entries()){
   if(i<2){
    // Only the last two residuals still use timed slots. The other
    // six have already been compared byte for byte by the C driver.
    const fixed=plans.subarray(at,at+32),changes=plans.subarray(at+32,at+140);at+=140;
    const stream=[...objects.slice(0,24),...objects.slice(30)];
    const audit=denseSchedule(fixed,changes,18,3);
    assert.equal(audit.logical,26);
    const projected=stream.map((_,k)=>k<8?fixed.subarray(k*4,k*4+4):changes.subarray((k-8)*6+2,(k-8)*6+6));
    assert.deepEqual(projected.map(o=>o.toString('hex')).sort(),stream.map(o=>Buffer.from(o).toString('hex')).sort());
   }
   const p=plans.subarray(at,at+180),menu=mode!==0&&mode!==3;at+=180;
   assert.deepEqual([...p.subarray(0,4)],[1,0,1,objects.length-8],'planner case '+i);
   const initial=p.subarray(4,36),records=p.subarray(36);
   const audit=denseSchedule(initial,records,p[3],menu?3:4);
   const planned=objects.map((_,k)=>k<8?initial.subarray(k*4,k*4+4):records.subarray((k-8)*6+2,(k-8)*6+6));
   assert.deepEqual(planned.map(o=>o.toString('hex')).sort(),objects.map(o=>Buffer.from(o).toString('hex')).sort());
   assert.equal(audit.logical,objects.length);
   assert.deepEqual(audit.lines,Array.from({length:144},(_,y)=>objects.filter(([top])=>y>=top-16&&y<top-8).length));
   if(!menu)assert.equal(records[0],19);
   if(i<2){assert.equal(audit.peak,4);assert.equal(audit.updates,24);}
  }
 }finally{
  assert.equal(path.dirname(await fs.realpath(dir)),root);
  await fs.rm(dir,{recursive:true});
 }
});
