import {check} from './source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {segment} from './state-source.mjs';
import {R,resultSeed} from './battle-result-source.mjs';
export const TURN_BYTES=846,TURN=828,OP=845;
export function turnSeed(op=0){const b=Buffer.alloc(TURN_BYTES);b.set(resultSeed());b.fill(0,R.types,R.types+8);b.fill(0xa5,TURN,TURN+13);b.set([5,10,20,40],TURN+13);b[OP]=op;return b;}
export function turnSupported(b){if(b[R.result])return false;if(b[R.first]&1)return true;
 for(let i=4;i<12;i++){const p=i*64;if((b[p+1]&232)||((b[p+2]&224)&&!(b[p+2]&32)))continue;
  if(b[p+55]||(b[R.flags]&128))return false;if((b[p+2]&32)&&b.subarray(R.types,R.types+8).every(x=>x===255))return false;
 }return true;
}
// Actual A732/9777 and all RNG/sort/target instructions run unmodified.
// Eligibility above is the port's explicit capability boundary, not an
// independent implementation used to generate expected action tuples.
export function sourceTurn(rom,b,counters=[17,73,239],table=physicalRng(rom)){
 check(b.length===TURN_BYTES&&b[OP]<3,'Turn ABI');const state=Buffer.from(b);
 if(!b[OP]&&!turnSupported(b))return {state,ok:0,counters:Buffer.from(counters)};
 const c=battleCpu(rom,b[OP]?0x1a:0x18);c.m.set(b.subarray(0,768),0x7575);c.m.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 c.m.set(b.subarray(R.types,R.types+8),0x7da7);c.m[0x7ed8]=b[R.flags];c.m.set(table,0x7be3);c.m.set(counters,0x15);
 if(b[OP]===2){const actor=b[R.actor],r=b.subarray(actor*64,actor*64+64),eligible=i=>!(b[i*64+1]&192)&&!(b[i*64+2]&1);
  if(b[R.result]||actor>=4||(r[1]&192)||!(r[2]&224)||((r[2]&32)&&![0,1,2,3].some(eligible)))return {state,ok:0,counters:Buffer.from(counters)};
  c.m[0x52]=actor;c.m[0x5f]=actor*64;
  if(r[2]&32){c.banks=[0x30,0x31,0x3e,0x3f];c.m[0x7cf6]=0x18;c.call(0xbf17);}
  else segment(c,0xa67e,0xa685);
  state.set(c.m.subarray(0x7575,0x7875));
 }
 else if(b[OP]){c.m.set(b.subarray(TURN,TURN+13),0x7acb);for(let i=0;i<4;i++)c.m[0x6118+i*64]=b[TURN+13+i];c.call(0x9777);state.set(c.m.subarray(0x7acb,0x7ad8),TURN);}
 else if(!(b[R.first]&1)){c.call(0xa732);state.set(c.m.subarray(0x7575,0x7875));}
 return {state,ok:1,counters:Buffer.from(c.m.subarray(0x15,0x18))};
}
export function turnCases(){const rows=[],add=(tag,b,counters=[17,73,239])=>rows.push({tag,state:b,counters});
 for(let v=0;v<256;v++){const b=turnSeed(2);b[R.actor]=v&3;const a=(v&3)*64;b[a+1]=v&192;b[a+2]=v;b[a+47]=0xa5;b[a+48]=0xd7;add('party-auto-priority',b,[17,v,239]);}
 for(let mask=0;mask<16;mask++)for(let counter=0;counter<256;counter+=17){const b=turnSeed(2);b[R.actor]=2;b[130]=33;for(let i=0;i<4;i++)b[i*64+2]|=mask&(1<<i)?1:0;add('confused-target-retry',b,[17,counter,239]);}
 for(const actor of [4,11,255]){const b=turnSeed(2);b[R.actor]=actor;add('auto-invalid-actor',b);}
 for(let v=0;v<256;v++){const b=turnSeed();b[257]=v;b[258]=v;b[65]=v;b[130]=v;add('status-precedence',b,[v,255-v,239]);}
 for(let v=0;v<256;v++){const b=turnSeed(1);for(let i=0;i<12;i++)b[i*64+1]=(v+i*23)&255;b.set([v,v,255-v,128],TURN+13);add('sort-filter-wrap-ties',b,[v,255-v,239]);}
 for(const levels of [[99,99,99,99],[99,99,1,99],[255,255,255,255]])for(const enemy of [0,12,239,240,255])for(const evade of [0,1,50,100,255])for(const flags of [0,1]){const b=turnSeed();for(let i=0;i<4;i++)b[i*64]=levels[i];for(let i=4;i<12;i++){b[i*64]=enemy;b[i*64+34]=evade;}b[R.flags]=flags;add('flee-level-wrap',b);}
 for(const status of [64,128,192]){const b=turnSeed();for(let i=0;i<4;i++)b[i*64+1]=status;add('no-party-target',b);}
 for(const first of [0,1])for(const disabled of [0,64,128])for(const special of [1,100]){const b=turnSeed();b[R.first]=first;b[257]=disabled;b[311]=special;add('unsupported-or-skipped-special',b);}
 for(const flags of [128,129]){const b=turnSeed();b[R.flags]=flags;add('boss-boundary',b);}
 const confused=turnSeed();confused[258]=32;confused.fill(255,R.types,R.types+8);add('empty-confused-target-boundary',confused);
 const tie=turnSeed(1);tie.fill(0,TURN+13,TURN+17);add('all-agility-zero-no-draw',tie);
 const skip=turnSeed();skip[R.result]=128;add('resolved-result-boundary',skip);
 return rows;
}
export function turnFixtures(rom){const table=physicalRng(rom),chunks=[],counts={};let previous=Buffer.alloc(TURN_BYTES),negativeOffset;
 const delta=(a,b,first=false)=>{const d=[];for(let i=0;i<a.length;i++)if(a[i]!==b[i]||(first&&i===0))d.push(i&255,i>>8,b[i]);return Buffer.from([d.length/3&255,d.length/3>>8,...d]);};
 for(const row of turnCases()){const r=sourceTurn(rom,row.state,row.counters,table),initial=delta(previous,row.state),expected=delta(row.state,r.state,!chunks.length);if(!chunks.length)negativeOffset=initial.length+8;chunks.push(initial,Buffer.from(row.counters),Buffer.from([r.ok]),expected,r.counters);counts[row.tag]=(counts[row.tag]||0)+1;previous=r.state;}
 return {table,bytes:Buffer.concat(chunks),cases:Object.values(counts).reduce((a,b)=>a+b,0),counts,negativeOffset};
}
