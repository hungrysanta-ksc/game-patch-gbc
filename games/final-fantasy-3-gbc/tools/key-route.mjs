import {auditRestores,auditLift,auditInvincibleFlight} from './dark-route.mjs';
import {dialogueWindows} from './kraken-audit.mjs';
import {worldDoors} from './story-field-source.mjs';
import {scriptState} from './story-field-audit.mjs';
import {decodeEvent} from './registry-core.mjs';
import {sourceUnequip,sourceEquip,sourceMenuClear} from './field-jobs-source.mjs';
import {check} from './source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {stateCpu} from './state-source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {worldRegion} from './world-source.mjs';
import {auditLandings} from './division-route.mjs';

export function surfacePaths(data,supplied,earthRoad=false){
 const {groups:g}=makeMapAssets(data,{verify:false}),w=worldRegion(data,supplied);
 const dirs=[['U',0,-1],['D',0,1],['R',1,0],['L',-1,0]];
 const pathfinder=stateCpu(data);
 function room(id){
  const index=id+256,p=g.properties[index];
  return id===255?{layout:w.cells,col:w.collision,span:256}: {layout:g.layout[g.selection[index][0]],col:g.collision[p[0]>>5],span:32,spawn:[p[0]&31,p[1]&31]};
 }
 function walkTo(id,from,x,y,gate=false,ride=0){
  const {layout,col,span,spawn}=room(id),world=id===255;
  const queue=[[...(from??spawn),0,'']],seen=new Set();
  for(const [a,b,z,path]of queue){
   if(a===x&&b===y)return path;
   const key=4*(a+span*b)+z;
   if(seen.has(key))continue;
   seen.add(key);
   for(const[d,dx,dy]of dirs){
    const u=world?(a+dx)&255:a+dx,v=world?(b+dy)&255:b+dy;
    if(u<0||v<0||u>=span||v>=span)continue;
    const tile=layout[u+span*v],mask=col[2*tile];
    if(gate&&u===x&&v===y)return path+d;
    if(mask&128){
     const code=col[2*tile+1];
     // Only the Earth journey accounts for the wind corridor and
     // restored statues. Retain the previous grotto itinerary.
     const cleared=code>=139&&code<=142&&(supplied[46]&(2<<(code-139)));
     if(earthRoad){
      if(!world)continue;
      if(!(ride===6&&code<128||ride===7&&(code<128||code===148||cleared)))continue;
     }else if(ride!==7)continue;
    }
    if(world){
     if(!(mask&w.travel[ride][0]))queue.push([u,v,0,path+d]);
     else if(ride===7&&!(mask&160)&&(w.collision[2*layout[((u+dx)&255)+((v+dy)&255)*256]]&144)!==144){
      const p=(a+3*dx)&255,q=(b+3*dy)&255;
      if(!(w.collision[2*layout[p+q*256]]&176))queue.push([p,q,0,path+d.toLowerCase()]);
     }
    }else{
     pathfinder.m[0xa5]=z;pathfinder.a=pathfinder.m[0x44]=mask;
     pathfinder.call(0xe3b4);
     if(!(pathfinder.p&1))queue.push([u,v,pathfinder.m[0xa5],path+d]);
    }
   }
  }
  throw Error('Unreachable landing '+[id,x,y]);
 }
 return {g,w,dirs,room,walkTo};
}

export function keyRoute(data,joined,{voyage=false,journey=false,skip=false,partial=false,reverse=false}={}){
 const {walkTo}=surfacePaths(data,joined),legs=[];
 function leg(name,map,at,x,y,gate=false,ride=0){
  legs.push({name,map,path:walkTo(map,at,x,y,gate,ride),x,y});
}

if(voyage||journey){
 leg('ship',255,journey?[212,94]:[211,95],211,95);
 leg('restart',180,null,22,11);
 leg('ridge',255,[211,95],44,65,false,7);
 leg('launch',255,[44,65],48,64);
 leg('wind-gate',255,[48,64],96,219,true,6);
 leg('wind',255,[96,219],96,218,true,6);
 leg('parked',255,[96,217],126,192,false,6);
}
leg('manor',255,[126,192],127,191,true);
if(skip)legs.push({name:'walk-through',map:57,path:'DDD',x:10,y:6});
else{
 // Triggered cells are approached from one step away. The original event
 // owns any scripted steps after entering them, including C3 in the duel.
 leg('summons',57,null,10,4);
 for(const [map,x,y]of [[105,20,29],[106,19,20],[115,27,1],[116,12,12],[120,25,30]]){
  leg('leave-'+map,map,null,x,y,true);
 }
 if(partial)legs.push({name:'cleared',map:121,path:'UUU',x:15,y:14});
 else leg('duel',121,null,15,17);
 let at=[15,14];
 for(const [id,x]of reverse?[[196,14],[195,16]]:[[195,16],[196,14]]){
  if(joined[38]&(id===195?64:128))continue;
  leg('key-'+id,121,at,x,14);at=[x,14];
 }
}
if(voyage)legs.length=legs.findIndex(l=>l.name==='summons')+1;
return legs;
}

