import {check} from './source.mjs';
import {segment} from './state-source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';

// Run B959's map/attribute pass up to the fade. This is an ownership
// envelope for slots that B936 can fill, never an initial enemy count.
export function reinforcementPlane(m,replaced,type){
 const c=m.c;
 if(type===undefined)check(c.m[0x7d7b]===3&&c.m[0x7d6c]===c.m[0x7d6d]&&c.m[0x7d6d]===c.m[0x7d6e],'Shared reserve graphics');
 const types=c.m.slice(0x7da7,0x7daf);
 // Only the other original caller can refill a vacated starting slot.
 if(replaced!==undefined){
  check((replaced===0||replaced===1)&&types[0]===0&&types[1]===0,'Two active callers');
  types[replaced]=1;
 }
 for(let i=0;i<6;i++)if(types[i]===255)types[i]=1;
 if(type!==undefined){
  check(c.m[0x7d7b]===3&&type<3&&c.m[0x7d6b+type]!==255,'Layout 3 split type');
  types.fill(type,0,6);
 }
 c.m.set(types,0x7daf);
 c.a=252;segment(c,0xb959,0xb985);
 c.a=0xa0;c.x=0x20;m.call(0xba4a);
 check(c.m[0x7dd2]===6,'B909 reserve positions');
}
export function reinforcementAssets(rom,formation=327){
 const {m}=initializedBattle(rom,{formation,back:false,rows:[0,0,0,0],terrain:84,partyState:Buffer.alloc(1024)}),c=m.c;
 const ids=[...c.m.subarray(0x7d6c,0x7d6f)];
 check(ids.every(id=>id===ids[0]&&id<255),'B506 reserve ID');
 c.banks=[48,49,62,63];c.m[0x7cf6]=24;
 c.m[0x26]=ids[0];c.m[0x27]=1;c.call(0xa4fe);
 const record=Buffer.from(c.m.subarray(0x76b5,0x76f5));record[46]=0;
 const fade=rom.subarray(16+47*8192+0x1901,16+47*8192+0x1909);
 return {record,fade};
}

// Map the unoccupied entry plane to the same immutable CHR as the complete
// six-slot plane. Entry uses its own 448px scroll map until B304.
export function shareEntry(entry,full){
 const ids=[],patterns=[full.patterns];
 for(let i=0;i<entry.patterns.length;i+=16){
  const b=entry.patterns.subarray(i,i+16);
  let id=0;while(id<full.patterns.length/16&&!full.patterns.subarray(id*16,id*16+16).equals(b))id++;
  if(id*16===full.patterns.length){id+=patterns.length-1;patterns.push(b);}
  ids.push(id);
 }
 full.patterns=Buffer.concat(patterns);
 for(let i=0;i<616;i++)entry.maps[i]=ids[entry.maps[i]];
 for(let i=3;i<entry.residual.length;i+=5)entry.residual[i]=ids[entry.residual[i]];
 return Buffer.concat([entry.maps,entry.residual]);
}
