import {check} from './source.mjs';
import {summonGraphics} from './battle-summon-source.mjs';
import {cgbPalette} from './field-source.mjs';
import fs from 'node:fs/promises';

// B050 restores CHR for the party before the four ally-directed bursts.
// Compile distinct pattern dictionaries and timed emitter commands. No
// captured screenshots, combatant records or computed damage go in ROM.
const blank=Buffer.alloc(16);
const clamp=(x,max)=>Math.max(0,Math.min(max,Math.round(x)));
const resource=n=>'summon_program_'+n;
const poses=new Map();
// Each run of the same palette admits vertical pairs or a transparent
// half above/below a single cell. Search the minimum-size column plans
// against the per-band maximum across registered encounter planes.
// Reserve all 16 scanlines even for a transparent half. The 6 physical
// spill slots can carry 8 fragments, but rows must fit before reuse.
// The tall F7 pair adds spill coverage in bands 8 and 9.
export const spillBands=[0,0,0,2,2,1,2,2,2,1,1,3,2];
// $A738 can split a mixed-color cell between two residuals. Keep the
// normal entrance capacity as well as the selected enemy's active bands.
const slashBands=[0,0,0,2,2,3,3,2,2,1,1,3,2];
function solve(s,bands=spillBands){
 const {width:w,height:h,map}=s,cols=[],lines=new Uint8Array(144),add=(y,n)=>{for(let i=y;i<y+16;i++)lines[i]+=n;};
 for(let x=0;x<w;x++){
  let plans=[],min=h;
  function column(y,os){
   if(os.length>min)return;
   if(y>=h){if(os.length<min){min=os.length;plans=[];}plans.push(os);return;}
   const a=map[y*w+x],b=map[(y+1)*w+x];
   if(a===255)return column(y+1,os);
   if(y+1<h&&b!==255&&a>>6===b>>6)column(y+2,[...os,[x,y,a,b]]);
   column(y+1,[...os,[x,y-1,255,a]]);
   column(y+1,[...os,[x,y,a,255]]);
  }
  column(0,[]);cols.push(plans);
 }
 cols.sort((a,b)=>a.length-b.length);
 for(let top of [24,16,32,8,0]){
  const seen=new Set();
  lines.fill(0);bands.forEach((v,i)=>lines.fill(v,8*i,8*i+8));
  if(h===10)for(let y=32;y<80;y++)lines[y]++;let objects=[];
  function pick(i){
   if(i===cols.length)return true;
   const key=i+':'+lines.filter((_,j)=>!(j%8)).join();
   if(seen.has(key))return false;
   seen.add(key);
   for(let os of cols[i]){
    if(os.some(o=>top+8*o[1]<0||top+8*o[1]>88))continue;
    for(let o of os)add(top+8*o[1],1);
    if(Math.max(...lines)<=10&&pick(i+1)){objects.push(...os);return true;}
    for(let o of os)add(top+8*o[1],-1);
   }return false;
  }
  if(pick(0))return {objects,top,lines};
 }
}
function packed(s){
 const key=s.map.toString('hex');
 if(!poses.has(key))poses.set(key,solve(s));
 return poses.get(key);
}
// Only the 88-row actor plane scrolls. V6 has seven pixels of lateral
// clearance in both orientations. Scale the displacement, never the art.
export function summonRows(n,writes){
 const wave=n===3;
 check(writes.length===(wave?109:4),'Original scroll writes');
 return Buffer.from(Array.from({length:88},(_,y)=>{
  const line=48+Math.floor((y+.5)*8/7);
  const value=writes[wave?line-40:Math.min(3,Math.floor((line-45)/24))]<<24>>24;
  return Math.round(value*7/(wave?15:24))&255;
 }));
}

