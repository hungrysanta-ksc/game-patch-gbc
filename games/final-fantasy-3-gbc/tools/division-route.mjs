// Diagnostic itineraries only. Resolve the active landing through 918A/E2AF
// and walk using E3B4, including the same tile on the return trip.
import fs from 'node:fs/promises';
import {cgbPalette} from './field-source.mjs';
import {npcOriginal} from './npc-motion-source.mjs';
import {fieldOam,fieldPixels} from './exploration-pixels.mjs';
import {screenshotRgb} from './map-pixels.mjs';
import {makeObjectAssets} from './object-assets.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {vehicleGraphics} from './world-source.mjs';
import {worldDoors} from './story-field-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {stateCpu,segment} from './state-source.mjs';
import {check} from './source.mjs';

export function divisionRoute(data,gate){
 check(gate===137||gate===164,'Unsupported surface gate');
 const {groups:g}=makeMapAssets(data,{verify:false}),doors=worldDoors(data,true);
 const cpu=stateCpu(data);
 function land(i,from){
  const a=256+i,p=g.properties[a],t=g.layout[g.selection[a][0]],c=g.collision[p[0]>>5],x0=p[0]&31,y0=p[1]&31;
  const [sx,sy]=from??[x0,y0],q=[[sx,sy,0,'']],seen=new Set(),out=new Map();
  for(const [x,y,z,path] of q){
   let key=x+32*y+1024*z;if(seen.has(key))continue;seen.add(key);
   for(let [dx,dy,d] of [[0,-1,'U'],[1,0,'R'],[0,1,'D'],[-1,0,'L']]){
    let u=x+dx,v=y+dy;if(u<0||v<0||u>=32||v>=32)continue;
    let pos=u+v*32,n=t[pos],k=c[n*2],code=c[n*2+1];
    if(k&128&&!(i===164&&code===240)){if(!out.has(pos))out.set(pos,{x:u,y:v,n,code,to:doors.find(r=>r[0]===3&&r[1]===i&&r[2]===u&&r[3]===v)?.[4],path:path+d});continue}
    cpu.m[0xa5]=z;cpu.a=cpu.m[0x44]=k&128?0:k;cpu.call(0xe3b4);if(!(cpu.p&1))q.push([u,v,cpu.m[0xa5],path+d]);
   }
  }
  return [...out.values()]
 }
 const plan=[{map:255,path:'U',to:gate}],stack=[];
 let map=gate,from;
 const itinerary=gate===137?[139,138,140,141,0,142,143,144,145,146,147]:
  [166,0,165,167,171,0,170,0,169,0,168,0,172,173];
 while(itinerary.length||map!==255){
  const dest=itinerary.shift()??0;
  const step=land(map,from).find(s=>dest?s.to===dest:s.code===0);
  check(step,'Missing landing '+map+' to '+dest);
  const {path,x,y}=step;
  if(dest)stack.push({map,from:[x,y]});
  const next=dest?{map:dest}:stack.pop()??{map:255};
  plan.push({map,path,to:next.map,from,landing:next.from});
  map=next.map;from=next.from;
 }
 return plan;
}

