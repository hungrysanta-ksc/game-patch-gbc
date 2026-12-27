// Independent world boundary reference. Execute only the original consumers
// contributing to the decision and reload. No mapper stubs or ROM changes.
import {check} from './source.mjs';
import {stateCpu,segment} from './state-source.mjs';

function mapCpu(rom,state,world){
 check(state?.length===1024&&[0,2,3,4].includes(world),'World state');
 const c=stateCpu(rom);
 c.m.set(state,0x6000);c.m[0x78]=world;c.banks[0]=0x3a;
 return c;
}

function until(c,start,...stops){
 c.pc=start;
 for(let i=0;i<20000;i++){
  if(stops.includes(c.pc))return c.pc;
  c.step();
 }
 throw Error('World transition left the expected original consumer');
}

// D336 first clears OAM on a separate blank. Each returned entry is
// one subsequent D381 BG palette write paired with a C750 sound update.
// Stop before the final D492 pop when D4F3 reports no changed colours.
export function boundaryFade(rom,state,world,enter=false){
 const c=mapCpu(rom,state,world),m=c.m,frames=[];
 c.call(0x9091);m[0x8c]=+enter;
 for(let start=0xd46e;until(c,start,0xd47f,0xd492)===0xd47f;start=0xd48b){
  check(frames.length<32,'Unbounded D469 world fade');
  frames.push(Buffer.from(m.subarray(0x3f0,0x400)));
 }
 return frames;
}

// x/y are the pre-step player position, NOT $27/$28. Default to CC47
// and 8F43 for the destination. Optional bytes isolate individual guards
// (e.g. a blocked tile at the same coordinates) in host tests.
export function worldBoundary(rom,{state,world,vehicle,x,y,direction,tile,flags,property,jump=false}){
 const c=mapCpu(rom,state,world),m=c.m;
 const byte=v=>Number.isInteger(v)&&v>=0&&v<=255;
 check(byte(x)&&byte(y)&&byte(vehicle)&&vehicle<8&&[1,2,4,8].includes(direction),'World step');
 const dx=direction===1?1:direction===2?-1:0,dy=direction===4?1:direction===8?-1:0;
 c.call(0x8f43);
 m[0x2c]=y+dy;m[0x30]=7+dy;c.call(0xcc47);
 const at=0x7000+256*(7+dy)+((x+dx)&255);
 if(tile!==undefined){check(byte(tile)&&tile<128,'Metatile');m[at]=tile;}
 const index=0x400+2*m[at];
 if(flags!==undefined){check(byte(flags),'Passability');m[index]=flags;}
 if(property!==undefined){check(byte(property),'Property');m[index+1]=property;}
 m[0x27]=x-7;m[0x28]=y-7;m[0x2f]=0;
 m[0x42]=m[0x46]=vehicle;m[0x20]=m[0xe0]=direction;
 if(jump){
  // C21E jumps call C65D directly, bypassing the normal C556 check.
  check(vehicle===7,'Only the Invincible jumps');
  m[0xa6]=0x90;m[0xaf]=1;
  segment(c,0xc20e,0xc231);return null;
 }
 // Stop other travel branches before dismount, boulder, event script
 // or guest processing. C4EF starts a normal step. C986 returns without it.
 const stop=until(c,0xc24a,0xc502,0xc52d,0xc545,0xc4e6,0xc590,0xc6eb,0xc4ef,0xc986);
 if((stop!==0xc4ef&&stop!==0xc986)||m[0x44]!==0xc0)return null;
 const hidden=!!m[0x7e];
 segment(c,0xc1e4,0xc169);
 check(!m[0x7e]&&!c.a,'C165 fade out');
 segment(c,0xc16c,0xc8e9);
 // C8E6 stacked the facing before C859. Leave PPU transfer to the video
 // verifier. Observe the actual C93A request, parked ship fixup and facing
 // restore, stopping immediately before the fade-in call.
 segment(c,0xc859,0xc87b);
 segment(c,0xc8a9,0xc8e0);
 segment(c,0xc8ec,0xc8f1);
 check(c.a===1&&!m[0x44]&&!m[0x45]&&!m[0x4e],'C859 clears pending step');
 return {state:Buffer.from(m.subarray(0x6000,0x6400)),world:m[0x78],x:(m[0x27]+7)&255,y:(m[0x28]+7)&255,
  vehicle:m[0x46],direction:m[0x33],move:stop===0xc4ef,hidden,song:m[0x7f43],sound:m[0x7f49]};
}
