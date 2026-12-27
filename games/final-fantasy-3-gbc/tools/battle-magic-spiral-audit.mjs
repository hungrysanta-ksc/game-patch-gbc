// Optional paired-layout check after compiling the live ROM. Use the
// linked split-colour fragments, all four stationary two-column party
// rows and every B385 wait. Conservatively retain cells even when NES X
// clipping or a removed monster would release a slot.
import fs from 'node:fs';
import {parseSymbols} from './scene-link-layout.mjs';
import {ROOT,check} from './source.mjs';
const dir=ROOT+'/build/scene-paired/',s=parseSymbols(fs.readFileSync(dir+'ff3-scene-layout.noi','utf8'));
const rom=fs.readFileSync(dir+'ff3-scene-layout.gbc'),{profiles}=JSON.parse(fs.readFileSync(dir+'encounter-resources.json','utf8'));
function table(name,size){
 const a=s['_'+name];check(Number.isInteger(a),'Linked '+name);
 const at=(a>>>16)*16384+(a&16383);return rom.subarray(at,at+size);
}
function values(file,name){
 const a=fs.readFileSync(dir+'generated/'+file+'-assets.h','utf8').split(name+'[]={')[1];
 check(a,'Generated '+name);return a.split('}')[0].split(',').map(Number);
}
const sine=values('spiral','spiral_sine'),angles=values('spiral','spiral_angles');
const origin=values('battle-entry','ff3_entry_initial');
function ring(actor,t){
 const b=t<60?127+t:187,ry=t?(sine[((b>>1)+64)&127]*(b>>1))>>8:0;
 const mul=(a,d)=>{const v=sine[a&255];return v&128?-(((255-v)*d)>>7):v*d>>7;};
 const centre=origin[4+actor]+8+mul(angles[actor],Math.max(0,t-60)*4),spots=[];
 for(let i=0;i<8;i++){
  const y=centre+mul(-t*4+32*i,ry);
  if(y>=0&&y<144)spots.push(y<44?y>>2:11+(((y-44)*7)>>3));
 }
 return spots;
}
let pictures=0,changed=0,peak=0;
for(const {profile,residualObjects:n} of profiles){
 const spill=table('encounter_objects'+profile,n*5),census=new Uint8Array(144);
 check(n<=8,'B385 total OAM '+profile);
 census.fill(2,10,106);
 for(let i=0;i<n;i++)for(let j=0;j<8;j++)census[spill[5*i+2]+j]++;
 for(let actor=0;actor<4;actor++)for(let t=0;t<108;t++){
  const spots=ring(actor,t);
  function fits(dy){
   const lines=census.slice();
   for(const y of spots){
    if(y+dy<0||y+dy>136)return false;
    for(let j=0;j<8;j++)if(++lines[y+dy+j]>10)return false;
   }
   return true;
  }
  pictures++;if(fits(0))continue;
  let d=1;while(d<=24&&!fits(d)&&!fits(-d))d++;
  check(d<=24,'B385 scanline overflow '+[profile,actor,t]);changed++;peak=Math.max(peak,d);
 }
}
check(profiles.length===364&&pictures===profiles.length*4*108,'Paired census size');
console.log(JSON.stringify({profiles:profiles.length,pictures,changed,peak}));
