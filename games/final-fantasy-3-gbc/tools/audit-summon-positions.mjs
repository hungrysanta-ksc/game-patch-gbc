// Offline capacity gate for the registered encounter planes. No encounter
// count is inferred from a formation ID. Read the actual linked tables.
import fs from 'node:fs/promises';
import {ROOT,check,hash,input} from './source.mjs';
import {parseSymbols} from './scene-link-layout.mjs';
import {summonProgram,spillBands,slashPlan} from './summon-program.mjs';
import {denseSchedule} from './battle-dense-oam-audit.mjs';
import {summonGraphics} from './battle-summon-source.mjs';

const {data}=await input(),dir=ROOT+'/build/scene-dungeon/';
const {profiles}=JSON.parse(await fs.readFile(dir+'encounter-resources.json'));
const rom=await fs.readFile(dir+'ff3-scene-layout.gbc'),symbols=parseSymbols(await fs.readFile(dir+'ff3-scene-layout.noi','utf8'));
const romSha256=hash(rom);
check(romSha256===JSON.parse(await fs.readFile(dir+'report.json')).romSha256,'Current cartridge');
function table(key,start,size){
 const a=symbols['_'+key];check(Number.isInteger(a),'Linked '+key);
 const at=(a>>>16)*16384+(a&16383)+start;return rom.subarray(at,at+size);
}
const rows=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const bandPeak=spillBands.map(()=>0),planes=profiles.map(({profile,key,residualObjects:n,types})=>{
 const spill=table('encounter_objects'+profile,0,n*5);
 // The displacement budget applies to visible dots, including the
 // off-center fragments. Prove the margin for each linked plane.
 const map=table('encounter_maps'+profile,0,616),tiles=table('encounter_patterns'+profile,0,4096);
 function margin(x,t){
  for(let k=0;k<8;k++)if(x+k<7||x+k>152)
   check(!tiles.subarray(16*t,16*t+16).some(v=>v&(128>>k)),'Raster edge '+profile+'/'+x+'/'+t);
 }
 for(let y=0;y<11;y++)for(const x of [0,19])margin(x*8,map[y*56+x]);
 for(let i=0;i<n;i++){
  check(!(spill[i*5+4]&96),'Unflipped split source');
  margin(spill.readUInt16LE(i*5),spill[i*5+3]);
 }
 const ys=rows(n,i=>spill[5*i+2]),centers=table('strike_centers',profile*32,32);
 const targets=types.flatMap((v,i)=>v===255?[]:[i]);
 check(n<=8&&ys.every(y=>!(y&7)&&y>=0&&y<=88),'Residual capacity '+profile);
 for(let i=6;i<n;i++){
  const at=48+8*(i-6);
  check(ys[i-6]+16<at&&at+4<=ys[i],'Both HBlank margins '+profile);
 }
 for(const i of bandPeak.keys()){
  const count=ys.filter(y=>y<=8*i&&y+16>8*i).length;
  bandPeak[i]=Math.max(bandPeak[i],count);
  check(count<=spillBands[i],'Update capacity envelope for profile '+profile+' row '+i);
 }
 const pieces=rows(n,i=>[16+ys[i],8+spill.readUInt16LE(i*5),spill[i*5+3],spill[i*5+4]]);
 return {profile,key,ys,targets,centers,pieces};
});
const programs=rows(24,n=>n);
for(const n of programs.keys()){
 if(n>=12&&n<=14){
  const s=summonGraphics(data,4,n%3);
  const indices=rows(s.map.length,i=>i).filter(i=>s.map[i]!==255);
  programs[n]={titan:true,body:indices.map(i=>31+8*Math.floor(i/s.width)),x:indices.map(i=>120+8*(i%s.width))};
 }else{
  const p=summonProgram(data,n);
  check(table('summon_program_'+n,0,p.bytes.length).equals(p.bytes),'Linked timed commands '+n);
  programs[n]={tall:!!p.bytes[0],commands:p.commands,pages:p.pages.map(b=>rows(b[0],i=>[b[4*i+1],b[4*i+2]])),tail:p.tail};
 }
}
// Record all original charge waits at each source slot, before a shared
// B17F body takes ownership. The four moving quadrants are projected
// from their NES displacement, without shrinking the 8x8 tile.
const preparations=[];
for(const back of [0,1])for(let actor=0;actor<4;actor++)for(const n of programs.keys()){
 const charge=[],walk=[];
 const jobs=[0,0,0,0];jobs[actor]=n%3===2?19:15;
 summonGraphics(data,Math.floor(n/3),n%3,!!back,({pc,z})=>{
  if(![0xafc9,0xafe1,0xafe7].includes(pc))return;
  const d=Math.max(0,charge.length-40),off=d||pc===0xafe1?0:24;
  const wand=[];
  for(let j=0;j<4;j++){
   const [y,t]=z.subarray(512+off+4*j);
   if(t&&y<239)wand.push(d?Math.max(0,Math.min(96,y-33-4*actor+(j&2?-d:d))):y-33-4*actor);
  }
  charge.push(wand);
 },{actor,jobs,walk,rows:Array(4).fill(back)});
 check(charge.length===81&&walk.length===(back?16:8)*(n===0?1:2),'Source caster waits '+[n,actor,back,charge.length,walk.length]);
 preparations.push(charge);
}

