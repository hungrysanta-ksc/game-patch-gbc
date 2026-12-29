// Run the private cartridge's step-trigger and event interpreter. E39E
// selects a stream, not a synthetic list of guest appearances. FA and
// FD replace the active room without replacing the D219 program counter.
import {stateCpu,segment} from './state-source.mjs';
import {check} from './source.mjs';

function room(data,g,state,map){
 const c=stateCpu(data),m=c.m,i=256+map;
 m.set(state,0x6000);m[0x78]=3;m[0x48]=map;
 m.set(g.properties[i],0x780);m.set(g.layout[g.selection[i][0]],0x7400);
 for(const addr of [0x918a,0xb2fd]){c.banks=[58,59,62,63];c.call(addr);}
 return c;
}
export function summitTrigger(data,g,state,map=203,x=9,y=7){
 const c=room(data,g,state,map),m=c.m;
 m[0x84]=x;m[0x85]=y;m[0x33]=8;
 c.banks=[58,59,62,63];c.call(0xe39e);
 return c;
}
const pc=m=>m[0x72]+256*m[0x73];
export function actorPositions(records){
 const active=[];
 for(let i=0;i<192;i+=16)if(records[i])active.push([i/16,records[i],records[i+2],records[i+3],records[i+10]]);
 return active;
}
export function runSummitEvent(data,g,c,event,battle){
 const m=c.m,rooms=[],pages=[],audio=[],parents=[];
 let paused=false;
 check(m[0x6c]&&pc(m)===data.readUInt16LE(0x58610+2*event),'Original summit event '+event);
 function enter(n,up){
  const b=room(data,g,m.subarray(0x6000,0x6400),n);
  m.set(b.m.subarray(0x7000,0x7800),0x7000);
  m.set(b.m.subarray(0x780,0x790),0x780);m[0x48]=n;
  rooms.push(n);
  // The same E8CE table handles fixed songs, trigger songs and silence.
  b.banks=[60,61,62,63];b.call(0xe8ce);
  check([1,4].includes(b.m[0x7f42]),'E8CE request '+n);
  audio.push([7,up?20:19],b.m[0x7f42]===4?[5,127]:[2,b.m[0x7f43]]);
 }
 for(let i=0;i<4096&&m[0x6c];i++){
  const at=pc(m),op=m[0x17]?m[0x70]:data[0x50010+at];
  m[0x76]=m[0xab]=0;c.banks=[60,61,62,63];
  // Decode repeats and operands up to D26D for commands that would
  // wait on the NES PPU. The live CGB renders and plays these effects.
  if([0xd0,0xd1,0xd4,0xd5,0xe2,0xe8,0xef].includes(op)){
   segment(c,0xd219,0xd26d);
   if(op===0xd0||op===0xd1)audio.push([7,88+(op&1)]);
   // Run the actual status/HP/MP commands, outside the PPU wait.
   c.banks=[58,59,62,63];
   if(op===0xe8)c.call(0xb7b0);
   if(op===0xd4)c.call(0xb881);
   if(op===0xd5)c.call(0xb862);
  }else c.call(0xd219);
  if(op===0xf8){
   const arg=data[0x50011+at];
   audio.push([arg>=128?7:arg===127?5:2,arg&127]);
  }
  c.banks=[58,59,62,63];
  for(let a=0;a<192;a+=16)if(m[0x7000+a]){c.x=a;segment(c,0xb17c,0xb1ee);}
  m[0xf0]++;
  if(m[0x76])pages.push({id:m[0x76],pc:pc(m)-0x8000,map:m[0x48],hidden:m[0x7e]>>7,
   actors:actorPositions(m.subarray(0x7000,0x70c0))});
  if(m[0xab]===32&&battle(pc(m)-0x8000,m[0x6a]+256)===false){
   paused=true;break;
  }
  if(m[0xab]===128){parents.push(m[0x48]);enter(m[0x700],false);}
  if(m[0xab]===64){check(parents.length,'FD parent');enter(parents.pop(),true);}
 }
 check(paused||!m[0x6c],'D219 termination '+event);
 if(event===95)check(m[0x48]===204&&parents.length===1&&parents[0]===203,'Mirror termination');
 return {rooms,pages,audio,pc:pc(m)-0x8000,actors:actorPositions(m.subarray(0x7000,0x70c0))};
}
export function summitTrace(data,g,state){
 const c=summitTrigger(data,g,state),result=runSummitEvent(data,g,c,95);
 check(Buffer.from(c.m.subarray(0x6000,0x6400)).equals(state),'D219 preserves the original party');
 return result;
}
