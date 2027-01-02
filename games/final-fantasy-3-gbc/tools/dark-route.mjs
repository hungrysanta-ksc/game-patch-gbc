import {dialogueWindows} from './kraken-audit.mjs';
import {auditStorage} from './field-menu-audit.mjs';
import {originalTreasure} from './treasure-source.mjs';
import {sourceJobChange,sourceUnequip,sourceMenuClear,sourceEquip,sourceMedicine} from './field-jobs-source.mjs';
import {worldDoors} from './story-field-source.mjs';
import {scriptState} from './story-field-audit.mjs';
import {decodeEvent} from './registry-core.mjs';
import {check} from './source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {stateCpu} from './state-source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {worldRegion,vehiclePose} from './world-source.mjs';
import {auditLandings} from './division-route.mjs';

function context(data,supplied){
 const {groups:g}=makeMapAssets(data,{verify:false}),w=worldRegion(data,supplied);
 // B66F tests the third tile. A gate on the way would interrupt the jump.
 const dirs=[['U',0,-1],['D',0,1],['R',1,0],['L',-1,0]];
 const mask=(x,y)=>w.collision[w.cells[(x&255)+(y&255)*256]*2];
 function fly(from,[tx,ty]){
  const queue=[[...from,'']],seen=new Set();
  for(const [x,y,path]of queue){
   if(x===tx&&y===ty)return path;
   const key=x+256*y;
   if(seen.has(key))continue;
   seen.add(key);
   for(const [d,dx,dy]of dirs){
    const u=(x+dx)&255,v=(y+dy)&255;
    if(!(mask(u,v)&16))queue.push([u,v,path+d]);
    else if(!(mask(u,v)&160)&&(mask(u+dx,v+dy)&144)!==144&&!(mask(x+3*dx,y+3*dy)&(128|48)))
     queue.push([(x+3*dx)&255,(y+3*dy)&255,path+d.toLowerCase()]);
   }
  }
  throw Error('Unreachable ridge '+[tx,ty]);
 }
 const pathfinder=stateCpu(data);
 function room(id){
  const index=id+256,p=g.properties[index];
  return id===255?{layout:w.cells,col:w.collision,span:256}: {layout:g.layout[g.selection[index][0]],col:g.collision[p[0]>>5],span:32,spawn:[p[0]&31,p[1]&31]};
 }
 function walkTo(id,from,x,y,gate=false){
  const {layout,col,span,spawn}=room(id),world=id===255;
  const queue=[[...(from??spawn),0,'']],seen=new Set();
  for(const [a,b,z,path]of queue){
   if(a===x&&b===y)return path;
   const key=4*(a+span*b)+z;
   if(seen.has(key))continue;
   seen.add(key);
   for(const[d,dx,dy]of dirs){
    const u=a+dx,v=b+dy;
    if(u<0||v<0||u>=span||v>=span)continue;
    const tile=layout[u+span*v],mask=col[2*tile];
    if(gate&&u===x&&v===y)return path+d;
    if(mask&128)continue;
    if(world){
     if(!(mask&w.travel[0][0]))queue.push([u,v,0,path+d]);
    }else{
     pathfinder.m[0xa5]=z;pathfinder.a=pathfinder.m[0x44]=mask;
     pathfinder.call(0xe3b4);
     if(!(pathfinder.p&1))queue.push([u,v,pathfinder.m[0xa5],path+d]);
    }
   }
  }
  throw Error('Unreachable landing '+[id,x,y]);
 }
 return {room,walkTo,g,w,dirs,fly,mask};
}

