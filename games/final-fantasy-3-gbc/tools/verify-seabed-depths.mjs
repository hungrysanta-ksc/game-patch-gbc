// C6B9 / E39E and 3A/918A share one field state across the submerged
// gate and its children. Build joypad walks from the imported collision
// bytes. Only the destination cells below are chosen by the itinerary.
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {stateCpu,segment} from './state-source.mjs';
import {check} from './source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {originalTreasure} from './treasure-source.mjs';

const cells={
 122:[[122,21,13,124],[124,30,4],[124,25,9,122],
      [122,13,13,123],[123,7,4],[123,2,9,122],
      [122,16,8,130],[130,7,25],[130,1,25,122],[122,30,3,255]],
 133:[[133,4,26,134],[134,5,11],[134,30,13],[134,15,29],[134,11,12,133],[133,24,8,255]],
 224:[[224,4,2,225],[225,19,2,227],[227,17,15],[227,22,4],[227,20,4],
      [227,15,23,225],[225,30,10,224],[224,4,10,255]],
 west:[[224,4,2,225],[225,19,2,227],[227,13,15],[227,11,4],
       [227,15,23,225],[225,30,10,224],[224,4,10,255]]
};
// The same layout hosts disconnected areas in 125/126 and 128/131.
// Traverse the parent stack from the seabed gate. 131 revisits
// the pedestal after event 89 to test F5 and guard against duplication.
const rootDoors=[[122,16,8,130],[130,4,31,127]],rootExit=[[127,4,18,130],[130,1,25,122],[122,30,3,255]];
const hall=[...rootDoors,[127,18,8,129],[129,30,5,132]],hallExit=[[132,9,3,129],[129,27,9,127],...rootExit];
const catacombs=[[224,4,2,225],[225,19,2,227],[227,15,3,228]];
const catacombExit=[[228,14,13,227],[227,15,23,225],[225,30,10,224],[224,4,10,255]];
const passages={
 // One trip through both wings, the waterfall and the pedestal.
 time:[...cells[122].slice(0,8),rootDoors[1],
  [127,18,18,125],[125,8,26],[125,3,31,127],[127,4,8,128],[128,3,4],[128,5,4],[128,4,9,127],
  ...hall.slice(2),[132,27,28],[132,27,29],[132,27,30],[132,3,22,126],[126,23,26],[126,28,31,132],
  [132,15,22,131],[131,27,25,'lute'],[131,27,31,132],[132,15,22,131],[131,27,31,132],...hallExit],
 135:[[133,4,26,134],[134,19,27,135],[135,18,6],[135,18,8],[135,15,9],[135,28,2,134],[134,11,12,133],[133,24,8,255]],
 228:[...catacombs,...catacombExit],
 34:[...catacombs,[228,5,6,34],[34,17,9,'odin'],[34,17,11,228],...catacombExit],
 125:[...rootDoors,[127,18,18,125],[125,8,26],[125,3,31,127],[127,4,8,128],[128,3,4],[128,5,4],[128,4,9,127],...rootExit],
 126:[...hall,[132,3,22,126],[126,23,26],[126,28,31,132],...hallExit],
 132:[...hall,[132,27,28],[132,27,29],[132,27,30],...hallExit],
 131:[...hall,[132,15,22,131],[131,27,25,'lute'],[131,27,31,132],[132,15,22,131],[131,27,31,132],...hallExit]
};
const unpack=s=>Buffer.from(s,'hex');
const dirs=[['U',0,-1],['D',0,1],['R',1,0],['L',-1,0]];
function room(g,id){
 const k=256+id,p=g.properties[k],layout=g.layout[g.selection[k][0]],col=g.collision[p[0]>>5];
 return {spawn:[p[0]&31,p[1]&31],layout,col};
}
function walkTo({layout,col},start,x,y,npc){
 const mask=(u,v)=>col[2*layout[u+32*v]];
 const seen=new Set(),queue=[[...start,mask(...start)&3,'']];
 for(const [a,b,z,walk] of queue){
  const code=(a+b*32)*4+z;
  if(seen.has(code))continue;
  seen.add(code);
  for(const [key,dx,dy]of dirs){
   const u=a+dx,v=b+dy;
   if(u<0||u>=32||v<0||v>=32)continue;
   const m=mask(u,v),k=m&7;
   if(u===x&&v===y&&(npc||m&128)){
    if(npc)return {walk,key,action:npc,stop:[a,b]};
    const tile=layout[u+32*v];
    const action=tile===124?'chest':tile===113?'lock':'stair';
    return {walk,key,action,stop:[a,b]};
   }
   if(m&128||k===3||(z|k)===3)continue;
   queue.push([u,v,k>=4?z:k?z|k:0,walk+key]);
  }
 }
 throw Error('Unreachable depth cell '+[start,x,y]);
}
export function depthsPlan(data,target,west,keyFixture,passage=0){
 check(!passage||(!west&&!keyFixture&&passages[passage]?.[0][0]===target),'Seabed itinerary');
 check(!west||target===224,'West route is on 227');
 const {groups:g}=makeMapAssets(data,{verify:false}),parents=[];
 let current=target,at=room(g,current).spawn;
 const labels=new Set();
 const visits=passage?passages[passage]:keyFixture?[...cells[122].slice(0,3),cells[122].at(-1)]:cells[west?'west':target];
 const plan=visits.map(([map,x,y,next])=>{
  check(map===current,'Itinerary '+map);
  const npc=typeof next==='string'?next:null;
  if(npc)next=map;
  const area=room(g,map),{walk,key,action,stop}=walkTo(area,at,x,y,npc);
  let name=npc||(action==='chest'?'box-'+map+'-'+x+(passage&&map>=132?'-'+y:''):'room-'+map+'-'+next);
  if(labels.has(name))name+='-again';
  check(!labels.has(name),'Duplicate label '+name);labels.add(name);
  if(action==='chest'||npc)at=stop;
  else{
   const back=!area.col[2*area.layout[x+32*y]+1];
   if(back&&next!==255){
    const [id,pos]=parents.pop();check(id===next,'Parent of '+map);at=pos;
   }else if(next!==255){
    parents.push([map,[x,y]]);at=room(g,next).spawn;
   }else check(!parents.length&&back,'Outermost exit');
   current=next;
  }
  // Retrace two steps along the 130 chest corridor before heading back.
  // The shortest return route would reach the stairs before an encounter.
  // Pace in the walkable entrance corridor on short floors so a
  // normal BDB9 roll can occur there. No forced encounter or RNG write.
  const laps=map===125&&x===8?11:map===128&&x===3?4:map===129&&next===132?7:0;
  let path=!passage&&map===130&&action==='stair'?'LRLR'+walk:'DU'.repeat(laps)+walk;
  if(passage==='time')path=walk;
  if(passage===228&&map===228)path='UD'.repeat(16)+walk;
  if(passage&&map===224&&next===255)path+='UD'.repeat(15);
  return {map,x,y,walk:path,key,action:keyFixture&&next===124?'key':action,name,next:next??map,arrival:next===255?null:at};
 });
 check(current===255,'Return itinerary');
 return plan;
}

