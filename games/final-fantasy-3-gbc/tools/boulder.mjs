import {check} from './source.mjs';
import {stateCpu} from './state-source.mjs';
import {convertTiles} from './map-assets.mjs';

// 3D/BDE0 fills the two non-contiguous sprite pages at PPU $1800 and
// $1900. The contiguous $1840..193F slice replaces the surface island in
// VBK1, slots 0..15, for the lifetime of the intact floating-world rock.
export function boulderTiles(rom){
 const c=stateCpu(rom),chr=Buffer.alloc(8192),write=c.write.bind(c);
 c.banks=[58,61,62,63];c.m[0x6020]=1;
 let address=0;
 c.write=(k,v)=>{
  if(k===0x2006)address=(address*256+v)&65535;
  else if(k===0x2007){check(address<chr.length,'BE92 boulder CHR range');chr[address++]=v;}
  else write(k,v);
 };
 c.call(0xbde0);
 const bank=16+11*8192;
 check(chr.subarray(0x1840,0x1940).equals(Buffer.concat([
  rom.subarray(bank+0x740,bank+0x800),rom.subarray(bank+0x1e80,bank+0x1ec0)
 ])),'BE0D / BE1C boulder CHR');
 return convertTiles(chr.subarray(0x1840,0x1940));
}
function piece(o,i,y,t,a,x){
 if(y<=39||y>=191||x<=32||x>=200)return;
 o.set([y-31,x-32,t>=0x84?t-0x84:t,8+(a===2||a===130?0:4)+((a&192)>>1)],i);
}
// Produce tables, not OAM pictures. The five $999C rows retain the
// cumulative delta data. DA3A orders each column-major pose for CGB DMA.
export function boulderHeader(rom){
 const bytes=(addr,n)=>rom.subarray(16+58*8192+addr-0x8000,16+58*8192+addr-0x8000+n);
 const fire=Buffer.alloc(5*8),rows=[],rock=Buffer.alloc(16);
 const raw=bytes(0x9b04,16);
 for(let i=0;i<16;i+=4)piece(rock,i,...raw.subarray(i,i+4));
 for(let i=0;i<5;i++){
  const row=bytes(bytes(0x99da+i*2,2).readUInt16LE(),16);
  check(row[15]===255,'999C five explosions');
  let x=80,y=80;
  for(let j=0;j<15;j+=3){
   x=(x+row[j])&255;y=(y+row[j+1])&255;
   check(row[j+2]<5&&x>=40&&x<=184&&y>=47&&y<=175,'999C explosion within viewport');
   rows.push(...row.subarray(j,j+3));
  }
  const p=bytes(0x9a48+i*8,8);
  for(const [j,k]of [0,4,2,6].entries()){
   check(p[k]>=0x84&&p[k]<0x8e&&(p[k+1]&63)===2,'9A48 explosion palette');
   fire.set([p[k]-0x84,8+((p[k+1]&192)>>1)],i*8+j*2);
  }
 }
 const directions=bytes(0x9b2e,17),paths=[];
 for(let i=0;i<16;i+=2){
  check(directions[i]===32+(i>>1)&&directions[i+1]<15,'9B73 debris order');
  paths.push(directions[i+1]*16);
 }
 check(directions[16]===255,'9B73 debris terminator');
 const shipDirections=bytes(0x9b3f,9);
 for(let i=0;i<8;i+=2){
  check(shipDirections[i]===(i>>1)&&shipDirections[i+1]<14,'9A94 ship fragmentation');
  paths.push(shipDirections[i+1]*16);
 }
 check(shipDirections[8]===255,'9A94 debris terminator');
 const delta=bytes(0x9cb4,224);
 check(paths.every(i=>i+16<=delta.length)&&delta.every(v=>[0,1,255].includes(v)),'9BBC motion range');
 // 9AF2 copies the first four OBJ entries. Their XY is invariant
 // across the rotor, direction and either trigger cell. Once the
 // introductory DMA is over, only these eight fragments and the five
 // fire groups can affect the scanline budget. Retain counts, not art.
 const ship=stateCpu(rom),m=ship.m;
 ship.y=m[0x42]=5;m[0x33]=2;ship.call(0xd8d3);
 const initial=Buffer.alloc(160);
 for(let i=0;i<16;i+=4)initial.set([m[512+i]-31,m[515+i]-32,m[513+i],12],i);
 const origin=initial.subarray(0,16).filter((v,i)=>!(i&2));
 const budget=boulderFrames(rom,initial).slice(1).concat(saroniaFrames(rom,2,0).slice(325)).map(page=>{
  let count=0;
  const lines=new Uint8Array(168);
  for(let i=0;i<160;i+=4)if(page[i]){
   count++;
   for(let j=0;j<8;j++)lines[page[i]+j]++;
  }
  const peak=Math.max(...lines.subarray(16,160));
  check(count>=20&&count<=28&&peak<=10,'9B14 sprite limits');
  return (count-20)*16+peak;
 });
 // 3D/BE55 loads B0..BF from 0B/9F00 on the surface. Only B5 is used.
 const tile=16+11*8192+0x1f50;
 const data={blast_origin:origin,blast_budget:budget,blast_tiles:boulderTiles(rom),blast_rock:rock,
  blast_ball:convertTiles(rom.subarray(tile,tile+16)),
  blast_fire:Buffer.concat([fire,fire.map((v,i)=>v+(i&1?0:16))]),blast_rows:rows,blast_paths:paths,blast_bits:bytes(0x9c1c,8),
  blast_mask:bytes(0x9c24,16),blast_dy:bytes(0x9c34,128),blast_delta:delta};
 // D799 / D81E. Include the ship's original 4 tiles followed by
 // 16 contiguous 4-tile poses from the same PRG bank. 0B:AC00 is
 // also the resident BDE0 CHR, so the final landing restores it.
 const base=16+11*8192;
 const shipTiles=convertTiles(Buffer.concat([rom.subarray(base+0xc00,base+0xc40),rom.subarray(base+0x1100,base+0x1500)]));
 return '#ifdef FF3_ENTERPRISE_TILES\nstatic const uint8_t ship_tiles[]={'+[...shipTiles].join(',')+'};\n#else\n'+
  Object.entries(data).map(([k,v])=>'static const uint8_t '+k+'[]={'+[...v].join(',')+'};\n').join('')+'#endif\n';
}

