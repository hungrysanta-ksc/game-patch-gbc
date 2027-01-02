import {auditSummitJourney} from './summit-audit.mjs';
import {surfacePaths} from './key-route.mjs';
import {labyrinthPaths,towerPaths} from './story-field-source.mjs';
import {elderRoom,weaponRooms} from './encounter-catalog.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {auditShops} from './verify-eureka-shops.mjs';
import {descentFor,passage241} from './verify-eureka.mjs';
import {sourceSeal,sourceValid,stateCpu} from './state-source.mjs';
import {sourceJobChange,sourceMedicine} from './field-jobs-source.mjs';
import {scriptState,storyTrace} from './story-field-audit.mjs';
import {decodeEvent} from './registry-core.mjs';
import {auditRestores} from './dark-route.mjs';
import {worldRegion} from './world-source.mjs';
import {auditLandings} from './division-route.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {prepareBossTest} from './boss-preparation.mjs';
import {check,hash} from './source.mjs';

export function earthRoute(data,state,last){
 const dark=[],add=(name,path,map=255)=>dark.push({name,path,map});
 let earthRoad;
 if(last){
  const tower=towerPaths(data).up[0].slice(0,-1);
  const back='D'+Array.from(tower.slice(8)).reverse().map(k=>({L:'R',R:'L',U:'D',D:'U'})[k]).join('')+'UU';
  earthRoad={mode:'last',tower,back,inspectJobs:true,...descentFor(data,state,'final')};
 }else{
  const {walkTo}=surfacePaths(data,state,true);
  add('launch','DL');add('south-gate',walkTo(255,[126,192],96,217,false,6));
  add('south-wind','D');add('parked','D'+walkTo(255,[96,220],48,64,false,6));
  add('ship','LLLDL');add('restart',walkTo(180,null,22,11),180);
  add('ridge',walkTo(255,[44,65],151,83,false,7));
  add('fang1','LUU');for(const i of [2,3,4])add('fang'+i,'UUUU');
  add('reboard','D'.repeat(14)+'R');add('depart',walkTo(180,null,22,11),180);
  // Forecast collision only. No forecast state is passed to the emulator.
  const after=Buffer.from(state);after[46]|=30;
  const north=surfacePaths(data,after,true).walkTo;
  add('wind',north(255,[151,83],158,64,false,7)+'U');
  add('pass',north(255,[158,62],196,49,false,7));
  const [a,b,,c]=labyrinthPaths(data,false);
  const crossing=['UUUULLULLLLLUUUUUUUUUUUUUUUURRRRRRRUUUUULLLLLLLLLLLLLU',
   'UUUULLLLLLLDDDLLLLUUUUUUUULLLLLLLLDDDDDDDDLLLLLLLLLUUUUUUUUUUUUUUUURRRRRRRRRRRRRUUURRRRUUUUURRRRRRRRRRRR',
   'R'.repeat(30),a,b+c].map((path,i)=>({map:[181,182,183,184,186][i],path}));
  earthRoad={mode:'cross',crossing};
 }
 return {mage:3,student:3,vikings:true,passage:'stock',expedition:true,shrine:'earth',aria:true,dark,earthRoad,shore:true,supplies:true};
}

export function earthSupplies(data,original,romSha256){
 const battery=Buffer.from(original),slot=1,position=[3,0,120,184],before=battery.subarray(0,1024);
 check(battery.length===32768&&sourceValid(data,before,slot)&&before[20]===30&&before[386]===64&&
  !before[194]&&!before[226]&&before[196]===168&&before[228]===29&&
  [8,15,9,10].every((a,i)=>before[a]===position[i]),'Expected Refia checkpoint');
 before[194]=170;before[226]=1;before[228]=99;
 const state=sourceSeal(data,before,position);state.copy(battery);
 check(sourceValid(data,state,slot)&&battery.every((v,i)=>v===original[i]||[26,194,226,228].includes(i)),'Only medicine and AE5C checksum');
 return {battery,state,romSha256,position,slot};
}