export function verifyDepths(data,plan,{locate,shot,sound,gate,campaign=false}){
 const {groups:g}=makeMapAssets(data,{verify:false});
 const state=label=>unpack(shot(label).state);
 const trace=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>r.op+'/'+r.arg);
 const gear=state('equipped');
 if(!campaign)check([144,102,123].every((id,j)=>gear[[514,576,705][j]]===id)&&
  state('inside').subarray(192,224).every(Boolean)&&
  [...gear.subarray(192,224)].filter(id=>!id).length===3,'Equipment from a full bag');
 let rev=campaign?shot('inside').revision:2,prior=campaign?'inside':'equipped';
 const parents=[];
 for(const {name,x,y,map,next,arrival,action}of plan){
  const effects=trace(prior,name);
  if(action==='odin'){
   const before=state('odin-before'),after=state(name);
   const count=(a,id)=>a.subarray(192,224).reduce((n,v,i)=>n+(v===id?a[224+i]:0),0);
   const initial=state('odin-text-0');
   const rise=shot('odin-takeoff'),fall=shot('odin-landing'),reward=shot('odin-end-text-0');
   check(rise.frames>shot('odin-text-0').frames&&rise.frames<fall.frames&&fall.frames<reward.frames&&
    [256,320,384,448].every(i=>before[i]===11),'Dragoon jump before Odin reward');
   const cues=trace('odin-before',name);
   check(cues.filter(c=>c.startsWith('2/')).join()==='2/42,2/7,2/5,2/23'&&
    cues.indexOf('4/126')>cues.indexOf('2/23'),'Event 87 music');
   check(unpack(shot('odin-before').part1)[16]===205&&!unpack(reward.part1)[16]&&
    count(initial,165)===count(before,165)+1&&
    before[185]&32&&!(before[38]&1)&&!(after[185]&32)&&after[38]&1&&
    count(after,165)===count(before,165)&&count(after,220)===count(before,220)+1&&
    shot('odin-text-0').text===62&&shot('odin-end-text-0').text===145,'Event 87 award');
  }else if(action==='lute'){
   const before=state('lute-before'),after=state(name);
   const index=before.subarray(192,224).indexOf(0);
   check(index>=0&&before[185]&128&&!(before[41]&2)&&
    !before.subarray(192,224).includes(162),'Pedestal before 89');
   const expected=Buffer.from(before);
   expected[192+index]=162;expected[224+index]=1;expected[185]&=127;expected[41]|=2;
   check(expected.equals(after)&&shot('lute-text-0').text===64&&shot('lute-text-1').text===147&&
    shot(name).frames-shot('lute-before').frames>=1392,'Event 89 acquisition and delay');
   const music=trace('lute-before',name).filter(r=>r.startsWith('2/'));
   check(music.join()==='2/4,2/23,2/15','Event 89 music '+music);
  }else if(action==='chest'){
   const original=originalTreasure(data,state(name+'-before'),4,map,x,y,g);
   check(original&&original.battle===null&&original.tile===125&&
    original.state.equals(state(name))&&original.text===shot(name+'-text-0').text&&
    trace(name+'-before',name).filter(t=>t==='7/'+original.sound).length===1,'EA3D chest '+name);
  }else{
   rev++;
   const p=g.properties[map+256],t=g.layout[g.selection[map+256][0]];
   const back=!g.collision[p[0]>>5][2*t[32*y+x]+1];
   if(back){
    check(next===(parents.pop()??255)&&effects.includes('7/20'),'E2BC '+name);
   }else{
    const c=stateCpu(data),m=c.m;
    c.banks=[58,59,62,63];m.set(t,0x7400);m.set(p,0x780);m.fill(255,0x6040,0x6080);m[0x78]=4;
    c.call(0x918a);
    m[0x45]=m[0x500+m[0x7400+32*y+x]];segment(c,0xe2af,0xe2b9);
    check(m[0x48]===next&&effects.includes('7/19'),'E2AF '+name);
    parents.push(map);
   }
   if(action==='key'){
    const expected=Buffer.from(state('key-before'));
    const slot=expected.subarray(192,224).indexOf(152);
    check(slot>=0&&expected[224+slot]===1,'Magic Key in sorted bag');
    expected[192+slot]=expected[224+slot]=0;expected[33]|=64;
    check(shot('key-text-0').text===103&&expected.equals(state('key-after'))&&!(state(name)[33]&64)&&effects.includes('7/18'),'EAB0 key');
   }
   if(name==='room-132-131-again'){
    const after=state(name);
    check(!(after[185]&128)&&after[41]&2&&after.subarray(192,224).includes(162)&&
     !unpack(shot(name).part1).some((v,i)=>!(i%16)&&v===207),'Pedestal on re-entry');
   }
   if(action==='lock'){
    const before=state(name+'-lock-text-0');
    if(shot('reject-text-0')?.frames>shot(prior).frames&&shot('thief').frames<shot(name).frames){
     const rejected=state('reject-text-0'),calls=trace('reject-text-0','thief');
     check(shot('reject-text-0').text===259&&!(rejected[33]&64),'E968 non-Thief');
     check(calls.length>0&&calls.length<=4,'Select presses');
     for(const request of calls){
      const c=stateCpu(data),m=c.m;
      m.set(rejected,0x6000);m[0x22]=1;m[0x42]=6;
      segment(c,0xe35b,0xf73d);
      check(request==='7/'+(m[0x7f49]&127),'F72C effect');
      rejected[14]=m[0x600e];
     }
     check(rejected.equals(state('thief')),'F72C only changes the displayed member');
    }
    check(before[256+before[14]]===8&&
     shot(name+'-lock-text-0').text===378&&(before[33]&64)&&!(state(name)[33]&64)&&
     effects.includes('7/18'),'E968 Thief '+name);
   }
  }
  locate(name,4,next,arrival??gate,rev);
  prior=name;
 }
 check(!parents.length,'Child maps returned');
}