// Execute A520, all four A433 loops, then 8527 -> 9A7B. Observe the
// outgoing NES OAM at each A85A / 9B5D call and advance F0 in place of
// waiting for video and sound. The first DMA holds the pre-event page;
// the first 9B5D still shows the last shot, not a fire frame.
export function saroniaFrames(rom,direction,clock){
 const c=stateCpu(rom),m=c.m,frames=[];
 c.banks=[58,59,62,63];c.pc=0xa520;c.push(0x4f);c.push(255);
 m[0x33]=direction;m[0xf0]=clock;m[0x42]=m[0x46]=4;m[0x6000]=1;
 let shots=0,blast=0;
 while(c.pc!==0x5000){
  if(c.pc===0xa437||c.pc===0x9a7f){
   if(c.pc===0xa437)shots++;else blast++;
   if(shots+blast>1){
    const page=Buffer.alloc(160);
    let n=0;
    for(let j=512;j<768;j+=4){
     // 9A70 leaves slots 0..3 in place. Off-screen pieces keep a
     // zero reservation ahead of the dense fire groups at NES slot 24.
     if(blast>1&&j<528)n=j-512;
     if(blast>1&&j===528)n=16;
     const [y,t,a,x]=m.subarray(j,j+4);
     if(y<=39||y>=191||x<=32||x>=200)continue;
     const fire=t>=132&&t<142;
     check((a&63)===(fire?2:3)&&(fire||t===181||t===192||t>=104&&t<128),'A520 OBJ');
     const tile=fire?t-132+16:t===181?26:t===192?128:t;
     page.set([y-31,x-32,tile,(fire?8:12)+((a&192)>>1)],n);n+=4;
    }
    frames.push(page);
   }
   m[0xf0]++;c.pc+=3;
  }
  if(c.steps>600000)throw Error('A520 step budget');
  c.step();
 }
 check(shots===325&&blast===128&&m[0x42]===0&&m[0x46]===0&&
  !m[0x6000]&&m[0x6001]===83&&m[0x6002]===71&&m[0x6003]===3&&
  (m[0x602f]&64)&&!m[0x19],'A520 transfer count / landing state');
 return frames;
}