export function darkRoute(data,supplied,{journey=false,entranceOnly=false,airOnly=false,shoreFile=false}={}){
 const {walkTo,fly}=context(data,supplied),position=[251,65];
 const legs=[];
 function leg(name,map,at,x,y,gate=false){
  legs.push({name,map,path:walkTo(map,at,x,y,gate),x,y});
 }
 function cruise(name,start,finish){
  const p=fly(start,finish),[x,y]=finish;
  check(p!==p.toUpperCase(),'Expect blocked ridges');
  legs.push({name,map:255,path:p,x,y});
 }
 leg('summon',180,null,12,15);
 leg('vault',180,[12,15],13,15);
 leg('depart',180,[13,15],22,11);
 cruise('pass',position,[35,107]);
 leg('village',255,[35,107],35,108,true);
 leg('pool',49,null,15,23,true);
 leg('revive',52,null,3,6);
 leg('revived',52,[3,6],3,11,true);
 if(journey){
  leg('smith',49,[15,23],13,19,true);
  leg('blades',53,null,3,24);
  leg('leave-smith',53,[3,24],3,28,true);
  leg('armorer',49,[13,19],16,19,true);
  leg('mail',54,null,3,6);
  leg('leave-armorer',54,[3,6],3,10,true);
  leg('falls',49,[16,19],23,10,true);
 }else leg('falls',49,[15,23],23,10,true);
 leg('shinobi',51,null,27,6);
 leg('kiku',51,[27,6],21,12,true);
 leg('outside',49,[23,10],13,31,true);
 leg('ship',255,[35,108],35,107);
 leg('restart',180,null,22,11);
 cruise('ridge',[35,107],[211,95]);
 leg('cave',255,[211,95],212,94,true);
 leg('coffer',137,null,15,14);
 leg('kotetsu',137,[15,14],27,25);
 let start=[27,25];
 for(const [map,x,y]of [[137,27,28],[139,9,31],[138,0,16],[140,3,18],[142,26,7],[143,13,30],[144,0,31],[145,31,23],[146,27,3]]){
  leg('leave-'+map,map,start,x,y,true);
  start=null;
 }
 leg('fang',147,null,3,20);
 // The bounded natural route keeps the same party, map inputs and combat.

 if(entranceOnly)legs.length=1+legs.findIndex(l=>l.name==='kotetsu');
 // Stop on the first exposed flight corridor. Trigger 94 at 191,98 still
 // enables live aerial encounters. No artificial battle or alternate seed.

 if(airOnly){
  legs.length=1+legs.findIndex(l=>l.name==='ridge');
  const section=legs.at(-1),path=fly([35,107],[208,107]);
  check(section.path.startsWith(path),'Common flight path');
  Object.assign(section,{name:'patrol',x:208,y:107,path});
 }
 if(shoreFile){
  legs.splice(0,legs.findIndex(l=>l.name==='cave'));
  legs.length=2;
 }
 return legs;
}

