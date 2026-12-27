// Offline NES execution versus the linked cartridge. Unlike the controller
// route, intentionally fill every slot with every species, including ones
// absent in a particular count roll. Do not install probes in the game.
import {input,ROOT,check} from './source.mjs';
import {readRegion} from './cartridge-budget.mjs';
import {deathMachine,deathPictures,deathSourceVisible,sourceCoordinate} from './battle-death-resources.mjs';
import {reinforcementPlane} from './reinforcement-source.mjs';
import {divides,residentEnemy} from './battle-resident-bg.mjs';
import {expandDeath} from './verify-profile-pool.mjs';
import fs from 'node:fs/promises';
const {data}=await input(),region=await readRegion(ROOT,'paired');
const {profiles,death}=region.linked;
const records=JSON.parse(await fs.readFile(ROOT+'/build/scene-paired/death-resources.json')).profiles;
let layouts=0,blocks=0,edges=0,pixels=0;
const seen=new Set();
for(const p of profiles){
 const [formation,...key]=p.key,back=!!key[4];
 if(!divides(formation))continue;
 const payload=region.parts[p.profile-4],r=records[p.profile-4],id=r.shared??p.profile;
 const mask=expandDeath(death.get('death_cells'+id),death.get('death_bounds'+id),death.get(r.stampName),
  death.get('death_edges_'+r.stampBank),k=>death.get(k),payload.maps,Buffer.alloc(0));
 check(r.present===252&&r.peak<=r.half&&r.count===150&&p.residualObjects===0,'Six-slot wipe extent');
 const options={formation,counts:key.slice(0,4),back,reserve:true};
 const {m,p:view}=deathMachine(data,options);
 const cells=new Map();
 for(let k=0;k<mask.cells.length;k+=40){
  const cell=mask.cells.subarray(k,k+40);
  const col=back?19-cell[0]:cell[0],slot=2*Math.floor(col/5)+Number(cell[1]>=6);
  check(cell[6]===(128>>slot)&&cell[23]===0&&cell.subarray(15,23).every(x=>x===255),'Full replacement owner');
  cells.set(cell[1]*20+cell[0],cell);
 }
 check(cells.size===150,'Slot coverage');
 for(let type=0;type<3&&m.c.m[0x7d6b+type]!==255;type++){
  reinforcementPlane(m,undefined,type);
  const pos=type*100;
  for(let flash=0;flash<=6;flash++){
   if(flash){
    m.c.m[0x7e8f]=256>>flash;m.c.m[0x7e90]=3;m.call(0xa738);m.call(0xaf34);
   }
   const img=residentEnemy({...view,initialPpu:Buffer.from(m.ppu.bytes)});
   for(const cell of cells.values()){
    const [x,y]=cell,slot=7-Math.log2(cell[6]);
    if(flash&&flash!==slot+1)continue;
    const at=pos+(flash?50:0)+5*((y-1)%5)+x%5,t=payload.objects[at],v=y*56+x,u=img.maps[v];
    check(payload.objects[at+25]===img.maps[616+v]&&payload.patterns.subarray(t*16,t*16+16).equals(img.patterns.subarray(u*16,u*16+16)),'B96F/A738 '+[p.profile,type,slot,flash]);
    blocks++;
   }
  }
  const sig=[formation,+back,type].join();
  if(seen.has(sig))continue;
  seen.add(sig);
  const {frames}=deathPictures(data,{...options,divisionType:type},252);
  for(const frame of frames){
   for(const cell of cells.values())for(let row=0;row<8;row++){
    const [x,y]=cell,sy=cell[7+row],cursor=frame.x[(sy-48)>>3];
    const bits=mask.stamps[((back?32:0)*8+cursor*8+(sy&7))*20+x];
    const at=pos+5*((y-1)%5)+x%5,t=payload.objects[at]*16+row*2;
    const ink=payload.patterns[t]|payload.patterns[t+1];
    for(let bit=0;bit<8;bit++){
     const [sx,expectedY]=sourceCoordinate(view,x*8+bit,(y-1)*8+row);
     check(sy===expectedY&&!!(ink&bits&(128>>bit))===deathSourceVisible(frame,sx,sy),'BB0A '+[sig,frame.frame,x,y,row,bit]);
     pixels++;
    }
   }
   edges++;
  }
 }
 layouts++;
}
check(layouts===56&&seen.size===30&&edges===seen.size*37,'Full division catalog');
console.log({layouts,blocks,edges,pixels});