// Test oracle only. Start from the airship pose actually on screen before
// EF 01. 9B5D transfers the old page, then 9B73 increments BC and 9B14
// draws the next five explosions. The final update does not issue a DMA.
export function boulderFrames(rom,initial){
 const c=stateCpu(rom),m=c.m,frames=[];
 c.banks=[58,59,62,63];
 check(initial.length===160&&initial.subarray(128).every(v=>!v),'EF 01 initial OAM tail');
 for(let i=0;i<16;i+=4){
  const [y,x,t,a]=initial.subarray(i,i+4);
  check(t>=104&&t<=127&&(a&15)===12,'EF 01 requires Cid airship');
  m.set([y+31,t,3+((a&96)<<1),x+32],512+i);
 }
 c.call(0x9af2);
 do{
  const o=m[0xbc]?Buffer.alloc(160):Buffer.from(initial);
  const draw=i=>piece(o,i,...m.subarray(512+i,516+i));
  for(let i=0;i<m[38];i+=4)draw(i);
  for(let i=128;i<160;i+=4)draw(i);
  frames.push(o);
  m[0x84]=0;c.call(0x9b73);c.call(0x9b14);
  check(m[38]===80,'999C original object count');
 }while(m[0xbc]<128);
 check(frames.length===128,'9ACA explosion duration');
 return frames;
}

// A stopped ship can only change its rotor and shadow between E0 and
// EF. Check both pages against the same direction and contact tile.
function pendingShip(rom,initial,actual,clock){
 function flight(y,d,tick){
  const c=stateCpu(rom),m=c.m,page=Buffer.alloc(160);
  m[0x6020]=1;c.y=m[0x42]=m[0x46]=5;
  m[0x33]=d;m[0xf0]=tick;m[0x27]=82-7;m[0x28]=y-7;
  c.call(0xd8d3);c.call(0xd537);
  for(let i=0;i<m[38];i+=4){
   const [py,t,a,px]=m.subarray(512+i,516+i);
   page.set([py-31,px-32,t>=192?t-64:t>=144?t-132:t,12+((a&192)>>1)],i);
  }
  return page;
 }
 for(const y of [54,55])for(const d of [1,2,4,8]){
  if(flight(y,d,clock).equals(actual)&&[0,1,4,5].some(t=>flight(y,d,t).equals(initial)))return true;
 }
 return false;
}

// Use the FF46 bus observer rather than sampling OAM once per debugger
// stop. Duplicates must be byte-identical, including the unused tail.
function blastRecords(log){
 const prior=[...log.matchAll(/boulder-prior:([0-9a-f]{320})/g)].at(-1);
 check(prior,'Missing pre-blast OAM');
 const records=new Map();
 for(const [,base,group] of log.matchAll(/boulder-dma:(\d+):([0-9a-f:,]+)/g)){
  for(const [i,row] of group.split(',').entries()){
   const k=+base+i;
   check(!records.has(k)||records.get(k)===row,'Conflicting DMA '+k);
   records.set(k,row);
  }
 }
 const pages=[];
 for(let k=1;k<=records.size;k++){
  check(records.has(k),'Missing boulder transfer '+k);
  const [op,clock,bytes]=records.get(k).split(':');
  if(+op===239)pages.push({k,clock:+clock,actual:Buffer.from(bytes,'hex')});
 }
 return {initial:Buffer.from(prior[1],'hex'),pages};
}

