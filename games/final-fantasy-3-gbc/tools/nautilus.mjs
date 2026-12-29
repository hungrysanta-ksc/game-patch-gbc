import {stateCpu} from './state-source.mjs';
import {worldRegion,vehicleGraphics} from './world-source.mjs';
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
 // EF 09. A6AF emits three fragments. A734 and A7E2 share an
 // origin and emit 24 occluders plus a 16-tile ship. Keep the CHR
 // offsets and two rotor poses, not a set of completed OAM frames.
 const cracks=[],masks=[],rotor=[];m[0xf0]=0;
 for(let i=0;i<64;i+=8){
  m[0xbc]=i;c.call(0xa6af);
  for(let j=512;j<524;j+=4){
   const [y,t,a,x]=m.subarray(j,j+4);
   check(t>=188&&t<=191&&(a&63)===3,'A6AF fragments');
   cracks.push(y===248?0:y-31,x-32,t-183,12|((a&192)>>1));
  }
 }
 for(const frame of [0,2]){
  m[0xbc]=frame;c.banks=[58,59,62,63];c.call(0xa734);c.banks=[58,59,62,63];c.call(0xa7e2);
  check(m[38]===176,'A734 mask and A7E2 ship');
  for(let i=0;i<40;i++){
   const [y,t,a,x]=m.subarray(528+4*i,532+4*i);
   check(x===167-frame+8*(i&3),'A734 shared columns');
   if(i<24){
    check(y===112+8*(i>>2)&&a===32&&t>=183&&t<=187,'A734 mask');
    if(!frame)masks.push(t-183);
   }else{
    check(y===118-(frame>>1)+8*((i-24)>>2)&&a===3&&t>=192,'8857 ship');
    rotor.push(t-64);
   }
  }
 }
 c.banks=[58,59,62,63];
 const state=Buffer.alloc(1024);state[8]=3;state[32]=64;
 const opening=vehicleGraphics(rom,state).whirlpool.subarray(7*16);
 // The lower five rows of B7..BB completely occlude the shadow.
 // The reveal at gate 25 crosses only opaque sea tiles.
 const world=worldRegion(rom,state);
 check(rom[0x890+25]===12&&rom[0x8d0+25]===65&&opening.subarray(64,80).every((v,i)=>!(i&1)||v===255),'A734 opaque lower mask');
 for(let y=65;y<=67;y++)for(let x=11;x<=17;x++){
  const tile=world.cells[y*256+x];
  for(const id of world.meta.subarray(tile*4,tile*4+4)){
   const p=world.graphics.subarray(16*id,16*id+16);
   for(let k=0;k<16;k+=2)check((p[k]|p[k+1])===255,'EF 09 visible background');
  }
 }
 return row('claim_tiles',[...opening])+row('claim_cracks',cracks)+
  row('claim_masks',masks)+row('claim_ship',rotor)+row('spray',spray)+row('drift',read(0x97ef,32))+
  row('swim',read(0x962d,64))+row('school',read(0x966d,32))+
  row('currents',read(0xfe00,256));
}
