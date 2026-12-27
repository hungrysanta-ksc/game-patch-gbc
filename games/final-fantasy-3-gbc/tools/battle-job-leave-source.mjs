import {battleCpu} from './battle-placement-source.mjs';
import {sourceEquipmentStats} from './battle-equipment-source.mjs';
import {check} from './source.mjs';

// Field-oriented state after BB49 (or directly after the last action).
// Only notice/graphics calls and the already executed rewards are skipped.
// The ROM chooses whether to perform each of 8306, 88A4 and 8032.
export function jobLeaveReference(rom,{state,records,battle=0,result=records[816]??64,first=records[818]??0}){
 check(state.length===1024&&records.length>=256,'Party exit ABI');
 const c=battleCpu(rom,0x1a),m=c.m;
 m.set(state,0x6000);m.set(records.subarray(0,256),0x7575);
 m.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 m[0x7ced]=battle&255;m[0x7cee]=battle>>8;m[0x78d3]=result;m[0x78ba]=first;
 // Unlike the GBC field owner, NES retains back-attack orientation until
 // 816D. Recreate the incoming NES equipment row, not a second action.
 if(first&8)for(let i=0;i<4;i++)m[0x620f+i*64]^=1;
 let updated=0,rows=0;
 const step=c.step.bind(c),ret=()=>c.pc=((c.pop()|(c.pop()<<8))+1)&65535;
 c.step=function(){
  if([0x9ba2,0x8ff7,0xfa0e,0xbb49].includes(c.pc)){ret();return;}
  if(c.pc===0x8026){
   check(m[0x52]===updated&&updated<4,'8306 party update order');
   const k=64*updated++,slots=[0x6100+k,0x6200+k,0x7575+k];
   const out=sourceEquipmentStats(rom,Buffer.concat(slots.map(x=>m.subarray(x,x+64))));
   slots.forEach((x,i)=>m.set(out.subarray(i*64,i*64+64),x));ret();return;
  }
  if(c.pc===0x88a4)rows++;
  if(c.pc===0x8032){
   const inv=battleCpu(rom,0x18);
   for(let i=0;i<32;i++){inv.m[0x60c0+i*2]=m[0x60c0+i];inv.m[0x60c1+i*2]=m[0x60e0+i];}
   inv.call(0xbebf);
   for(let i=0;i<32;i++){m[0x60c0+i]=inv.m[0x60c0+i*2];m[0x60e0+i]=inv.m[0x60c1+i*2];}
   ret();return;
  }
  step();
 };
 c.call(0x811c);
 return {state:Buffer.from(m.subarray(0x6000,0x6400)),result:m[0x78d3],updated,rows};
}
