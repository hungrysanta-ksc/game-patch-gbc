// Acceptance-only controller itinerary. Never serialized into the game.
import {check} from './source.mjs';
import {stateCpu,segment} from './state-source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {placement} from './object-assets.mjs';
import {decodeEvent} from './registry-core.mjs';
import {worldDoors,altarSteps} from './story-field-source.mjs';
import {originalTreasure} from './treasure-source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';

export function springSource(rom,state){
 const c=stateCpu(rom),m=c.m;c.banks=[58,59,62,63];m.set(state,0x6000);
 const id=1,at=0x50010+rom.readUInt16LE(0x58210+2*id);
 const record=rom.subarray(at,at+64);m.set(record,0x7b00);
 c.banks=[60,61,62,63];c.call(0x9319);
 const event=m[0x6c];check(event===112,'Spring NPC selector');
 const {commands}=decodeEvent(rom,rom.readUInt16LE(0x58610+event*2));
 c.banks=[58,59,62,63];
 const sounds=[],texts=[];
 for(const {op,operand} of commands){
  m[0x71]=operand;
  if(op===240)texts.push(512+record[2+operand]);
  if(op===248){c.call(0xb71c);sounds.push(m[0x7f49]&127);}
  if(op===233)c.call(0xb7c2);
  if(op===212)c.call(0xb881);
  if(op===213)c.call(0xb862);
 }
 return {state:Buffer.from(m.subarray(0x6000,0x6400)),sounds,texts,ops:commands.map(q=>q.op)};
}

export function altarRoute(rom){
 const {groups:g}=makeMapAssets(rom,{verify:false}),route=[],cpu=stateCpu(rom);
 const doors=worldDoors(rom,true).filter(([w,m])=>!w&&(m===181||m===115));
 const hints=altarSteps(rom);
 const dirs=[[0,-1,'U'],[1,0,'R'],[0,1,'D'],[-1,0,'L']];
 let map=181,x=3,y=19,opened=false;
 function walk(kind,a,b){
  const p=g.properties[map],t=g.layout[g.selection[map][0]],k=g.collision[p[0]>>5];
  const npcs=placement(rom,p[4]).data,blocked=new Set();
  for(let i=0;i<npcs.length-1;i+=4)blocked.add(npcs[i+1]+npcs[i+2]*32);
  const seen=new Set(),queue=[[x,y,k[2*t[x+32*y]]&3,'']];
  for(const [px,py,z,path] of queue){
   const pos=px+32*py+1024*z;if(seen.has(pos))continue;seen.add(pos);
   for(const [dx,dy,d]of dirs){
    const i=px+dx,j=py+dy,h=i+j*32;
    if(i===a&&j===b){
     const stairs=kind==='stairs';
     route.push({map,kind,x:a,y:b,path:path+(stairs?d:''),face:d});
     x=px;y=py;return;
    }
    if(i<0||i>=32||j<0||j>=32||blocked.has(h))continue;
    const tile=t[h],prop=opened&&tile===92?0:k[tile*2];
    if(prop&128){
     if(hints.some(([m,a,b])=>m===map&&i===a&&j===b))queue.push([i,j,0,path+d]);
     continue;
    }
    cpu.m[0xa5]=z;cpu.a=cpu.m[0x44]=prop;cpu.call(0xe3b4);
    if(!(cpu.p&1))queue.push([i,j,cpu.m[0xa5],path+d]);
   }
  }
  throw Error('No path '+[map,x,y,a,b]);
 }
 function enter(dest){
  const door=doors.find(([,m,,,d])=>m===map&&d===dest);check(door,'918A stairs');
  walk('stairs',door[2],door[3]);
  // E2A1 saves the coordinates after completing the entrance step.
  const back=[map,door[2],door[3]];map=dest;x=g.properties[map][0]&31;y=g.properties[map][1]&31;
  return back;
 }
 // Revisit the landing area, then return to the spring from the
 // crystal room. Keep the natural encounter rolls on both legs.
 walk('box',1,10);
 const landing='DDDDDRRRRRRUU',back='DDLLLLLLUUUUU';
 route[0].path=landing+back+route[0].path;walk('box',6,10);walk('rock',3,4);opened=true;walk('box',9,4);
 const first=enter(115);
 walk('box',6,22);walk('box',25,20);walk('box',12,5);
 walk('spring',28,8);walk('box',29,4);walk('spring',29,7);
 const second=enter(148);
 walk('stairs',6,19);[map,x,y]=second;
 walk('spring',28,8);
 walk('stairs',16,26);[map,x,y]=first;
 walk('empty',9,4);
 return route;
}