export function auditSeabedSteps(data,q,{pages,supplied,target,field,approach,shot,profiles,g,spawn,stairs,end,passage,depths,campaign=false,first=0}){
 // C6B9 preserves gate bit 7 in world 4. C1D9 reads the surface gate
 // table and E2BC restores the individual cell from which we entered.
 // Match every edge, including the random cursors either side of battle.
 const cpu=stateCpu(data),m=cpu.m,sea=pages[4];
 cpu.banks=[46,61,62,63];m.set(supplied,0x6000);m[0x78]=4;m[0x42]=6;m[0x48]=target;
 const counters=[14,15,76],ram=[0xf5,0xf6,0xf7];
 counters.forEach((k,i)=>m[ram[i]]=field(campaign?'submerged-b':'dive')[k]);
 const fought=new Set();
 let map=target;
 let [x,y]=approach,door,indoors=false,rolls=0,encounters=0,battles=first,edges=0,seaSteps=0,seaBattles=0;
 function verifyEncounter(formation,terrain,vehicle,i){
  const e=q.entries[battles],sample=shot('mini-encounter-'+battles++);
  const original=encounterEntryOriginal(data,e.formation,e.seed,unpack(e.party),vehicle);
  const profile=profiles.find(p=>p.profile===e.profile);
  check(!e.boss&&e.formation===formation&&e.terrain===terrain&&
   e.type===original.type&&e.counts===Buffer.from(original.counts).toString('hex')&&
   profile?.key.join()===[e.formation,...original.counts,Number(original.type===0x88)].join()&&
   e.monsters===Buffer.from([...original.types,...original.ids]).toString('hex'),'A02A '+i);
  const active=unpack(sample.flight.records),state=unpack(e.party);
  check(sample.state===e.party&&active.length===(campaign?768:256)&&[0,64,128,192].every(k=>
   active.subarray(k+3,k+7).equals(state.subarray(k+268,k+272))),'AA00 HP '+i);
 }
 const returns=q.shots.filter(s=>s.label==='return');
 let odin=false;
 for(const [i,step] of q.commands.entries()){
  if(campaign&&unpack(step.before)[23]!==4)continue;
  const a=unpack(step.before),b=unpack(step.after),d=b[4],world=!indoors;
  const key=map+256,layout=g.layout[g.selection[key][0]],collision=g.collision[g.properties[key][0]>>5];
  const dx=(d===1)-(d===2),dy=(d===4)-(d===8);
  check(a[23]===4&&a[24]===(world?255:map)&&a[79]===6&&step.speed===1&&
   a[25]===(world?sea.travel[6][5]:data[0x73e10+key])&&[1,2,4,8].includes(d),'Movement '+i);
  check(counters.every((k,j)=>a[k]===m[ram[j]]),'RNG before '+i);
  m[0x48]=map;m[0x27]=x-7;m[0x28]=y-7;m[0x6c]=m[0xab]=0;m[0x6a]=a[77];m[0xf8]=a[25];
  x+=dx;y+=dy;
  const col=world?sea.collision:collision,tile=world?sea.cells[256*y+x]:layout[32*y+x];
  const mask=col[2*tile],code=col[2*tile+1];
  if(!world)check(b[11]===x&&b[12]===y,'Room target '+i);
  if(mask&128){
   if(world){
    check(!(mask&sea.travel[6][0])&&b[10]===128&&b[9]===code&&sea.gates[code]===target,'C1D9 gate '+i);
    door=[x,y];[x,y]=spawn;
   }else if(stairs&&edges<stairs.length){
    const op=stairs[edges-1];
    check(op.map===map&&op.x===x&&op.y===y&&b[10]===(code?128:64),'E2AF/E2BC '+i);
    if(map===34){
     // Event 87 calls F7 before returning to the E2BC exit. It must
     // not advance the ordinary encounter cursors for room 228.
     const e=q.entries[battles],party=unpack(e.party);
     check(!odin&&returns[battles]?.result===64&&e.frames>shot('odin-text-0').frames&&
      e.frames<shot('odin-end-text-0').frames&&!(party[185]&32)&&!(party[38]&1)&&
      party.subarray(192,224).includes(165)&&unpack(e.monsters)[8]===202,'Odin entry and victory');
     verifyEncounter(381,data[0x73c10+key],a[79],i);
     odin=true;
    }
    map=op.next;[x,y]=op.arrival;
   }else{
    check(door&&b[10]===64&&code===0,'E2BC exit '+i);
    [x,y]=door;
   }
   indoors=world||Boolean(stairs&&edges<stairs.length);edges++;
  }else{
   if(world){
    seaSteps++;
    check(!(mask&sea.travel[6][0]),'Nautilus collision '+i);
    m[0x44]=mask;
   }else{
    cpu.a=m[0x44]=mask;m[0xa5]=a[6];cpu.call(0xe3b4);
    check(!(cpu.p&1)&&m[0xa5]===b[6],'E3B4 '+i);
   }
   if(mask&64){cpu.call(world?0xbc68:0xbdb9);if(!world)rolls++;}
   // BDB9 queues $AB indoors. BC68 advances the formation cursor on
   // success and lets its world caller dispatch that battle directly.
   const trigger=world?(a[76]===m[0xf7]?0:32):m[0xab];
   check(trigger===b[10]&&m[0x6a]===b[77],'BC68/BDB9 '+i);
   if(b[10]===32){
    verifyEncounter(256+m[0x6a],world?code:data[0x73c10+key],a[79],i);
    if(!world){fought.add(map);encounters++;}else seaBattles++;
   }
  }
  check(counters.every((k,j)=>b[k]===m[ram[j]]),'RNG after '+i);
 }
 check(odin===(passage===34),'Exactly one F7 battle in the Odin itinerary');
 check(!indoors&&edges===(stairs?1+stairs.length:4)&&[x,y].join()===end.join()&&encounters&&battles===q.entries.length&&
  returns.length===battles&&returns.every(s=>[2,64].includes(s.result)),'Return to ship');
 if(depths&&!campaign)for(const {map}of depths)if(data[0x73e10+256+map])check(fought.has(map),'Natural encounter on '+map);
 return {rolls,edges,encounters,seaSteps,seaBattles,floors:[...fought]};
}