// Level and supplies are confined to a fresh test battery. Do not move the
// party or modify either key, a vehicle, or the backup generation.
export function towerSupplies(data,previous,level,tour=false,trained=false){
 const {state:before,position}=previous;
 check(position.join()==='3,0,189,38'&&before[20]===31&&!before[214]&&!before[246]&&
  !before.subarray(192,224).includes(170)&&[157,163].every(id=>before.subarray(192,224).includes(id)),'Tower checkpoint');
 check(level>=53&&level<=98&&(level-50)%3===0,'Raise by three levels per retry');
 const test=prepareBossTest(data,previous,level),next=Buffer.from(test.state);
 next[214]=170;next[246]=99;
 const permitted=[26,214,246];
 if(tour)for(const [slot,id] of [[215,171],[216,174]]){
  check(!next[slot]&&!next[slot+32]&&!next.subarray(192,224).includes(id),'Space for field remedies');
  next[slot]=id;next[slot+32]=99;permitted.push(slot,slot+32);
 }
 // Offline grinding allowance. Leave the active job and unlock flags
 // alone. AB9E must still select Ninja through the normal job menu.
 const tail=Buffer.from(previous.battery.subarray(512));
 if(trained)for(let k=16+21*2;k<256;k+=64){
  check(tour&&next[512+k]===0&&next[513+k]===0,'Unused Ninja skill slot');
  next[512+k]=tail[k]=98;
 }
 const state=sourceSeal(data,next,position),battery=Buffer.from(test.battery);
 state.copy(battery);
 check(sourceValid(data,state,1)&&state.subarray(0,256).every((v,i)=>permitted.includes(i)||v===before[i])&&
  battery.subarray(512).equals(tail),'Unchanged progress and gear');
 return {...test,state,battery,preparation:{...test.preparation,prepared:hash(battery)}};
}

// Compare the original single-enemy record with the record still in
// battle WRAM before the victory handoff. HP, status and action cursor
// change during combat. Max HP and the A732 program must survive.
function auditGuardians(data,q){
 for(const {formation,monster} of [elderRoom(data),...weaponRooms(data)]){
  const i=q.entries.findIndex(e=>e.formation===formation);
  const win=q.victories.find(s=>s.label==='campaign-'+i);
  check(win&&Buffer.from(q.entries[i].monsters,'hex')[8]===monster,'Weapon room monster '+formation);
  const c=battleCpu(data,0x18);
  c.m[0x7d6b]=monster;c.m.set(physicalRng(data),0x7be3);
  c.a=c.y=0;c.call(0xa4f6);
  const ref=Buffer.from(c.m.subarray(0x7675,0x76b5)),enemy=Buffer.from(win.records,'hex').subarray(256,320);
  check(enemy.readUInt16LE(5)===ref.readUInt16LE(5)&&enemy.subarray(55).equals(ref.subarray(55)),
   'Original max HP and attack program '+formation);
 }
}