const unpack=hex=>Buffer.from(hex,'hex');
function position(f,origin){
 return [0,1].map(i=>origin?(origin[i]+f[i]+7)&255:(f[i]+7)&63);
}
function checkLanding(g,s,map,revision,xy){
 const f=unpack(s.field),world=map===255;
 check(f[23]===3&&f[24]===map&&s.world===Number(world)&&s.revision===revision,'Landing '+map);
 const expected=xy??[...g.properties[256+map].subarray(0,2)].map(n=>n&31);
 check(position(f,world?s.origin:null).join()===expected.join(),'Landing coordinates '+map);
}
export function auditDivisionWalk(data,catalog,spec,q){
 const {groups:g}=makeMapAssets(data,{verify:false}),cpu=stateCpu(data),m=cpu.m;
 const route=spec.divisionRoute,gate=route[0].to,origin=gate===164?[45,64]:[212,95];
 const rooms=new Set(),stairs=worldDoors(data,true);
 let steps=0,battles=0,rolls=0,passages=0;
 check(q.storyShots.length===route.length+1,'Every stair sampled');
 checkLanding(g,q.storyShots[0],255,0,origin);
 for(const [i,{map,path,to,landing}] of route.entries()){
  const index=256+map,world=map===255;
  const tiles=g.layout[g.selection[index][0]],col=g.collision[g.properties[index][0]>>5];
  let prior=unpack(q.storyShots[i].field);
  if(!world)rooms.add(map);
  for(const [j,d] of [...path].entries()){
   const step=q.commands[steps++],f=unpack(step.before),a=unpack(step.after),last=j===path.length-1;
   const where=map+' step '+steps;
   check(f[23]===3&&f[24]===map&&f[0]===prior[0]&&f[1]===prior[1]&&step.speed===1&&
    a[4]===({L:2,R:1,U:8,D:4})[d]&&((a[0]-f[0])&63)===(((d==='R')-(d==='L'))&63)&&
    ((a[1]-f[1])&63)===(((d==='D')-(d==='U'))&63),'Walk '+where);
   prior=a;
   if(world){
    check(last&&a[10]===128&&a[9]<64&&data[0x850+a[9]]===to,'World gate');
    continue;
   }
   const [x,y]=position(a),tile=tiles[y*32+x],k=col[tile*2],code=col[tile*2+1];
   check(f[25]===(spec.divisionWalkOnly&&battles?0:data[0x73e10+index]),'Encounter rate '+where);
   if(last){
    const restore=!!landing||to===255;
    check((k&128)&&a[10]===(restore?64:128)&&(restore?code===0:
     stairs.some(r=>r[0]===3&&r[1]===map&&r[2]===x&&r[3]===y&&r[4]===to)),'E2AF/E2BC '+where);
    continue;
   }
   if(k&128){
    check(map===164&&code===240&&a[10]===0&&(unpack(q.storyShots[i].state)[39]&3)===3,'Trigger 60 '+where);
    passages++;
   }
   m[0xa5]=f[6];cpu.a=m[0x44]=k&128?0:k;cpu.call(0xe3b4);
   check(!(cpu.p&1)&&m[0xa5]===a[6],'E3B4 '+where);
   if((k&192)!==64){check(!a[10],'Unexpected trigger '+where);continue;}
   rolls++;
   m[0x78]=3;m[0x48]=map;m[0xf8]=f[25];m[0x6c]=m[0xab]=0;
   m[0xf5]=f[14];m[0xf6]=f[15];m[0xf7]=f[76];m[0x6a]=f[77];cpu.call(0xbdb9);
   check(m[0xf5]===a[14]&&m[0xf6]===a[15]&&m[0xf7]===a[76]&&m[0x6a]===a[77]&&m[0xab]===a[10],'BDB9 '+where);
   if(a[10]===32){
    const e=q.entries[battles++],room=catalog.maps.find(r=>r.world===3&&r.map===map);
    const src=encounterEntryOriginal(data,e.formation,e.seed,unpack(e.party));
    check(e.formation===256+a[77]&&e.terrain===room.background&&src.type===e.type&&src.counts.join()===unpack(e.counts).join(),'A02A '+where);
   }
  }
  const shot=q.storyShots[i+1];
  check(shot.label==='landing-'+steps,'Landing order');
  checkLanding(g,shot,to,i+1,to===255?[origin[0],origin[1]-1]:landing);
 }
 const returns=q.shots.filter(s=>s.label==='return');
 check(steps===q.commands.length&&battles===q.entries.length&&battles>0&&returns.length===battles&&returns.every(s=>[2,64].includes(s.result)),'Battle returns');
 check(rooms.size===(gate===137?11:10)&&passages===(gate===137?0:2),'Route coverage');
 return {rooms:[...rooms],steps,transitions:route.length,passages,rolls,isolate:spec.divisionWalkOnly,formations:q.entries.map(e=>e.formation)};
}

// Check the whole surface page, including maps outside the cartridge's
// registered encounter set. An outgoing link alone is not an entrance.
export function checkDetachedTopology(data){
 const {groups:g}=makeMapAssets(data,{verify:false}),c=stateCpu(data),m=c.m;
 const detached=id=>id===174||id===175;
 check(!data.subarray(0x850,0x890).some(detached),'Surface gate to detached room');
 for(let event=0;event<254;event++){
  const {commands}=decodeEvent(data,data.readUInt16LE(0x58610+event*2));
  check(!commands.some(r=>r.op===250&&detached(r.operand)),'FA to detached room '+event);
 }
 const incoming=[];
 for(let map=0;map<256;map++){
  const id=256+map,t=g.layout[g.selection[id][0]];
  c.banks=[58,59,62,63];m.set(t,0x7400);m.set(g.properties[id],0x780);
  m[0x78]=3;m.fill(255,0x6040,0x6080);c.call(0x918a);
  for(const n of t)if(n>=112&&n<=119){
   m[0x45]=m[0x500+n];segment(c,0xe2af,0xe2b9);
   if(detached(m[0x48]))incoming.push([map,m[0x48]]);
  }
 }
 check(incoming.length===1&&incoming[0].join()==='174,175','Unaccounted entrance '+incoming);
 const id=256+174,p=g.properties[id],tiles=g.layout[g.selection[id][0]],col=g.collision[p[0]>>5];
 const start=(p[0]&31)+32*(p[1]&31);
 for(const delta of [-32,32,-1,1]){
  c.a=m[0x44]=col[2*tiles[start+delta]];m[0xa5]=0;c.call(0xe3b4);
  check(c.p&1,'174 landing has a walkable neighbour');
 }
 return g;
}