export async function auditKeys(data,q,sound,legs,profiles,{local,journey=false,skip=false,partial=false,cleared=false,beforeFang=false,eventsOnly=false,full=false,voyage=false}={}){
 const unpack=s=>Buffer.from(s,'hex'),shot=label=>q.storyShots.find(s=>s.label===label);
 const supplied=unpack(shot('air').state),{w,dirs,room}=surfacePaths(data,supplied),home=q.home;
 const field=name=>unpack(shot(name).field),party=name=>unpack(shot(name).state);

 const positionOf=name=>{
  const s=shot(name),f=field(name);
  return s.world?s.origin.map((o,i)=>(o+f[i]+7)&255):[(f[0]+7)&63,(f[1]+7)&63];
 };
 const count=(name,id)=>{
  const s=party(name);
  return s.subarray(192,224).reduce((v,n,i)=>v+(n===id?s[224+i]:0),0);
 };

 check(field('parked')[79]===0&&positionOf('parked').join()==='126,192'&&
  party('parked').subarray(1,4).equals(Buffer.of(126,192,3)),'Nautilus landing');
 if(cleared)check(party('ready').equals(party('parked')),'Preserve party and supplies before revisiting');
 const pages=prefix=>[...new Set(q.storyShots.filter(s=>s.label.startsWith(prefix+'-text-')).map(s=>s.text))];
 const ops=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
 const runScript=(state,commands)=>scriptState(data,{fieldWorld:3},state,commands);
 // The actor/vehicle conditions are refreshed even when 9319 selects
 // event zero. The last cabin visit can leave $602F bit 5 asserted.
 function selectFloor(label,id,event){
  const c=stateCpu(data),m=c.m,ptr=0x50010+data.readUInt16LE(0x58890+2*id);
  m.set(party(label),0x6000);m.set(data.subarray(ptr,ptr+64),0x7b00);
  m[0x42]=m[0x46]=field(label)[79];m[0x78]=3;
  c.call(0x9274);c.call(0x9319);
  check(m[0x6c]===event,'9319 contact '+id);
  return Buffer.from(m.subarray(0x6000,0x6400));
 }
 const audio=(from,to)=>sound.requests.slice(shot(from).serial,shot(to).serial).map(r=>[r.op,r.arg].join('/'));
 const cpu=stateCpu(data),m=cpu.m,doors=worldDoors(data,true);
 let battles=0,rolls=0,steps=0,edges=0;
 const returns=q.shots.filter(s=>s.label==='return'),fought=new Set();
 function encounter(formation,terrain,vehicle,i){
  const e=q.entries[battles],sample=shot('mini-encounter-'+battles),result=returns[battles++];
  const original=encounterEntryOriginal(data,e.formation,e.seed,unpack(e.party),vehicle);
  const profile=profiles.find(p=>p.profile===e.profile);
  check(!e.boss&&e.formation===formation&&(terrain===undefined||e.terrain===terrain)&&
   e.type===original.type&&e.counts===Buffer.from(original.counts).toString('hex')&&
   profile?.key.join()===[e.formation,...original.counts,Number(original.type===0x88)].join()&&
   e.monsters===Buffer.from([...original.types,...original.ids]).toString('hex'),'A02A '+i);
  const active=unpack(sample.flight.records),state=unpack(e.party);
  check(sample.state===e.party&&active.length===(journey?768:256)&&[0,64,128,192].every(k=>
   active.subarray(k+3,k+7).equals(state.subarray(k+268,k+272))),'AA00 HP '+i);
  check(result.formation===formation&&result.result===64,'Victory '+i);
  return result;
 }
 cpu.banks=[46,61,62,63];m.set(supplied,0x6000);m[0x78]=3;

 const mask=(x,y)=>w.collision[w.cells[(x&255)+(y&255)*256]*2];
 let pendingToggle=false,jumps=0;
 for(const [index,{name,map,path,x:targetX,y:targetY}]of legs.entries()){
  const from=legs[index-1]?.name??'ready',world=map===255;
  const {layout,col,span}=room(map);
  let [x,y]=positionOf(from);
  for(const [j,move]of [...path].entries()){
   const d=move.toUpperCase(),jump=d!==move,[,dx,dy]=dirs.find(t=>t[0]===d);
   if(jump){
    jumps++;
    check(world&&(mask(x+dx,y+dy)&16)&&!(mask(x+dx*3,y+dy*3)&48),'B66F lift '+name+' '+j);
   }
   const previousSlot=unpack(q.commands[steps].before)[76];
   for(let h=0;h<(jump?3:1);h++){
    const step=q.commands[steps++],a=unpack(step.before),b=unpack(step.after);
    const vehicle=a[79],flying=world&&vehicle>=6,where=name+' '+steps;
    // On the Nautilus the first input is half speed. A repeated
    // direction can keep CD7E speed until an idle input poll (even
    // inside one window). Require a preceding uninterrupted flight step.
    const speed=flying&&!jump?w.travel[vehicle][1]:1;
    const continuous=vehicle===6&&j>0&&path[j-1]===move&&a[4]===b[4]&&
     unpack(q.commands[steps-2].after)[10]===0;
    check(a[23]===3&&a[24]===map&&b[4]===({U:8,D:4,L:2,R:1})[d]&&
     (step.speed===Math.min(speed,4)||continuous&&step.speed===speed)&&
     a[25]===(eventsOnly&&map>=105&&map<=120?0:world?w.travel[vehicle][5]:data[0x73e10+256+map]),'Movement '+where);
    auditLift(data,step,b,jump,h,where);
    m[0x42]=vehicle;m[0x48]=map;m[0x27]=x-7;m[0x28]=y-7;
    m[0x6c]=m[0xab]=0;m[0xf8]=a[25];
    if(h===0){m[0xf5]=a[14];m[0xf6]=a[15];m[0xf7]=previousSlot;m[0x6a]=a[77];}
    x=(x+dx)&255;y=(y+dy)&255;
    const n=layout[y*span+x],flags=col[2*n],code=col[2*n+1];
    if(!world)check(b[11]===x&&b[12]===y,'Room target '+where);
    if((flags&128)&&!flying){
     if((name==='walk-through'||name==='cleared')&&code===240){
      check(!b[10]&&(map===57?x===10&&y===5:x===15&&y===16),'Inactive trigger '+where);continue;
     }
     const to=field(name)[24];
     check(j===path.length-1,'Unexpected door '+where);
     if(world)check(code===7&&to===57&&b[10]===128&&b[9]===code&&w.gates[code]===to,'C1D9 '+where);
     else check(!code?b[10]===64:b[10]===128&&doors.some(r=>r.join()===[3,map,x,y,to].join()),'E2AF/E2BC '+where);
     edges++;
     continue;
    }
    if(world){
     m[0x44]=flags;
     check(jump||!(flags&w.travel[vehicle][0]),'World collision '+where);
    }else{
     m[0xa5]=a[6];cpu.a=m[0x44]=flags;cpu.call(0xe3b4);
     check(!(cpu.p&1)&&m[0xa5]===b[6],'E3B4 '+where);
    }
    // C72C dispatches the aerial-encounter toggle via D219. Its
    // final event tick still owns the first adjacent collision.
    const active=pendingToggle;
    const toggle=world&&code===148&&!!(flags&128);
    pendingToggle=toggle&&vehicle===7;
    if(toggle)m[0x602f]^=1;
    if(!active&&(flags&64)&&(!flying||(m[0x602f]&1))){
     cpu.call(world?0xbc68:0xbdb9);
     rolls++;
    }
    // During continuous C21E jumps the debugger may observe the
    // next collision on the same frame as the current step. Compare
    // the three ordered BC68 rolls at the completed landing instead.
    if(jump&&h<2)continue;
    const trigger=world?(m[0xf7]===previousSlot?0:32):m[0xab];
    check(trigger===b[10]&&m[0xf5]===b[14]&&m[0xf6]===b[15]&&
     m[0xf7]===b[76]&&m[0x6a]===b[77],'BC68/BDB9 '+where);
    if(trigger===32){
     encounter(256+m[0x6a],world?code:data[0x73c10+256+map],vehicle,steps);
     fought.add(map);
    }
   }
  }
  check(x===targetX&&y===targetY,'Destination '+name);
  if(name==='ridge')check(positionOf(name).join()==='44,65'&&!field(name)[79]&&!(party(name)[47]&1)&&
   party(name).subarray(4,8).equals(Buffer.of(1,44,65,3)),'Invincible landing');
  if(name==='launch')check(field(name)[79]===6&&positionOf(name).join()==='48,64','Nautilus port');
  if(name==='wind')check(runScript(selectFloor('wind-gate',20,41),ops(41)).equals(party(name))&&
   positionOf(name).join()==='96,217','F2 78 and C3');
  if(name==='summons'){
   check(pages('portal').join()==='59,159'&&field(name)[24]===105&&
    runScript(selectFloor('portal-approach',55,85),ops(85)).equals(party(name)),'FA 105, Doga cave');
   const portal=audio('portal-approach',name);
   check(portal.filter(t=>t==='7/89').length===4,'D1 FE 04 portal effects '+portal);
  }
  if(name==='duel'){
   const commands=ops(106),f7=commands.flatMap((c,i)=>c.op===247?[i]:[]);
   let start=0,state=selectFloor('duel-approach',75,106);
   check(field('duel-approach')[24]===121&&positionOf('duel-approach').join()==='15,17'&&
    pages('duel').join()==='93,94,95'&&pages('duel-end').join()==='96'&&f7.length===2,'Duel dialogue');
   for(const end of f7){
    const entry=q.entries[battles];
    const pc=commands[end+1].offset-0x58010;
    const site=shot('dispatch-'+entry.formation).flight;
    check(site.script===106&&site.world===3&&site.resume===pc&&
     runScript(state,commands.slice(start,end)).equals(unpack(entry.party)),'D219 to F7 '+end);
    const result=encounter(256+commands[end].operand,data[0x73c10+256+121],0,name);
    state=unpack(result.party);start=end+1;
   }
   check(runScript(state,commands.slice(start)).equals(party(name))&&positionOf(name).join()==='15,14','Post-duel switch and actors');
   const actors=label=>[0,16,32,48].map(i=>unpack(shot(label).part1)[i]).join();
   check(actors('duel-approach')==='211,212,0,0'&&actors(name)==='0,0,195,196','Actor lifecycle');
   const songs=audio('duel-approach',name).filter(s=>s.startsWith('2/'));
   check(songs.filter(s=>s==='2/7').length===2&&songs.at(-1)==='2/19','Two victory songs and F8 13 '+songs);
  }
  if(name.startsWith('key-')){
   const left=name==='key-196',actor=left?196:195,item=left?157:163;
   let before=party(from);
   if(full&&from==='duel'){
    const member=3;
    const off=sourceMenuClear(data,sourceUnequip(data,sourceUnequip(data,before,member,3).state,member,5).state);
    check(!off.subarray(192,224).includes(0)&&off.equals(party('full'))&&off.equals(party('still-full'))&&
     pages('refused').join()==='144','F6 inventory full');
    let live=off;
    for(const hand of [3,5]){
     const slot=live.subarray(192,224).indexOf(before[512+64*member+hand]);
     live=sourceEquip(data,live,member,hand,slot).state;
    }
    before=sourceMenuClear(data,live);
    check(before.equals(party('retry')),'Equipped before retry');
   }
   const expected=runScript(before,ops(left?252:253));
   const visible=label=>unpack(shot(label).part1).some((v,j)=>j%16===0&&v===actor);
   const finish=ops(left?252:253).at(-1).offset-0x58010+1;
   check(shot(name).pc===finish&&pages(name).join()===(left?'97':'98')&&visible(from)&&!visible(name)&&audio(from,name).includes('2/19')&&
    !count(from,item)&&count(name,item)===1&&expected.equals(party(name)),'One key from NPC '+actor);
  }
 }
 const end=legs.at(-1).name;
 check(steps===q.commands.length&&battles===q.entries.length&&returns.length===battles&&
  edges===(skip||voyage?1:6)&&(skip||eventsOnly||fought.size>0),'Every step and fight');
 if(!beforeFang&&!voyage)check(count(end,157)===1&&count(end,163)===1&&(party(end)[38]&192)===192,'Both keys');
 if(skip)check(selectFloor('manor',55,0).equals(party(end))&&positionOf(end).join()==='10,6'&&field(end)[24]===57,'Inactive portal');
 if(partial)check(!q.entries.some(e=>e.formation===363||e.formation===384)&&!pages('duel').length,'Do not replay the bosses');
 const captures=q.storyShots.filter(s=>s.flight?.submitted&&(!journey||s.label!=='saved'));
 // The campaign checks memory_fault every frame. Battle entry also
 // installs the DDF0 guard. The isolated field probe samples four guards.
 if(journey)check(q.inputOnly&&q.stack.untouched>32&&q.stack.guard==='a7'.repeat(16),'DDF0 battle guard');
 else check(captures.every(s=>s.flight.guards==='a7'.repeat(64)),'D7F0 D940 DB60 DCA0 field guards');
 const order=journey?["resumed","air","ready"]:voyage?['air','ready']:['air','parked','ready'];
 for(const {name}of legs){
  if(name==='ridge')order.push('ridge-flight','ridge-cabin');
  if(name==='parked')order.push('overhead');
  order.push(name);
 }
 if(journey)order.push('shore','save-before','save-closed');
 check(captures.map(s=>s.label).join()===order.join(),'Landing order');
 const pixels=await auditLandings(data,w,{home,storyShots:captures});
 check(pixels===captures.length*160*144,'All landing LCD captures');
 const times=returns.map((r,i)=>[r.formation,r.frames-q.entries[i].frames]);
 const result={labels:order,edges,rolls,jumps,steps,fought:[...fought],pixels,times};
 if(!journey)return result;
 auditInvincibleFlight(q,sound,legs,w,shot,field,party,positionOf);
 // BC68 returns to the boarded vehicle's BGM and engine after victory.
 // No Invincible salvo on the Nautilus. Count only this ship's encounters.
 const [,,,song,engine]=w.travel[6];
 const takeoff=audio('ridge','launch');
 check(takeoff.slice(-2).join()==='2/'+song+',7/'+(engine&127),'Nautilus takeoff');
 const flight=sound.requests.slice(shot('launch').serial,shot('overhead').serial);
 const airborne=q.entries.filter(e=>e.frames>shot('launch').frames&&e.frames<shot('overhead').frames).length;
 check(flight.filter(r=>r.op===2).map(r=>r.arg).join()===Array(airborne).fill([32,7,song]).flat().join()&&
  flight.every((r,i)=>r.op!==2||(r.arg!==song||flight[i+1]?.op===7&&flight[i+1].arg===(engine&127))&&
   (r.arg!==32||flight[i+1]?.op!==7||flight[i+1].arg!==0)),'Nautilus battle and flight audio');
 let gear=supplied;
 for(const i of [0,1]){
  const unequip=sourceUnequip(data,gear,i,3),bag=unequip.state.subarray(192,224).indexOf(52-i);
  check(unequip.result===110&&bag>=0,'Remove right-hand Ashura and locate sword');
  const equip=sourceEquip(data,unequip.state,i,3,bag);
  gear=sourceMenuClear(data,equip.state);
  check(equip.result===1&&gear.equals(party('blade-'+i)),'Equip sword '+i);
 }
 check(gear.equals(party('ready'))&&['dispatch-363','dispatch-384','save-closed'].every(label=>
  [0,64,128,192].every(k=>party(label).subarray(515+k,519+k).equals(gear.subarray(515+k,519+k)))),
  'Keep swords for both bosses and at save');
 const last=party('save-closed'),exit=positionOf('shore');
 check(supplied.equals(party('resumed'))&&supplied[20]===29&&positionOf('air').join()==='212,94'&&
  !field('air')[79]&&field('ship')[24]===180&&field('restart')[79]===7,'Board the retained Invincible');
 check(times.every(([,n])=>n>0&&n<=35836)&&times.slice(-2).map(([id])=>id).join()==='363,384','Duel order and duration');
 check(!q.storyShots.some(s=>s.label.startsWith('use-')&&s.frames>shot('duel-approach').frames&&s.frames<shot(end).frames),
  'No menu recovery during event 106 or before the keys');
 check(last[20]===30&&last[8]===3&&!last[15]&&!last[11]&&(last[36]&32)&&(last[41]&16)&&(last[38]&192)===192&&
  last.subarray(1,8).join()==='126,192,3,1,44,65,3'&&supplied.subarray(768).equals(last.subarray(768))&&
  count('exit-ready',176)===1&&!count('shore',176)&&[157,163].every(id=>count('save-closed',id)===1),'Return, storage and keys');
 const dialogs=q.storyShots.filter(s=>/^(portal|duel|duel-end|key-195|key-196)-text-/.test(s.label));
 check(dialogs.filter(s=>s.page===1).map(s=>s.text).join()==='59,159,93,94,95,96,98,97','Grotto dialogue order');
 const dialoguePixels=await dialogueWindows(data,q,local,dialogs);
 const members=[0,64,128,192],hp=members.map(k=>last.readUInt16LE(268+k)),status=members.map(k=>last[258+k]);
 check(hp.every(Boolean)&&members.every(k=>!(last[258+k]&128)&&
  (last[258+k]&64)===(party('duel')[258+k]&64)&&((last[258+k]&64)||
  4*last.readUInt16LE(268+k)>=3*last.readUInt16LE(270+k))),'Stone persists and valid targets recover');
 return {...result,campaign:{airborne,status,...auditRestores(data,q,party,field),dialoguePixels,exit,hp}};
}
