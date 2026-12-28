import {check,hash} from './source.mjs';
import {stateCpu,segment} from './state-source.mjs';
import {offset} from './render-budget-source.mjs';

// 3D/ADF2 and ABF0 use 39 in the $8000 window. Unlike level-up, changing
// job replays every previous growth record without rolling HP or spending RNG.
export function fieldJobAssets(rom){
 const ranges=[],read=(bank,cpu,n,consumer)=>{
  const at=offset(bank,cpu),bytes=rom.subarray(at,at+n);
  check(bytes.length===n,'Incomplete job data');
  ranges.push({bank,cpu,offset:at,bytes:n,consumer,sha256:hash(bytes)});
  return bytes;
 };
 const base=read(0x39,0x8000,22*8,'3D/ADFF,AE16'),pointers=read(0x3d,0xad59,22*2,'3D/AC36');
 const max=Math.max(...Array.from({length:22},(_,j)=>base[j*8+7]));
 check(max<10,'Unknown initial MP row');
 const mp=read(0x39,0x9b88,8*(max+1),'3D/ABF7');
 // F38A is executable code. Preserve the six inclusive LDX limits and
 // bound the terminal sentinel by the actual number of job records.
 const limits=read(0x3f,0xf38f,27,'3F/F38A');
 const counts=Buffer.from(Array.from({length:6},(_,i)=>{
  check(limits[i*5]===0xa2,'Unknown job unlock instruction');
  return Math.min(22,limits[i*5+1]+1);
 }));
 // Flatten immutable pointers while keeping each job's 98 levels in order.
 const growth=Buffer.concat(Array.from({length:22},(_,j)=>{
  const p=pointers.readUInt16LE(j*2);
  check(p>=0x8000&&p+196<=0xa000,'Invalid job progression pointer');
  return read(0x39,p,196,'3D/AC47');
 }));
 // D142 -> F806 -> B8FD. Resolve the indirection in ROM once per
 // item. Keep all three bytes, including the high jobs and armour.
 const gear=read(0x30,0x9400,208*8,'35/B8FD'),types=read(0,0x8900,256,'3F/FD8B');
 const masks=Buffer.from(Array.from({length:208*3},(_,i)=>{
  const row=gear[(i/3|0)*8+7]&127;
  return types[(row*3+2-i%3)&255];
 }));
 const pairs=read(60,0x9d4b,16,'3C/9CED');
 const bit=read(61,0xa20c,56,'3D/A2B4'),level=read(61,0xa244,56,'3C/982A');
 check(bit.every((m,i)=>m===1<<(i%7)&&level[i]===7-Math.floor(i/7)),'Unexpected field book layout');
 const header=Object.entries({spell_bit:bit,spell_level:level,field_masks:masks,field_pairs:pairs,job_base:base,job_mp:mp,job_counts:counts,job_growth:growth})
  .map(([name,bytes])=>'static const uint8_t '+name+'[]={'+[...bytes]+'};\n').join('');
 return {header,masks,provenance:ranges};
}

// Original field consumers, ending at their first display call.
export function sourceEquip(rom,state,actor,slot,bag){
 const c=menuCpu(rom,state,actor);
 c.call(0xd142);
 c.m[0x7803]=3+(slot===5?4:slot);c.m[0x7a03]=bag;
 c.pc=0x9c3c;
 for(let n=0;n<200000;n++){
  if([0x9c61,0x9c6d,0x9cc1,0x9d2a].includes(c.pc))
   return {result:c.pc===0x9c61?0:c.pc===0x9c6d?111:1,state:snapshot(c)};
  c.step();
 }
 throw Error('9C3C equipment budget');
}
export function sourceMedicine(rom,state,actor,bag,index,direction,flags=0){
 const c=menuCpu(rom,state,actor);
 c.m[0x8e]=bag;c.m[0xf5]=index;c.m[0xf6]=direction;c.m[0x53]=flags;
 c.pc=0xa033;
 for(let n=0;n<20000;n++){
  if(c.pc===0xa073){c.pc=0xa092;continue;} // selected actor in $7F
  if([0xa130,0xa13c,0xa02b,0xa03c].includes(c.pc))
   return {result:c.pc===0xa130?1:c.pc===0xa02b?c.a:0,state:snapshot(c),rng:[c.m[245],c.m[246]]};
  c.step();
 }
 throw Error('A033 medicine budget');
}