export function auditDetached(data,q){
 const g=checkDetachedTopology(data);
 check(q.entries.length===0&&q.commands.length===1&&q.storyShots.length===3,'Detached probe');
 checkLanding(g,q.storyShots[1],174,1);
 const step=q.commands[0],a=unpack(step.after);
 check(position(unpack(step.before)).join()==='13,2'&&position(a).join()==='13,1'&&a[10]===128&&
  worldDoors(data,true).some(r=>r.join()==='3,174,13,1,175'),'Detached door position');
 checkLanding(g,q.storyShots[2],175,2);
 return {rooms:[174,175],detached:true,steps:1,transitions:1};
}

// Compare the actual LCD capture as well as OAM and scroll registers.
// Use the saved leader at this landing, including the changed job.
// The field renderer writes world_oam_clock at the start of objects(),
// then flips the page and increments draws after both bands are complete.
// A busy stop can therefore read the next clock with the preceding buffers.
export function sewerPageClock(s){
 const {samples,first,second}=s.flight,f=unpack(s.field);
 check(samples.length===39&&samples.every((p,i)=>p.tick===i)&&
  samples.at(-1).field===s.field&&samples.at(-1).clock===s.oamClock&&
  samples.at(-1).first===first&&samples.at(-1).second===second&&
  [192,220].includes(f[46])&&f[23]===3&&f[24]===86,'Sewer capture sequence '+s.label);
 return sewerPublicationClock(samples,s.label);
}

function sewerPublicationClock(samples,label){
 const {field,first,second,clock:latest}=samples.at(-1),f=unpack(field);
 if(!f[64])return latest;
 // Follow one publication only. Do not try alternative clocks against
 // the PNG. Page reuse must not associate a different generation or
 // either half of a later upload with these stationary object records.
 let clock=latest;
 for(let i=samples.length-2;i>=0;i--){
  const p=samples[i],a=unpack(p.field);
  if(a[46]!==f[46]||a.readUInt16LE(34)!==f.readUInt16LE(34))break;
  check(p.first===first&&p.second===second&&a.subarray(0,4).equals(f.subarray(0,4))&&
   a.subarray(40,44).equals(f.subarray(40,44)),'Changed sewer publication '+label);
  clock=p.clock;
  if(!a[64])break;
 }
 return clock;
}

// During active drawing the PNG still holds the previous completed LCD frame.
// A page flip between the last two stops is usable only with a matching
// DMA address and both observed bands. Re-run DB58 for both generations.
export function sewerPreviousFrame(s){
 const [a,b,p,t]=s.flight.samples.slice(-4),f=unpack(a.field),g=unpack(t.field);
 // Map 86 reuses slots 28..39 below the top goblins. Before LYC
 // the complete upper 160 bytes are still physical. Accept neither
 // a partial band nor a sample straddling the first STAT interrupt.
 const y=((64-f.readUInt16LE(42)+512)&1023)-515;
 const early=y>-32&&y<104&&[a,b,p,t].every(r=>r.ly<Math.max(0,y)+16&&
   r.split===(r.dma===220?'30700200':'00700200'));
 // Both the page pointer and DMA may advance between polls. In
 // this case all three earlier samples must retain the old generation.
 const atomicFlip=early&&[b,p].every(r=>r.first===a.first&&r.second===a.second&&
   r.field.slice(68,72)===a.field.slice(68,72)&&unpack(r.field)[46]===a.dma);
 const full=r=>early?r.first:r.first.slice(0,224)+r.second;
 if(p.dma===t.dma||a.dma!==f[46]||b.dma!==a.dma||p.dma!==a.dma||t.dma!==g[46]||
    ![a,b,p,t].every(r=>r.ly<144&&[192,220].includes(r.dma)&&
      (early||r.split===(r.dma===220?'3070022c':'0070022c')))||
    p.ly!==t.ly||t.physical!==s.screen.oam||t.physical!==full(t)||
    p.physical!==full(a)||a.physical!==p.physical||b.physical!==p.physical||
    b.first!==a.first||b.second!==a.second||(!atomicFlip&&(p.first!==t.first||p.second!==t.second))||
    ((g.readUInt16LE(34)-f.readUInt16LE(34))&65535)!==1||
    ![a,b,p].every(r=>r.field.slice(0,10)===t.field.slice(0,10)&&
      r.field.slice(46,50)===t.field.slice(46,50)&&r.field.slice(80,88)===t.field.slice(80,88)))return;
 const clock=early?sewerPublicationClock(s.flight.samples.slice(0,-3),s.label):a.clock;
 f[73]=clock;
 return {field:f.toString('hex'),oamClock:clock,oam:p.physical,
  screen:{...s.screen,oam:p.physical},flight:{...s.flight,first:a.first,second:a.second}};
}

