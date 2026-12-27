import {check} from './source.mjs';
import {offset} from './render-budget-source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {R} from './battle-result-source.mjs';
import {segment} from './state-source.mjs';

export function terrainJobHeader(rom){
 const maps=offset(1,0xa24e),props=offset(0x30,0x98c0)+8*80;
 return '#define TERRAIN_SINGLE '+rom[offset(0x35,0xab06)]+'u\n'+
  'static const uint8_t terrain_maps[]={'+[...rom.subarray(maps,maps+256)]+'};\n'+
  'static const uint8_t terrain_properties[]={'+[...rom.subarray(props,props+64)]+'};\n';
}

// Execute both callers, including their separate AAC3 banked reads and
// 31/A300 random target search. Only the turn boundary is supplied by host.
export function sourceTerrainJob(rom,row,table=physicalRng(rom)){
 const {s,counters,map,background}=row,c=battleCpu(rom,0x1a),m=c.m;
 const a=s[R.actor],base=64*a;
 check(a<4&&s[base+46]===11,'Terrain command');
 c.call(0x8213);
 m.set(s.subarray(0,768),0x7575);
 m.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 m.set(s.subarray(R.types,R.types+8),0x7da7);m.set(s.subarray(R.dead,R.dead+8),0x7ec4);
 m[0x78d5]=s[R.script];m[0x78d3]=s[R.result];m[0x78ba]=s[R.first];m[0x7cec]=s[R.near];m[0x7ed8]=s[R.flags];
 m[0x7acb]=m[0x52]=a;m[0x5f]=base;m[0x74c8]=map;m[0x7ce3]=background;
 m.set(table,0x7be3);m.set(counters,0x15);
 segment(c,0xaa22,0xaa5a);
 const selected=Buffer.from(m.subarray(0x7575+base+47,0x7575+base+49));
 c.call(0x8213);m.fill(255,0x78da,0x78ee);
 c.call(0x9de4);
 const state=Buffer.from(s);
 state.set(m.subarray(0x7575,0x7875));state.set(m.subarray(0xf0,0x100),R.actorStatus);state.set(m.subarray(0xe0,0xf0),R.targetStatus);
 state[R.script]=m[0x78d5];state[R.target]=state[base+48];state[R.result]=m[0x78d3];state[R.escape]=m[0x78d4];
 const call=Buffer.from([m[0x7ec2],m[0x78d6],m[0x78d8],m[0x7e9a],m[0x7e99],m[0x7e9b],m[0x78d7],m[0x78d9],m[0x7e1f],m[0x7e20],m[0x7ceb]]);
 return {s:state,selected,call,counters:Buffer.from(m.subarray(0x15,0x18)),messages:Buffer.from(m.subarray(0x78da,0x78ee)),
  numbers:Buffer.from(m.subarray(0x7e4f,0x7e6f)),kind:m[0x54],spell:m[0x7e88]};
}