export async function auditDark(data,q,sound,legs,profiles,local,{journey=false,eventsOnly=false,shoreFile=false}={}){
 const unpack=s=>Buffer.from(s,'hex'),shot=name=>q.storyShots.find(s=>s.label===name);
 const supplied=unpack(shot('air').state),{g,w,room,mask,dirs}=context(data,supplied),home=q.home;
 const field=name=>unpack(shot(name).field),party=name=>unpack(shot(name).state);

 const positionOf=name=>{
  const s=shot(name),f=field(name);
  return s.world?s.origin.map((o,i)=>(o+f[i]+7)&255):[(f[0]+7)&63,(f[1]+7)&63];
 };
 const count=(name,id)=>{
  const s=party(name);
  return s.subarray(192,224).reduce((v,n,i)=>v+(n===id?s[224+i]:0),0);
 };
 if(!shoreFile){
  const before=party('storage'),expected=Buffer.from(before);
  const slot=before.subarray(192,224).indexOf(167);
  check(count('air',153)===1&&!count('summon',153)&&slot>=0&&before[224+slot]>0,'Cabin storage inventory');
  // B4AE moves a complete stack to $6300+item. Verify all other bytes,
  // then require B504 to restore the exact inventory and storage array.
  expected[768+167]+=before[224+slot];
  expected[192+slot]=expected[224+slot]=0;
  check(party('deposit').equals(expected)&&party('withdraw-list').equals(expected)&&
   party('withdraw').equals(before)&&(journey||party('vault').equals(before)),'B4AE/B504 storage round trip');
 }
 auditInvincibleFlight(q,sound,legs,w,shot,field,party,positionOf);
 const cpu=stateCpu(data),m=cpu.m;
 const doors=worldDoors(data,true);
 let battles=0,rolls=0,steps=0,edges=0,jumps=0;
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

 let pendingToggle=false;
 for(const [index,{name,map,path,x:targetX,y:targetY}]of legs.entries()){
  const from=legs[index-1]?.name??(shoreFile?'air':'cabin'),world=map===255;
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
    const vehicle=a[79],flying=world&&vehicle===7,where=name+' '+steps;
    check(a[23]===3&&a[24]===map&&b[4]===({U:8,D:4,L:2,R:1})[d]&&
     step.speed===(flying&&!jump?2:1)&&a[25]===(eventsOnly&&battles>0?0:world?w.travel[vehicle][5]:data[0x73e10+256+map]),'Movement '+where);
    auditLift(data,step,b,jump,h,where);
    m[0x42]=vehicle;m[0x48]=map;m[0x27]=x-7;m[0x28]=y-7;
    m[0x6c]=m[0xab]=0;m[0xf8]=a[25];
    if(h===0){m[0xf5]=a[14];m[0xf6]=a[15];m[0xf7]=previousSlot;m[0x6a]=a[77];}
    x=(x+dx)&255;y=(y+dy)&255;
    const n=layout[y*span+x],flags=col[2*n],code=col[2*n+1];
    if(!world)check(b[11]===x&&b[12]===y,'Room target '+where);
    if((flags&128)&&!flying){
     const to=field(name)[24];
     check(j===path.length-1,'Unexpected door '+where);
     if(world)check(b[10]===128&&b[9]===code&&w.gates[code]===to,'C1D9 '+where);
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
    pendingToggle=world&&code===148&&!!(flags&128);
    if(pendingToggle)m[0x602f]^=1;
    if(!active&&(flags&64)&&(!flying||(m[0x602f]&1))){
     // BC68 loads the vehicle rate from bank 46, not $F8. In the
     // zero-rate diagnostic execute its C711 draw and compare with
     // the injected rate. No slot is drawn on this path.
     if(world&&eventsOnly&&battles){
      cpu.call(0xc711);
      check(a[25]===0&&cpu.a>=a[25],'Isolated C711 draw '+where);
     }else cpu.call(world?0xbc68:0xbdb9);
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
  if(name==='pass'||name==='ridge')check(positionOf(name).join()===[x,y].join(),'Landing '+name);
  const id={kotetsu:11,shinobi:164,fang:165}[name];
  if(id){
   const ops=decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
   const f7=ops.findIndex(c=>c.op===247),site={fieldWorld:3};
   let before=party(name+'-arrival');
   if(f7>=0){
    const e=q.entries[battles],victory=encounter(256+ops[f7].operand,undefined,0,name);
    check(scriptState(data,site,before,ops.slice(0,f7)).equals(unpack(e.party)),'F7 reservation '+name);
    before=unpack(victory.party);
   }
   check(scriptState(data,site,before,ops.slice(f7+1)).equals(party(f7<0?name:name+'-award')),'D219 '+name);
  }
 }
 check(steps===q.commands.length&&battles===q.entries.length&&returns.length===battles&&(eventsOnly?fought.size===0:fought.size>0),'Every step and fight');
 for(const [name,npc,offset]of [['kotetsu',52,16],['fang',150,0]]){
  if(!legs.some(l=>l.name===name))continue;
  const before=shot(name+'-arrival'),after=shot(name);
  check(unpack(before.part1)[offset]===npc&&!unpack(after.part1)[offset]&&
   unpack(before.screen.oam).subarray(16,32).some(Boolean)&&
   !unpack(after.screen.oam).subarray(16,32).some(Boolean),'Removed actor OAM '+name);
 }
 const captures=q.storyShots.filter(s=>s.flight?.submitted&&(!journey||s.label!=='saved'));
 const ordered=shoreFile?['air']:['air','cabin'];
 for(const {name}of legs){
  if(name==='pass'||name==='ridge')ordered.push(name+'-flight',name+'-cabin');
  ordered.push(name);
 }
 if(journey){
  ordered.unshift('resumed');
  ordered.push('shore','save-before','save-closed');
 }
 check(captures.map(s=>s.label).join()===ordered.join(),'Complete landing capture sequence');
 const pixels=await auditLandings(data,w,{home,storyShots:captures});
 check(pixels===captures.length*160*144,'All landing LCD captures');
 const times=returns.map((r,i)=>[r.formation,r.frames-q.entries[i].frames]);
 const campaign=journey?await auditParty(data,q,g,shot,party,field,sound,positionOf,times,local):null;
 return {labels:ordered,edges,rolls,jumps,steps,fought:[...fought],pixels,times,campaign};
}

// B4AE/B504 use the live slot and store a whole stack at $6300+ID.
function moveStock(data,party,id,take=false){
 const c=stateCpu(data),m=c.m;
 c.banks=[60,61,62,63];m.set(party,0x6000);
 const slot=take?0:party.subarray(192,224).indexOf(id);
 check(slot>=0,'Missing deposit '+id);
 m[0x7af0]=m[0x7a02]=0;m[0x7a03]=slot;m[0x7c00+slot]=id;
 c.pc=take?0xb504:0xb4ae;
 for(let i=0;![0xb4c3,0xb513,0xb4de,0xb4ff,0xb528,0xb549,0xb56b].includes(c.pc);i++){
  check(i<700,'Storage instruction budget');c.step();
 }
 return Buffer.from(m.subarray(0x6000,0x6400));
}

async function auditParty(data,q,g,shot,party,field,sound,xy,times,local){
 check(shot('resumed').state===shot('air').state&&xy('air').join()==='251,65'&&
  field('air')[79]===7&&party('air')[20]===28,'Loaded Invincible');
 const stored=moveStock(data,party('storage'),167);
 check(stored.equals(party('deposit'))&&moveStock(data,stored,167,true).equals(party('withdraw')),'FC storage return');
 let stock=party('withdraw');
 for(const id of [115,110,106,102,98,94,88,72,69,49]){
  stock=moveStock(data,stock,id);
  check(stock.equals(party('store-'+id)),'B4AE '+id);
 }
 check(stock.equals(party('vault')),'Cabin inventory');
 const storagePixels=await auditStorage(data,q);
 // B281 applies the rounding separately to every four-piece purchase.
 for(const [name,id,count]of [['blades',47,8],['mail',131,4]]){
  const v=party(name+'-desk'),k=v.subarray(192,224).indexOf(0);
  check(k>=0&&!v.subarray(192,224).includes(id),'Shop bag '+id);
  const base=4*data.readUInt16LE(0x21e10+2*id),price=base-(base*26>>8);
  v.writeUIntLE(v.readUIntLE(28,3)-price*(count/4),28,3);
  v[192+k]=id;v[224+k]=count;
  check(v.equals(party(name+'-bought')),'B281 shop '+id);
 }
 let gear=party('mail-bought');
 for(let who=0;who<4;who++){
  const job=sourceJobChange(data,sourceUnequip(data,gear,who).state,who,14);
  check(job.costs[14]===48&&job.check===112,'Dark Knight permission '+who);
  gear=sourceMenuClear(data,job.state);
  for(const [part,id]of [[3,47],[5,47],[1,131]]){
   const k=gear.subarray(192,224).indexOf(id);
   check(k>=0,'Dark gear stock '+who);
   const equip=sourceEquip(data,gear,who,part,k);
   check(equip.result===1,'9C3C '+who+' '+part);
   gear=equip.state;
  }
 }
 check(gear.equals(party('mail'))&&!gear[27],'Dark Knight gear');
 const count=id=>party('fang').subarray(192,224).filter(x=>x===id).length;
 check([51,52,158,159,160,161].every(id=>count(id)===1)&&!count(165)&&
  (party('fang')[36]&32)&&(party('fang')[40]&32),'Both swords, four Fangs and switches');
 const {elixirs,revives}=auditRestores(data,q);
 const before=shot('coffer-text-0').frames;
 const prior=[...q.storyShots,...q.shots.filter(s=>s.label==='return')].filter(s=>s.frames<before&&
  (s.label==='cave'||s.label.startsWith('used-')||s.label==='return')).sort((a,b)=>b.frames-a.frames)[0];
 const chest=originalTreasure(data,Buffer.from(prior.party??prior.state,'hex'),3,137,15,13,g);
 check(chest?.tile===125&&chest.state.equals(party('coffer'))&&chest.text===shot('coffer-text-0').text&&
  sound.requests.slice(shot('cave').serial,shot('coffer').serial).some(r=>r.op===7&&r.arg===chest.sound),'EA3D entrance chest');
 const end=party('save-closed');
 check(times.every(([,frames])=>frames>0&&frames<35836)&&times.at(-1)[0]===388,'Cave battle durations');
 check(end[20]===29&&end[8]===3&&!end[15]&&(end[36]&32)&&end.subarray(5,8).join()==='211,95,3'&&
  !end.subarray(192,224).includes(176)&&stock.subarray(768).equals(end.subarray(768)),'Escape, storage and flight coordinates');
 const pages=q.storyShots.filter(s=>/^(shinobi|kotetsu|fang)(-end)?-text-/.test(s.label));
 const rows=(key,...ns)=>ns.map(n=>key+String(n).padStart(2,'0'));
 const sword='E0244_00_150_a_';
 const dialoguePixels=await dialogueWindows(data,q,local,pages,[
  [959,rows(sword,1)],[127,rows(sword,2,3)],[832,rows('E0285_00_280_a_',1,2,3,4,5)],
  [964,rows('E0084_00_291_a_',1,2,3)],[126,rows('E0084_01_291_a_',1,2)]
 ]);
 check([959,127,832,964,126].every(id=>pages.some(p=>p.text===id)),'Sword and Fang dialogue');
 return {storagePixels,dialoguePixels,elixirs,revives,chest:chest.item,exit:xy('shore'),hp:[0,1,2,3].map(i=>end.readUInt16LE(268+64*i))};
}

export function auditLift(data,step,b,jump,h,where){
 const unpack=s=>Buffer.from(s,"hex");
 // C21E clears the lift on an encounter at the third tile, before
 // the debugger can read the pose. The OAM and BC68 checks still apply.
 const interrupted=jump&&h===2&&b[10]===32&&step.jump===0;
 const descending=h===2&&step.jump===0x91&&b[10]===0;
 check(jump?(interrupted||descending||step.jump===0x90)&&unpack(step.oam).length===160:
  step.jump===undefined&&step.oam===undefined,'Jump step '+where);
 if(jump){
  // The field clock, submitted OAM and physical OAM are sampled
  // separately. Match one complete page at a single phase, including
  // 8876's intermittent shadow and every unused slot. Only C21E's
  // encounter landing can already have returned to level flight.
  const oam=unpack(step.oam),shadow=vehiclePose(data,12,1,0);
  const matches=(clock,air)=>{
   const page=vehiclePose(data,air?13:7,b[4],(clock>>2)&1)
    .flatMap(([x,y,t,k])=>[(air?65:80)+y,80+x,t,k]);
   if(clock&1)page.push(...shadow.flatMap(([x,y,t,k])=>[80+y,(air?79:80)+x,t,k]));
   return oam.equals(Buffer.concat([Buffer.from(page)],160));
  };
  check([b[73],b[73]-1,b[73]-2].some(t=>matches(t,true)||(interrupted&&matches(t,false))),
   'Lift hull, rotor and shadow '+where);
 }
}

export function auditRestores(data,q,remedies=[]){
 let elixirs=0,revives=0;
 // Several potions can target the same actor after one encounter.
 for(const [index,s] of q.storyShots.entries()){
  if(!s.label.startsWith('use-'))continue;
  const next=q.storyShots[index+1];
  const [,entry,who,item]=s.label.split('-'),after=s.label.replace('use-','used-');
  const a=Buffer.from(s.state,'hex'),k=a.subarray(192,224).indexOf(+item);
  const boundary=entry==='0'?q.storyShots.find(s=>s.label==='soft'):q.entries[entry-1];
  check(([168,169,...remedies].includes(+item)||+item===170&&q.storyShots.some(t=>t.label==='tower'))&&k>=0&&(entry==='0'?boundary?.state===s.state&&s.frames<q.entries[0]?.frames:boundary?.frames<s.frames),'Recovery stock');
  const use=sourceMedicine(data,a,+who,k,...Buffer.from(s.field,'hex').subarray(14,16));
  check(use.result===1&&next?.label===after&&use.state.toString('hex')===next.state&&Buffer.from(use.rng).equals(Buffer.from(next.field,'hex').subarray(14,16)),'A033 '+s.label);
  if(+item===168)elixirs++;else if(+item===169)revives++;
 }
 return {elixirs,revives};
}

export function auditInvincibleFlight(q,sound,legs,w,shot,field,party,positionOf){
 const unpack=s=>Buffer.from(s,'hex');
 // C21E reuses A8 both at the end of a lift and on return from
 // battle. An encounter on the landing tile interrupts the descent.
 // Separate those two calls and validate the observed request order.
 const [,,,flightSong,engine]=w.travel[7];
 let command=0;
 for(const {name,path}of legs){
  const length=[...path].reduce((n,k)=>n+(k===k.toUpperCase()?1:3),0);
  if(['pass','ridge','patrol'].includes(name)){
   const start=name==='pass'?'depart':'restart',end=name==='patrol'?name:name+'-flight';
   check(field(end)[79]===7,'Airborne '+end);
   if(name==='patrol')check(positionOf(name).join()==='208,107'&&(party(name)[47]&1),'Live air patrol');
   else check(field(name+'-cabin')[24]===180&&field(name)[79]===0,'Disembark '+name);
   const requests=sound.requests.slice(shot(start).serial,shot(end).serial);
   const expected=[],actual=[];
   let step=command,battle=false;
   for(const key of path){
    const jump=key===key.toLowerCase();
    if(jump)expected.push('lift');
    step+=jump?3:1;
    if(unpack(q.commands[step-1].after)[10]===32)expected.push('battle','resume');
    else if(jump)expected.push('land');
   }
   for(const [i,{op,arg}]of requests.entries()){
    if(op===2&&arg===32){
     check(!battle&&requests[i+1]?.op===7&&requests[i+1].arg===0,'Invincible cannon '+i);
     battle=true;actual.push('battle');
    }else if(op===2&&arg===flightSong){
     check(battle&&requests[i-1]?.op===2&&requests[i-1].arg===7,'Air victory '+i);
    }else if(op===7&&arg===(engine&127)&&requests[i-1]?.op===2&&requests[i-1].arg===flightSong){
     battle=false;actual.push('resume');
    }else if(!battle&&op===7&&(arg===44||arg===40))actual.push(arg===44?'lift':'land');
   }
   check(!battle&&expected.join()===actual.join(),'Air audio '+name+' '+actual.join());
  }
  command+=length;
 }
}