// A count of 40 alone does not prove Titan can fit. Build its actual
// stable-Y plan using the same slot priorities as ff3_dense_begin, then
// independently replay all 144 lines with the retained-row checker.
function titanSlots(p,{body,x:xs}){
 const cells=body.map((y,i)=>[16+y,p.key[5]?160-xs[i]:8+xs[i],57+i,0]).slice(23).concat(p.pieces);
 const order=rows(cells.length,i=>i).sort((a,b)=>cells[a][0]-cells[b][0]);
 const slots=order.slice(0,8).sort((a,b)=>a-b),initial=Buffer.alloc(32),plan=[];
 slots.forEach((s,i)=>initial.set(cells[s],4*i));
 let last=8;
 for(const id of order.slice(8)){
  const [y,x]=cells[id];
  let best=-1,when=Infinity;
  for(const [j,s]of slots.entries()){
   const line=Math.max(12,last+4,cells[s][0]-7);
   if(line>y-19||line>=when)continue;
   if(slots.some((q,k)=>j!==k&&Math.abs(cells[q][0]-y)<8&&Math.abs(cells[q][1]-x)<8&&((q<id)!==(k<j))))continue;
   best=j;when=line;
  }
  check(best>=0,'Titan HBlank slot '+p.profile);
  last=when;slots[best]=id;plan.push(when,128+4*best,...cells[id]);
 }
 const audit=denseSchedule(initial,Buffer.from(plan),plan.length/6);
 check(audit.logical===cells.length,'All Titan fragments '+p.profile);
 return 32+slots.length;
}

