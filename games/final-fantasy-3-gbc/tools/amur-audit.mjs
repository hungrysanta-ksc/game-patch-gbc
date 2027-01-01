import fs from 'node:fs/promises';
import {fontMap,glyphFor} from './korean-text.mjs';
import {menuArt} from './field-menu-source.mjs';
import {screenPixels} from './field-menu-audit.mjs';
import {screenshotRgb} from './map-pixels.mjs';
import {check} from './source.mjs';
import {stateCpu} from './state-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {scriptState} from './story-field-audit.mjs';
import {ariaSelection,ariaEventState} from './aria-audit.mjs';
import {dialogueWindows} from './kraken-audit.mjs';
import {surfaceShopKey,urAssets} from './ur-town.mjs';
import {npcOriginal} from './dialogue-source.mjs';
import {sewerRescue} from './encounter-catalog.mjs';
import {sourceJobChange,sourceMenuClear,sourceUnequip} from './field-jobs-source.mjs';
import {sourceEquipmentStats} from './battle-equipment-source.mjs';
import {auditWalkingParty} from './campaign-resume.mjs';
import {auditLandings} from './division-route.mjs';
import {worldRegion} from './world-source.mjs';

const buf=s=>Buffer.from(s,'hex');
const script=(data,id)=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
const gil=p=>p.readUIntLE(28,3);
const objects=s=>[...buf(s.part1)].filter((_,i)=>!(i%16));
const rows=[256,320,384,448];

// 8E27 reads the innkeeper's record from the surface directory, not
// the identically numbered keeper on the floating continent.
export function amurLodging(data,before){
 const at=0x50010+data.readUInt16LE(0x58410+2*224),id=data[at+1];
 const c=stateCpu(data),m=c.m;
 m.set(before,0x6000);m.set(data.subarray(at,at+64),0x7b00);c.call(0x8e27);
 const fee=m[97]+256*m[98]+65536*m[99];
 check(id===175&&gil(before)>=fee,'Amur inn script and funds');
 const paid=Buffer.from(before);paid.writeUIntLE(gil(before)-fee,28,3);
 return {fee,state:ariaEventState(data,paid,id)};
}

// 918A numbers all F0 cells in scan order. Resolve the event from
// the numbered entry at $0720, including a consumed (empty) script.
export function amurTile(data,g,map,x,y){
 const index=map+256,c=stateCpu(data),m=c.m;
 c.banks=[58,59,62,63];m[0x78]=3;m.set(g.properties[index],0x780);
 m.set(g.layout[g.selection[index][0]],0x7400);c.call(0x918a);
 const prop=m[0x500+m[0x7400+y*32+x]];
 check((prop&240)===240,'Amur event tile '+[map,x,y]);
 return m[0x720+(prop&15)];
}

export function amurEvent(data,party,id){
 return scriptState(data,{fieldWorld:3},party,script(data,id));
}

function pixel(v,tile,attr,x,y){
 const at=(attr&8?8192:0)+16*tile+2*(attr&64?7-y:y),bit=attr&32?x:7-x;
 return (v[at]>>bit&1)+2*(v[at+1]>>bit&1);
}

// Slots 32..39 are reused in HBlank. A single OAM read during B0E6
// can miss the stationary lower rows. Recover their expected positions
// from the last command page, excluding the caster who stepped forward.
// Keep charge VRAM and palettes. Check every sampled edge entry as well
// as the LCD for any reconstruction, independently of the tall allocator.
export function amurChargeEdges(command,charge){
 const before=buf(command.oam),now=buf(charge.oam);
 check(before.length===160&&now.length===160&&!(command.lcdc&4)&&
  now[2]===67&&[26,50,74,98].includes(now[0]),'B0E6 caster pose');
 function edges(o){
  const rows=[];
  for(let i=0;i<160;i+=4)if([32,136].includes(o[i+1])&&o[i]&&
   o[i+2]&&o[i+2]<74&&(o[i+3]&7)<3)rows.push(o.subarray(i,i+4));
  return rows;
 }
 const fixed=edges(before).filter(r=>r[0]<now[0]||r[0]>=now[0]+24);
 for(const r of edges(now))check(fixed.some(f=>f.equals(r)),'Unexpected charge edge OBJ');
 const oam=Buffer.alloc(160);
 fixed.forEach((r,i)=>r.copy(oam,4*i));
 // A full hardware sample already proves the 8x8 rows. Require
 // independent LCD evidence if HBlank replaced any of them.
 const recovered=fixed.some(r=>!edges(now).some(t=>t.equals(r)));
 return {...charge,oam:oam.toString('hex'),recovered};
}