// The sewer elders may reserve a new destination (AF97) between
// samples. B17C alone cannot reproduce that change. Start from the
// clean stop just before NPC work and replay at most one cursor cycle.
// The published pose precedes AF97. The busy stop must match both
// 192-byte tables. Confirm a stop after AF97 against the next object tables.
export function sewerNpcPose(data,groups,p,prior,next){
 const end=unpack(p.field),lag=(end[73]-p.clock)&255;
 if(end[23]!==3||end[24]!==86||end[2]||end[3]||end[19]||!end[66]||
    (lag!==1&&lag!==2))return;
 const base=prior.findLast(t=>t.field&&!unpack(t.field)[66]);
 if(!base)return;
 const f=unpack(base.field),gap=(end[73]-f[73])&255;
 if(!gap||gap>12||!f.subarray(0,5).equals(end.subarray(0,5))||
    !f.subarray(23,25).equals(end.subarray(23,25))||
    !f.subarray(40,44).equals(end.subarray(40,44))||
    !f.subarray(70,72).equals(end.subarray(70,72)))return;
 const prop=groups.properties[342],layout=groups.layout[groups.selection[342][0]];
 let a=unpack(base.part1),b=unpack(base.part2),pose;
 // Two catch-up ticks can leave the preceding OAM selected. Only
 // resume from a completed publication (advance precedes B17C).
 // Require the following clean stop to confirm the AF97 decision.
 // A busy stop after AF97 can precede a clean stop on the next tick.
 // In that case replay from the prior publication through both stops.
 const post=lag===1&&next?.clock===((end[73]+1)&255)&&base.clock===f[73];
 // The debugger can also stop twice during NPC work. A clean stop
 // one clock ahead of its page starts before B17C. Replay from that
 // clock through AF97, then verify the very next B17C before AF97.
 const follow=next?.field&&unpack(next.field);
 const pair=lag===1&&Number.isInteger(base.clock)&&((base.clock+1)&255)===f[73];
 const stride=follow?(follow[73]-end[73])&255:0;
 if(pair&&(!follow||stride<1||stride>2||gap+stride>12||follow[66]!==1||
    next.clock!==((follow[73]-1)&255)||!follow.subarray(0,5).equals(end.subarray(0,5))||
    !follow.subarray(23,25).equals(end.subarray(23,25))||
    !follow.subarray(40,44).equals(end.subarray(40,44))||
    !follow.subarray(70,72).equals(end.subarray(70,72))))return;
 const published=lag===2||post;
 if(published){
  if(gap<=lag||gap+Number(post)>12||base.clock!==f[73]||!next?.field||
     next.clock!==((end[73]+Number(post))&255))return;
  const clean=unpack(next.field);
  if(clean[66]||clean[73]!==next.clock||!clean.subarray(0,5).equals(end.subarray(0,5))||
     !clean.subarray(23,25).equals(end.subarray(23,25)))return;
  f[73]++;
 }
 for(let tick=published?1:0;tick<=gap+Number(post);tick++,f[73]++){
  ({part1:a,part2:b}=npcOriginal(data,7,f,a,b));
  if(tick===gap&&!post&&!pair)break;
  if(f[73]===p.clock)pose={...p,part1:a.toString('hex'),part2:b.toString('hex')};
  const step=npcOriginal(data,8,f,a,b,layout,groups.collision[prop[0]>>5],prop[3]);
  a=step.part1;b=step.part2;f.set(step.motion.subarray(2),67);
  if(post&&tick===gap&&(!a.equals(unpack(p.part1))||!b.equals(unpack(p.part2))))return;
 }
 if(post)return a.equals(unpack(next.part1))&&b.equals(unpack(next.part2))?pose:undefined;
 if(!a.equals(unpack(p.part1))||!b.equals(unpack(p.part2)))return;
 if(pair){
  // Both 192-byte tables must agree at both stops, not just the LCD.
  // The debugger occasionally spans two NPC ticks between stops.
  if(stride===2){
   const mid=npcOriginal(data,7,f,a,b);
   const step=npcOriginal(data,8,f,mid.part1,mid.part2,layout,groups.collision[prop[0]>>5],prop[3]);
   a=step.part1;b=step.part2;f.set(step.motion.subarray(2),67);f[73]++;
  }
  const moved=npcOriginal(data,7,f,a,b);
  if(!moved.part1.equals(unpack(next.part1))||!moved.part2.equals(unpack(next.part2)))return;
 }
 if(lag===2){
  const step=npcOriginal(data,8,f,a,b,layout,groups.collision[prop[0]>>5],prop[3]);
  if(!step.part1.equals(unpack(next.part1))||!step.part2.equals(unpack(next.part2)))return;
 }
 return pose;
}

