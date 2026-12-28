import {stateCpu} from './state-source.mjs';
import {convertTiles} from './map-assets.mjs';
import {gbcPoses} from './exploration-assets.mjs';
import {check} from './source.mjs';

// A31F and A377 use AB69 with different radii and angular velocities.
// Store only the two coordinates. 88DB chooses wings and shadow live.
export function flightHeader(rom){
 const cpu=stateCpu(rom),m=cpu.m,xy=[];
 const point=(angle,radius)=>{
  cpu.banks=[58,59,62,63];m[0x65]=radius;m[0x66]=angle;m[0x67]=angle>>8;
  m[0x26]=32;m[0xf0]=0;cpu.call(0xa3d6);
  xy.push(m[0x40],(m[0x41]-24)&255);
 };
 let a=0x1b0,r=255;
 while(r>=96){point(a,r--);a+=2;}
 do{point(a,r);a+=4;}while((a&1023)!==512);
 const grab=xy.length/2;
 a=0x150;r=255;
 while(r>=48){point(a++,r);r-=3;}
 const lift=xy.length/2;
 while(r<248){point(a,r);a+=2;r+=2;}
 const count=xy.length/2;
 check(grab===356&&lift===426&&count===528,'A31F/A377 flight duration');
 const at=16+11*8192+0x1500,player=16+59*8192+0x9aa;
 const tiles=convertTiles(rom.subarray(at,at+512));
 const art=gbcPoses(rom.subarray(player,player+16),2);
 for(let i=0;i<16;i+=2)art[i]+=192;
 return '#pragma bank 15\n#include <stdint.h>\n#define GRAB '+grab+'\n#define LIFT '+lift+'\n#define END_FLIGHT '+count+
  '\nconst uint8_t path_xy[]={'+xy+'};const uint8_t wings[]={'+[...tiles]+'};const uint8_t carried[]={'+[...art]+'};\n#include "dragon-flight.inc"\n';
}