function inspect(p,n){
 const {ys,key,profile,centers,targets}=p,program=programs[n];
 const h=program.tall?16:8,lines=new Uint8Array(144);
 let peak=0,logical=0,physical=0,cases=0;
 function add(y,height,move=false){
  for(let k=0;k<(move?192:1);k++){
   const top=(y+(k&1?-(k+1)/2:k/2))&255;
   if(top+height>104)continue;
   if(lines.subarray(top,top+height).some(v=>v>=10))continue;
   for(let i=0;i<height;i++)peak=Math.max(peak,++lines[top+i]);
   return;
  }
  throw Error('Line capacity '+[profile,n,y,height,cases]);
 }
 function record(count,used){
  logical=Math.max(logical,count);physical=Math.max(physical,used);
  check(used<=40,'Physical capacity '+[profile,n,used]);cases++;
 }
 if(program.titan){
  // 23 fixed plus nine impacts. The remaining seven body cells
  // and residuals are multiplexed by the existing eight-slot planner.
  const tops=new Set([null]),impactSlots=n===14?0:titanSlots(p,program);
  if(n!==14)for(const target of targets)for(let j=0;j<256;j++)
   tops.add(Math.max(0,Math.min(82,centers[4*target+3]-24+((24*j+140)>>8))));
  for(const top of tops){
   lines.fill(0);for(const y of [...ys,...program.body])add(y,8);
   if(top!==null)for(let i=0;i<9;i++)add(top+8*Math.floor(i/3),8);
   const count=ys.length+program.body.length+(top===null?0:9);record(count,top===null?count:impactSlots);
  }
 }else for(const [,b,f,dx,dy,,,,mode,ctrl]of program.commands){
  const body=program.pages[b].filter(([y,x])=>(x+dx)%(n===17&&mode===9?160:256)<=152&&((y+dy)&255)+h<=104);
  const fx=program.pages[f],my=Math.max(0,...fx.map(q=>q[0]));
  const flash=[4,7,16].includes(n)&&(ctrl&127),raster=(n===3||n===17)&&ctrl;
  const slots=flash?targets:mode&&fx.length?n===8?[mode-1]:targets:[null];
  for(const slot of slots){
   lines.fill(0);
   let retained=ys,limit=program.tall?6:8;
   if(flash){
    const raw=table('encounter_hit_objects'+profile,slot*64,64);
    if(n===16){
     const pairs=[...slashPlan(raw,body)].filter(Boolean);
     retained=pairs.map(v=>raw[4*((v&15||v>>4)-1)]-(v&15?16:24));
     const refs=pairs.flatMap(p=>[p&15,p>>4]).filter(Boolean).sort((a,b)=>a-b);
     check(refs.join()===rows(raw.filter((v,i)=>!(i&3)&&v).length,i=>i+1).join(),'Every occupied slash half');
    }else{
     retained=[...raw.filter((v,i)=>!(i&3)&&v)].map(y=>y-16);limit=10;
    }
   }else if(raster){retained=ys.flatMap(y=>[y,y]);limit=16;}
   for(const y of retained)add(y,raster?8:h);
   for(const [y]of body)add((y+dy)&255,h);
   const shift=slot===null||n===22?0:Math.max(0,Math.min(96-my,centers[4*slot+3]-((my+8)>>1)));
   const active=n===8&&mode&&!targets.includes(slot)?[]:fx;
   for(const [y]of active)add(y+shift,h,true);
   const moving=body.length+active.length;
   record(moving+retained.length,moving+Math.min(retained.length,limit));
  }
 }
 return {profile,n,peak,logical,physical,cases};
}
const result=[],charge=[];
for(const p of planes){
 for(const n of programs.keys())result.push(inspect(p,n));
 for(let actor=0;actor<4;actor++)for(const n of programs.keys()){
  let peak=0;
  for(const wand of preparations[(4*p.key[5]+actor)*programs.length+n]){
   // All six 8x8 actor cells per slot and two per visible party row.
   const lines=rows(144,y=>y>=10&&y<106?2:0);
   for(const y of [...p.ys,...wand])for(let i=y;i<y+8;i++)peak=Math.max(peak,++lines[i]);
  }
  check(peak<=10&&p.ys.length+24+4<=40,'Preparation '+[p.profile,actor]);
  charge.push({profile:p.profile,actor,n,peak});
 }
}
const max=k=>Math.max(...result.map(x=>x[k]));
const totals={profiles:planes.length,branches:programs.length,bodyCases:result.length,layouts:result.reduce((n,p)=>n+p.cases,0),
 sourceCases:preparations.length,chargeCases:charge.length,chargePeak:Math.max(...charge.map(c=>c.peak)),peak:max('peak'),logical:max('logical'),physical:max('physical'),bandPeak};
await fs.writeFile(ROOT+'/evidence/summon-capacity.json',JSON.stringify({romSha256,totals,charge,result},null,2)+'\n');
console.log(JSON.stringify(totals));
