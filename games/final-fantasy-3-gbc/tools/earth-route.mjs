import {surfacePaths} from './key-route.mjs';
import {labyrinthPaths,towerPaths} from './story-field-source.mjs';
import {descentFor} from './verify-eureka.mjs';
import {sourceSeal,sourceValid,stateCpu} from './state-source.mjs';
import {sourceJobChange,sourceMedicine} from './field-jobs-source.mjs';
import {scriptState} from './story-field-audit.mjs';
import {decodeEvent} from './registry-core.mjs';
import {auditRestores} from './dark-route.mjs';
import {worldRegion} from './world-source.mjs';
import {auditLandings} from './division-route.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {prepareBossTest} from './boss-preparation.mjs';
import {check} from './source.mjs';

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
export function towerSupplies(data,previous,level){
 const {state:before,position}=previous;
 check(position.join()==='3,0,189,38'&&before[20]===31&&!before[214]&&!before[246]&&
  !before.subarray(192,224).includes(170)&&[157,163].every(id=>before.subarray(192,224).includes(id)),'Tower checkpoint');
 check(level>=53&&level<=98&&(level-50)%3===0,'Raise by three levels per retry');
 const test=prepareBossTest(data,previous,level),next=Buffer.from(test.state);
 next[214]=170;next[246]=99;
 const state=sourceSeal(data,next,position),battery=Buffer.from(test.battery);
 state.copy(battery);
 check(sourceValid(data,state,1)&&state.subarray(0,256).every((v,i)=>[26,214,246].includes(i)||v===before[i])&&
  battery.subarray(512).equals(previous.battery.subarray(512)),'Unchanged progress and gear');
 return {...test,state,battery};
}

export async function auditEarthRoad(data,q,sound,last){
 const unpack=h=>Buffer.from(h,'hex'),shot=name=>{
  const found=q.storyShots.filter(s=>s.label===name);
  check(found.length===1,'Unique '+name);
  return found[0];
 };
 const party=name=>unpack(shot(name).state),field=name=>unpack(shot(name).field);
 const supplied=party('resumed'),boss=last?368:364;
 const returns=q.shots.filter(s=>s.label==='return'),index=q.entries.findIndex(e=>e.formation===boss);
 check(index>=0&&returns[index].frames-q.entries[index].frames<=35836,'Ten-minute boss limit');
 check(q.stack.untouched>32&&q.stack.guard==='a7'.repeat(16),'DE00 stack and guard');
 // The open save overlay is covered by auditCampaignSave. Compare the
 // world before opening it and again after it closes.
 const captures=q.storyShots.filter(s=>s.flight?.submitted&&s.label!=='saved');
 check(captures.length>0,'Field captures');
 const w=worldRegion(data,supplied),{groups:g}=makeMapAssets(data,{verify:false});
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
 const soundOrder=list=>{
  let n=-1;
  for(const [op,arg] of list){
   n=sound.requests.findIndex((r,i)=>i>n&&r.op===op&&r.arg===arg);
   check(n>=0,'Missing sound or cue '+op+'/'+arg);
  }
 };
 const cpu=stateCpu(data),m=cpu.m;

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
  const tile=tiles[32*y+x];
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
 check(fights.join()===q.entries.filter(e=>e.formation!==boss).map(e=>e.formation).join(),'All ordinary world and dungeon formations');
 function eventBattle(script,from,to){
  const list=ops(script),f7=list.findIndex(o=>o.op===247),e=q.entries[index],site=shot('dispatch-'+boss).flight;
  const initial=party(from);
  // 9274 updates vehicle switches before 9319 selects field trigger 62.
  if(script===92)initial[47]&=195;
  check(site.script===script&&site.world===3&&site.resume===list[f7+1].offset-0x58010&&
   256+list[f7].operand===boss&&apply(initial,list.slice(0,f7)).equals(unpack(e.party)),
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

 const recovery=auditRestores(data,q,party,field);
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
 const pixels=await auditLandings(data,w,{home:q.home,storyShots:captures},(groups,map,s)=>{
  if(!s.world)return;
  const current=worldRegion(data,unpack(s.state));
  groups.metas=[current.meta];groups.attributes=[current.attr];
 });
 check(pixels===captures.length*160*144,'Every captured LCD');
 return {recovery,pixels,rolls,boss,bossFrames:returns[index].frames-q.entries[index].frames};
}