// Compare actual ink and transparency, independently of how the
// 8x16 allocator placed each empty half. Portrait slots can be
// reordered, so compare by LCD position, not by a fixed OAM index.
export function amurColumnLease(charge,lease,lcd,chargeLcd){
 function plane(screen,tall){
  const v=buf(screen.vram),o=buf(screen.oam),obj=buf(screen.objPalette);
  const ink=new Map(),lines=Buffer.alloc(144),height=tall?16:8;
  let objects=0,retained=0;
  check(v.length===16384&&o.length===160&&obj.length===64&&!!(screen.lcdc&4)===tall,'Charge OBJ size');
  for(let i=156;i>=0;i-=4){
   const x=o[i+1]-8,y=o[i]-16,t=o[i+2],a=o[i+3];
   if(y+height<=0||y>=144)continue;
   objects++;
   for(let j=Math.max(0,y);j<Math.min(144,y+height);j++)lines[j]++;
   if((x!==24&&x!==128)||(a&7)>=3||(tall?t<74||t>=110:!t||t>=74))continue;
   retained++;
   for(let j=0;j<height;j++)for(let u=0;u<8;u++){
    const tile=tall?(t&254)+((j>>3)^((a>>6)&1)):t;
    const w=pixel(v,tile,a,u,j&7);
    if(w)ink.set((y+j)*160+x+u,obj.readUInt16LE(8*(a&7)+2*w));
   }
  }
  return {ink,objects,retained,peak:Math.max(...lines)};
 }
 const a=plane(charge,false),b=plane(lease,true);
 check(b.peak<=10&&b.objects<=40,'Sewer magic sprite limit');
 check(a.ink.size&&a.ink.size===b.ink.size&&[...a.ink].every(([i,c])=>b.ink.get(i)===c),
  'Front rank pixels changed during the 8x16 lease');
 if(charge.recovered)check(chargeLcd?.length===160*144*3,'Missing HBlank charge LCD');
 for(const image of [charge.recovered&&chargeLcd,lcd])if(image)for(const [i,c] of a.ink){
  const r=c&31,g=c>>5&31,v=c>>10&31;
  check(image[3*i]===Math.min(240,(26*r+4*g+2*v)>>2)&&image[3*i+1]===Math.min(240,(24*g+8*v)>>2)&&
   image[3*i+2]===Math.min(240,(6*r+4*g+22*v)>>2),'Sewer charge dot missing from LCD at '+[i%160,i/160|0]);
 }
 return {dots:b.ink.size,before:a.retained,paired:b.retained,objects:b.objects,peak:b.peak};
}

