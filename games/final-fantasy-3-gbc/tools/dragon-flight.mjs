import {stateCpu} from './state-source.mjs';
import {convertTiles} from './map-assets.mjs';
import {gbcPoses} from './exploration-assets.mjs';
import {check} from './source.mjs';

// A31F and A377 use AB69 with different radii and angular velocities.
// Store only the two coordinates. 88DB chooses wings and shadow live.
function flightData(rom){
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
 return {grab,lift,count,xy,tiles,art};
}

export function flightHeader(rom){
 const {grab,lift,count,xy,tiles,art}=flightData(rom);
 return '#pragma bank 15\n#include <stdint.h>\n#define GRAB '+grab+'\n#define LIFT '+lift+'\n#define END_FLIGHT '+count+
  '\nconst uint8_t path_xy[]={'+xy+'};const uint8_t wings[]={'+[...tiles]+'};const uint8_t carried[]={'+[...art]+'};\n#include "dragon-flight.inc"\n';
}

// Reconstruct the visible OAM page from A3D6 coordinates. The 160x144
// viewport clips whole 8x8 objects, not individual wing or rider pixels.
function projection({xy,grab,lift,art},i,leader){
 const page=Buffer.alloc(160),lines=new Uint8Array(144);
 let n=0;
 const t=i-(i>=grab?grab:0)+1,x=xy[2*i],y=xy[2*i+1];
 function part(px,py,tile,attr){
  px&=255;py&=255;
  if(py>39&&py<191&&px>32&&px<200){
   page.set([py-31,px-32,tile,attr],n);n+=4;
  }
 }
 for(let j=0;j<16;j++)part(x-8+(j&3)*8,y-8+(j>>2)*8,(t&16?0:16)+j,12);
 if(t&1)for(let j=0;j<4;j++)part(x-8+j*8,y+24,j===0||j===3?128:129,j===3?44:12);
 if(i<lift)page.set(leader,n);
 else for(let j=0;j<4;j++){
  const k=(t&8)+j*2;
  part(x-4-(t&1)*16+(j&1)*8,y+14+(j&2)*4,art[k],art[k+1]);
 }
 for(let j=0;j<160;j+=4){
  const line=page[j]-16;
  for(let r=Math.max(0,line);r<Math.min(144,line+8);r++)lines[r]++;
 }
 const hash=page.reduce((h,b)=>(h*33+b)>>>0,0);
 return {hash,peak:Math.max(...lines)};
}

// Mesen may emit the same batch on successive LCD callbacks. Merge by
// transfer number. A repeated page on the bus is a separate observation.
export function flightSamples(log){
 const rows=new Map();
 let count=0;
 for(const [,total,first,group] of log.matchAll(/dragon-dma:(\d+):(\d+):([\d:,]+)/g)){
  count=Math.max(count,+total);
  for(const [offset,row] of group.split(',').entries()){
   const i=+first+offset;
   check(i>0&&i<=+total&&(!rows.has(i)||rows.get(i)===row),'Dragon DMA index '+i);
   rows.set(i,row);
  }
 }
 check(count>0&&rows.size===count,'Incomplete dragon DMA');
 return Array.from({length:count},(_,i)=>{
  const parts=rows.get(i+1).split(':').map(Number);
  check(parts.length===4&&[18,19].includes(parts[0]),'Dragon DMA record');
  return parts;
 });
}

export function auditFlights(rom,log){
 const path=flightData(rom),samples=flightSamples(log);
 return [18,19].map(id=>{
  const prior=log.match(new RegExp('dragon-leader:'+id+':([a-f0-9]{32})'));
  check(prior,'EF flight leader '+id);
  const leader=Buffer.from(prior[1],'hex'),start=id===18?0:path.grab,end=id===18?path.grab:path.count;
  let next=start,peak=0,held=0,last,hash;
  for(const [event,page,busy,actual] of samples){
   if(event!==id||!busy)continue;
   if(last===page){
    check(hash===actual,'Held dragon frame '+next);held++;continue;
   }
   check(next<end&&(page===192||page===220),'Flight page '+next);
   const expected=projection(path,next,leader);
   check(expected.hash===actual,'Dragon DMA '+next+' '+actual+' expected '+expected.hash);
   peak=Math.max(peak,expected.peak);
   last=page;hash=actual;next++;
  }
  check(next===end&&peak<=10,'Dragon frames or line limit '+next+'/'+end+'/'+peak);
  return {event:id,frames:next-start,held,peak};
 });
}
