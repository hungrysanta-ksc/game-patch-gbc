// 34/9DE4 dispatches the original $9FAC table. No gameplay calls are
// trapped; only projected WRAM fields cross into the C differential tests.
import {check} from './source.mjs';
import {offset} from './render-budget-source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {R} from './battle-result-source.mjs';

// ABA4 accesses only the first four prizes in each 10/9B80 group.
// Keep this small projection in the command bank, not in live WRAM.
export function jobHeader(rom){
 const start=offset(0x10,0x9b80),items=[];
 for(let i=0;i<32;i++)items.push(...rom.subarray(start+8*i,start+8*i+4));
 return 'static const uint8_t job_steal_items[128]={'+items+'};\n';
}

export function sourceJob(rom,row,table=physicalRng(rom)){
 const {s,f,counters,bag}=row,c=battleCpu(rom,0x1a),m=c.m;
 const a=s[R.actor],base=64*a,cmd=s[base+46];
 check(a<4&&[8,9,12,13,14,15,16,17,18].includes(cmd),'Job command');
 c.call(0x8213);
 m.set(s.subarray(0,768),0x7575);
 m.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 m.set(f.subarray(128,129),0x6203+base);m[0x6205+base]=f[129];
 m.set(f.subarray(130,134),0x7ce4);m[0x74]=f[134];m[0x7573]=f[160];
 m.fill(255,0x78da,0x78ee);
 m.set(s.subarray(R.types,R.types+8),0x7da7);m.set(s.subarray(R.dead,R.dead+8),0x7ec4);
 m[0x78d5]=s[R.script];m[0x78d3]=s[R.result];m[0x78ba]=s[R.first];m[0x7cec]=s[R.near];m[0x7ed8]=s[R.flags];
 m[0x7acb]=a;m.set(table,0x7be3);m.set(counters,0x15);
 for(let i=0;i<32;i++){m[0x60c0+2*i]=bag[i];m[0x60c1+2*i]=bag[32+i];}
 c.call(0x9de4);
 const state=Buffer.from(s),inventory=Buffer.alloc(64);
 state.set(m.subarray(0x7575,0x7875));state.set(m.subarray(0xf0,0x100),R.actorStatus);state.set(m.subarray(0xe0,0xf0),R.targetStatus);
 state[R.script]=m[0x78d5];state[R.target]=state[base+48];state[R.result]=m[0x78d3];state[R.escape]=m[0x78d4];
 for(let i=0;i<32;i++){inventory[i]=m[0x60c0+2*i];inventory[32+i]=m[0x60c1+2*i];}
 const call=Buffer.from([m[0x7ec2],m[0x78d6],m[0x78d8],m[0x7e9a],m[0x7e99],m[0x7e9b],m[0x78d7],m[0x78d9],m[0x7e1f],m[0x7e20],m[0x7ceb]]);
 const index=((m[0x70]|m[0x71]<<8)-0x7575)/64;
 check(Number.isInteger(index)&&index>=0&&index<12,'Target record pointer');
 const ti=index<4?index:index-4;
 return {s:state,bag:inventory,call,counters:Buffer.from(m.subarray(0x15,0x18)),messages:Buffer.from(m.subarray(0x78da,0x78ef)),
  numbers:Buffer.from([m[0x7e4f+ti*2],m[0x7e50+ti*2],m[0x7e5f+a*2],m[0x7e60+a*2]]),overload:m[0x7e93]};
}