// Reconstruct the two edge columns before B15E borrows OBJ space.
// The old mode 2 retained the feet, upper fringe and center columns.
// Only the party's head/body ink still had to fit the resident enemy
// BG, with one 4-color palette per 8x8 cell. Charge FX use OBJ 3.
export function amurFreezeBoundary(screen){
 const v=buf(screen.vram),o=buf(screen.oam),bg=buf(screen.bgPalette),obj=buf(screen.objPalette);
 check(v.length===16384&&o.length===160&&bg.length===64&&obj.length===64&&
  (screen.lcdc&0x14)===16,'Unsigned 8x8 charge before the OBJ lease');
 const map=screen.lcdc&8?0x1c00:0x1800;
 const cells=new Map();
 // Preserve earlier OBJ priority and leave zero-index pixels transparent.
 for(let i=156;i>=0;i-=4){
  const x=o[i+1]-8,y=o[i]-16,t=o[i+2],a=o[i+3];
  if((x!==24&&x!==128)||y<16||y>=96||(y-10)%24>=16||!t||t>=74||(a&7)>=3)continue;
  for(let j=0;j<8;j++)for(let u=0;u<8;u++){
   const w=pixel(v,t,a,u,j);if(!w)continue;
   const k=((y+j)>>3)*32+(x>>3);
   if(!cells.has(k))cells.set(k,new Map());
   cells.get(k).set(((y+j)&7)*8+u,obj.readUInt16LE(8*(a&7)+2*w));
  }
 }
 let maxColors=0;
 const conflicts=[];
 for(const [k,ink] of cells){
  const t=v[map+k],a=v[map+8192+k],colors=new Set();
  for(let i=0;i<64;i++){
   const w=pixel(v,t,a,i&7,i>>3);
   colors.add(ink.get(i)??bg.readUInt16LE(8*(a&7)+2*w));
  }
  maxColors=Math.max(maxColors,colors.size);
  if(colors.size>4)conflicts.push({x:(k&31)*8,y:(k>>5)*8,colors:colors.size});
 }
 return {cells:cells.size,maxColors,needsProtection:conflicts.length>0,conflicts};
}

function battleParty(data,start,steps){
 const c=stateCpu(data);c.banks=[58,59,62,63];c.m.set(start,0x6000);
 for(let j=0;j<steps;j++)c.call(0xa0b1);
 const p=Buffer.from(c.m.subarray(0x6000,0x6400));
 for(const i of rows){
  const member=p.subarray(i,i+64),gear=p.subarray(i+256,i+320);
  const stats=sourceEquipmentStats(data,Buffer.concat([member,gear,Buffer.alloc(64)]));
  member.set(stats.subarray(0,64));gear.set(stats.subarray(64,128));
 }
 return p;
}

// One controller-opened page per counter. Verify all four visible
// names and unit prices plus the actual LCD, even when a portrait jumps.
async function shopPages(data,local,read,shot){
 const art=menuArt(data),font=await fs.readFile(local.text.font),map=fontMap(font);
 const gear=JSON.parse(await fs.readFile(local.text.itemNames,'utf8')).entries;
 const {shops}=urAssets(data,[258,259,261]),labels=[];
 let wares=0;
 for(const [name,room] of [['items',5],['armor',3],['weapons',2]]){
  const s=shot('amur-'+name),r=shops.find(t=>t.map===surfaceShopKey(room));
  const z=s.screen,v=buf(z.vram),o=buf(z.oam);
  check(buf(s.field)[24]===room&&objects(s).includes(r.id)&&s.flight.room===room&&
   s.flight.type===r.type&&s.flight.count===r.list.length,'Amur shop directory '+name);
  check((z.lcdc&0xf7)===0xe3&&Buffer.concat([buf(z.bgPalette).subarray(56),buf(z.objPalette).subarray(32)]).equals(art.palettes)&&
   z.oam.startsWith('5f08e80f5f10e90f6708ea0f6710eb0f')&&v.subarray(0x2e80,0x2ec0).equals(art.hand),
   'Amur shop palettes and pointing hand '+name);
  function word(x,y,text){
   for(const ch of text){
    const id=glyphFor(ch,map),a=0x1c00+y*32+x++,t=0x3000+v[a]*16;
    check(v[a]<128&&v[a+8192]===15,'Shop window bank '+[x,y]);
    for(let j=0;j<8;j++){
     const k=0x1b710+(id-0x70)*16+j;
     const lo=id<256?data[k]:font[(id-256)*8+j],hi=id<256?data[k+8]:lo;
     check(v[t+2*j]===((lo|~hi)&255)&&v[t+2*j+1]===hi,'Shop name or price '+[name,x,y,j]);
    }
   }
  }
  const purse=String(gil(buf(s.state)));
  word(17-purse.length,1,purse);
  for(const [i,id] of r.list.slice(0,4).entries()){
   const price=String(data.readUInt16LE(0x21e10+2*id)),y=10+2*i;
   word(2,y,gear[id].ko.replaceAll(' ',''));word(19-price.length,y,price);
   wares++;
  }
  const actual=await read(s);
  check(screenPixels(v,o,art.palettes).equals(actual),'Amur shop LCD '+name);
  labels.push(s.label);
 }
 return {labels,wares,stock:shops.map(t=>[t.type,t.list.length]),pixels:labels.length*160*144};
}

