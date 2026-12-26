import {check} from './source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {segment} from './state-source.mjs';
import {R,resultSeed} from './battle-result-source.mjs';
export const PLAN=878,TURN_BYTES=884,TURN=828,NUMBERS=845,OP=877;
export function turnSeed(op=0){const b=Buffer.alloc(TURN_BYTES);b.set(resultSeed());b.fill(0,R.types,R.types+8);b.fill(0xa5,TURN,TURN+13);b.set([5,10,20,40],TURN+13);b[PLAN]=255;b[PLAN+1]=1;b[OP]=op;return b;}
export function turnSupported(b){if(b[R.result])return false;if(b[R.first]&1)return true;
 for(let i=4;i<12;i++){const p=i*64;if((b[p+1]&232)||((b[p+2]&224)&&!(b[p+2]&32)))continue;
  if(b[R.types+i-4]>3)return false;
  if(b[p+55]&&(((b[R.flags]&128)&&(!b[PLAN+1]||b[PLAN+1]>8))||b.subarray(p+56,p+64).some(x=>(x&127)>=88)))return false;if((b[p+2]&32)&&b.subarray(R.types,R.types+8).every(x=>x===255))return false;
 }return true;
}
// Actual A732/9777 and all RNG/sort/target instructions run unmodified.
// Eligibility above is the port's explicit capability boundary, not an
// independent implementation used to generate expected action tuples.
export function sourceTurn(rom,b,counters=[17,73,239],table=physicalRng(rom)){
 check(b.length===TURN_BYTES&&b[OP]<7,'Turn ABI');const state=Buffer.from(b);
 if(!b[OP]&&!turnSupported(b))return {state,ok:0,counters:Buffer.from(counters)};
 const c=battleCpu(rom,b[OP]&&b[OP]!==6?0x1a:0x18);c.m.set(b.subarray(0,768),0x7575);c.m.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 c.m.set(b.subarray(R.types,R.types+8),0x7da7);c.m[0x7ed8]=b[R.flags];c.m.set(table,0x7be3);c.m.set(counters,0x15);
 c.m[0x7be2]=b[PLAN];c.m[0x78b7]=b[PLAN+1];c.m.set(b.subarray(PLAN+2),0x7d6b);
 if(b[OP]===6){
  state[PLAN]=255;state[PLAN+1]=b[R.flags]&1;
  for(let i=0;i<8;i++){
   const t=b[R.types+i];if(t>=4)continue;
   const a=0x7675+i*64;c.m[0x5d]=a&255;c.m[0x5e]=a>>8;
   c.push(b[PLAN+2+t]);segment(c,0xa5f9,0xa60d);
  }
  state.set(c.m.subarray(0x7575,0x7875));
 }
 else if(b[OP]===5){
  if(b[TURN+13]>=10||b.subarray(R.types,R.types+8).every(v=>v===255)||b.subarray(R.types,R.types+8).some(v=>v>3&&v!==255))return {state,ok:0,counters:Buffer.from(counters)};
  c.m[0x7d7b]=b[TURN+13];c.call(0x8295);state.set(c.m.subarray(0x7575,0x7875));
 }
 else if(b[OP]===3){segment(c,0x81dd,0x8212);state.set(c.m.subarray(0x7575,0x7875));}
 else if(b[OP]===4){
  const step=c.step.bind(c);c.step=function(){if([0x8ff7,0x8411,0xa458].includes(this.pc)){this.pc=((this.pop()|(this.pop()<<8))+1)&65535;return;}step();};
  c.call(0xba41);state.set(c.m.subarray(0x7575,0x7875));state.set(c.m.subarray(0x7ec4,0x7ecc),R.dead);state.set(c.m.subarray(0x7400,0x7420),NUMBERS);
  const count=c.m[0x64];if(count){state[R.script]=c.m[0x78d5];state[R.message]=c.m[0x78da];}return{state,ok:count,counters:Buffer.from(counters)};
 }
 else if(b[OP]===2){const actor=b[R.actor],r=b.subarray(actor*64,actor*64+64),eligible=i=>!(b[i*64+1]&192)&&!(b[i*64+2]&1);
  if(b[R.result]||actor>=4||(r[1]&192)||!(r[2]&224)||((r[2]&32)&&![0,1,2,3].some(eligible)))return {state,ok:0,counters:Buffer.from(counters)};
  c.m[0x52]=actor;c.m[0x5f]=actor*64;
  if(r[2]&32){c.banks=[0x30,0x31,0x3e,0x3f];c.m[0x7cf6]=0x18;c.call(0xbf17);}
  else segment(c,0xa67e,0xa685);
  state.set(c.m.subarray(0x7575,0x7875));
 }
 else if(b[OP]){c.m.set(b.subarray(TURN,TURN+13),0x7acb);for(let i=0;i<4;i++)c.m[0x6118+i*64]=b[TURN+13+i];c.call(0x9777);state.set(c.m.subarray(0x7acb,0x7ad8),TURN);}
 else if(!(b[R.first]&1)){c.call(0xa732);state[PLAN+1]=c.m[0x78b7];state.set(c.m.subarray(0x7575,0x7875));}
 return {state,ok:1,counters:Buffer.from(c.m.subarray(0x15,0x18))};
}
export function turnCases(rom){const rows=[],add=(tag,b,counters=[17,73,239])=>rows.push({tag,state:b,counters});
 for(let layout=0;layout<10;layout++)for(let mask=0;mask<256;mask++){const b=turnSeed(5);b[TURN+13]=layout;for(let i=0;i<8;i++){b[R.types+i]=mask&(128>>i)?i&3:255;b[(i+4)*64+51]=(mask+i*17)&255;}add('live-enemy-row-lifetime',b);}
 for(const layout of [10,255]){const b=turnSeed(5);b[TURN+13]=layout;add('invalid-row-layout',b);}
 for(let v=0;v<256;v++){
  const b=turnSeed(4);for(let i=0;i<12;i++){const p=i*64;b[p+1]=(v+i*23)&255;b[p+2]=(v+i*31)&255;b.writeUInt16LE([0,1,62,63,2000,65535][i%6],p+3);b.writeUInt16LE([0,15,16,1000,2000,65535][i%6],p+5);}add('whole-party-enemy-poison',b);
  const a=turnSeed(3);for(let i=0;i<12;i++){const p=i*64;a[p+2]=(v+i)&255;a[p+44]=v;a[p+46]=v;a[p+47]=255-v;a[p+48]=v^165;}add('turn-reentry-clear-preserve-jump',a);
 }
 for(let v=0;v<256;v++){const b=turnSeed(2);b[R.actor]=v&3;const a=(v&3)*64;b[a+1]=v&192;b[a+2]=v;b[a+47]=0xa5;b[a+48]=0xd7;add('party-auto-priority',b,[17,v,239]);}
 for(let mask=0;mask<16;mask++)for(let counter=0;counter<256;counter+=17){const b=turnSeed(2);b[R.actor]=2;b[130]=33;for(let i=0;i<4;i++)b[i*64+2]|=mask&(1<<i)?1:0;add('confused-target-retry',b,[17,counter,239]);}
 for(const actor of [4,11,255]){const b=turnSeed(2);b[R.actor]=actor;add('auto-invalid-actor',b);}
 for(let v=0;v<256;v++){const b=turnSeed();b[257]=v;b[258]=v;b[65]=v;b[130]=v;add('status-precedence',b,[v,255-v,239]);}
 for(let v=0;v<256;v++){const b=turnSeed(1);for(let i=0;i<12;i++)b[i*64+1]=(v+i*23)&255;b.set([v,v,255-v,128],TURN+13);add('sort-filter-wrap-ties',b,[v,255-v,239]);}
 for(const levels of [[99,99,99,99],[99,99,1,99],[255,255,255,255]])for(const enemy of [0,12,239,240,255])for(const evade of [0,1,50,100,255])for(const flags of [0,1,128,129]){const b=turnSeed();for(let i=0;i<4;i++)b[i*64]=levels[i];for(let i=4;i<12;i++){b[i*64]=enemy;b[i*64+34]=evade;}b[R.flags]=flags;add('flee-level-wrap',b);}
 for(const status of [64,128,192]){const b=turnSeed();for(let i=0;i<4;i++)b[i*64+1]=status;add('no-party-target',b);}
 for(const first of [0,1])for(const disabled of [0,64,128])for(const special of [1,100]){const b=turnSeed();b[R.first]=first;b[257]=disabled;b[311]=special;add('unsupported-or-skipped-special',b);}
 for(const flags of [128,129]){const b=turnSeed();b[R.flags]=flags;add('boss-boundary',b);}
 if(rom){
  for(const id of [0xb4,0xd2])for(const tick of [0,1,2,3,255])for(const cursor of [1,3,8])for(const v of [0,17,73,199,254]){
   const b=turnSeed(),cpu=battleCpu(rom,0x18);cpu.m[0x7d6b]=id;cpu.m.set(physicalRng(rom),0x7be3);cpu.a=cpu.y=0;cpu.call(0xa4f6);
   b.set(cpu.m.subarray(0x7675,0x76b5),256);b[R.flags]=129;b.set([tick,cursor,id],PLAN);
   b.fill(255,R.types+1,R.types+8);for(let i=5;i<12;i++)b[i*64+1]=128;
   if(v===17)b[258]=128;
   if(v===199)for(let i=0;i<4;i++)b[64*i+1]=128;
   add('boss-script-and-shift',b,[17,v,239]);
   if(!tick&&cursor===1){const entry=Buffer.from(b);entry[OP]=6;add('boss-entry-rng',entry,[17,v,239]);}
  }
  for(const flags of [0,129])for(const id of [35,163,57])for(const v of [0,64,230]){
   const b=turnSeed();b[R.flags]=flags;b[PLAN+1]=8;
   for(let i=4;i<12;i++){const p=64*i;b[p+55]=100;b.fill(id,p+56,p+64);}
   b[1]=128;b[129]=64;b[194]=1;add('shared-script-targets',b,[17,v,239]);
  }
 }
 const confused=turnSeed();confused[258]=32;confused.fill(255,R.types,R.types+8);add('empty-confused-target-boundary',confused);
 const tie=turnSeed(1);tie.fill(0,TURN+13,TURN+17);add('all-agility-zero-no-draw',tie);
 const skip=turnSeed();skip[R.result]=128;add('resolved-result-boundary',skip);
 return rows;
}
export function turnFixtures(rom){const table=physicalRng(rom),chunks=[],counts={};let previous=Buffer.alloc(TURN_BYTES),negativeOffset;
 const delta=(a,b,first=false)=>{const d=[];for(let i=0;i<a.length;i++)if(a[i]!==b[i]||(first&&i===0))d.push(i&255,i>>8,b[i]);return Buffer.from([d.length/3&255,d.length/3>>8,...d]);};
 for(const row of turnCases(rom)){const r=sourceTurn(rom,row.state,row.counters,table),initial=delta(previous,row.state),expected=delta(row.state,r.state,!chunks.length);if(!chunks.length)negativeOffset=initial.length+8;chunks.push(initial,Buffer.from(row.counters),Buffer.from([r.ok]),expected,r.counters);counts[row.tag]=(counts[row.tag]||0)+1;previous=r.state;}
 return {table,bytes:Buffer.concat(chunks),cases:Object.values(counts).reduce((a,b)=>a+b,0),counts,negativeOffset};
}
