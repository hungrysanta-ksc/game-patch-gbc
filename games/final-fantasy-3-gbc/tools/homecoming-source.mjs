// 2C/AF75 through B16A. Follow D219, C1BB/E2AF entrances and the
// same active event across world swaps. No synthetic input route.
import {stateCpu,segment} from './state-source.mjs';
import {actorPositions} from './tower-mirror-source.mjs';
import {worldRegion} from './world-source.mjs';
import {check} from './source.mjs';

export function homecoming(data,g,state){
 check(state.length===1024,'Homecoming requires a complete party');
 const c=stateCpu(data),m=c.m,pages=[],rooms=[],audio=[],moves=[],flights=[];
 const pc=()=>m[0x72]+256*m[0x73]-0x8000;
 const party=()=>Buffer.from(m.subarray(0x6000,0x6400));
 const blocking=[];let outside=false,tiles,flight;
 const maps=new Map();
 const snapshot=()=>({
  pc:pc(),world:m[0x78],map:outside?255:m[0x48],outside,hidden:m[0x7e]>>7,
  position:[0,1].map(i=>(m[(outside?0x27:0x29)+i]+7)&(outside?255:63)),
  vehicle:outside?m[0x42]:0,actors:outside?[]:actorPositions(m.subarray(0x7000,0x70c0)),
  state:party()
 });
 const effect=()=>audio.push(m[0x7f49]===255?[8,127]:[7,m[0x7f49]&127]);
 const song=()=>{
  const op=m[0x7f42];
  check(op===1||op===4,'Homecoming song '+op);
  audio.push(op===4?[5,127]:[2,m[0x7f43]]);
 };
 function inside(first=false){
  const id=(m[0x78]?256:0)+m[0x48],p=g.properties[id];outside=false;
  m.set(p,0x780);m.set(g.layout[g.selection[id][0]],0x7400);
  for(const addr of [0x918a,0xb2fd]){
   c.banks=[58,59,62,63];c.call(addr);
  }
  // 918A and B2FD bind the selected actors and their collision data.
  m[0x29]=((p[0]&31)-7)&63;m[0x2a]=((p[1]&31)-7)&63;
  const tile=m[0x7400+(p[1]&31)*32+(p[0]&31)];
  m[0xa5]=m[0x400+tile]&3;m[0x43]=m[0x400+tile]&0x34;
  m[0x33]=4;m[0xab]=m[0x44]=m[0x45]=0;m[0x2d]=1;
  if(first)return;
  c.banks=[60,61,62,63];m[0x7f42]=0;c.call(0xe8ce);song();
  rooms.push(snapshot());
 }
 function world(){
  outside=true;m[0x2d]=m[0x44]=m[0x45]=m[0xab]=0;
  // C859 expands the active page and checks for a parked vehicle.
  // Only cache the rows during this event (no terrain edits). The
  // persistent save slot keeps its real last-save world throughout.
  const w=m[0x78],input=party();input[8]=w;
  if(!maps.has(w))maps.set(w,worldRegion(data,input));
  const region=maps.get(w);tiles=region.cells;m.set(region.collision,0x400);
  c.banks=[58,59,62,63];segment(c,0xc8a9,0xc8c8);song();effect();
  rooms.push(snapshot());
 }
 m.set(state,0x6000);m[0x78]=3;m[0x48]=254;m[0x6c]=1;
 // Reconstruct the arrival before CB, including the four steps from
 // FA FE. Only the commands starting at AF75 belong to this audit.
 m[0x72]=0x50;m[0x73]=0xaf;inside(true);
 for(let t=0;t<8192;t++){
  const at=pc(),op=m[0x17]?m[0x70]:data[0x58010+at];
  check(m[0x6c]&&at>=0x2f50&&at<=0x316a,'Homecoming cursor '+at.toString(16));
  m[0x76]=0;c.banks=[60,61,62,63];
  if(op===0xd0||op===0xd2||op===0xdd){
   // Follow the actual command handlers to their display boundary.
   // B938 and D3AF wait on the NES PPU; DD transfers execution
   // irreversibly to 1F/BFFD. Only the latter retains its call stack.
   const sp=c.s;
   segment(c,0xd219,op===0xd0?0xb938:op===0xd2?0xd3af:0xbffd);
   if(op===0xdd){
    check(pc()===0x316b&&!outside&&m[0x48]===253&&c.banks[1]===31,'DD staff roll handoff');
    return {rooms,pages,audio,moves,flights,blocking,state:party(),pc:pc()};
   }
   c.s=sp;
   if(op===0xd0)effect();
  }else c.call(0xd219);
  // B775 rewinds the PC while FC is holding. Capture during the
  // dwell, before the last decrement advances to the next command.
  if(outside&&op===0xfc&&m[0x75])flight=snapshot();
  if(op===0xf8){
   check(m[0x7f42]===12,'B71C final fade');audio.push([6,m[0x71]]);
  }
  if(m[0xab]===192){
   segment(c,0xe2d2,0xe2d7);effect();
   segment(c,0xe2da,0xc0ed);world();continue;
  }
  if(m[0xab]===128){
   segment(c,0xe2aa,0xe2ac);segment(c,0xe28f,0xe292);effect();
   segment(c,0xe2af,0xe2b9);inside();continue;
  }
  if(outside&&(m[0x44]&128)){
   check(op===0xfb&&flight,'C1BB scripted gate');
   flights.push(flight);flight=null;
   segment(c,0xc1bb,0xc1c0);effect();
   segment(c,0xc1c3,0xc1d9);inside();continue;
  }
  if(m[0x76]&&at>=0x2f75)pages.push({...snapshot(),id:m[0x76]});
  const d=m[0x20]&15;
  if(d){
   c.a=m[0x33]=d;
   if(outside){
    // The ring buffer is populated for the address the CPU computes.
    // Run C556 with the actual tile, through passability and C966.
    segment(c,0xc65d,0xc69d);
    m[m[0x80]+256*m[0x81]]=tiles[m[0x82]+256*m[0x83]];
    c.a=d;c.pc=0xc556;
    for(let i=0;![0xc4ef,0xc4e6,0xc986].includes(c.pc);i++){
     check(i<256,'C556 travel budget');c.step();
    }
    check(c.pc!==0xc4e6,'Scripted flight blocked '+pc().toString(16));
    if(c.pc===0xc986){
     check(m[0x44]===192,'C966 floating continent');
     segment(c,0xc165,0xc169);segment(c,0xc16c,0xc8e6);world();continue;
    }
    m[0x27]=m[0x82]-7;m[0x28]=m[0x83]-7;
   }else{
    c.call(0xe396);
    if(c.p&1){blocking.push({pc:pc(),d,position:snapshot().position,slot:c.x>>4});continue;}
    m[0x29]=(m[0x84]-7)&63;m[0x2a]=(m[0x85]-7)&63;
    m[0x6021]&=191;
   }
   if(at>=0x2f75)moves.push({pc:pc(),world:m[0x78],map:outside?255:m[0x48],outside,d,position:snapshot().position});
  }
  if(outside)continue;
  for(let i=0;i<(d?16:1);i++){
   c.banks=[58,59,62,63];
   for(let a=0;a<192;a+=16)if(m[0x7000+a]){c.x=a;segment(c,0xb17c,0xb1ee);}
   m[0xf0]++;
  }
 }
 throw Error('Homecoming execution budget '+pc().toString(16));
}
