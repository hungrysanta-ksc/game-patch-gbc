import {check} from './source.mjs';
import {worldRegion,vehicleGraphics} from './world-source.mjs';
import {stateCpu,segment} from './state-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {scriptState} from './story-field-audit.mjs';
import {auditLandings} from './division-route.mjs';
import {auditWalkingParty} from './campaign-resume.mjs';
import {sourceJobChange,sourceMenuClear,sourceUnequip} from './field-jobs-source.mjs';

const buf=s=>Buffer.from(s,'hex');
const stream=(data,id)=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;

// On the flooded page EB16 first matches the item record's owner to
// the bedside object. Only the bytes after the owner go to 9319.
export function ariaSelection(data,state,kind,id){
 const item=kind==='offer';
 if(item&&(id<152||id>=176))return;
 const table={offer:0x58840,npc:0x58410,tile:0x58890}[kind];
 check(table,'Aria selector directory');
 const at=0x50010+data.readUInt16LE(table+2*(item?id-152:id));
 if(item&&data[at]!==2)return;
 const c=stateCpu(data);
 c.m.set(state,0x6000);
 c.m.set(data.subarray(at+Number(item),at+64),0x7b00);
 c.call(0x9319);
 return c.m[0x6c];
}

// E8/DF and D4/D5 are separate interactions. Replaying both together
// would mask an early heal or a resurrection delayed until spring two.
export function ariaEventState(data,state,id,ops=stream(data,id)){
 const c=stateCpu(data);
 c.banks=[58,59,62,63];
 c.m.set(state,0x6000);
 for(const cmd of ops){
  const {op,operand}=cmd;
  if([0xe7,0xf2,0xf3,0xf4,0xf5,0xf6].includes(op))
   c.m.set(scriptState(data,{fieldWorld:2},c.m.subarray(0x6000,0x6400),[cmd]),0x6000);
  // EE commits the guest before branching to BA15 for the picture.
  // The live guest and both removed objects are checked separately.
  if(op===0xee){c.m[0x71]=operand;segment(c,0xb6a6,0xb6ab);}
  if(op===0xe8){c.m[0x71]=operand;c.call(0xb7b0);}
  if(op===0xdf)c.call(0xb5fc);
  if(op===0xd4)c.call(0xb881);
  if(op===0xd5)c.call(0xb862);
 }
 return Buffer.from(c.m.subarray(0x6000,0x6400));
}