// Enter after A6E7, with the actual 79F0 cursor byte and 7C00 spell.
export function sourceFieldCast(rom,state,actor,id,target,index,direction){
 const c=menuCpu(rom,state,target&3);
 c.m[10]=actor*64;c.m[0x79f0]=target*4;c.m[0x7c00]=id;c.m[0x8f]=0;
 c.m[245]=index;c.m[246]=direction;c.call(0x99eb);
 const after=snapshot(c);
 return {state:after,result:+!after.equals(state),rng:[c.m[245],c.m[246]]};
}

// A15F after A715 confirmed, or 9897 before the message opens.
// Commit the temporary list at the native A1C9 boundary.
export function sourceFieldScroll(rom,state,actor,bag,remove=0){
 const c=menuCpu(rom,state,actor);
 if(remove){
  c.call(0xa2b4);
  const slot=c.m.subarray(0x7c00,0x7c18).indexOf(remove);
  check(slot>=0,'Unlearn a known spell');
  c.m[0x8f]=slot;c.pc=0x9897;
 }else{
  c.m[0x63]=bag;c.m[0x8c]=state[192+bag];c.pc=0xa170;
 }
 for(let n=0;n<24000;n++){
  if(c.pc===0x98bb||c.pc===0xa17c||c.pc===0xa188||c.pc===0xa196){
   const result=c.pc===0xa196?1:c.a;
   if(remove)c.call(0xa1c9);
   return {state:snapshot(c),result};
  }
  c.step();
 }
 throw Error('A15F/9897 spell inventory budget');
}

function menuCpu(rom,state,actor){
 check(state.length===1024&&Number.isInteger(actor)&&actor>=0&&actor<4,'Job state and actor');
 const c=stateCpu(rom);c.m.set(state,0x6000);c.m[0x7f]=actor*64;return c;
}
const snapshot=c=>Buffer.from(c.m.subarray(0x6000,0x6400));

// Main-menu A (A5C9) and B (A64E) consume the transient pose marker.
export function sourceMenuClear(rom,state){
 const c=menuCpu(rom,state,0);
 c.call(0xa654);
 return snapshot(c);
}

// Execute the original remove-all loop or the selected slot through D10B.
// Stop immediately before the unrelated message window or empty-slot return.
export function sourceUnequip(rom,state,actor,slot=255){
 check([255,5,3,2,1,0].includes(slot),'Invalid equipment slot');
 const c=menuCpu(rom,state,actor);
 c.m[0x78f0]=slot===255?16:0;
 if(slot!==255)c.m[0x7803]=3+(slot===5?4:slot);
 c.pc=0x9d9b;
 for(let i=0;i<200000;i++){
  if(c.pc===0x9db2||c.pc===0x9de8)return {result:0,state:snapshot(c)};
  if([0x9daf,0x9e06,0x9e0c].includes(c.pc))return {result:c.a,state:snapshot(c)};
  c.step();
 }
 throw Error('Source unequip instruction budget');
}

// job=null is B from the list. Declining the confirmation instead leaves
// the list open, and therefore does not call D10B until the later list exit.
export function sourceJobChange(rom,state,actor,job=null,confirm=true){
 const c=menuCpu(rom,state,actor);
 segment(c,0xa61b,0xa620);
 const unlocked=c.a;
 c.call(0xf38a);
 const count=unlocked?Math.min(c.a+1,22):0;
 segment(c,0xa631,0xa638);
 if(!count||c.a)return {count:0,costs:[],check:0,state:snapshot(c)};
 c.call(0x96ba);c.call(0xad85);
 const costs=[...c.m.subarray(0x7200,0x7200+count)];
 let message=0;
 if(Number.isInteger(job)&&job>=0&&job<count){
  c.m[0x78f0]=job*4;
  segment(c,0x96a5,0x96b3);
  if(!(c.p&2)){
   c.call(0xae23);message=c.p&1?0x70:c.a;
   if(message===0x70&&confirm)c.call(0xab8f);
  }
 }
 if(job===null||(message===0x70&&confirm))segment(c,0x9624,0x962c);
 return {count,costs,check:message,state:snapshot(c)};
}