// After rescue, stops in the sewer or Amur can bracket a whole walk.
// Replay from the previous completed AF97 through the busy stop one
// tick beyond its OAM. Keep the intermediate pre-AF97 pose at
// publication. The caller still checks the entire OAM and physical LCD.
export function sewerBusyPose(data,groups,p,base){
 if(!base?.field||!p.field)return;
 const f=unpack(base.field),end=unpack(p.field),gap=(end[73]-f[73])&255;
 if(!gap||gap>12||f[23]!==3||![79,86].includes(f[24])||f[2]||f[3]||f[19]||end[19]||
    f[66]>1||end[66]!==1||((base.clock+f[66])&255)!==f[73]||((p.clock+1)&255)!==end[73]||
    !f.subarray(0,5).equals(end.subarray(0,5))||!f.subarray(23,25).equals(end.subarray(23,25))||
    !f.subarray(40,44).equals(end.subarray(40,44))||!f.subarray(70,72).equals(end.subarray(70,72)))return;
 const map=256+f[24],prop=groups.properties[map],layout=groups.layout[groups.selection[map][0]];
 let a=unpack(base.part1),b=unpack(base.part2),pose;
 for(let i=0;i<gap;i++){
  f[73]++;
  ({part1:a,part2:b}=npcOriginal(data,7,f,a,b));
  if(f[73]===p.clock)pose={...p,part1:a.toString('hex'),part2:b.toString('hex')};
  const step=npcOriginal(data,8,f,a,b,layout,groups.collision[prop[0]>>5],prop[3]);
  a=step.part1;b=step.part2;f.set(step.motion.subarray(2),67);
 }
 if(a.equals(unpack(p.part1))&&b.equals(unpack(p.part2))&&
    f.subarray(67,73).equals(end.subarray(67,73)))return pose;
}