// Compile placement, not imagery. The two nibbles address 8x8 source
// fragments in the existing A738 map. Zero is a transparent half.
export function slashPlan(objects,body){
 const rest=[];
 for(let j=0;j<16;j++){
  const [y,x,,a]=objects.subarray(j*4);
  if(y)rest.push({y:(y-16)/8,x,a,id:j+1});
 }
 const capacity=slashBands.map((_,i)=>10-body.filter(([y])=>y<=8*i&&y+16>8*i).length);
 const used=capacity.map(()=>0);
 check(rest.length<=10,'Flash fragment bound');
 function pack(left,placed){
  if(!left.length){
   const slots=placed.slice().sort((a,b)=>a.y-b.y);
   let at=0;
   for(let j=6;j<slots.length;j++){
    at=Math.max(at+6,slots[j-6].y*8+18);
    if(at>slots[j].y*8-4)return null;
   }
   const out=Buffer.alloc(10);out.set(slots.map(s=>s.pair));return out;
  }
  const [h,...tail]=left;
  for(const lower of [0,1]){
   const y=h.y-lower;
   if(y<0||y>=12||used[y]>=capacity[y]||used[y+1]>=capacity[y+1])continue;
   const next=!lower&&tail.find(q=>q.x===h.x&&q.a===h.a&&q.y===y+1);
   used[y]++;used[y+1]++;
   const r=pack(tail.filter(q=>q!==next),[...placed,{y,pair:lower?h.id<<4:h.id|((next?.id??0)<<4)}]);
   used[y]--;used[y+1]--;
   if(r)return r;
  }
 }
 const plan=pack(rest,[]);check(plan,'Complete Odin flash plane');return plan;
}
// Retain all 34 tall objects and Y=24. The transparent halves must
// avoid the color fragments of every A738 target in this region.
export function summonProgram(data,n,region){
 // A shared solution for both worlds, with every transparent half
 // counted. slotPlans rechecks all A738 targets including replacements.
 const bands=region==='tokkul'?[0,0,9,6,2,2,3,4,2,1,1,3,8]:region==='ur'?[0,0,9,5,3,3,3,3,0,0,3,5,8]:region==='paired'?[0,0,9,4,2,4,3,3,2,2,2,3,8]:region===3?[0,0,0,4,2,4,3,3,2,2,1,3,8]:region===0?[0,0,0,6,3,3,2,2,0,0,2,5,9]:slashBands;
 const id=Math.floor(n/3),tall=id>=5||n===5,h=tall?16:8,frames=[],post=[],body=[],patterns=[],pages=[],commands=[];
 const src=summonGraphics(data,id,n%3,false,({pc,z,branch,tiles,audio,fade})=>{
  if(!branch||![0xf8b2,0xf8c7,0xf8be,0x89d9,0x8bea].includes(pc))return;
  const cells=[],fx=[];
  for(let j=512;j<768;j+=4){
   const [y,t,a,x]=z.subarray(j,j+4);
   if(y>=160||!t||x>=249)continue;
   const o={x,y,t,a,ink:tiles(t,1)};
   if((a&3)===3)fx.push(o);else cells.push(o);
  }
  const f={cells,fx,pal:Buffer.from(z.subarray(0x7d07,0x7d17)),bg:Buffer.from(z.subarray(0x7cf7,0x7d07)),sound:audio.length-1+Number(!!z[0xc9]),cursor:z[21],pc};
  if(!fade)frames.push(f);
  else if([9,15,21].includes(n)&&fx.length&&pc===0xf8c7)post.push(f);
 });
 const tile=(a,b=blank)=>{
  const glyph=tall?Buffer.concat([a,b]):a;
  let j=patterns.findIndex(g=>g.equals(glyph));
  if(j<0){j=patterns.length;patterns.push(glyph);}
  return 16+(tall?2:1)*j;
 };
 const {width,height,map,resources:r}=src;
 const glyph=v=>v===255?blank:r.chr.subarray((v&63)*16,((v&63)+1)*16);
 if(tall){
  const p=n===16?solve(src,bands):packed(src);check(p&&p.objects.length<=34,'Body packing '+n);
  for(const [x,y,a,b] of p.objects)body.push([p.top+8*y,160-8*width+8*x,tile(glyph(a),glyph(b)),(a===255?b:a)>>6]);
 }else{
  for(const [i,v]of map.entries())if(v!==255)body.push([56-4*height+8*Math.floor(i/width),160-8*width+8*(i%width),tile(glyph(v)),v>>6]);
 }
 let baseCursor=17,sounds=0,highest=0;
 const section=(cells)=>{
  const b=Buffer.from([cells.length,...cells.flat()]);
  let i=pages.findIndex(x=>x.equals(b));
  if(i<0){i=pages.length;pages.push(b);}
  return i;
 };
 // Keep every occupied cell. Sparse full-screen fields share a vertical
 // 8x16 pattern. Horizontal positions of a pair follow the same track.
 function emit(f,i){
  const {cells,fx}=f,parts=[],draw=(y,x,t,a=3)=>parts.push([y,x,t,a]);
  const target=[2,7,8,10,22].includes(n);
  if(n===19||n===5){
   const sorted=fx.slice().sort((a,b)=>a.y-b.y||a.x-b.x);
   for(let j=0;j<sorted.length;j+=2){
    const a=sorted[j],b=sorted[j+1];
    draw(clamp((a.y-32)*.61+16,88),clamp((a.x+(b?.x??a.x))*.305,152),tile(a.ink,b?.ink));
   }
  }else if(n===20){
   const rows=[];
   for(let j=0;j<fx.length;j++){
    const a=fx[j];if(a.t===1||!rows.length||rows.at(-1).length===3||a.y!==rows.at(-1)[0].y)rows.push([]);
    rows.at(-1).push(a);
   }
   rows.sort((a,b)=>a[0].y-b[0].y);
   for(let j=0;j<rows.length;j+=2){
    const a=rows[j],b=rows[j+1],x=clamp((a[0].x+(b?.[0].x??a[0].x))*.28,136);
    for(let k=0;k<Math.max(a.length,b?.length??0);k++)draw(clamp(16+(a[0].y-40)*.69,88),x+k*8,tile(a[k]?.ink??blank,b?.[k]?.ink));
   }
  }else if(n===22){
   for(let j=0;j<fx.length;j+=2)draw(32+8*j,0,tile(fx[j].ink,fx[j+1]?.ink));
  }else if(n===23){
   const pending=new Set(fx);
   for(const a of fx.slice().sort((a,b)=>a.y-b.y)){
    if(!pending.delete(a))continue;
    const b=[...pending].find(b=>b.x===a.x&&b.y===a.y+8);
    if(b)pending.delete(b);
    const orient=v=>{
     if(!v)return blank;
     const g=Buffer.alloc(16);
     for(let j=0;j<16;j++){const p=v.ink[j^(v.a&128?14:0)];g[j]=v.a&64?parseInt(p.toString(2).padStart(8,'0').split('').reverse().join(''),2):p;}
     return g;
    };
    draw(clamp(a.y-32,88),clamp(a.x*.67,152),tile(orient(a),orient(b)));
   }
  }else if(n===11){
   for(let j=0;j<fx.length;j++){
    const a=fx[j];draw(clamp(a.y-32,96),clamp(a.x-32,152),tile(a.ink),3|((a.a&192)>>1));
   }
  }else{
   for(const a of fx)draw(a.y,a.x,tile(a.ink),3|((a.a&192)>>1));
  }
  return {parts,target};
 }

 const bodyIndex=section(body),empty=section([]);
 const palettes=[];
 function color(p){
  let j=palettes.findIndex(q=>q.equals(p));if(j<0){j=palettes.length;palettes.push(p);}return j;
 }
 function push(row){
  const prev=commands.at(-1);
  // 32/874C branches past the 16-frame hold on failure. Never fold
  // the first effect hold into the tenth 8E56 entrance picture.
  if(commands.length!==10&&prev&&prev[0]<255&&!row[5]&&!row[6]&&row.slice(1).every((v,i)=>v===prev[i+1]))prev[0]++;
  else commands.push(row);
 }
 const mainColor=color(cgbPalette(r.palette));
 // 8E56 and 8E36 shift by a tile per wait. The viewport clips
 // whole entering columns. Only complete stationary objects use OAM.
 for(let i=9;i>=0;i--)push([1,bodyIndex,empty,i*8,0,0,0,mainColor,0,0]);
 const shifts=[],inks=[];
 // The original writes after each FB80 edge, including the last one.
 // Index by the issuing wait, not the following NMI observation.
 const raster=n===3||n===17;
 // Palette selector 1 borrows the current encounter palette, including
 // its terrain, instead of installing the compiler's test formation.
 if([4,7,8,16,18].includes(n)){
  const at=n===18?12:8;
  index(inks,cgbPalette(frames[0].bg.subarray(at,at+4)));
 }
 check(src.scans.length===(n===3?128:n===17?96:0),'IRQ stream '+n);
 function index(table,bytes){
  let k=table.findIndex(b=>b.equals(bytes));
  if(k<0){k=table.length;table.push(bytes);}
  check(k<255,'Palette/scroll directory');return k+1;
 }
 for(const [i,f] of frames.entries()){
  const {parts,target}=emit(f,i);
  let b=bodyIndex,dx=0,dy=0,mode=0;
  if(!f.cells.length)b=empty;
  if(n===2&&f.cells.length)b=section(body.map(([y,x,t,a],j)=>[y,x,tile(f.cells[j].ink),a]));
  if(n===1&&f.cells.length)dy=f.cells[0].y-r.origin.y;
  if([0,19,20].includes(n)&&i>=([0].includes(n)?16:60))dx=Math.min(80,Math.max(0,i-(n===0?17:61))*8);
  if(n===17&&i>=16&&i<39){mode=9;dx=(20-Math.round((i-16)*20/23))*8%160;}
  if(n===10||n===11){
   if(f.cells.length){dx=clamp((f.cells[0].x-r.origin.x)*.65+160,255)-160;dy=clamp((f.cells[0].y-r.origin.y)*.65+80,160)-80;}
  }
  if(target&&parts.length){
   if(n!==22){
    const x=Math.min(...parts.map(q=>q[1])),y=Math.min(...parts.map(q=>q[0]));
    for(const a of parts){a[1]-=x;a[0]-=y;}
   }
   mode=1;
  }
  const draws=(f.cursor-baseCursor)&255;baseCursor=f.cursor;
  const sound=Number(f.sound>sounds);sounds+=sound;
  if(n===8&&sounds)mode=sounds;
  let control=f.pal[0]!==15?128:0;
  if(raster){
   control=0;
   const line=src.scans[i-(n===17?40:0)];
   if(line){
    control=index(shifts,summonRows(n,line));
    if(n===17)mode=i<=104?0:1+((i-105)>>3);
   }
  }else if([4,7,8,16,18].includes(n)){
   // $7CFF (palette 2) or $7D03 (palette 3). Preserve the
   // backdrop independently of the selected plane.
   const at=n===18?12:8;
   const on=n===18?i>=32:(n===7||n===8)?i>=16&&i<25:true;
   control=(on?index(inks,cgbPalette(f.bg.subarray(at,at+4))):0)|(f.pal[0]!==15?128:0);
  }
  push([1,b,section(parts),dx&255,dy&255,sound,draws,color(cgbPalette(f.pal)),mode,control]);
  highest=Math.max(highest,parts.length+(b===empty?0:body.length));
 }
 // Some palette-only branches queue the effect before their first
 // wait. FAF6 consumes it during an intervening CHR transfer.
 if(!post.length&&!sounds){commands[10][5]=1;sounds++;}
 check(sounds+(post.length?4:0)===src.audio.length-1,'SFX owners '+n);
 const tail=post.slice(0,16).map(f=>{
  const x=Math.min(...f.fx.map(o=>o.x)),y=Math.min(...f.fx.map(o=>o.y));
  return [section(f.fx.map(o=>[o.y-y,o.x-x,tile(o.ink),3|((o.a&192)>>1)])),color(cgbPalette(f.pal))];
 });
 const draws=src.draws-((baseCursor-17)&255);
 if(draws>0)commands.at(-1)[6]+=draws;
 const length=patterns.length*h*2;
 check(pages.length<=256,'Page selectors '+n);
 check(length<=1536,'Tile limit '+n+' '+length);
 const start=16+length+palettes.length*32;
 const offsets=[];let ptr=start+pages.length*2;
 for(const p of pages){offsets.push(ptr&255,ptr>>8);ptr+=p.length;}
 const meta=Buffer.from([tall?1:0,length>>4,palettes.length,ptr&255,ptr>>8,commands.length&255,commands.length>>8,0,src.audio[1]&127,tail.length,body.length,src.draws,src.audio.length-1,0,0,0]);
 const bytes=Buffer.concat([meta,...patterns,...palettes,Buffer.from(offsets),...pages,Buffer.from(commands.flat()),Buffer.from(tail.flat()),...shifts,...inks]);
 check(bytes.length<=16384,'Emitter size '+n+' '+bytes.length);
 return {bytes,shifts,inks,commands,pages,patterns,palettes,body,tail,src,frames:frames.length,highest,sounds};
}
export async function familyAssets(data,gen,region){
 let header='',files=[];
 for(let n=0;n<24;n++)if(n<12||n>=15){
  const {bytes}=summonProgram(data,n,region),file=gen+'/summon'+n+'.c';
  await fs.writeFile(file,'#pragma bank '+(205+n)+'\n#include <stdint.h>\nconst uint8_t '+resource(n)+'[]={'+[...bytes]+'};\n');
  header+='extern const uint8_t '+resource(n)+'[];\n';files.push(file);
 }
 if(region==='paired'){
  // Same 34 tall objects, Y origin and sequence. Move only transparent
  // halves to leave three slots on the lower row of formation 47.
  const {bytes}=summonProgram(data,16,'ur'),coast=summonProgram(data,16,'tokkul'),file=gen+'/summon-ur.c';
  await fs.writeFile(file,'#pragma bank 34\n#include <stdint.h>\nconst uint8_t summon_ur[]={'+bytes.join()+'};\nconst uint8_t summon_tokkul[]={'+coast.bytes.join()+'};\n');
  files.push(file);
 }
 await fs.writeFile(gen+'/summon-family.h',header);
 return files;
}