export async function auditAmurCampaign(data,q,sound,local){
 const shot=label=>{
  const hits=q.storyShots.filter(s=>s.label===label);
  check(hits.length===1,'Unique Amur capture '+label);return hits[0];
 };
 const state=l=>buf(shot(l).state),f=l=>buf(shot(l).field),count=l=>f(l).readUInt16LE(28);
 const xy=l=>shot(l).origin.map((o,i)=>(o+f(l)[i]+7)&255);
 const room=l=>[...f(l).subarray(0,2)].map(n=>(n+7)&63);
 const calls=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>[r.op,r.arg].join('/')).join();
 const select=(l,id)=>ariaSelection(data,state(l),'tile',id);
 const rooms={
  'town-start':0,'amur-town':79,'amur-spring':7,'amur-inn-desk':5,'amur-rested':79,
  'amur-house':4,'amur-open':79,'amur-ready':79,sewer:84,sewer2:85,sewer3:86,
  rescue:86,rescued:86,'rescue-repeat':86,sewer4:89,delilah:90,shod:0,
  'rescue-shop':5,'rescue-town':79,'rescue-spring':7,'rescue-raised':7,'rescue-desk':5,'rescue-rested':79,'amur-out':255,
  'save-before':255,'save-closed':255,swamp:255,goldor:91
 };
 const captures=Object.keys(rooms).map(shot);
 for(const [i,s] of captures.entries()){
  const a=f(s.label);
  check((s.flight?.submitted?.length||s.flight?.sewer)&&(!i||s.frames>captures[i-1].frames)&&
   a[23]===3&&a[24]===rooms[s.label]&&!!s.world===(a[24]===255)&&!a[79]&&!buf(s.state)[11],
   'Amur surface room, guest and vehicle '+s.label);
 }
 for(const s of q.storyShots.filter(t=>t.label.startsWith('cure-before-'))){
  const t=shot(s.label.replace('before','after'));
  check(s.frames<t.frames&&[s,t].every(p=>p.flight?.submitted?.length&&buf(p.field)[23]===3&&!buf(p.state)[11])&&
   f(s.label)[24]===f(t.label)[24]&&xy(s.label).join()===xy(t.label).join(),'Stationary Cure '+s.label);
  captures.push(s,t);
 }
 const dir=q.home+'/Screenshots/';
 const files=(await fs.readdir(dir)).filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 const read=async s=>screenshotRgb(await fs.readFile(dir+files[s.shot]));
 const shops=await shopPages(data,local,read,shot);
 const labels=[...captures,...shops.labels.map(shot)].sort((a,b)=>a.frames-b.frames).map(s=>s.label);
 const start=state('resumed'),region=worldRegion(data,start);
 function gate(x,y,map){
  const at=2*region.cells[256*y+x];
  check(region.collision[at]&128&&region.gates[region.collision[at+1]]===map,'Amur surface gate '+map);
 }
 gate(171,182,0);gate(184,207,91);
 check(start[8]===3&&xy('resumed').join()==='171,183'&&room('town-start').join()==='15,29'&&
  start.equals(state('town-start'))&&!(start[40]&132)&&!(start[37]&4),'Enter Amur on the post-Kraken party');
 function visit(prefix,counter,raised){
  const spring=shot(prefix+'-raise-text-0'),desk=shot(counter),text=prefix+'-inn-text-0',rest=prefix+'-rested';
  const reviver=npcOriginal(data,3,192,buf(spring.state).subarray(32,48));
  check(objects(spring).includes(192)&&reviver.event===148&&spring.text===750&&
   ariaEventState(data,buf(spring.state),148).equals(state(raised))&&
   calls(spring.label,counter).startsWith('7/80,7/81,'),'Amur revival spring E8 and DF '+prefix);
  const bed=amurLodging(data,buf(desk.state));
  check(objects(desk).includes(224)&&shot(text).text===227&&bed.state.equals(state(text))&&
   bed.state.equals(state(rest))&&room(text).join()==='2,5'&&room(rest).join()==='4,18'&&
   calls(counter,text).endsWith('5/127,2/0,4/126')&&calls(text,rest)==='7/3,7/19,2/6',
   '8E27 fee, D4 D5 E8 recovery and F8 '+prefix);
  return {spring,reviver,bed};
 }
 const {spring,reviver,bed}=visit('amur','amur-inn-desk','amur-inn-desk');
 const second=visit('rescue','rescue-desk','rescue-raised');
 const healed=rows.filter(i=>buf(second.spring.state)[i+2]&128).map(i=>rows.indexOf(i));
 check(rows.every(i=>!(state('rescue-rested')[i+2]&192))&&second.bed.fee===bed.fee,'Two paid stays, living party before departure');
 const house=state('amur-house'),open=state('amur-open');
 const jill=npcOriginal(data,3,23,house.subarray(32,48));
 check(objects(shot('amur-house')).includes(23)&&jill.event===153&&
  room('amur-open').join()==='28,12'&&
  ariaSelection(data,open,'npc',23)===4&&house.equals(state('amur-gate-text-0'))&&
  amurEvent(data,house,153).equals(open)&&(open[40]&4)&&calls('amur-house','amur-open')==='2/9,7/20,2/6',
  'Jill opens the sewer once and returns the party through FD');
 const stripped=sourceUnequip(data,open,1),change=sourceJobChange(data,stripped.state,1,8);
 const ready=state('amur-ready');
 check(open[320]===4&&change.check===0x70&&sourceMenuClear(data,change.state).equals(ready)&&
  ready[320]===8&&open[27]-ready[27]===change.costs[8]&&room('amur-open').join()===room('amur-ready').join(),
  'D10B / AB8F Arc returns equipment and changes to Thief');
 const site=sewerRescue(data),ops=script(data,site.event);
 const index=q.entries.findIndex(t=>t.formation===site.formation),battle=q.entries[index];
 const entry='mini-encounter-'+index;
 const results=q.shots.filter(t=>t.label==='return'&&t.formation===site.formation);
 const won=state('rescue-end-text-0'),rescued=state('rescued');
 const charge=shot('charge-'+index),picture=shot('sewer-picture');
 check(charge.frames<picture.frames&&picture.frames<results[0]?.frames&&picture.flight.mode===2&&
  picture.flight.oam===picture.screen.oam,'Sewer physical 8x16 OAM during the cast');
 const hand=q.storyShots.filter(t=>t.label.startsWith('hand-'+index+'-')).at(-1);
 check(hand?.frames<charge.frames,'Last command before B0E6');
 const edges=amurChargeEdges(hand.screen,charge.screen);
 const freeze=amurFreezeBoundary(edges);
 freeze.lease=amurColumnLease(edges,picture.screen,await read(picture),await read(charge));
 check(q.entries.filter(t=>t.formation===site.formation).length===1&&results.length===1&&
  ops[site.index].operand===site.operand&&ops[site.index+1].offset===site.resumeOffset&&
  battle.terrain===site.background&&battle.counts==='08000000'&&
  buf(battle.monsters).subarray(0,9).every(t=>t===site.monster)&&
  room('rescue').join()==='9,3'&&room(entry).join()==='15,3'&&
  state('rescue').equals(state('rescue-intro-0'))&&state(entry).equals(buf(battle.party))&&
  battleParty(data,state('rescue-intro-0'),count(entry)-count('rescue')).equals(state(entry))&&
  results[0].result===64&&won.equals(buf(results[0].party))&&
  amurEvent(data,won,81).equals(rescued)&&(rescued[40]&128),'F7 enters 401 with eight enemies and resumes after victory');
 check(objects(shot('rescue')).slice(4).every(id=>id===34)&&
  objects(shot('rescued')).join()==='30,31,32,33,0,0,0,0,0,0,0,0'&&
  objects(shot('rescue-repeat')).join()===objects(shot('rescued')).join()&&
  calls('rescue','rescue-intro-0')==='2/9'&&calls('rescue-intro-0',entry).endsWith('2/32')&&
  calls(entry,'rescue-end-text-0').endsWith('2/7,2/29,2/9'),'Rescue song, victory, F8 restart and retained elders');
 const crossed=q.commands.map(s=>buf(s.after)).filter(p=>p[24]===86&&p[11]===10&&p[12]===3&&
  p.readUInt16LE(28)>count('rescued')&&p.readUInt16LE(28)<=count('rescue-repeat'));
 check(crossed.length===2&&crossed.every(p=>p[9]===240)&&crossed[0][4]===2&&crossed[1][4]===1&&
  !select('rescue-repeat',site.npc),'Consumed F7 crossed again from both sides');
 const shoes=state('shod');
 check(!(state('delilah')[37]&4)&&state('delilah').equals(state('shoes-text-0'))&&
  amurEvent(data,state('delilah'),82).equals(shoes)&&(shoes[37]&4)&&
  state('delilah').subarray(192,256).equals(shoes.subarray(192,256))&&
  room('shod').join()===room('town-start').join()&&script(data,82).some(t=>t.op===250&&t.operand===0),
  'F2 2A sets the shoe switch without consuming a bag slot, FA 00 returns to Amur');
 const swamp=region.collision[2*region.cells[212*256+185]+1];
 check(swamp===143&&select('delilah',swamp&127)===35&&script(data,35)[0].op===251&&
  !select('shod',swamp&127)&&!select('swamp',swamp&127)&&xy('swamp').join()==='185,212'&&
  ['save-before','save-closed','goldor'].every(l=>state(l)[37]&4&&state(l)[40]&128)&&
  xy('amur-out').join()==='171,182'&&xy('save-before').join()==='171,183'&&
  room('goldor').join()==='12,27','Barefoot sinking event replaced by a safe marsh crossing after save');
 const pages=[],positions=new Map([[164,'28,11'],[165,'28,12'],[143,'4,12'],[45,'7,9'],[46,'7,9'],
  [47,'6,9'],[48,'6,9'],[49,'6,9']]);
 for(const [id,pattern,done,prior] of [
  [148,/^amur-raise-text-/,'amur-inn-desk',buf(spring.state)],
  [175,/^amur-inn-text-/,'amur-rested',bed.state],
  [153,/^amur-gate-text-/,'amur-open',house],
  [81,/^rescue-(intro-|end-text-)/,'rescued'],
  [82,/^shoes-text-/,'shod',state('delilah')],
  [148,/^rescue-raise-text-/,'rescue-raised',buf(second.spring.state)],
  [175,/^rescue-inn-text-/,'rescue-rested',second.bed.state]]){
  const shots=q.storyShots.filter(t=>pattern.test(t.label)),stream=script(data,id),end=shot(done);
  check(stream.at(-1).op===255&&end.pc===stream.at(-1).offset-0x58010+1,'Amur event terminator '+id);
  let n=0;
  for(const {op,operand,offset} of stream.filter(t=>t.op===240||t.op===241)){
   // The surface spring reuses the local translation of message 750.
   const source=op===241?operand:768+(id===148?reviver:jill).dialogue[operand];
   const text=source===994?750:source;
   const begin=n;
   while(shots[n]?.pc===offset-0x58010+2){
    const s=shots[n++],expected=id===81?(text===43?state('rescue'):won):prior;
    check(s.text===text&&s.page===n-begin&&buf(s.state).equals(expected)&&
     (!positions.has(text)||room(s.label).join()===positions.get(text))&&
     (!pages.length||pages.at(-1).frames<s.frames)&&s.frames<end.frames,'Amur event page, position and state '+s.label);
    pages.push(s);
   }
   check(n>begin,'Missing event line '+[id,text]);
  }
  check(n===shots.length,'Extra Amur dialogue '+id);
 }
 check(shot('rescue-intro-0').frames<battle.frames&&results[0].frames<shot('rescue-end-text-0').frames&&
  calls('delilah','shod')==='2/9,7/87,7/68,2/23,4/126,7/89,7/89,7/19,2/6',
  'F7 dialogue split and Delilah F8, D1 and return requests');
 const dialoguePixels=await dialogueWindows(data,q,local,pages);
 // Current speed runs take a second Escape command into 286 after
 // the measured rescue. Older traces retain the original continuous walk.
 const secondThief=q.storyShots.some(t=>t.label==='sewer-thief');
 if(secondThief){
  const before=state('sewer4'),strip=sourceUnequip(data,before,0);
  const job=sourceJobChange(data,strip.state,0,8),after=state('sewer-thief');
  check(before[256]===4&&job.check===0x70&&sourceMenuClear(data,job.state).equals(after)&&
   after[256]===8&&after[320]===8&&before[27]-after[27]===job.costs[8]&&
   xy('sewer4').join()===xy('sewer-thief').join()&&f('sewer-thief')[24]===89&&
   shot('sewer4').frames<shot('sewer-thief').frames,'Lower sewer second thief via field menu');
 }
 const walks=[
  ['resumed','town-start','amur-items','amur-town','amur-spring','amur-raise-text-0','amur-inn-desk'],
  ['amur-rested','amur-armor','amur-weapons','amur-house','amur-gate-text-0'],
  ['amur-ready','sewer','sewer2','sewer3','rescue'],
  ...(secondThief?[['rescued','rescue-repeat','sewer4'],['sewer-thief','delilah']]:
   [['rescued','rescue-repeat','sewer4','delilah']]),
  ['shod','rescue-shop','rescue-town','rescue-spring','rescue-raise-text-0'],
  ['rescue-raised','rescue-desk'],['rescue-rested','amur-out','save-before'],['save-closed','swamp','goldor']
 ].map(leg=>auditWalkingParty(data,q,leg,'Amur',()=>0));
 check(walks.reduce((n,w)=>n+w.encounters,1)===q.entries.length&&
  walks.reduce((n,w)=>n+w.steps,0)===q.commands.length,'All Amur steps, field recoveries and encounters');
 const pixels=shops.pixels+await auditLandings(data,region,{home:q.home,storyShots:captures},(g,map,s)=>{
  if(s.label==='rescue'||s.label==='delilah'){
   const key=s.label==='rescue',id=amurTile(data,g,map-256,key?10:4,key?3:11);
   check(id===(key?site.npc:53)&&select(s.label,id)===(key?81:82)&&!select(key?'rescued':'shod',id),
    '918A and 9319 select the event once '+s.label);
  }
 });
 check(pixels===labels.length*160*144&&dialoguePixels===pages.length*160*64,'Amur field and text pixels');
 const end=state('goldor');
 return {labels,pixels,walks,steps:q.commands.length,encounters:q.entries.length,
  event:{formation:site.formation,pages:pages.length,dialoguePixels,crossings:crossed.length,
   shoeSwitch:42,inn:bed.fee,stays:2,revived:healed,shops,freeze},
  job:{actor:1,before:open[320],after:ready[320],cost:change.costs[8]},
  levels:walks.at(-1).levels,hp:rows.map(i=>end.readUInt16LE(i+12)),status:rows.map(i=>end[i+2])};
}