export async function auditAriaCampaign(data,q,sound){
 const shot=label=>{
  const hits=q.storyShots.filter(s=>s.label===label);
  check(hits.length===1,'Unique Aria capture '+label);return hits[0];
 };
 const state=l=>buf(shot(l).state),f=l=>buf(shot(l).field);
 const xy=l=>shot(l).origin.map((o,i)=>(o+f(l)[i]+7)&255);
 const room=l=>[...f(l).subarray(0,2)].map(n=>(n+7)&63);
 const calls=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>[r.op,r.arg].join('/')).join();
 const choose=(l,kind,id)=>ariaSelection(data,state(l),kind,id);
 const rooms={
  flood:255,'wreck-air':255,'wreck-sea':255,deck:63,cabin:65,joined:65,lower:64,outside:255,aboard:255,
  temple:66,thief:66,revived:66,rested:66,blessed:163,island:255,'save-before':255,'save-closed':255,
  cave:67,door:67,open:67,
  passage:81,bridge:82,water2:69,water3:70,water4:71,sanctum:218
 };
 const captures=Object.keys(rooms).map(shot);
 for(const [i,s] of captures.entries()){
  const field=buf(s.field);
  check(s.flight?.submitted?.length&&(!i||captures[i-1].frames<s.frames)&&field[23]===2&&
   field[24]===rooms[s.label]&&!!s.world===(field[24]===255)&&buf(s.state)[11]===(s.frames>=shot('joined').frames?5:0),
   'Submitted frame, flooded room and guest continuity '+s.label);
 }
 // The field-spell audit compares HP, MP and the random stream. Include
 // both sides of each spell in the picture replay at that same tile.
 for(const s of q.storyShots.filter(t=>t.label.startsWith('cure-before-'))){
  const t=shot(s.label.replace('before','after'));
  check(s.frames<t.frames&&[s,t].every(p=>p.flight?.submitted?.length&&buf(p.field)[23]===2&&buf(p.state)[11]===5)&&
   f(s.label)[24]===f(t.label)[24]&&xy(s.label).join()===xy(t.label).join(),'Stationary field Cure '+s.label);
  captures.push(s,t);
 }
 const labels=captures.sort((a,b)=>a.frames-b.frames).map(s=>s.label);
 check(state('resumed').equals(state('flood'))&&state('flood')[8]===2&&xy('flood').join()==='32,222'&&
  state('flood').equals(state('wreck-air'))&&!calls('flood','wreck-air'),'Resume in flight without a new party');
 const region=worldRegion(data,state('flood'));
 for(const [x,y,map] of [[170,65,63],[201,153,66],[205,148,67]]){
  const tile=region.cells[256*y+x],at=tile*2;
  check((region.collision[at]&128)&&region.gates[region.collision[at+1]]===map,'Flooded world gate '+map);
 }
 for(const l of labels.filter(l=>shot(l).world)){
  const vram=buf(shot(l).screen.vram);
  check(vehicleGraphics(data,state(l)).vehicles.equals(vram.subarray(8704,11264))&&
   region.continent.equals(vram.subarray(8192,8448))&&
   region.graphics.equals(Buffer.concat([vram.subarray(4096,6144),vram.subarray(2048,4096)])),'Flooded world CHR '+l);
 }
 check(['flood','wreck-air','wreck-sea','deck','outside','aboard','temple','island'].map(l=>f(l)[79]).join()==='4,4,3,0,0,3,0,0'&&
  ['wreck-air','wreck-sea','aboard'].every(l=>xy(l).join()==='171,64')&&xy('outside').join()==='170,65'&&
  ['wreck-sea','outside','aboard'].every(l=>state(l).subarray(1,4).join()==='171,64,2')&&
  state('island').subarray(1,4).join()==='201,161,2'&&xy('island').join()==='201,153','Enterprise landing, boarding and mooring');
 check(calls('wreck-air','wreck-sea')==='7/83,2/'+region.song+',7/4'&&calls('outside','aboard')==='2/'+region.song+',7/4','Enterprise audio');
 function event(a,b,id,start=state(a)){
  const ops=stream(data,id),last=ops.at(-1);
  check(last.op===255&&shot(b).pc===last.offset-0x58010+1&&ariaEventState(data,start,id,ops).equals(state(b)),
   'Original FF and persistent state '+id);
  for(const {op,operand,offset} of ops.filter(c=>c.op===0xf0||c.op===0xf1)){
   const pages=q.storyShots.filter(t=>t.frames>=shot(a).frames&&t.frames<shot(b).frames&&t.pc===offset-0x58010+2);
   const expected=ariaEventState(data,start,id,ops.filter(c=>c.offset<offset));
   check(pages.length&&pages.every(t=>(op!==0xf1||t.text===operand)&&expected.equals(buf(t.state))),'State at text '+id+'/'+operand);
  }
 }
 const before=state('offer'),pick=shot('offer').flight?.pick,item=before[192+pick];
 const cursor=buf(shot('offer').screen.oam),bedside=buf(shot('offer').part1);
 check(choose('cabin','npc',1)===1&&choose('cabin','npc',2)===1&&
  bedside[0]===1&&bedside[16]===2&&bedside[48]===115&&
  shot('elder-text-0').text===769&&shot('sick-text-0').text===771&&
  Number.isInteger(pick)&&pick>=0&&pick<32&&before[224+pick]&&choose('offer','offer',item)===150,'EB16 actual bedside offering');
 for(let i=0;i<4;i++){
  check(cursor[i*4]===63+((pick&7)>>1)*24+(i>>1)*8&&cursor[i*4+1]===8+(pick&1)*80+(i&1)*8&&
   cursor[i*4+2]===232+i,'Four-tile hand at selected item');
 }
 event('offer','joined',150);
 check(state('joined').subarray(192,256).equals(before.subarray(192,256))&&
  choose('cabin','npc',3)===198&&choose('joined','npc',3)===151&&choose('joined','npc',1)===2&&
  !buf(shot('joined').part1)[16]&&!buf(shot('joined').part1)[48]&&
  calls('offer','joined')==='7/5,7/9,2/44,4/126','EE05, both removed objects, no E7 and joining song');
 const temple=state('temple'),thief=state('thief');
 const stripped=sourceUnequip(data,temple,1),change=sourceJobChange(data,stripped.state,1,8);
 check(temple[320]===4&&change.check===0x70&&sourceMenuClear(data,change.state).equals(thief)&&
  thief[320]===8&&temple[27]-thief[27]===change.costs[8]&&room('temple').join()===room('thief').join(),
  'D10B / AB8F return equipment and change the second member to Thief');
 for(const [id,label,end,script,text,audio] of [
  [192,'revive-text-0','revived',148,750,'7/80,7/81'],
  [193,'restore-text-0','rested',149,751,'7/80,7/9']
 ]){
  const selected=choose(label,'npc',id);
  check(selected===script&&shot(label).text===text&&calls(label,end)===audio,'Temple spring '+id);
  event(label,end,selected);
 }
 const rested=state('rested');
 for(let i=256;i<512;i+=64){
  check(!(rested[i+2]&192)&&rested.readUInt16LE(i+12)===rested.readUInt16LE(i+14),'Spring HP');
  for(let j=48;j<64;j+=2)check(rested[i+j]===rested[i+j+1],'Spring MP');
 }
 // F5 hides the shard before the first text. Start before F5 so a
 // missing object update cannot be hidden by the dialogue checkpoint.
 check(choose('rested','npc',3)===151&&shot('shard-text-0').text===773&&
  calls('shard-text-0','blessed')==='2/23,4/126','Crystal selector and song');
 event('shard-text-0','blessed',151,rested);
 check(choose('rested','tile',48)===78&&choose('island','tile',48)===77&&
  xy('save-before').join()==='201,154'&&f('save-before').readUInt16LE(28)===f('island').readUInt16LE(28)+1&&
  choose('save-closed','tile',48)===77&&state('save-closed')[11]===5&&
  shot('save-closed').frames<shot('cave').frames,'Save after shard, before cave');
 // 9274 refreshes temporary party and vehicle switches for tile 48.
 const c=stateCpu(data);c.m.set(state('door'),0x6000);c.m[0x42]=f('door')[79];c.call(0x9274);
 const start=Buffer.from(c.m.subarray(0x6000,0x6400));
 check(ariaSelection(data,start,'tile',48)===77&&room('door').join()==='22,29'&&
  calls('door','open')==='7/89','Seal with crystal, D1');
 event('door','open',77,start);
 check(choose('open','tile',48)===0&&choose('sanctum','tile',49)===79&&room('sanctum').join()==='6,21'&&
  q.entries.length&&q.entries.every(e=>!e.boss&&e.formation!==359),
  'Opened seal and arrival before Kraken');
 // Exclude the two steps directed by event 150. The spring, the
 // save command and the seal have their own full state replay above.
 const walks=[
  ['flood','wreck-air','wreck-sea','deck','cabin','elder-text-0','sick-text-0','offer'],
  ['joined','lower','outside','aboard','temple'],['thief','revive-text-0'],
  ['revived','restore-text-0'],['rested','shard-text-0','blessed','island','save-before'],
  ['save-closed','cave','door'],['open','passage','bridge','water2','water3','water4','sanctum']
 ].map(leg=>auditWalkingParty(data,q,leg,'Aria',frames=>frames>=shot('joined').frames?5:0));
 check(walks.reduce((n,w)=>n+w.encounters,0)===q.entries.length&&
  walks.reduce((n,w)=>n+w.steps,0)===q.commands.length&&f('joined').readUInt16LE(28)-f('offer').readUInt16LE(28)===2,
  'All walking steps, scripted moves and encounters');
 const pixels=await auditLandings(data,region,{home:q.home,storyShots:captures});
 check(pixels===labels.length*160*144,'All Aria pictures');
 const final=state('sanctum'),rows=[256,320,384,448];
 const hp=rows.map(i=>final.readUInt16LE(i+12)),status=rows.map(i=>final[i+2]);
 const survivors=hp.filter((n,i)=>n&&!(status[i]&192)).length;
 check(survivors>0,'Surviving party at the sanctum');
 return {labels,pixels,walks,steps:q.commands.length,encounters:q.entries.length,item,pick,
  job:{actor:1,before:temple[320],after:thief[320],cost:change.costs[8],remaining:thief[27]},
  guest:final[11],events:[150,148,149,151,77],levels:walks.at(-1).levels,hp,status,survivors};
}
