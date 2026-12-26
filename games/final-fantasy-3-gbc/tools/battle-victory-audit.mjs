import {auditStory} from './story-field-audit.mjs';
import {check} from './source.mjs';
import {victoryReference} from './battle-victory-source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {eventEncounterCatalog} from './encounter-catalog.mjs';
import {nativePartyTiles} from './battle-party-oam-source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {screen} from './battle-screen.mjs';

const buf=h=>Buffer.from(h,'hex');
export async function auditVictory(data,actual,read,save,mapAssets,fieldEntry){
 const shots=actual.victories,get=name=>shots.find(s=>s.label===name),result=get('result'),entry=actual.entries[0];
 const original=encounterEntryOriginal(data,entry.formation,entry.seed,buf(entry.before));
 const records=buf(result.records),uses=buf(result.uses),counts=buf(result.counts);
 const meter=battleCpu(data,0x1a);
 const decisions=actual.journey?actual.journeyTurns.map(buf):[buf(actual.menuShots.at(-1).ui).subarray(6,10)];
 for(const slots of decisions){
  check(slots.length===4,'Complete command slots');
  meter.m.set(slots,0x7ac3);meter.call(0x8271);
 }
 check(uses.equals(meter.m.subarray(0x78f0,0x7900)),'8271 command accounting '+JSON.stringify([actual.journeyTurns,[...uses]]));
 check(counts.equals(buf(entry.counts))&&records[816]===64,'Actual 7DD3 totals and victory');
 const v=victoryReference(data,{state:buf(result.state),records,uses,counts,ids:buf(entry.monsters).subarray(8),
  rng:Buffer.concat([original.table,buf(result.rng).subarray(1)])});
 const returned=get('returned'),notices=shots.filter(s=>s.label.startsWith('notice-'));
 check(notices.length===v.messages.length,'Every victory A wait');
 for(const [i,[id,actor,value]]of v.messages.entries()){
  const s=notices[i],a=buf(s.action),reward=buf(s.reward);
  check(a[9]===id&&a[5]===actor&&a[23]===3&&a[0]===(actor===255?2:4)&&reward.readUInt16LE(92)===value,'8FF7 notice '+i);
  check((await read(s)).equals(screen(s.screen)),'Published notice '+i);
  await save(s.label,s);
 }
 const c=battleCpu(data,0x1a);c.m.set(v.state,0x6000);c.m.set(records.subarray(0,256),0x7575);
 c.m.set([0,0x61,0,0x62,0x75,0x75],0x57);c.call(0x8315);
 const inv=battleCpu(data,0x18);
 for(let i=0;i<32;i++){inv.m[0x60c0+i*2]=v.state[192+i];inv.m[0x60c1+i*2]=v.state[224+i];}
 inv.call(0xbebf);
 for(let i=0;i<32;i++){c.m[0x60c0+i]=inv.m[0x60c0+i*2];c.m[0x60e0+i]=inv.m[0x60c1+i*2];}
 const state=buf(returned.state);
 check(state.equals(c.m.subarray(0x6000,0x6400)),'8315 + BEBF full persistent state '+[...state].flatMap((v,i)=>v===c.m[0x6000+i]?[]:[i]));
 check(buf(notices.at(-1).rng).subarray(1).equals(v.counter),'Last notice RNG');
 const {m}=initializedBattle(data,{formation:3,back:false,rows:[0,0,0,0],terrain:0});
 const poses=[];
 for(const name of ['cheer','rest','cheer-2','rest-2']){
  const s=get(name);check(s&&(await read(s)).equals(screen(s.screen)),'Victory pose publication '+name);
  const stamp=actual.journey?actual.poses[poses.length]:s.frames;
  if(poses.length)check(((stamp-poses.at(-1))&65535)===32,'B2CC 32-frame pose interval '+name);
  poses.push(stamp);
  for(let i=0;i<4;i++){
   const pose=buf(s.motion)[25+i],start=0x390+i*96;
   m.c.m[0x7d8b]=state[256+i*64];m.c.x=0;m.call(0xa96e);
   check(buf(s.screen.vram).subarray(start,start+96).equals(nativePartyTiles(m.ppu.bytes.subarray(0x1390,0x13f0))),'A96E all six tiles '+i);
   if(!(records[64*i+1]&192)){
    const cheer=name.startsWith('cheer');
    check(pose===(cheer?17+i:2),'B2CC pose '+i);
    for(let j=0;j<6;j++)check(buf(s.screen.oam)[34+i*24+j*4]===(cheer?57+i*6:1+i*14)+j,'B2CC actual OBJ '+i+'/'+j);
   }
  }
  await save(name,s);
 }
 check(actual.requests.filter(r=>r.op===2&&r.arg===7).length===1,'One fanfare');
 let story;
 const site=eventEncounterCatalog(data).find(x=>x.formation===entry.formation);
 if(site){
  const d=get('dialogue');
  const sound=actual.requests.slice(actual.requests.findIndex(r=>r.op===2&&r.arg===7)+2);
  const sequence=site.world?[[7,89],[2,23],[4,126]]:[[5,127],[7,88],[7,88],[7,88],[2,5]];
  if(actual.storyShots?.length)story=await auditStory(data,actual,state,read,save,mapAssets,fieldEntry);
  else check(JSON.stringify(sound.map(r=>[r.op,r.arg]))===JSON.stringify(sequence),'Event audio after return');
  check(returned.pc===site.resumeOffset-0x58010&&d.pc===returned.pc+(site.world?6:11),'D261 advanced pointer');check(result.resume===site.resumeOffset-0x58010&&returned.resume===0&&d.text===(site.world?232:169),'F7 consumed once, exact continuation text');
  await save('event',d);
  if(site.world&&!story){
   const done=get('event-done'),s=buf(done.state);check(done.pc===site.resumeOffset-0x58010+19,'Amon event FF');
   const field=battleCpu(data,0x1d);field.m.set(state,0x6000);field.m[0x78]=site.world;
   for(let pc=site.resumeOffset+12;data[pc]!==255;pc+=2){
    const op=data[pc];check([0xf5,0xe7,0xf6].includes(op),'Amon continuation');
    field.m[0x71]=data[pc+1];field.call(data.readUInt16LE(16+0x3b*8192+0x1617+(op-0xe4)*2));
   }
   check(s.equals(field.m.subarray(0x6000,0x6400))&&s.subarray(192,224).includes(64),'NPC switch and reward item');
  }
 }else check(!result.resume&&actual.shots.at(-1).state===returned.state,'Ordinary field return');
 return {story,poses,messages:v.messages,commandUses:[...uses],counts:[...counts],event:site?.event,levels:[0,1,2,3].map(i=>state[257+i*64]+1)};
}
