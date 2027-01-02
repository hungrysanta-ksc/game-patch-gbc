import {check} from './source.mjs';
import {worldRegion} from './world-source.mjs';
import {sourceEquip,sourceMedicine} from './field-jobs-source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {auditLandings} from './division-route.mjs';
import {dialogueWindows} from './kraken-audit.mjs';
import {auditDive,checkFlight} from './doga-audit.mjs';
import {depthsPlan,verifyDepths,auditSeabedSteps} from './verify-seabed-depths.mjs';

export function timeRoute(data,state){
 const copy=Buffer.from(state);copy[8]=4;copy[15]=6;
 const sea=worldRegion(data,copy),seen=new Set(),queue=[[96,228,'']];
 for(const [x,y,path]of queue){
  const pos=256*y+x;
  if(seen.has(pos))continue;
  seen.add(pos);
  if(x===43&&y===146){
   const code=sea.collision[2*sea.cells[pos-256]+1];
   check(sea.gates[code]===122,'Temple entrance');
   return {underwater:true,seabed:122,supplies:true,approach:path,depths:depthsPlan(data,122,false,false,'time')};
  }
  for(const [key,a,b]of [['U',x,y-1],['L',x-1,y],['R',x+1,y],['D',x,y+1]]){
   if(a<0||a>255||b<0||b>255)continue;
   const tile=sea.cells[a+256*b];
   if(!(sea.collision[2*tile]&(128|sea.travel[6][0])))queue.push([a,b,path+key]);
  }
 }
 throw Error('No submerged route');
}

const unpack=hex=>Buffer.from(hex,'hex');
function supplies(data,q,party,field){
 let gear=party('parked');
 for(let actor=1;actor<=3;actor++){
  for(const [part,id] of [[0,actor===3?98:102],[1,115],actor===3?[2,142]:[3,88]]){
   const bag=gear.subarray(192,224).indexOf(id);
   check(bag>=0,'Equipment stock '+id);
   const wear=sourceEquip(data,gear,actor,part,bag);
   check(wear.result===1,'9C3C permission '+id);
   gear=wear.state;
  }
 }
 check(gear.equals(party('equipped'))&&gear.subarray(192,224).filter(id=>!id).length===10,'9C3C gear and room for loot');
 let revives=0,elixirs=0;
 for(const s of q.storyShots.filter(s=>s.label.startsWith('use-'))){
  const [,entry,who,item]=s.label.split('-'),after=s.label.replace('use-','used-');
  const a=party(s.label),slot=a.subarray(192,224).indexOf(+item);
  check([168,169].includes(+item)&&slot>=0&&q.entries[entry-1].frames<s.frames,'Use stock after battle');
  const used=sourceMedicine(data,a,+who,slot,...field(s.label).subarray(14,16));
  check(used.result===1&&used.state.equals(party(after))&&Buffer.from(used.rng).equals(field(after).subarray(14,16)),'A033 '+s.label);
  if(+item===168)elixirs++;else revives++;
 }
 return {elixirs,revives};
}

export async function auditTime(data,q,sound,local,{depths,approach},profiles){
 const shot=name=>q.storyShots.find(s=>s.label===name),party=name=>unpack(shot(name).state),field=name=>unpack(shot(name).field);
 check(shot('resumed').state===shot('parked').state,'Original slot at boarding');
 const stock=supplies(data,q,party,field),pages={};
 for(const w of [3,4]){
  const s=party('submerged');s[8]=w;s[15]=6;
  pages[w]=worldRegion(data,s);
 }
 const flight=checkFlight(data,q,party,pages[3],0,true);
 const dive=auditDive(data,shot,field,party,sound,{temple:true});
 const target=122,gate=[43,145],end=[43,146],{groups:g}=makeMapAssets(data,{verify:false});
 const p=g.properties[256+target],spawn=[p[0]&31,p[1]&31];
 const locate=(label,w,map,xy,revision)=>{
  const s=shot(label),f=field(label);
  const pos=s.world?s.origin.map((o,i)=>(o+f[i]+7)&255):[(f[0]+7)&63,(f[1]+7)&63];
  check(f[23]===w&&f[24]===map&&f[79]===6&&s.world===Number(map===255)&&
   xy.join()===pos.join()&&s.revision===revision,'Temple location '+label+' '+[w,map,...pos,s.revision]);
  if(s.world)check(s.worldSound===pages[w].travel[6][4],'Engine '+label);
 };
 const base=shot('submerged').revision;
 locate('submerged',4,255,[96,228],base);
 locate('dive',4,255,end,base);
 locate('inside',4,target,spawn,base+1);
 verifyDepths(data,depths,{locate,shot,sound,gate,campaign:true});
 const stairs=depths.filter(op=>['stair','lock'].includes(op.action));
 locate('water',4,255,end,base+1+stairs.length);
 locate('surface',3,255,end,base+2+stairs.length);
 const entry=sound.requests.slice(shot('dive').serial,shot('inside').serial).map(r=>r.op+'/'+r.arg);
 check(entry.slice(-2).join()==='7/19,2/'+p[10],'Temple gate sound');
 const travel=auditSeabedSteps(data,q,{pages,supplied:party('submerged'),target,field,approach:[96,228],shot,profiles,
  g,spawn,stairs,end,depths,campaign:true,first:flight.battles});
 check(travel.seaSteps===approach.length+1&&travel.seaBattles>0,'Natural seabed encounters');
 const final=party('save-closed');
 check(final[20]===27&&final[8]===3&&final[15]===6&&(final[41]&2)&&!(final[185]&128)&&
  final.subarray(192,224).reduce((n,id,i)=>n+(id===162?final[224+i]:0),0)===1,'One lute carried home');
 const captures=q.storyShots.filter(s=>s.flight?.submitted&&s.label!=='saved');
 let pixels=0;
 for(const w of [3,4]){
  const storyShots=captures.filter(s=>field(s.label)[23]===w);
  pixels+=await auditLandings(data,pages[w],{home:q.home,storyShots});
 }
 check(pixels===captures.length*160*144&&depths.every(d=>captures.includes(shot(d.name))),'All temple captures');
 const windows=await dialogueWindows(data,q,local,q.storyShots.filter(s=>s.label.includes('-text-')&&!s.label.startsWith('box-')),
  [[64,'E0080_00_252_a_01'],[147,'E0080_00_252_a_02']]);
 return {labels:captures.map(s=>s.label),pixels,windows,flight,dive,travel,stock,
  chests:depths.filter(d=>d.action==='chest').length,locks:depths.filter(d=>d.action==='lock').length};
}