export async function auditLandings(data,r,q,projectLayout){
 const {groups:g}=makeObjectAssets(data,makeMapAssets(data,{verify:false}),{verify:false}),dir=q.home+'/Screenshots/';
 const files=(await fs.readdir(dir)).filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 let pixels=0;
 for(const s of q.storyShots){
  const groups={...g,npcGraphics:[...g.npcGraphics]},party=unpack(s.state),leader=256+party[14],status=party[leader+2];
  groups.npcGraphics[0]=g.npcGraphics[status&32?22:status&8?23:party[leader]&63];
  if(s.world){
   // $78 changes at C165. $6008 can still refer to the last save.
   // Feed the live page to both 9091 and BDE0 on this local copy.
   party[8]=unpack(s.field)[23];
   const cells=Buffer.from(Array.from({length:1024},(_,i)=>r.cells[((s.origin[1]+(i>>5))&255)*256+((s.origin[0]+(i&31))&255)]));
   Object.assign(groups,{properties:[Buffer.alloc(16)],selection:[[0,0]],layout:[cells],graphics:[r.graphics],metas:[r.meta],attributes:[r.attr],palette:[r.palette],npcPalette:[Buffer.alloc(16)]});
  }
  // A save or a job change can replace the leader after the region
  // was packed. 9091 -> 9050 chooses both OBJ palettes from live state.
  const cpu=stateCpu(data);cpu.banks=[58,59,62,63];cpu.m.set(party,0x6000);
  cpu.m[0x78]=party[8];cpu.call(0x9091);
  const player=cgbPalette([...cpu.m.subarray(0x3d0,0x3d8)]);
  const map=s.world?0:(unpack(s.field)[23]?256:0)+unpack(s.field)[24],paletteBytes=Buffer.concat([player,r.vehiclePalette]);
  if(projectLayout)projectLayout(groups,map,s);
  // BDE0 selects CHR from the live party. New Game changes $6020
  // after the build-time regional tables have already been bound.
  const world=s.world?{...r,...vehicleGraphics(data,party)}:null;
  const render=page=>fieldPixels(data,{groups,world},{exploration:{map,paletteBytes}},{...s,...s.screen,...page});
  const actual=screenshotRgb(await fs.readFile(dir+files[s.shot]));
  // Validate the live hardware state unconditionally. A previous pose
  // is admissible only with its measured OAM, clock and object records.
  let sample={},visible=[],interrupted=false;
  if((map===67||map===342)&&s.flight?.first){
   const f=unpack(s.field),clock=map===342&&s.flight.sewer&&s.flight.samples?sewerPageClock(s):s.oamClock;
   f[73]=clock;sample={field:f.toString('hex'),oamClock:clock};
   if(map===342&&s.flight.sewer&&s.flight.samples){
    const previous=sewerPreviousFrame(s);
    if(previous)visible.push(previous);
   }
  }
  if(s.flight?.submitted){
   // The physical OAM still belongs to the last completed DMA, while
   // the CPU may already be alternating the next NPC order. Use the
   // clock from that measured submission. Keep the full OAM/pixel check.
   // While an NPC takes its next step the old DMA buffer may still be
   // selected. Pair it only with a sampled pose that reproduces all 160
   // bytes of that buffer, including the measured ordering phase.
   const submitted=s.flight.submitted.flatMap((p,index,pages)=>{
    if(!p.field)return [p];
    const f=unpack(p.field),clock=f[73];f[73]=p.clock;
    const matches=guest=>fieldOam(data,{groups,world},f,unpack(p.part1),unpack(p.part2),
     {...s,guest,oamClock:p.clock}).oam.equals(unpack(p.oam));
    if(matches(p.guest))return [p];
    // objects() marks the clock before ff3_field_publish changes the
    // page pointer. In idle flight the captured pointer can still name
    // the preceding page. Only accept the complete preceding 160 bytes
    // during an active render with the same stationary camera.
    if(s.world&&(f[79]===4||f[79]===5||f[79]===6||f[79]===7)&&f[64]&&clock===p.clock&&!f[2]&&!f[3]){
     const prior=(clock-1)&255;
     f[73]=prior;
     if(fieldOam(data,{groups,world},f,unpack(p.part1),unpack(p.part2),
        {...s,guest:p.guest,oamClock:prior}).oam.equals(unpack(p.oam)))return [{...p,clock:prior}];
     // 9442 also advances the bubble and fish pool on every render.
     // Pair the preceding clock with its observed object records only
     // across two adjacent, stationary samples of the same sea cell.
     const last=pages[index-1];
     if(f[23]===4&&last?.field&&last.clock===prior&&unpack(last.part2)[136]===prior&&
        unpack(last.field).subarray(0,5).equals(f.subarray(0,5))&&
        fieldOam(data,{groups,world},f,unpack(p.part1),unpack(last.part2),
         {...s,guest:p.guest,oamClock:prior}).oam.equals(unpack(p.oam)))
      return [{...p,clock:prior,part2:last.part2}];
     // A stop just before 9442 followed by a stop after the next
     // update can skip the submitted frame's pre-draw registers.
     // Replay that single stationary tick. Require its full output
     // state and random index to equal the next observed input, and
     // its OAM to match all 160 published bytes.
     if(f[23]===4&&last?.field&&last.clock===prior&&prior&&clock&&
        unpack(last.field).subarray(0,6).equals(f.subarray(0,6))&&!f[5]){
      const prev=unpack(last.part2),now=unpack(p.part2);
      // ff3_abyss starts with a 66-byte copy before publishing ticks.
      // If sampled in that copy, the old input can already be gone.
      // Replay from the preceding live pool and require the current
      // live pool plus its RNG, or the next tick's completed input.
      const copying=now[136]===prior;
      if(prev[136]===prior-1&&(copying||now[136]===clock)&&!prev[132]&&!now[132]&&
         prev[133]===now[133]&&prev[135]===now[135]){
       const bridge=Buffer.from(prev),c=stateCpu(data),m=c.m;
       prev.copy(bridge,66,0,66);bridge[134]=prev[137];bridge[136]=prior;
       c.banks=[58,59,62,63];m.set(prev.subarray(0,66),0x110);
       m[0x34]=0;m[0xf1]=prev[133];m[0xee]=prev[137];m[0x33]=prev[135];m[0xf0]=prior;
       c.call(0x9442);
       const observed=copying?now.subarray(0,66):now.subarray(66,132);
       if(observed.equals(m.subarray(0x110,0x152))&&now[copying?137:134]===m[0xee]&&
          fieldOam(data,{groups,world},f,unpack(p.part1),bridge,
           {...s,guest:p.guest,oamClock:prior}).oam.equals(unpack(p.oam)))
        return [{...p,clock:prior,part2:bridge.toString('hex')}];
      }
     }
     f[73]=p.clock;
    }
    // B17C can move a walking NPC one tick past the submitted page
    // before the debugger stops. Advance the preceding observation to
    // the published clock. Do not infer poses across a room or a scroll.
    const prev=pages[index-1];
    // A stationary guest can share a page with a walking NPC. Advance
    // only the NPCs when the full guest registers are unchanged.
    if(!s.world&&prev?.field&&(!party[11]||(p.guest&&prev.guest===p.guest))&&
       f[66]&&((clock-p.clock)&255)>=1&&((clock-p.clock)&255)<=3){
     // The debugger can sample a partially updated object array during
     // B17C. Replay the exact gap from an earlier stationary observation,
     // requiring the same guest, camera and all 160 submitted bytes.
     for(let j=index-1;j>=0;j--){
      const base=pages[j];
      if(!base.field||(party[11]&&base.guest!==p.guest))break;
      const last=unpack(base.field),delta=(p.clock-last[73])&255;
      if(last[24]!==f[24]||!last.subarray(0,5).equals(f.subarray(0,5)))break;
      // One NPC can keep moving through many busy frames in the
      // waterfall. Bridge at most half of a normal tile interval
      // and verify both complete object pages at the next clock.
      const waterfall=f[23]===3&&f[24]===51&&delta>3;
      if(delta>(waterfall?16:f[24]===31||f[24]===43||f[24]===124?9:3))continue;
      let a=unpack(base.part1),b=unpack(base.part2);
      for(let i=0;i<delta;i++){
       last[73]++;
       ({part1:a,part2:b}=npcOriginal(data,7,last,a,b));
      }
      if(waterfall){
       const end=Buffer.from(last);
       let part1=a,part2=b;
       while(end[73]!==clock){
        end[73]++;
        ({part1,part2}=npcOriginal(data,7,end,part1,part2));
       }
       if(!part1.equals(unpack(p.part1))||!part2.equals(unpack(p.part2)))continue;
      }
      if(fieldOam(data,{groups,world},f,a,b,{...s,guest:p.guest??s.guest,oamClock:p.clock}).oam.equals(unpack(p.oam)))
       return [{...p,part1:a.toString('hex'),part2:b.toString('hex')}];
     }
    }
    if(!s.world&&!party[11]&&s.flight.visible?.includes(p.oam)){
     const pose=sewerNpcPose(data,groups,p,pages.slice(0,index),pages[index+1])??sewerBusyPose(data,groups,p,prev);
     if(pose&&fieldOam(data,{groups,world},f,unpack(pose.part1),unpack(pose.part2),
       {...s,oamClock:p.clock}).oam.equals(unpack(p.oam)))return [pose];
    }
    // B716 can advance the follower before the next page is published.
    // Only unwind one in-flight step on a dirty frame, never a tile
    // boundary. Run DB58 again and require every submitted byte to match.
    if(!p.guest||!party[11]||!f[66]||((clock-p.clock)&255)!==1)return [];
    const g=unpack(p.guest),dir=g[4],speed=g[6],axis=dir&3?2:3;
    if(![1,2].includes(speed)||![1,2,4,8].includes(dir))return [];
    const previous=g[axis]+(dir&5?-speed:speed);
    if(previous<0||previous>=16)return [];
    g[axis]=previous;
    const guest=g.toString('hex');
    return matches(guest)?[{...p,guest}]:[];
   });
   let page=submitted.findLast(p=>p.oam===s.screen.oam);
   if(!page&&s.world&&s.flight.visible?.length===3){
    // A VBlank stop can catch the *last* DMA in progress. Require
    // four consecutive verified pages on the same stationary cell,
    // two measured prior frames, and an exact prefix/suffix match.
    // Only the last complete page can have reached the LCD.
    page=flightDmaPage(s.flight.submitted,submitted,s.flight.visible,s.screen.oam);
    interrupted=true;
   }
   check(page,'Missing submitted OAM '+s.label);
   const field=unpack(page.field??s.field);field[73]=page.clock;
   sample={...page,oamClock:page.clock,field:field.toString('hex')};
   const physical=s.flight.visible??[];
   // A debugger stop can fall inside a 160-byte DMA. Only accept
   // the immediately preceding submitted page if the sampled bytes
   // are exactly its prefix followed by the previous hardware suffix.
   if(s.world&&physical.length===3&&s.flight.submitted.length>=3){
    const [old,mixed,now]=physical,[a,b,c]=s.flight.submitted.slice(-3);
    if(a.oam===old&&c.oam===now&&mixed!==old&&mixed!==b.oam&&
       Array.from({length:159},(_,i)=>2*(i+1)).some(n=>mixed===b.oam.slice(0,n)+old.slice(n)))
     visible.push({...b,oamClock:b.clock});
   }
   // In a stationary room two publications can fall between polls. The
   // LCD can still contain the middle submission. Accept it only between
   // measured hardware pages, with all three validated by fieldOam.
   if(!s.world&&s.flight.submitted.length>=3&&physical.length===3){
    const [a,b,c]=s.flight.submitted.slice(-3);
    if(physical[1]===a.oam&&physical[2]===c.oam&&a.guest===b.guest&&b.guest===c.guest&&
       a.field&&[b,c].every(t=>t.field&&t.field.slice(0,10)===a.field.slice(0,10)&&t.field.slice(46,50)===a.field.slice(46,50))){
     const middle=submitted.findLast(t=>t.clock===b.clock&&t.oam===b.oam);
     if(middle&&submitted.some(t=>t.clock===a.clock&&t.oam===a.oam)&&submitted.some(t=>t.clock===c.clock&&t.oam===c.oam)){
      const pose=unpack(middle.field);pose[73]=middle.clock;
      visible.push({...middle,oamClock:middle.clock,field:pose.toString('hex')});
     }
    }
   }
   // If every debugger stop in a walking sequence hit render_busy,
   // the LCD can show an intermediate DMA with no sampled RAM page.
   // Only bridge a full, consecutive 3-frame hardware trace from a
   // verified stationary camera. Require all 480 bytes, in order.
   if(!s.world&&physical.length===3&&physical.at(-1)===page.oam&&
      !submitted.some(p=>p.oam===physical[1])){
    const start=submitted.findLast(p=>p.field&&((page.clock-p.clock)&255)===physical.length);
    if(start){
     const f=unpack(start.field),bridge=[];
     let a=unpack(start.part1),b=unpack(start.part2);
     // With a follower, only bridge a constant-speed sub-tile step
     // bracketed by matching guest records. DB58 must reproduce all
     // three physical pages including the intermediate walking frame.
     const guest=party[11]&&start.guest&&page.guest?unpack(start.guest):null;
     const direction=guest?.[4],axis=direction&3?2:3;
     const speed=guest?.[6],delta=direction&5?speed:-speed;
     if(f[73]===start.clock&&f[24]===field[24]&&f.subarray(0,5).equals(field.subarray(0,5))&&
        (!party[11]||guest&&[1,2].includes(speed)&&[1,2,4,8].includes(direction)&&!f[5]&&!field[5])){
      for(const oam of physical){
       if(guest){
        if(guest[axis]+delta<0||guest[axis]+delta>=16)break;
        guest[axis]+=delta;
       }
       const pose=guest?{guest:guest.toString('hex')}:{};
       f[73]++;
       ({part1:a,part2:b}=npcOriginal(data,7,f,a,b));
       if(!fieldOam(data,{groups,world},f,a,b,{...s,...pose,oamClock:f[73]}).oam.equals(unpack(oam)))break;
       bridge.push({...pose,oam,oamClock:f[73],field:f.toString('hex'),part1:a.toString('hex'),part2:b.toString('hex')});
      }
      if(bridge.length===physical.length&&(!guest||guest.equals(unpack(page.guest))))visible.push(bridge[1]);
     }
    }
   }
   for(const oam of physical){
    const prior=submitted.findLast(p=>p.oam===oam);
    if(!prior?.field||oam===page.oam)continue;
    const pose=unpack(prior.field);pose[73]=prior.clock;
    visible.push({...prior,oamClock:prior.clock,field:pose.toString('hex')});
   }
  }
  // The short resume probe samples physical OAM twice, one frame apart.
  // objects() sets world_oam_clock before the next VBlank copies the page.
  // For the stationary Nautilus require BOTH full D8D3 pages at consecutive
  // clocks. A different shadow alone cannot establish which phase was seen.
  if(s.label==='resumed'&&s.world&&s.flight?.oam&&!party[11]){
   const f=unpack(s.field),clock=s.flight.oamClock;
   if(f[23]===3&&f[79]===6&&!f[2]&&!f[3]&&!f[5]&&f[73]===s.oamClock&&
      ((clock+1)&255)===s.oamClock&&s.flight.oam!==s.screen.oam){
    const pose=t=>fieldOam(data,{groups,world},f,unpack(s.part1),unpack(s.part2),
     {...s,oamClock:t}).oam.toString('hex');
    const prior=(clock-1)&255;
    if(pose(clock)===s.screen.oam&&pose(prior)===s.flight.oam){
     sample={oamClock:clock};
     visible.push({oam:s.flight.oam,oamClock:prior});
    }
   }
  }
  const current=render(sample);
  if(interrupted)check(current.equals(actual),'Pre-DMA picture '+s.label);
  else check(current.equals(actual)||visible.some(page=>render(page).equals(actual))||s.flight?.pages?.some(page=>render(page).equals(actual)),'Source picture '+s.label+' map '+map);
  pixels+=160*144;
 }
 return pixels;
}

export function flightDmaPage(raw,verified,visible,live){
 if(raw.length<4||visible.length!==3||live.length!==320||live!==visible[2])return;
 const pages=raw.slice(-4),[z,a,b,c]=pages;
 if(!c.field||z.oam!==visible[0]||a.oam!==visible[1]||live===b.oam||live===c.oam)return;
 if(!pages.every((p,i)=>p.field&&p.field.slice(4,8)==='0000'&&p.oam.length===320&&
   p.field.slice(0,4)===c.field.slice(0,4)&&p.field.slice(46,50)===c.field.slice(46,50)&&
   p.field.slice(80,88)===c.field.slice(80,88)&&p.clock===((z.clock+i)&255)&&
   verified.includes(p)))return;
 for(let k=2;k<320;k+=2)if(live===c.oam.slice(0,k)+b.oam.slice(k))return b;
}
