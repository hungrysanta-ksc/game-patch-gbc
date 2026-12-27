import {check} from './source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {segment} from './state-source.mjs';

// Stop at the next consumer. In particular the rendering and target-input
// routines are not replaced by successful calls. Each A press is independent.
function runTo(cpu,pc,...stops){
 cpu.pc=pc;
 for(let n=0;n<30000;n++){
  if(stops.includes(cpu.pc))return cpu.pc;
  cpu.step();
 }
 throw Error('Spell menu did not reach a branch at '+cpu.pc.toString(16));
}

// 34/9A69 reads the active job, 35/B655 orders the learned list by the
// highest permanent MP cap, and B877 checks current battle MP independently.
// Call only for an actor the command collector can actually select.
export function originalSpellMenu(rom,state,records,actor,flags=0){
 check(state.length===1024&&records.length>=256&&Number.isInteger(actor)&&actor>=0&&actor<4,'Spell menu party');
 const c=battleCpu(rom,0x1a),m=c.m;
 m.set(state,0x6000);m.set(records.subarray(0,256),0x7575);
 m.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 m[0x52]=actor;m[0x7ed8]=flags;
 c.call(0xa541);
 segment(c,0x9a69,0x9a98);
 const commands=[...m.subarray(0x7400,0x7404)],rows=[];
 if(!commands.includes(21))return {commands,rows,blocked:'job'};
 if(runTo(c,0xb646,0xb64d,0xb655)===0xb64d)return {commands,rows,blocked:'battle'};
 check(Array.from({length:8},(_,i)=>state[305+64*actor+2*i]).some(Boolean),'Magic job missing all MP caps');
 segment(c,0xb655,0xb6cc);
 const top=c.pop();
 check(top===m[0x46]&&top<=7,'Unexpected spell page');
 for(let y=0;y<=top;y++){
  const level=top-y+1,slots=[];
  m[0x24]=level;m[0x25]=(level-1)*2;
  segment(c,0xb6f2,0xb6fe);const mp=c.a;
  segment(c,0xb70f,0xb719);const max=c.a;
  for(let x=0;x<3;x++){
   const i=3*y+x,id=m[0x7400+i],sp=c.s;
   m[0x26]=i;m[0x27]=8+7*x;
   // B74A uses the class mask from B8FD. B751 prints the denial sign
   // while B75C clears only the selectable ID, not the learned bit.
   if(runTo(c,0xb734,0xb76c,0xb76f)===0xb76f){slots.push(null);continue;}
   const allowed=m[0x7400+i]!==255;
   check(c.a===id&&(allowed||m[0x7ad7+8+7*x]===0x73),'Spell name or denial sign');
   m[0x24]=y;m[0x26]=x;
   const branch=runTo(c,0xb877,0xb8b5,0xb9a4,0xb9f0,0xba27);
   const mode=branch===0xb8b5?0:branch===0xb9a4?6:branch===0xb9f0?9:1;
   if(mode)check(m[0x7ac7+actor]===level-1,'B8A6 reserved tier');
   slots.push({id,allowed,valid:!!mode,mode,target:mode===6?m[0xb3]:0});
   c.s=sp;
  }
  rows.push({level,mp,max,slots});
 }
 return {commands,rows,blocked:null};
}