export function auditAltar(rom,q,sound,route){
 const {groups:g}=makeMapAssets(rom,{verify:false}),buf=s=>Buffer.from(s,'hex');
 const shot=label=>q.storyShots.find(s=>s.label===label);
 const calls=(a,b)=>sound.requests.slice(a.serial,b.serial).filter(r=>r.op===7).map(r=>r.arg);
 const opened=[],springs=[],stairs=[],encounters=[],c=stateCpu(rom),m=c.m;
 let rolls=0,steps=0,battle=1;
 for(const [i,leg]of route.entries()){
  const prefix='altar-'+i,from=shot(prefix+'-before'),to=shot(prefix+'-after');
  const {kind,map,x,y}=leg;
  if(kind==='stairs'){
   const landing=shot(prefix+'-landing'),at=buf(landing.field),dest=route[i+1].map;
   const [effect,song]=sound.requests.slice(landing.serial-2,landing.serial);
   check(effect.op===7&&effect.arg===(at[24]===148||map===181?19:20)&&
    song.op===2&&song.arg===g.properties[dest][10],'E28D stair and map song '+dest);
   check(!at[23]&&at[24]===dest&&at[25]===rom[0x73e10+dest],'E2AF map '+dest);
   stairs.push([map,dest,(at[0]+7)&63,(at[1]+7)&63]);continue;
  }
  const before=buf(from.state),after=buf(to.state),fx=calls(from,to);
  if(kind==='box'||kind==='empty'){
   const t=originalTreasure(rom,before,0,map,x,y,g);
   if(kind==='empty'){
    check(!t&&before.equals(after)&&!fx.length,'Already opened on return');continue;
   }
   check(t&&t.state.equals(after)&&t.tile===125&&shot(prefix+'-text-0').text===t.text&&
    fx.join()===String(t.sound)&&!originalTreasure(rom,after,0,map,x,y,g),'EA3D receipt '+prefix);
   opened.push(t.item);
  }else if(kind==='spring'){
   const source=springSource(rom,before),texts=q.storyShots.filter(s=>s.label.startsWith(prefix+'-text-')).map(s=>s.text);
   check(source.state.equals(after)&&fx.join()===source.sounds.join()&&texts.join()===source.texts.join(),'B694/B881/B862 '+prefix);
   springs.push({x,y,hp:[0,1,2,3].map(i=>[before,after].map(b=>b.readUInt16LE(268+64*i)))});
  }else check(kind==='rock'&&before.equals(after)&&fx.join()==='88,88,3','B8A6 rock action');
 }
 check(stairs.map(x=>x.slice(2).join()).join('|')==='16,26|6,19|1,1|13,1','Stair entry and parent cell');
 for(const [map,,,id,event]of altarSteps(rom)){
  const s=shot('hint-'+map+'-text-0'),cmd=decodeEvent(rom,rom.readUInt16LE(0x58610+2*event)).commands;
  const flag=cmd[1].operand;
  check(s?.text===cmd[0].operand&&(buf(q.storyShots.at(-1).state)[32+(flag>>3)]&(1<<(flag&7))),'Trigger '+id);
 }
 for(const step of q.commands){
  const a=buf(step.before),b=buf(step.after),map=a[24],prop=g.properties[map],tiles=g.layout[g.selection[map][0]];
  const index=((b[1]+7)&63)*32+((b[0]+7)&63),k=g.collision[prop[0]>>5][2*tiles[index]];
  steps++;
  check(a[23]===0&&a[25]===rom[0x73e10+map]&&((b.readUInt16LE(28)-a.readUInt16LE(28))&65535)===1,'Single step '+steps);
  if((k&192)!==64){
   check(a[14]===b[14]&&a[15]===b[15]&&a[76]===b[76]&&b[10]!==32,'No roll on trigger '+steps);continue;
  }
  rolls++;m[0x78]=m[0x6c]=m[0xab]=0;m[0x48]=map;m[0xf8]=a[25];
  m[0xf5]=a[14];m[0xf6]=a[15];m[0xf7]=a[76];m[0x6a]=a[77];c.call(0xbdb9);
  check(m[0xf5]===b[14]&&m[0xf6]===b[15]&&m[0xf7]===b[76]&&m[0xab]===b[10],'BDB9 step '+steps+' on '+map+' at '+(index&31)+','+(index>>5));
  if(m[0xab]===32){
   const e=q.entries[battle++],source=encounterEntryOriginal(rom,m[0x6a],e.seed,buf(e.party));
   check(e.formation===m[0x6a]&&e.terrain===rom[0x73c10+map]&&e.type===source.type&&buf(e.counts).join()===source.counts.join(),'BD4D/A02A '+steps);
   encounters.push([map,e.formation]);
  }
 }
 check(battle===q.entries.length&&steps===1+route.reduce((n,l)=>n+l.path.length,0)&&opened.length===7&&springs.length===3,'Complete cave route');
 check([181,115].every(id=>encounters.some(([map])=>map===id))&&q.shots.filter(s=>s.label==='return'&&s.result===64).length===battle,'Natural victories on both floors');
 return {steps,rolls,encounters,opened,springs,stairs};
}

// Reconstruct the short-lived map edits independently of the live VRAM.
// The first room reload starts from the untouched layout again.
export function altarLayout(rom,q,route){
 const start=q.storyShots.find(s=>s.label==='altar-'+route.findIndex(l=>l.kind==='rock')+'-after');
 return (g,map,s)=>{
  if(map!==181||s.frames<start.frames||s.revision!==start.revision)return;
  const c=stateCpu(rom),id=g.selection[map][0],tiles=c.m.subarray(0x7400,0x7800);
  c.banks=[58,59,62,63];tiles.set(g.layout[id]);
  for(const a of [91,92,91,92]){
   c.a=a;segment(c,0xb8a6,tiles.includes(a)?0xb8c9:0xb8c3);
  }
  g.layout=[...g.layout];g.layout[id]=Buffer.from(tiles);
 };
}
