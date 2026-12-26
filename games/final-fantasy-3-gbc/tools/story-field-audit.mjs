import {check} from './source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {storySites,worldExit} from './story-field-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {fieldOriginal} from './exploration-source.mjs';
import {stateCpu} from './state-source.mjs';
import {fieldPixels} from './exploration-pixels.mjs';

const buf=s=>Buffer.from(s,'hex');
const xy=s=>[...buf(s.field).subarray(0,2)].map(v=>(v+7)&63);
const eq=(a,b,name)=>check(JSON.stringify(a)===JSON.stringify(b),name+' '+JSON.stringify(a));
export function storyTrace(data,site){
 const commands=decodeEvent(data,data.readUInt16LE(0x58610+site.event*2)).commands;
 const after=commands.slice(site.index+1),sound=[[2,site.song]],texts=[];
 for(const [i,{op,operand}]of after.entries()){
  if(op===0xf1)texts.push(operand);
  if(op===0xd0||op===0xd1){
   const n=after[i+1]?.op===254?after[i+1].operand:1;
   for(let j=0;j<n;j++)sound.push([7,op===0xd0?88:89]);
  }
  if(op===0xf8)sound.push([operand===127?5:operand===126?4:2,operand]);
  if(op===0xfa)sound.push([7,19],[2,data[0x401a+operand*16]]);
  if(op===0xf9)sound.push([7,20],[2,data[0x76037]],[8,127]);
 }
 // The re-entry walk goes up a floor and back down after the event FF.
 if(site.world)sound.push([7,20],[2,data[0x401a+(256+236)*16]],[7,19],[2,site.song]);
 return {before:commands.slice(0,site.index),after,sound,texts};
}
export function scriptState(data,site,state,commands){
 const c=battleCpu(data,0x1d);c.m.set(state,0x6000);c.m[0x78]=site.fieldWorld;
 for(const {op,operand}of commands)if([0xe7,0xf2,0xf3,0xf4,0xf5,0xf6].includes(op)){
  c.m[0x71]=operand;
  c.call(data.readUInt16LE(16+0x3b*8192+0x1617+(op-0xe4)*2));
 }
 return Buffer.from(c.m.subarray(0x6000,0x6400));
}
// Compare only the persistent event result across a second visit. Normal
// encounters on the way back legitimately change HP, gil, EXP and loot.
export function auditRevisit(site,approach,done,before,revisit){
 const count=(s,id)=>s.subarray(192,224).reduce((n,v,i)=>n+(v===id?s[224+i]:0),0);
 const reward=site.world?64:site.reserve;
 const quantity=count(approach,reward)+1;
 for(const s of [done,before,revisit]){
  check(s.length===1024&&count(s,reward)===quantity,'Exactly one event reward');
  if(site.world){
   check(!(s[160+(site.npc>>3)]&(1<<(site.npc&7)))&&!(s[179]&1),'Amon hidden and Eureka unlocked');
   check(count(s,site.reserve)===count(approach,site.reserve),'Reservation returned');
  }else check(!(s[32]&8)&&!(s[47]&2),'Both castle objects absent');
 }
 check(before.equals(revisit),'No state change on second interaction');
 return {item:reward,quantity};
}
export async function auditStory(data,actual,state,read,save,mapAssets,fieldEntry){
 const site=storySites(data).find(s=>s.formation===actual.entries[0].formation);
 const {before,after,texts,sound}=storyTrace(data,site);
 const shots=actual.storyShots,get=name=>shots.find(s=>s.label===name);
 const approach=get('approach'),f=buf(approach.field),intro=get('intro-0'),done=get('event-done');
 for(const shot of shots)await save(shot.label,shot);
 eq([f[23],f[24],f[4],...xy(approach)],site.world?[3,237,4,21,16]:[0,139,8,4,24],'Walk to the boss');
 check((actual.journey||get('full').text===144)&&intro.text===site.text,'F6 reservation before dialogue');
 check(scriptState(data,site,buf(approach.state),before).equals(buf(intro.state)),'Original F6 before F7');
 const dialogue=shots.filter(s=>s.label.startsWith('text-'));
 eq([...new Set(dialogue.map(s=>s.text))],texts,'All post-battle F1 commands');
 const song=actual.requests.findIndex(r=>r.op===2&&r.arg===7);
 const sequence=actual.requests.slice(song+1).map(r=>[r.op,r.arg]);
 // After FF, normal encounters can interrupt either leg of a floor change.
 if(actual.journey&&site.world){
  eq(sequence,sound.slice(0,-4),'Amon event sounds');
  const stairs=sound.slice(-4),post=actual.afterEvent.map(r=>[r.op,r.arg]);
  const pairs=post.flatMap(([op,id],i)=>op===7&&(id===20||id===19)&&post[i+1]?.[0]===2?[post[i],post[i+1]]:[]);
  eq(pairs,stairs,'Eureka exit and re-entry sounds');
 }else eq(sequence,sound,'Original map, event and stair sounds');
 check(done.pc===after.at(-1).offset-0x58010+1,'Original FF reached');
 const expected=scriptState(data,site,state,after);
 check(expected.equals(buf(done.state)),'Original persistent result '+[...expected].flatMap((v,i)=>v===buf(done.state)[i]?[]:[i]));
 let award;
 if(actual.journey){
  award=auditRevisit(site,buf(approach.state),expected,buf(get('before-revisit').state),buf(get('revisit').state));
 }
 const talk=(s,d)=>{
  const f=buf(s.field);f[4]=d;
  const front=fieldOriginal(data,1,f).field;
  return fieldOriginal(data,3,front,buf(s.part1),buf(s.part2)).field[21];
 };
 check(talk(approach,f[4])===1,'E494 original interaction');
 const verify=async (s,assets=mapAssets,map=buf(s.field)[24]+256*site.world)=>{
  const pixels=fieldPixels(data,assets,{exploration:{...fieldEntry,map}},{...s,...s.screen});
  const scan=actual.journey&&s===approach&&!site.world?get("castle-scan"):s;
  check(pixels.equals(await read(scan)),'Original field RGB '+s.label);
 };
 await verify(approach);
 if(site.world){
  const revisit=get('revisit');
  eq(xy(get('stairs')),site.start,'Eureka entrance');
  eq(xy(revisit),xy(approach),'Same position after return');
  const beforeVisit=actual.journey?get('before-revisit'):done;
  check(revisit.revision===approach.revision+2&&revisit.state===beforeVisit.state&&!buf(revisit.part1)[0]&&expected.subarray(192,224).includes(64),'No repeated reward after leaving and entering');
  check(!talk(revisit,f[4]),'E494 finds no boss after re-entry');
  await verify(revisit);
 }else{
  const w=worldExit(data),g=mapAssets.groups;
  const forest=dialogue.find(s=>s.text===162);
  // A147 writes a direction, then E396/E3F1 blocks the last left step
  // against NPC 7F. The script does not force the player through it.
  const occupied=buf(forest.part1).subarray(7*16);
  eq([buf(forest.field)[24],...xy(forest),occupied[0],occupied[2],occupied[3]],[173,21,21,127,20,21],'Forest walk');
  const left=buf(forest.field);left[4]=2;
  const target=fieldOriginal(data,1,left).field;
  const contact=fieldOriginal(data,2,target,buf(forest.part1),buf(forest.part2)).field;
  eq([contact[21],contact[13]],[1,112],'E3F1 original NPC collision');
  const crowd=buf(dialogue.find(s=>s.text===170).part1);
  eq(Array.from({length:6},(_,i)=>[...crowd.subarray((i+1)*16+4,(i+1)*16+6)]),
   [[4,26],[3,26],[5,26],[4,27],[3,27],[5,27]],'Six characters finish walking');
  eq(xy(done).map((x,i)=>x+done.origin[i]),[w.x,w.y],'F9 destination');
  check(done.revision===approach.revision+2&&done.world===1&&!(expected[32]&8)&&!(expected[47]&2),'Both castle gates closed');
  const gate=stateCpu(data);gate.m.set(expected,0x6000);
  // With either entrance enabled the NES executes the object dispatcher.
  const seen=[],step=gate.step.bind(gate);
  gate.step=function(){seen.push(this.pc);step();};
  gate.call(0xd566);
  eq(seen,[0xd566,0xd569,0xd56b,0xd5a3,0xd5a6,0xd5a7,0xd5a8,0xd5a2],'Castle absent on next world update');
  const groups={...g,properties:[Buffer.alloc(16)],selection:[[0,0]],layout:[w.tiles],graphics:[w.graphics],
   metas:[w.metas],attributes:[w.attributes],palette:[w.palette],npcPalette:[g.npcPalette[173]]};
  await verify(done,{groups},0);
  if(actual.journey){
   const revisit=get('revisit');
   eq(xy(revisit),xy(done),'Back on F9 landing');
   check(revisit.world===1&&revisit.revision===done.revision&&done.state===revisit.state,'Castle stays gone after movement');
   await verify(revisit,{groups},0);
  }
 }
 return {award,event:site.event,map:site.map,formation:site.formation,texts,transitions:shots.at(-1).revision,
  soundRequests:sequence.length,persistentBytes:expected.length};
}