export async function auditEarthRoad(data,q,sound,last,tour,summit){
 const unpack=h=>Buffer.from(h,'hex'),shot=name=>{
  const found=q.storyShots.filter(s=>s.label===name);
  check(found.length===1,'Unique '+name);
  return found[0];
 };
 const party=name=>unpack(shot(name).state),field=name=>unpack(shot(name).field);
 const supplied=party('resumed'),boss=last?368:364;
 const returns=q.shots.filter(s=>s.label==='return'),index=q.entries.findIndex(e=>e.formation===boss);
 const sealed=Boolean(summit?.plan.sealed);
 check(index>=0&&returns.length===q.entries.length-Number(sealed||Boolean(summit?.expectDefeat)),'Event battle and all returns');
 check(q.stack.untouched>32&&q.stack.guard==='a7'.repeat(16),'DE00 stack and guard');
 // The open save overlay is covered by auditCampaignSave. Compare the
 // world before opening it and again after it closes.
 // FC holds after AF75 bind the active world independently of the save.
 // auditHomecoming checks every flight against that binding and the ROM route.
 const captures=q.storyShots.filter(s=>s.flight?.submitted&&s.label!=='saved'&&
  !(summit?.plan.credits&&!summit.expectDefeat&&s.label.startsWith('flight-')));
 check(captures.length>0,'Field captures');
 const w=worldRegion(data,supplied),assets=makeMapAssets(data,{verify:false}),{groups:g}=assets;
 const atCell=(label,map,x,y)=>{
  const f=field(label),s=shot(label);
  const xy=s.world?s.origin.map((o,i)=>(o+f[i]+7)&255):[(f[0]+7)&63,(f[1]+7)&63];
  check(f[23]===3&&f[24]===map&&xy.join()===[x,y].join(),'Location '+label);
 };
 const lines=label=>[...new Set(q.storyShots.filter(s=>s.label.startsWith(label+'-text-')).map(s=>s.text))].join();
 const ops=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
 const apply=(initial,commands)=>scriptState(data,{fieldWorld:3},initial,commands);
 const objects=label=>unpack(shot(label).part1);
 const qty=(record,id)=>record.subarray(192,224).reduce((n,v,i)=>n+(v===id?record[224+i]:0),0);
 const soundOrder=(list,start=0,end=sound.requests.length)=>{
  let n=start-1;
  for(const [op,arg] of list){
   n=sound.requests.findIndex((r,i)=>i>n&&r.op===op&&r.arg===arg);
   check(n>=0&&n<end,'Missing sound or cue '+op+'/'+arg);
  }
 };
 const cpu=stateCpu(data),m=cpu.m;

 const switchShot=tour?shot('eureka-switch'):null,open=switchShot?passage241(data,g):null;
 const guardians=tour?tour.filter(t=>t.challenge).map(t=>t.challenge):[];
 const events=[boss,...guardians.map(h=>h.formation),...(summit?[371]:[]),...(summit?.plan.xande.exit?[377]:[]),
  ...(summit?.plan.guardians??[]).map(h=>372+h.index),...(sealed?[400]:summit?.plan.credits?[376]:[])];
 check(q.entries.filter(e=>events.includes(e.formation)).map(e=>e.formation).join()===events.join(),'Unique story battles in sequence');
 const durations=q.entries.map((e,i)=>[e.formation,(returns[i]??shot(sealed?'sealed-defeat':'final-defeat')).frames-e.frames]);
 check(durations.every(([,n])=>n>0&&n<35836),'Battle duration from entry to return');
 let rolls=0;
 const fights=[];
 for(const step of q.commands){
  const a=unpack(step.before),b=unpack(step.after),map=a[24],index=256+map;
  if(map===255){
   if(b[10]===32)fights.push(256+b[77]);
   continue;
  }
  const tiles=g.layout[g.selection[index][0]],col=g.collision[g.properties[index][0]>>5];
  const x=(b[0]+7)&63,y=(b[1]+7)&63;
  const changed=map===241&&open&&a.readUInt16LE(28)>=field('eureka-switch').readUInt16LE(28);
  const tile=(changed?open:tiles)[32*y+x];
  const prop=col[2*tile];
  check(x===b[11]&&y===b[12]&&step.speed===1&&a[23]===3,'Room motion '+map);
  if(prop&128){
   if(map===240&&x===14&&y===5)check(tile===0x60&&!b[10],'Pre-summons crossing 21');
   continue;
  }
  m[0xa5]=a[6];cpu.a=m[0x44]=prop;cpu.call(0xe3b4);
  check(!(cpu.p&1)&&m[0xa5]===b[6],'E3B4 collision '+map);
  const rate=data[0x73e10+index];
  check(a[25]===rate,'E8AA encounter rate '+map);
  if(!(prop&64))continue;
  m[0x78]=3;m[0x48]=map;m[0xf8]=rate;m[0x6c]=m[0xab]=0;
  m[0xf5]=a[14];m[0xf6]=a[15];m[0xf7]=a[76];m[0x6a]=a[77];cpu.call(0xbdb9);
  check(m[0xf5]===b[14]&&m[0xf6]===b[15]&&m[0xf7]===b[76]&&m[0x6a]===b[77]&&m[0xab]===b[10],'BDB9 '+map);
  if(b[10]===32)fights.push(256+b[77]);
  rolls++;
 }
 check(fights.join()===q.entries.filter(e=>!events.includes(e.formation)).map(e=>e.formation).join(),'All ordinary world and dungeon formations');
 function eventBattle(script,from,to,id=boss){
  const index=q.entries.findIndex(e=>e.formation===id);
  const list=ops(script),f7=list.findIndex(o=>o.op===247),e=q.entries[index],site=shot('dispatch-'+id).flight;
  const initial=party(from);
  // 9274 updates vehicle switches before 9319 selects field trigger 62.
  if(script===92)initial[47]&=195;
  check(site.script===script&&site.world===3&&site.resume===list[f7+1].offset-0x58010&&
   256+list[f7].operand===id&&apply(initial,list.slice(0,f7)).equals(unpack(e.party)),
   'Exact F7 continuation '+script);
  check(shot(to).pc===list.at(-1).offset-0x58010+1&&
   apply(unpack(returns[index].party),list.slice(f7+1)).equals(party(to)),'Post-battle FF '+script);
 }
 function jobMenu(from,label,to,count){
  const {actor,last}=shot(label).flight;
  const source=sourceJobChange(data,party(from),actor);
  check(source.count===count&&last===source.count-1,'F38A last job '+label);
  check(source.state.equals(party(to)),'96BA skill cache and D10B after cancel '+label);
 }
 function heal(initial,mask,revive){
  const c=stateCpu(data);c.banks=[58,59,62,63];c.m.set(initial,0x6000);c.m[0x71]=mask;
  c.call(0xb7b0);if(revive)c.call(0xb5fc);c.call(0xb881);c.call(0xb862);
  return Buffer.from(c.m.subarray(0x6000,0x6400));
 }

 const recovery=auditRestores(data,q,summit?[167,171,174]:tour?[171,174]:[]);
 recovery.needles=Number(!last)+q.storyShots.filter(s=>/^used-\d+-\d+-170$/.test(s.label)).length;
 if(!last){
  const needle=sourceMedicine(data,supplied,2,2,...field('resumed').subarray(14,16));
  check(needle.result===1&&needle.state.equals(party('soft'))&&!party('soft')[386],'A033 Gold Needle');
  atCell('parked',255,48,64);atCell('ship',180,19,11);
  check(field('launch')[79]===6&&field('restart')[79]===7&&!field('ridge')[79]&&field('depart')[79]===7,'Nautilus and two lifts');
  for(const [i,id] of [159,160,158,161].entries()){
   const label='fang'+(i+1),before=party(i?'fang'+i:'ridge'),after=party(label);
   atCell(label,255,150,81-4*i);
   const select=state=>{
    const c=stateCpu(data),offset=0x50010+data.readUInt16LE(0x58890+2*(11+i));
    c.m.set(state,0x6000);c.m[0x78]=3;c.m[0x42]=0;
    c.m.set(data.subarray(offset,offset+64),0x7b00);c.call(0x9274);c.call(0x9319);
    return c.m[0x6c];
   };
   const event=select(before),list=ops(event);
   check(event===[29,31,32,33][i]&&!select(after),'9319 before and after '+label);
   const cues=sound.requests.slice(shot(i?'fang'+i:'ridge').serial,shot(label).serial);
   check(cues.map(r=>[r.op,r.arg]).join()==='7,78,8,127','CE and FF at '+label);
   check(list.find(o=>o.op===231).operand===id&&list.find(o=>o.op===239).operand===5+i&&
    list.find(o=>o.op===242).operand===38+i&&qty(before,id)===1&&!qty(after,id)&&
    (after[46]&30)===(4<<i)-2&&(after[36+(i>>1)]&(1<<((38+i)&7))),'E7 / EF / F2 statue '+i);
  }
  atCell('pass',255,196,49);
  atCell('labyrinth',181,15,30);atCell('earth',219,10,17);atCell('altar',219,10,11);
  jobMenu('start','water-jobs','prepared',17);
  check([1,2,3,4].every(n=>objects('earth')[16*n]===153)&&lines('titan')==='66','Earth guardians');
  eventBattle(92,'earth','titan-return');
  check([1,2,3,4].every(n=>!objects('altar')[16*n])&&objects('altar')[80]===138&&
   lines('crystal')==='67,79'&&!(party('altar')[33]&8)&&
   q.storyShots.filter(s=>s.label.startsWith('crystal-text-')).every(s=>!(unpack(s.state)[33]&8))&&
   apply(party('altar'),ops(93)).equals(party('unlocked')),'F2 11 after F1 4F');
  jobMenu('unlocked','earth-jobs','revisit-text-0',20);
  check(lines('revisit')==='775'&&heal(party('revisit-text-0'),232,false).equals(party('restored')),'Event 197 healing');
  atCell('exit',181,15,25);
  atCell('save-closed',255,196,45);
 }else{
  atCell('tower',187,15,27);
  check(shot('altar-jobs').flight.last===19&&!(party('pedestal')[33]&16),'Twenty jobs until Scylla');
  function use(name,script,id,offset,object,line){
   const before=party(name+'-locked'),after=party(name+'-result'),offer=shot(name+'-offer');
   check(lines(name+'-hint')===String(line)&&objects(name+'-locked')[offset]===object&&
    before.equals(unpack(offer.state))&&offer.flight.pick===before.subarray(192,224).indexOf(id)&&
    qty(before,id)===1,'EA9C correct key '+id);
   check(apply(before,ops(script)).equals(after)&&objects(name+'-result')[offset]===0&&
    qty(after,id)===0,'Consumption and visibility '+id);
  }

  atCell('tower-locked',187,15,4);use('tower',105,163,0,4,774);
  atCell('up',188,15,5);
  check(qty(party('up'),157)===1&&party('up').equals(party('tower-result')),'Independent seals');
  atCell('eureka-locked',74,14,13);use('eureka',183,157,16,152,968);
  atCell('eureka-in',231,15,5);check(party('eureka-in')[47]&64,'Mirror crossing');
  atCell('pedestal',240,9,7);eventBattle(107,'pedestal','guardian-return');
  check(lines('guardian')==='99'&&lines('guardian-end')==='100'&&
   qty(party('guardian-text-0'),165)===qty(party('pedestal'),165)+1&&
   qty(party('guardian-end-text-0'),165)===qty(party('guardian-text-0'),165)&&
   !(party('guardian-end-text-0')[33]&16)&&qty(party('recheck'),165)===qty(party('pedestal'),165)&&
   objects('pedestal')[0]===157&&!objects('recheck')[0]&&
   qty(party('recheck'),20)===qty(party('pedestal'),20)+1,
   'F6, reserved slot, E7, permanent reward and no repeat');
  soundOrder([[2,7],[7,89],[7,89],[2,23],[4,126]]);
  jobMenu('guardian-return','final-jobs','recheck',22);
 }
 if(tour){
  check(last&&q.done&&q.boots===1&&events.slice(0,5).join()==='368,369,367,366,365','One continuous guardian tour');
  auditGuardians(data,q);
  const care=shot('altar-care');
  const arc=[];
  const recheck=shot('recheck').frames,back=shot('tower-ready').frames;
  for(const [i,s] of q.storyShots.entries()){
   if(s.frames<recheck||!s.label.startsWith('use-'))continue;
   const [,entry,actor,item]=s.label.split('-').map(Number);
   const before=unpack(s.state),done=unpack(q.storyShots[i+1].state),off=258+64*actor;
   if(item===169){
    check(before[off]&128&&!before.readUInt16LE(off+10)&&done[off]===(before[off]&127)&&
     done.readUInt16LE(off+10)===1,'A033 revival preserves other ailments');
    if(actor===1&&s.frames<back)arc.push(q.entries[entry-1].formation);
   }
   if(item===171||item===174){
    const mask=item===171?32:4;
    check(before[off]&mask&&done[off]===(before[off]&~mask),'Specific field remedy '+item);
   }
  }
  recovery.arcRevivedAfter=arc;
  recovery.toadCures=q.storyShots.filter(s=>/^used-\d+-\d+-171$/.test(s.label)).length;
  recovery.blindCures=q.storyShots.filter(s=>/^used-\d+-\d+-174$/.test(s.label)).length;
  for(const label of ['altar-care',...guardians.map(h=>'guardian-'+h.formation+'-ready')]){
   const p=party(label);
   for(const off of [258,322,386,450]){
    check(!(p[off]&228)&&p.readUInt16LE(off+10)>0&&p.readUInt16LE(off+10)===p.readUInt16LE(off+12),
     'Standing party and restored HP '+label);
   }
  }
  if(supplied[257]+1===53){
   check(arc.join()==='337,366'&&party('guardian-366-return')[322]&128&&
    !party('guardian-366-ready')[322],'Arc raised after the normal encounter and Kunoichi');
  }
  for(const {formation:id,script,map,x,y,npc,slot,reward,text,end} of guardians){
   const name='guardian-'+id,from=name+'-before',to=name+'-return',repeat=name+'-recheck';
   atCell(from,map,x,y);eventBattle(script,from,to,id);
   const before=party(from),after=party(to);
   check(lines(name)===String(text)&&lines(name+'-end')===String(end)&&
    qty(party(name+'-text-0'),165)===qty(before,165)+1&&qty(after,165)===qty(before,165)&&
    objects(from)[slot]===npc&&!objects(repeat)[slot]&&qty(after,reward)===qty(before,reward)+1&&
    after.equals(party(repeat))&&shot(repeat).pc===shot(to).pc,'Reservation, reward and removal '+id);
   const trace=storyTrace(data,{event:script,index:ops(script).findIndex(o=>o.op===247),song:g.properties[256+map][10]});
   const stop=shot(to).serial;
   check(JSON.stringify(sound.requests.slice(stop-trace.sound.length,stop).map(r=>[r.op,r.arg]))===JSON.stringify(trace.sound),
    'Post-battle cues '+id);
  }
  atCell('shop-arrival',241,9,19);
  check(care.frames<shot('shop-arrival').frames&&shot('eureka-done').frames<shot('guardian-369-before').frames,
   'Visit both springs and the stores before Guardian');
  auditShops({arrival:'shop-arrival',data,shot,party,atCell,lines,soundOrder:list=>soundOrder(list,shot('shop-arrival').serial,shot('eureka-done').serial)});
  for(const [room,parent,x,y] of [[241,240,14,4],[240,239,12,15],[239,238,15,25],[238,237,3,30],
   [237,236,7,31],[236,232,23,31],[232,231,15,29],[231,231,15,5]]){
   atCell('climb-'+room,parent,x,y);
  }
  atCell('eureka-back',75,14,10);atCell('tower-back',156,15,18);atCell('tower-ready',156,15,18);
  const final=party('tower-ready');
  check([20,56,54,55,64].every(k=>qty(final,k)===qty(supplied,k)+1)&&
   !(final[179]&124)&&(final[33]&31)===31&&(final[41]&12)===12&&
   !qty(final,157)&&!qty(final,163)&&final.equals(party('tower-back')),'Permanent equipment, flags and control');
 }
 const pixels=await auditLandings(data,w,{home:q.home,storyShots:captures},(groups,map,s)=>{
  if(map===497&&open&&s.frames>=switchShot.frames){
   groups.layout=groups.layout.slice();
   groups.layout[groups.selection[map][0]]=open;
  }
  if(!s.world)return;
  const current=worldRegion(data,unpack(s.state));
  groups.metas=[current.meta];groups.attributes=[current.attr];
 });
 check(pixels===captures.length*160*144,'Every captured LCD');
 const climb=summit?await auditSummitJourney({data,assets,q,shot,party,atCell,sound,...summit}):undefined;
 return {climb,recovery,pixels,rolls,storyFrames:durations.filter(([id])=>events.includes(id)),
  longest:Math.max(...durations.map(([,n])=>n)),boss,bossFrames:returns[index].frames-q.entries[index].frames};
}