// The 9B5D handoff to fire is unique even if the first projectile is
// outside the LCD. Recover F0 at A520 from the final A484 publication.
export function auditShoots(rom,log){
 const {initial,pages}=blastRecords(log);
 const direction=({121:1,120:2,112:4,104:8})[initial[2]&251];
 const fire=pages.findIndex(({actual})=>actual[18]>=16&&actual[18]<26);
 check(direction&&fire>=326&&pages[fire].clock===0,'A520 approach / transfer count '+fire);
 const start=(pages[fire-1].clock-325)&255;
 const frames=saroniaFrames(rom,direction,start);
 let next=0,held=0,peak=0,lead=0,walk=0;
 for(const {k,clock,actual}of pages){
  if(!next&&(clock!==((start+1)&255)||!lead)){
   // An E0 publication may complete while EF is already fetched.
   // Only a rotor/shadow phase of the *same* airship is legal.
   const c=stateCpu(rom);c.y=c.m[0x42]=4;c.m[0x33]=direction;c.m[0xf0]=clock;c.call(0xd8d3);
   const pose=Buffer.alloc(160);
   for(let i=0;i<c.m[38];i+=4){
    const [y,t,a,x]=c.m.subarray(512+i,516+i);
    pose.set([y-31,x-32,t===192?128:t,12+((a&192)>>1)],i);
   }
   check(actual.equals(initial)||actual.equals(pose),'A85A hold '+k);lead++;continue;
  }
  if(next===452&&actual[2]>=192&&actual[2]<208&&actual.subarray(16).every(v=>!v)){walk++;continue;}
  const expected=next<325?(start+1+next)&255:next-325;
  if(next<452&&clock===expected&&actual.equals(frames[next])){
   const lines=new Uint8Array(160);
   for(let i=0;i<160;i+=4){
    const y=actual[i];
    for(let row=Math.max(16,y);row<y+8&&row<160;row++)peak=Math.max(peak,++lines[row]);
   }
   next++;continue;
  }
  check(next&&actual.equals(frames[next-1]),'A520 transfer '+k+' clock '+clock+' expected '+expected+' index '+next);
  held++;
 }
 check(lead&&next===452&&peak<=10,'A520 pages / OAM '+next+'/'+peak);
 return {frames:453,shots:325,fire:127,held:held+lead-1,walk,peak};
}

export function auditBoulder(rom,log){
 let {initial,pages}=blastRecords(log),frames=boulderFrames(rom,initial);
 let next=0,held=0,peak=0,pending=false;
 for(const {k,clock,actual} of pages){
  if(!next&&actual.equals(initial))continue;
  // ff3_field_flush can complete one pending E0 airship publication
  // after EF has been fetched. Reproduce the entire D8D3/D537 page
  // at the same contact before using it as the input to 9AF2.
  if(!next&&actual.subarray(128).every(v=>!v)){
   check(!pending&&pendingShip(rom,initial,actual,+clock),'Unrecognized D8D3 pre-blast DMA');
   pending=true;
   initial=actual;frames=boulderFrames(rom,initial);continue;
  }
  // After 9ACC the field can publish the first D8F4 walking pose
  // before the interpreter fetches E1. This is not an explosion tick.
  if(next===128&&+clock===128&&actual[2]>=192&&actual[2]<208&&
    actual.subarray(128).every(b=>!b))continue;
  // objects() updates the clock before the pointer on the way out.
  // A final hold still has to reproduce every byte of the last page.
  if(next>0&&actual.equals(frames[next-1])&&(+clock===next-1||next===128&&+clock===128)){held++;continue;}
  check(next<frames.length&&next===+clock&&actual.equals(frames[next]),'9B5D transfer '+k+' clock '+clock+' expected '+next);
  const lines=new Uint8Array(168);
  for(let i=0;i<160;i+=4){
   const y=actual[i];
   for(let j=y;j<y+8&&j<160;j++)if(j>=16)peak=Math.max(peak,++lines[j]);
  }
  next++;
 }
 check(next===128&&peak<=10,'Boulder frame or line limit '+next+'/'+peak);
 return {frames:next,held,peak};
}
