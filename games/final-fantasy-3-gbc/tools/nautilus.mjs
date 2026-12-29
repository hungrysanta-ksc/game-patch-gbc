import {stateCpu} from './state-source.mjs';
import {check} from './source.mjs';

// D73E calls DA07 for the ship and D9DA for its shadow. BEB7 moves
// its four live entries to the tail and puts the splash at the head.
// Keep the original two splash poses. World CHR FC..FF maps to BC..BF.
export function nautilusHeader(rom){
 const c=stateCpu(rom),m=c.m;
 const row=(name,values)=>'static const uint8_t '+name+'[]={'+values+'};\n';
 const read=(at,n)=>Array.from({length:n},(_,i)=>c.read(at+i));
 const spray=[];
 c.banks=[60,61,62,63];
 for(const clock of [0,1]){
  m[38]=0;m[0x8a]=106;m[0xf0]=clock;
  c.call(0xbeb7);
  check(m[38]===16,'BEB7 splash size');
  for(let i=512;i<528;i+=4){
   const [y,t,a,x]=m.subarray(i,i+4);
   check(t>=252&&(a&63)===3,'BEB7 splash CHR and palette');
   spray.push(y-31,x-32,t-64,12|((a&192)>>1));
  }
 }
 c.banks=[58,59,62,63];
 // 9442 uses one indexed table for the two bubble routines and
 // a separate index into the same permutation for the fish school.
 return row('spray',spray)+row('drift',read(0x97ef,32))+
  row('swim',read(0x962d,64))+row('school',read(0x966d,32))+
  row('currents',read(0xfe00,256));
}
