import {sourceTurn,turnSeed} from './battle-turn-source.mjs';
import {R} from './battle-result-source.mjs';
import {sourceCommand} from './battle-command-source.mjs';
import {motionRngTable} from './battle-motion-sprites.mjs';
import {victoryReference} from './battle-victory-source.mjs';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {input,check} from './source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {deathPictures,deathOwnership,deathSourceVisible,sourceCoordinate} from './battle-death-resources.mjs';

// Bind the observers to the linked banked call, never to a ROM offset
// inherited from a previous link. The CALL includes the bank trampoline.
export function selectionProbe(rom,s){
 const fn=s._ff3_turn_order,bank=s._ff3_live_turn_update>>>16,call=s.___sdcc_bcall_ehl;
 const page=rom.subarray(bank*16384,(bank+1)*16384);
 const bytes=Buffer.from([0x1e,fn>>>16,0x21,fn,fn>>8,0xcd,call,call>>8]);
 const p=page.indexOf(bytes),draw=s._ff3_party_refresh_present;
 const service=s._ff3_native_service,wait=s._ff3_effect_wait;
 check(wait>0&&wait<0x4000&&service>0&&service<0x4000&&p>=0&&page.lastIndexOf(bytes)===p&&draw>65535&&call<16384,'Selection probe sites');
 return 'local selectionSites={bank='+bank+',order='+(0x4000+p+5)+',drawBank='+(draw>>>16)+',draw='+(draw&65535)+',service='+service+',wait='+wait+'}\n';
}
const buf=h=>Buffer.from(h,'hex');
// Compare the ROM's BCB1 plane AFTER each PPU column write with every
// resident GBC tile/attribute. Compare actual bitplanes, not tile IDs:
// the same ink may have different COW addresses on alternating pages.
function plane(a,frame,mask=255,dead=0){
 let h=0;
 const add=v=>{h=(h*33+v)>>>0;};
 for(let y=0;y<11;y++)for(let x=0;x<20;x++){
  const k=y*56+x,id=a.base.maps[k];
  add(a.base.maps[616+k]);
  for(let row=0;row<8;row++){
   let keep=0;
   for(let j=0;j<8;j++){
    const px=x*8+j,py=y*8+row,i=py*160+px;
    if(!a.owner[i]||(a.owner[i]&dead))continue;
    if(!(a.owner[i]&mask)){keep|=128>>j;continue;}
    const [sx]=sourceCoordinate(a.p,px,py);
    if(deathSourceVisible(frame,sx,a.sourceY[i]))keep|=128>>j;
   }
   const src=id*16+row*2;
   add(a.base.patterns[src]&keep);add(a.base.patterns[src+1]&keep);
  }
 }
 return h;
}

// Start at the actual display boundary, not at encounter RNG. Reuse
// the selected party, spell, target masks, eight damage values and
// status commit. Count FB80 waits, not host CPU operations or seconds.
function replay(data,q,seed,dead){
 const index=q.entries.findIndex(e=>e.formation===401),{formation,counts,terrain,type}=q.entries[index];
 const shot=name=>q.storyShots.find(t=>t.label===name);
 const partyState=buf(shot('sewer-all').state),set=shot('sewer-all').flight;
 const cast=buf(shot('all-cast-'+index).flight.animation);
 const after=buf(q.victories.find(v=>v.label==='campaign-'+index).records);
 const actor=seed[5],rows=[0,1,2,3].map(i=>partyState[527+i*64]&1);
 check(!type&&seed.length===19&&seed[0]===1&&seed[1]===20&&seed[2]===(partyState[16]&7)&&
  cast[3]===50&&actor<4&&cast[10]===(128>>actor)&&cast[11]===255&&cast[12]===255&&
  seed[6]===(cast[3]|128)&&dead.length===8,'401 Blizzard script input');
 const options={formation,counts:[...buf(counts)],terrain,partyState,rows,back:false};
 const a=deathOwnership(data,options),{m}=initializedBattle(data,options),c=m.c,w=c.m;
 check(!a.base.objects.length,'401 enemy plane must be BG only');
 m.call(0xb469);m.call(0xb304);m.call(0xb2eb);
 // As in originalActionFlow, FA0E retains the original $17 trampoline.
 c.banks=[0x34,0x35,0x3e,0x3f];
 w.set(buf(set.party),0x7575);w.set(buf(set.enemies),0x7675);
 w[0x7cf3]=1;w[0x7ce8]=255;w[0x78d3]=seed[3];w.fill(255,0x78d6,0x78ee);
 w.fill(0,0xe0,0x100);w[0x78d5]=seed[0];w.set(seed.subarray(5),0x78d6);w[0x72]=seed[4];
 w[0x7ec2]=cast[0];w[0x7ec3]=cast[1];w[0x7e9a]=cast[2];
 w[0x95]=actor;w[0xcc]=cast[15];w[0x7e98]=cast[10];w[0x7e89]=w[0x7e99]=cast[11];w[0x7e9b]=cast[12];
 w[0x7e88]=cast[3];w[0x7e9d]=cast[4];w[0xca]=cast[96];w[0x7ee1]=cast[7];w.set(cast.subarray(48,80),0x7e4f);
 const values=[];
 for(let i=0;i<8;i++){
  const at=256+i*64,value=cast.readUInt16LE(48+2*i);
  check(dead[i]===after[at+1]&&(dead[i]&128)&&!after.readUInt16LE(at+3)&&
   value>=w[0x7575+at+3]&&value<0x8000,'401 lethal hit '+i);
  values.push(value);
 }
 // The script observer times bank switches. For pixel truth replay
 // BB0A with the resident graphics-13 CHR and physical OAM latch:
 // the generic FB80 observer alone does not model CHR restoration.
 const ref=deathPictures(data,options,255),ops=[],pages=[],step=c.step;
 const castWaits={charge:0,flight:0,hold:0,advance:rows[actor]?16:8};
 c.step=function(){
  if(this.banks[1]===0x33){
   if(this.pc===0xb0e6)castWaits.charge++;
   if(this.pc===0xb308)castWaits.flight++;
   if(this.pc===0xb31b)castWaits.hold++;
  }
  // No early button skip. Player-held acceleration is separate on GBC.
  if(this.pc===0xfbaa){w[0x12]=0;this.pc=((this.pop()|(this.pop()<<8))+1)&65535;return;}
  if(this.banks[0]===0x34&&this.pc===0x9037){
   const op=w[0x4b];ops.push({op,frame:m.waits.length});
   if(op===13){w.set(dead,0x7ec4);w.set(after.subarray(256,768),0x7675);}
  }
  if(this.banks[1]===0x2f&&this.pc===0xbcb1){
   const x=Buffer.from(Array.from({length:13},(_,i)=>w[0x7342+i*2]&31)).toString('hex');
   const f=ref.frames[pages.length];check(f.x.toString('hex')===x,'BCB1 cursors');
   pages.push({x,hash:plane(a,f),frame:m.waits.length});
  }
  step.call(this);
 };
 m.begin();m.call(0x8ff7);m.finish();
 check(pages.length===37&&!w[0x7dd2]&&pages.every((p,i)=>p.frame===pages[0].frame+i*2),'BB0A publication schedule');
 return {actor,values,ops,pages,castWaits,frames:m.waits.length-1};
}

// LCD-end attribution, matching pace-step. Intervals are exclusive.
// overlap is part of audio time, never a fifth addend. Audio includes
// empty polls. A descriptor includes both the wait and the DMA itself.
export function effectCosts(rows,serial,frames,names){
 if(!rows.length)return undefined; // Before the observer was installed.
 // Older runs lack the numeral counter. Once enabled it must cover
 // the same caster as the other two windows, even on a mixed turn.
 names??=rows.some(r=>r[0]==='numbers')?['magic','numbers','wipe']:['magic','wipe'];
 return Object.fromEntries(names.map(name=>{
  const sample=rows.filter(r=>r[0]===name&&Number(r[1])===serial);
  check(sample.length===1&&sample[0].length===12,'Unique cost record for '+name);
  const values=sample[0].slice(2).map(Number);
  const [hz,foreground,audio,transfer,display,overlap,services,packets,descriptors,lcd]=values;
  const total=foreground+audio+transfer+display;
  check(values.every(v=>Number.isSafeInteger(v)&&v>=0)&&hz===8388608&&
   lcd===(name==='wipe'?frames.wipeOwner:frames[name])&&total===lcd*140448&&
   overlap<=audio&&services&&packets&&descriptors,'Exclusive LCD clock coverage for '+name);
  const ms=t=>Math.round(t*10000/hz)/10;
  return [name,{frames:lcd,foregroundMs:ms(foreground),audioMs:ms(audio),
   transferMs:ms(transfer),displayMs:ms(display),audioDuringWaitMs:ms(overlap),
   audioOutsideWaitMs:ms(audio-overlap),
   services,packets,descriptors}];
 }));
}

// Whole service calls are attributed to the owner at entry. Unlike
// effectCosts (LCD windows), these totals include the final call's tail.
// Refill prefix and IRQ time are charged to the next published packet.
export function producerCosts(log){
 const rows=traceRows(log,'producer'),report={};
 for(const [name,...raw] of rows){
  const a=raw.map(Number);
  const [hz,vm,vt,vw,other,ot,ow,idle,it,batches,tail,requests,peak]=a;
  check(['wipe','spell'].includes(name)&&!report[name]&&raw.length===13&&
   raw.every(x=>/^\d+$/.test(x))&&a.every(Number.isSafeInteger)&&hz===8388608&&
   vm&&vt&&other&&ot&&batches&&tail&&!!idle===!!it&&requests<=idle+batches&&
   peak>=1&&peak<=vm+other&&batches<=vm+other&&peak*batches>=vm+other&&
   vw<=23*vm&&ow<=23*other,'Invalid audio producer trace');
  const mean=(t,n)=>Math.round(t*1e6/hz/n)/1000;
  report[name]={vm,vmMs:mean(vt,vm),vmWrites:vw,other,otherMs:mean(ot,other),
   otherWrites:ow,idle,idlePerPacketMs:mean(it,vm+other),batches,requests,peak,
   tailPerPacketMs:mean(tail,vm+other),packetMs:mean(vt+ot+it+tail,vm+other)};
 }
 return report;
}

// battle-script.c issues one new ticket per 0A wait, irrespective of
// the LCD duration of a ticket. Count a held ticket once. Retain its
// full elapsed time in gbcFrames.delay and reject gaps or early A.
export function waitTickets(action,expected){
 const waits=action.filter(s=>s[8]===10);
 const ids=[];
 for(const s of waits){
  check(s[7]===2&&s[1]>0,'0A must be a visible wait');
  if(ids.at(-1)!==s[6])ids.push(s[6]);
 }
 check(ids.length===expected&&ids.every((id,i)=>!i||id===((ids[i-1]+1)&255)),
  'Preserve consecutive 0A requests');
 return ids.length;
}

// The LCD trace alone cannot distinguish two acknowledgements in one
// refresh from a missing ticket. Observe the wait counter before script_ack.
export function consumedWaits(action,expected,events){
 if(!events.length)return waitTickets(action,expected);
 const shown=action.filter(s=>s[8]===10);
 check(events.length===expected&&shown.length&&events.every(([frame,,id,left,n],i)=>
  Number.isSafeInteger(frame)&&frame>=action[0][0]&&frame<=action.at(-1)[0]+action.at(-1)[1]&&
  left===expected-i&&n===i+1&&(!i||frame>=events[i-1][0]&&id===((events[i-1][2]+1)&255))),
  'Incomplete 0A consumption trace');
 // Between script_ack and the next dispatcher entry the LCD can see
 // the new opcode with the previous serial. Require the exact 13 -> 0A
 // boundary, followed by the first acknowledged serial one frame later.
 const i=action.indexOf(shown[0]),prev=action[i-1],edge=shown[0],next=action[i+1];
 const boundary=prev?.[8]===13&&prev[7]===4&&prev[6]===edge[6]&&
  prev[0]+prev[1]===edge[0]&&edge[1]===1&&next?.[8]===10&&next[0]===edge[0]+1&&
  next[6]===((edge[6]+1)&255)&&events[0][2]===next[6]&&events[0][0]>=next[0];
 check(shown.every(s=>s[7]===2&&((boundary&&s===edge)||events.some(e=>e[2]===s[6]))),'LCD wait without acknowledgement');
 return events.length;
}

function traceRows(log,tag){
 return [...new Set(log.split(/\r?\n/).filter(s=>s.startsWith('pace-'+tag+':')))]
  .flatMap(s=>s.split(':')[1].split(';').map(v=>v.split(',')))
  .sort((a,b)=>tag==='input'||tag==='gaze'?0:Number(a[0])-Number(b[0]));
}

// One round of the 401 replay. B352/B38E reset the movement counter.
// B58F publishes the final standing pose without advancing it again.
export function selectionTiming(rows,orders){
 const groups={},motion=[],hands=[],digits=new Set(),pages=new Map();
 let step=0,lastMode,lastCounter,direction,menu,lastHalf;
 for(const row of rows){
  const [,mode,,phase,counter,hash,prepare,publish,hz]=row.map(Number);
  check((row.length===14||row.length===15)&&hz>0&&prepare>0&&publish>0&&/^[a-f0-9]{32}$/.test(row[9]),'Invalid selection trace');
  check(lastCounter===undefined||(lastCounter+1)%256===counter,'Missing selection status tick');
  if(mode===4||mode===8){
   if(phase===1){
    step++;
    direction=step%2?'advance':'return';
   }
   check(direction&&phase>0,'Missing movement start');
   motion.push([step,phase,row[9],row[11],row[13]]);
  }else direction=null;
  const bucket=direction??(mode===3?'close':'cursor');
  const group=groups[bucket]??={draws:0,prepareMs:0,publishMs:0};
  group.draws++;
  // Older captures have no service counter. Never report them as zero.
  if(row.length===15){
   check(/^\d+$/.test(row[14]),'Invalid DMA service count');
   group.services=(group.services??0)+Number(row[14]);
  }
  group.prepareMs+=prepare*1000/hz;
  group.publishMs+=publish*1000/hz;
  // A held button spans different numbers of refreshes. Keep the
  // ordered positions in each menu, including both 9A93 hand halves.
  const parts=row[10].match(/.{8}/g)??[];
  check(row[10].length===parts.length*8&&
    (bucket!=='cursor'||mode===7?parts.length===0:[4,16].includes(parts.length))&&
    [89,90,91,92].every(id=>parts.filter(t=>parseInt(t.slice(4,6),16)===id).length===parts.length/4),
    'Incomplete hand');
  if(parts.length===16){
   check(lastHalf!==row[10],'Repeated all-target hand half');
   lastHalf=row[10];
  }else lastHalf=null;
  if(bucket==='cursor'){
   if(mode!==lastMode){
    menu=[step,mode,[],row[11]];hands.push(menu);
   }
   check(menu[3]===row[11],'Stationary party changed');
   if(!menu[2].includes(row[10]))menu[2].push(row[10]);
  }
  const slot=((counter-1)&24)>>3;
  const mask=parseInt(row[13].slice(slot*2,slot*2+2),16);
  const tiles=row[12].match(/.{8}/g)??[];
  check(row[12].length===tiles.length*8&&tiles.length===mask.toString(2).split('1').length-1&&
    tiles.every(t=>parseInt(t.slice(4,6),16)===58+slot),'Missing or stale target numeral');
  for(const tile of tiles)digits.add(tile);
  const state=[step,mode,phase,row[9],row[10],row[12],row[13],(counter-1)&8].join('/');
  if(!pages.has(state))pages.set(state,new Set());
  pages.get(state).add(hash);
  lastMode=mode;lastCounter=counter;
 }
 check(step===8&&groups.close?.draws===1&&groups.cursor&&orders.length===1,'Incomplete 401 selection');
 for(const g of Object.values(groups)){
  g.prepareMs=Math.round(g.prepareMs*10)/10;
  g.publishMs=Math.round(g.publishMs*10)/10;
 }
 const [,setup,sort,save,hz]=orders[0].map(Number);
 const order=orders[0][5];
 check(setup>0&&sort>0&&save>0&&hz>0&&/^[a-f0-9]{40}$/.test(order),'Missing order calculation');
 const [setupMs,orderMs,commitMs]=[setup,sort,save].map(t=>Math.round(t*100000/hz)/100);
 return {groups,setupMs,orderMs,commitMs,order,motion,hands,digits:[...digits].sort(),pages};
}

// A second message may restart the countdown in the same action.
// The cumulative counter must not restart until the next command.
export function meleeHolds(rows,duration){
 check(Number.isInteger(duration)&&duration>0&&rows.length>0&&rows.length%duration===0&&
  rows.every((r,i)=>Number(r[3])===duration-(i%duration)&&Number(r[4])===i+1),
  'Incomplete physical attack message waits');
 return rows.length;
}

// 34/8411 dispatches script 0 to weapon owner 18 or enemy flash 31.
// Opcode 12 reuses the action for number owner 28. Keep misses too.
export function auditMelee(q,log,fullWait=false){
 const waits=traceRows(log,'wait');
 const rows=traceRows(log,'action'),costs=traceRows(log,'cost'),steps=traceRows(log,'step');
 const victory=q.victories.find(v=>v.label==='campaign-'+q.entries.findIndex(e=>e.formation===401));
 check(q.done&&q.inputOnly&&victory&&q.storyShots.some(s=>s.label==='rescued'&&s.frames>victory.frames),
  'Melee route requires rescue and field return');
 const attacks=[];
 for(const id of new Set(rows.map(r=>r[1]))){
  const group=rows.filter(r=>r[1]===id),strike=group.filter(r=>r[4]==='11'),digits=group.filter(r=>r[4]==='12');
  check(group.every((r,i)=>r.length===8&&r[2]==='0'&&/^[a-f0-9]{32}$/.test(r[6])&&
   /^\d+$/.test(r[7])&&+r[7]<=0xffffffff&&(!i||+r[0]>+group[i-1][0])),'Melee OAM order');
  const player=strike[0]?.[5]==='18';
  check(strike.length&&strike.every(r=>r[3]==='4'&&(player?r[5]==='18':['31','20'].includes(r[5])))&&
   digits.length===32&&+digits[0][0]>+strike.at(-1)[0]&&digits.every(r=>r[3]==='23'&&r[5]==='28'&&r[6]===digits[0][6]),
   'Weapon and number publications');
  const frames=steps.filter(s=>s[2]==='2'&&s[4]===id&&s[5]==='1'&&s[8]==='11').reduce((n,s)=>n+Number(s[1]),0);
  const cost=effectCosts(costs,+id,{magic:frames},['magic']).magic;
  const duration=fullWait?(8-(buf(q.shots.find(s=>s.label==='random'&&s.formation===401).party)[16]&7))*8:0;
  const holds=duration?meleeHolds(waits.filter(r=>r[1]===id),duration):undefined;
  attacks.push({id:+id,player,pictures:strike.length,numbers:digits.length,values:digits[0][6],cost,holds});
 }
 // All eight goblins must have both a real damage publication and
 // a matching KO. A MISS (4000) and a blank (FFFF) cannot count.
 const records=buf(victory.records);
 for(let i=0;i<8;i++){
  const row=256+i*64;
  check(records[row+1]&128&&!records.readUInt16LE(row+3)&&attacks.some(a=>{
   const n=buf(a.values).readUInt16LE(2*i);
   return a.player&&n>0&&n<0x4000;
  }),'Missing weapon casualty '+i);
 }
 return attacks;
}

// 401 Blizzard only. Use the party row and NES loop counts, never
// discover intervals by searching for repeated hashes in the result.
export function castIntervals(hardware,times,{advance,charge,flight,hold}){
 const release=advance+charge,arrival=release+1+flight,end=arrival+hold;
 check(charge===44&&hold===10&&flight>0&&advance>0&&hardware.length===times.length&&
  times.length>=end&&times.every((t,i)=>Number.isInteger(t)&&(!i||t>times[i-1])),'Cast publication bounds');
 for(let i=advance;i<release;i+=2)
  check(hardware[i]===hardware[i+1],'B0E6 second black charge page');
 for(let i=arrival;i<end;i++)
  check(hardware[i]===hardware[arrival-1],'B31B locked projectile page');
 const elapsed=(start,stop)=>times[stop-1]-times[start-1];
 return {advance,charge,flight,hold,chargeLCD:elapsed(advance,release),
  launchLCD:elapsed(release,arrival),holdLCD:elapsed(arrival,end)};
}

// The first dirty page establishes the BG-only lease. Each subsequent
// build must start after picture N's first presentation, with that
// picture still latched, and alternate the inactive page exactly once.
// Correlate the final transfer with the *first* LCDC publication of each
// rebuilt picture. LY briefly reads 0 at the end of the blanking interval.
export function wipeDmaLatency(flips,pages,builds){
 let n=0,sameBlank=0,frames=0,slowest=0,previous;
 for(let i=2;i<pages.length;i+=2){
  const change=(+pages[i][4]-pages[i-2][4])&65535;
  if(!change)continue;
  const row=flips[n++];
  check(change===1&&row?.length===8&&row.every(Number.isInteger),'Wipe DMA record');
  const [t,k,dma,y,p,fast,display,page]=row;
  check(k===i/2&&k<=36&&t===+pages[i][0]&&dma>=+pages[i-2][0]&&dma<=t&&
   y>=0&&y<=153&&((p>=144&&p<=153)||p===0)&&
   (fast===0||(fast===1&&t===dma&&dma>+pages[i-1][0]))&&
   (page===0||page===1)&&page===display&&page!==previous,'Wipe DMA publication');
  previous=page;
  sameBlank+=Number(t===dma);frames+=t-dma;slowest=Math.max(slowest,t-dma);
 }
 check(n===builds&&n===flips.length,'Wipe DMA coverage');
 return {sameBlank,frames,slowest};
}

export function wipeLookahead(events,pages,builds){
 const changed=[];
 for(let i=2;i<pages.length;i+=2){
  const n=(Number(pages[i][4])-Number(pages[i-2][4]))&65535;
  check(n<=1,'Duplicate wipe preparation');
  if(n)changed.push(i/2);
 }
 // Older runs seed synchronously. A prepared seed must meet the same
 // cursor, page and second-publication checks as every subsequent edge.
 const start=builds-events.length;
 check(changed.length===builds&&(start===0||start===1),'Wipe lookahead coverage');
 let pending=0;
 for(const [i,[time,id,picture,bg,queued,seen]] of events.entries()){
  const k=id*2;
  check(id===changed[i+start]-1&&picture===id&&[0,1].includes(bg)&&(!i||bg!==events[i-1][3])&&
   [0,1].includes(queued)&&seen===k+2-queued&&time>=+pages[k][0]&&time<=+pages[k+1][0],
   'Wipe lookahead publication boundary');
  pending+=queued;
 }
 return {prepared:events.length,pending};
}

// 401 melee has no residual OBJ or stone. Each casualty starts with the
// current shadow (either WRAM page), swaps exactly once at BB31's first
// changed map, then retains it. Check the selector against that boundary,
// then compare both absolute WRAM pages and every hardware OAM digest.
export function meleeShadows(pages,shadows){
 check(pages.length===74&&shadows.length===74,'Incomplete melee shadows');
 const first=+shadows[0][1];
 const edge=pages.findIndex(p=>+p[4]!==+pages[0][4]);
 check((first===0||first===1)&&edge>0&&!(edge&1),'Missing first melee edge');
 return shadows.map(([frame,page,hash],i)=>{
  check(+frame===+pages[i][0]&&+page===(first^(i>=edge?1:0))&&
   Number.isInteger(+hash)&&+hash>=0&&+hash<=0xffffffff,'Melee OAM owner or sample');
  return [+page,+hash];
 });
}

// Include the setup before the first displayed edge and the last
// survivor write. The 74 LCD samples alone miss both ends of owner 10.
export function meleeWipeCost(costs,steps,serial){
 const wipeOwner=steps.filter(s=>+s[2]===2&&+s[4]===serial&&+s[5]===1&&+s[9]===10&&+s[10]===10)
  .reduce((n,s)=>n+Number(s[1]),0);
 check(wipeOwner>=74,'Incomplete melee wipe owner');
 return effectCosts(costs,serial,{wipeOwner},['wipe']).wipe;
}

// The number stream identifies the actual victim, independent of
// the wipe renderer. Replay BAA2 with all earlier casualties hidden.
export function meleeWipes(data,log){
 const costs=traceRows(log,'cost'),steps=traceRows(log,'step');
 const actions=traceRows(log,'action'),pages=traceRows(log,'page');
 const ahead=traceRows(log,'ahead').map(row=>row.map(Number)),result=[];
 const options={formation:401,counts:[8,0,0,0],back:false};
 const a=deathOwnership(data,options);
 let dead=0;
 check(pages.length===8*74,'Eight complete melee wipes');
 for(let at=0;at<pages.length;at+=74){
  const group=pages.slice(at,at+74);
  const hit=actions.filter(r=>+r[0]<+group[0][0]).at(-1);
  check(hit?.[4]==='12','Missing KO damage');
  const damage=buf(hit[6]);
  let mask=0;
  for(let i=0;i<8;i++){
   const n=damage.readUInt16LE(2*i);
   if(n>0&&n<0x4000)mask|=128>>i;
  }
  check(mask&&!(mask&(mask-1))&&!(mask&dead),'Distinct melee casualty');
  const {frames}=deathPictures(data,options,mask);
  for(const [i,row] of group.entries()){
   const picture=i>>1,f=frames[picture];
   check(+row[1]===picture&&row[2]===f.x.toString('hex')&&
    +row[3]===plane(a,f,mask,dead)&&(!i||+row[0]>+group[i-1][0]),
    'Melee cursor / survivor dots at publication '+(at+i));
  }
  const events=ahead.filter(e=>e[5]>at&&e[5]<=at+74);
  for(const e of events)e[5]-=at;
  const diff=k=>(group.at(-1)[k]-group[0][k])&65535;
  const builds=diff(4),mapBytes=diff(5)-16*diff(6);
  const lookahead=wipeLookahead(events,group,builds);
  check(lookahead.pending>0&&mapBytes>=1408&&mapBytes%32===0&&mapBytes<704*builds,
   'Missing incremental survivor pages');
  const serial=+hit[1],cost=meleeWipeCost(costs,steps,serial);
  check(!result.some(r=>r.serial===serial),'Reused melee casualty command');
  result.push({serial,mask,dead,frames:diff(0),builds,mapBytes,...lookahead,cost});
  dead|=mask;
 }
 check(dead===255&&result.reduce((n,g)=>n+g.prepared,0)===ahead.length,'Complete removal and preview trace');
 return result;
}

// The first LCD sample belongs to the wipe owner, not necessarily
// to a completed transfer. Split the 74 publications into 37 pairs.
// Count only extra frames between publications, so initial work and
// release are never charged to a repeated BCB1 picture.
export function wipeTimeline(frames,start,length,shadows){
 check(frames.length===74&&shadows.length===74,'Complete BCB1 shadows');
 const setup=frames[0].gbcLcd-start,release=start+length-1-frames.at(-1).gbcLcd;
 check(setup>=0&&release>=0,'Wipe owner boundaries');
 let firstExtra=0,repeatExtra=0,changes=0;
 const stages=[];
 for(let i=0;i<74;i+=2){
  const a=frames[i],b=frames[i+1];
  const extra=i?a.gbcLcd-frames[i-1].gbcLcd-1:0;
  const repeat=b.gbcLcd-a.gbcLcd-1;
  check(a.picture===i/2&&b.picture===a.picture&&extra>=0&&repeat>=0,'Wipe pair order');
  for(const j of [i,i+1]){
   const [frame,page,hash]=shadows[j];
   check(frame===frames[j].gbcLcd&&(page===0||page===1)&&Number.isInteger(hash)&&
    hash>=0&&hash<=0xffffffff,'Wipe OAM sample');
   if(j&&page!==shadows[j-1][1])changes++;
  }
  check(shadows[i][2]===shadows[i+1][2],'Changed OAM during BCB1 repeat');
  firstExtra+=extra;repeatExtra+=repeat;
  stages.push({picture:a.picture,extra,repeat});
 }
 check(setup+74+firstExtra+repeatExtra+release===length,'Wipe frame accounting');
 return {setup,firstExtra,repeatExtra,release,changes,stages};
}

// Replay automatic, physical and escape commands in formation 286 at its dispatch boundary. The renderer also
// consumes RNG between commands, so never chain the arithmetic cursors.
export function auditSewerConfusion(data,q,log){
 const rows=traceRows(log,'gaze'),seen=new Set();
 const stats={automatic:0,confused:0,cancelled:0,physical:0,allies:0,cleared:0,run:0,escape:0,failedWhileConfused:0,escaped:0,magicMaskDifferences:0};
 for(const row of rows){
  const [kind,cycle,serial,id]=row,actor=Number(id),entry=q.entries[cycle];
  const label='286 '+kind+' '+cycle+'/'+serial+'/'+id;
  check(entry?.formation===286&&actor>=0&&actor<12&&['auto','act'].includes(kind),label+' dispatch');
  seen.add(+cycle);
  const cursor=buf(row[4]),s=buf(row[5]),after=buf(row[10]);
  check(cursor.length===4&&cursor[0]<2&&s.length===828&&after.length===(kind==='auto'?5:12),label+' snapshot');
  const counters=cursor.subarray(1),table=motionRngTable(data,cursor[0]*2),p=actor*64;
  s[R.actor]=actor;
  function compare(r){
   check(r.ok&&Buffer.concat([cursor.subarray(0,1),r.counters]).equals(buf(row[9])),label+' RNG');
  }
  if(kind==='auto'){
   const b=turnSeed(2);b.set(s);
   const r=sourceTurn(data,b,counters,table);
   compare(r);
   check(r.state.subarray(p+44,p+49).equals(after),label+' BF17 target');
   stats.automatic++;
   if(s[p+2]&32)stats.confused++;
   continue;
  }
  const f=Buffer.alloc(175),party=buf(entry.party);
  f.set(buf(row[6]),128);f.set(buf(row[7]),130);f[135]=s[R.flags];f[160]=Number(row[8]);
  const jobs=[0,1,2,3].map(i=>party[256+64*i]);
  const r=sourceCommand(data,{s,f,counters,jobs},table);
  compare(r);
  // Physical impacts use 7E99 and the hit counts. 7E9B is a spell
  // mask. Compare the cold NES scratch byte with a second full 9DE4
  // replay using the GBC fight ABI's target slot. Require all other
  // results (including the post-hit A229 wakeup) to be unchanged.
  const call=Buffer.from(r.call);
  if(call[0]===4&&actor>=4&&call[2]<4&&s[p+47]===(128>>call[2])){
   const slot=sourceCommand(data,{s,f,counters,jobs,statusSlot:call[2]},table);
   compare(slot);
   call[5]=slot.call[5];
   check(call.equals(slot.call)&&r.s.equals(slot.s)&&r.f.subarray(169,173).equals(slot.f.subarray(169,173)),
    label+' physical status replay');
   if(call[5]!==r.call[5])stats.magicMaskDifferences++;
  }
  check(call.equals(buf(row[11]))&&r.s.subarray(816,818).equals(after.subarray(0,2)),label+' 9DE4 action/result');
  const cmd=r.call[0];
  if(cmd===4){
   const status=r.s.subarray(768,800);
   check(status.equals(buf(row[12]))&&r.f.subarray(169,173).equals(buf(row[13])),label+' A229 damage/status');
   stats.physical++;
   if(actor<4&&r.call[2]<4){
    stats.allies++;
    const target=r.call[2];
    if((s[target*64+2]&32)&&!(status[17+target*2]&32))stats.cleared++;
   }
  }else if(cmd===6||cmd===7){
   check(r.s[R.message]===after[10],label+' A954 message');
   if(cmd===6)stats.run++;else stats.escape++;
   if(after[0]&2)stats.escaped++;
   else if([2,66,130,194].some(i=>s[i]&32))stats.failedWhileConfused++;
  }else stats.cancelled++;
 }
 for(const [i,entry] of q.entries.entries())if(entry.formation===286)check(seen.has(i),'Missing 286 replay '+i);
 return stats;
}

export function auditCadence(data,q,log){
 const rows=tag=>traceRows(log,tag);
 const inputs=rows('input'),steps=rows('step').map(v=>v.map(Number)),pages=rows('page');
 check(inputs.length===1&&pages.length===74&&steps.length&&steps.every(([t,n],i)=>n>0&&(!i||steps[i-1][0]+steps[i-1][1]===t)),'Unbroken 401 LCD trace');
 const nes=replay(data,q,...inputs[0].map(buf));
 const frames=pages.map(([t,id,x,h],i)=>{
  const f=nes.pages[i>>1];
  check(+id===(i>>1)&&x===f.x&&+h===f.hash&&(!i||+t>+pages[i-1][0]),'401 BCB1 cursor / visible tile mismatch '+i);
  return {picture:+id,nesNmi:f.frame-1+(i&1),gbcLcd:+t,delta:i?+t-pages[i-1][0]:0};
 });
 // 401 starts with several unchanged cursor positions. The snapshots
 // bracket every map transaction after the first, unchanged picture.
 // Counters are unsigned 16-bit and can wrap during this action.
 let transfers;
 if(pages.some(p=>p.length>4)){
  check(pages.every(p=>p.length===7&&p.slice(4).every(x=>/^\d+$/.test(x))),'Complete wipe counters');
  const diff=k=>(pages.at(-1)[k]-pages[0][k])&65535;
  const builds=diff(4),bytes=diff(5),tiles=diff(6),mapBytes=bytes-16*tiles;
  const fullBytes=704*builds;
  check(builds>2&&builds<=37&&tiles>0&&mapBytes>=1408&&mapBytes%32===0&&mapBytes<fullBytes,'401 retained page transfers');
  transfers={builds,tiles,bytes,mapBytes,fullBytes};
  const ahead=rows('ahead').map(row=>row.map(Number));
  if(ahead.length)transfers.lookahead=wipeLookahead(ahead,pages,builds);
  const flips=rows('flip').map(row=>row.map(Number));
  if(flips.length)transfers.publication=wipeDmaLatency(flips,pages,builds);
 }
 // Serial persists through the victory script. Count only this command.
 const serial=steps.find(s=>s[9]===10&&s[10]===10)?.[4];
 const action=steps.filter(s=>s[2]===2&&s[4]===serial&&s[5]===1);
 check(action[0]?.[8]===5&&action.at(-1)[8]===255,'Complete Blizzard action');
 const count=f=>action.reduce((n,s)=>n+(f(s)?s[1]:0),0);
 const first=op=>nes.ops.find(v=>v.op===op).frame;
 const spell=rows('spell').filter(s=>Number(s[1])===serial);
 if(spell.length){
  const checkTimes=spell.every(([t,,h],i)=>/^\d+$/.test(h)&&Number(h)<=0xffffffff&&
   (!i||Number(t)>Number(spell[i-1][0]))&&Number(t)>=action[0][0]&&Number(t)<action.at(-1)[0]+action.at(-1)[1]);
  check(checkTimes,'Magic OAM publication order');
 }
 const metrics={
  nesWaits:{script:nes.frames,magic:first(12)-first(11),numbers:first(8)-first(12),commit:first(10)-first(13),wipePages:74,delay:first(4)-first(10)},
  gbcFrames:{script:count(()=>true),magic:count(s=>s[8]===11),numbers:count(s=>s[8]===12),
   commit:count(s=>s[8]===13),wipeOwner:count(s=>s[9]===10&&s[10]===10),delay:count(s=>s[8]===10)}
 };
 const waits=rows('wait').map(r=>r.map(Number)).filter(r=>r[1]===serial);
 metrics.delayTickets=consumedWaits(action,metrics.nesWaits.delay,waits);
 const images=rows('action').filter(r=>Number(r[1])===serial);
 const hardware=images.filter(r=>r[4]==='11'),digits=images.filter(r=>r[4]==='12');
 if(images.length){
  check(hardware.length===spell.length&&hardware.every((r,i)=>r[0]===spell[i][0]&&r[5]==='29'),'Magic hardware OAM');
  check(digits.length===32&&digits.every(r=>r[5]==='28'&&r[6]===digits[0][6])&&
   nes.values.every((v,i)=>v===buf(digits[0][6]).readUInt16LE(i*2)),'All eight damage values and number pages');
  metrics.hardware=hardware.map(r=>Number(r[7]));
  metrics.cast=castIntervals(metrics.hardware,hardware.map(r=>Number(r[0])),nes.castWaits);
  metrics.numberPages=digits.length;
  metrics.numberHashes=digits.map(r=>Number(r[7]));
  metrics.consumed=waits.length;
 }
 check(metrics.gbcFrames.wipeOwner>=74,'Preserve script waits');
 return {scope:'401 single action. ROM FB80 waits vs LCD samples, no NES CPU lag or user input time inferred.',
  ...sceneCosts(log),
  actor:nes.actor,damage:nes.values,...metrics,producer:producerCosts(log),spellHashes:spell.map(s=>Number(s[2])),costs:effectCosts(rows("cost"),serial,metrics.gbcFrames),transfers,frames,nesOps:nes.ops,
  lcdSteps:steps.map(([frame,length,turn,menu,command,active,ticket,kind,op,owner,request])=>({frame,length,turn,menu,command,active,ticket,kind,op,owner,request}))};
}

// Compare requests in the consumed VM tick window, not equal wall times.
// Repeated observer flushes can report a serial more than once. Keep
// distinct serials even when all eight targets use the same sound.
export function battleCalls(audio,log,start,end){
 const tick=frame=>{
  const sample=audio.find(a=>a.frame===frame);
  check(sample&&buf(sample.consumed).length>=4,'Audio sample at battle boundary');
  return buf(sample.consumed).readUInt32LE();
 };
 const lo=tick(start),hi=tick(end),calls=new Map();
 for(const [,raw]of log.matchAll(/journey-call:([\d,]+)/g)){
  const [id,t,op,arg]=raw.split(',').map(Number);
  check(!calls.has(id)||calls.get(id).raw===raw,'Conflicting audio serial');
  calls.set(id,{raw,id,t,op,arg});
 }
 // A bounded debugger flush can begin with the tail of a later batch.
 const rows=[...calls.values()].filter(r=>lo<=r.t&&r.t<hi).sort((a,b)=>a.id-b.id);
 check(rows.length&&rows.every((r,i)=>Number.isInteger(r.arg)&&
  (!i||r.id===rows[i-1].id+1&&r.t>=rows[i-1].t)),'Contiguous battle requests');
 return rows.map(r=>[r.op,r.arg]);
}

// Count LCD samples in the victory state. Its clock and the controller
// runner's entry/return clock have different boundaries. Only compare
// durations, never subtract their absolute timestamps.
// Source-side presentation boundaries for the two-mage sewer route.
// The original reads the pad at FBAA. Supply accepted presses only,
// without player think time, and acknowledge each BB49 notice once.
// 9056 can retire a command without entering 8FF7. Its serial still
// advances. Validate against the LCD owners, not a synthetic 1..N.
export function displaySerials(steps,scripts){
 const ids=new Set(),observed=new Set();
 for(const s of steps)if(s.turn===2){
  if(s.command)observed.add(s.command);
  if(s.active)ids.add(s.command);
 }
 const list=[...ids];
 check(list.length===scripts.length&&list.every((id,i)=>id>0&&id===+scripts[i][0])&&
  [...observed].every((id,i)=>id===i+1),'Missing or reordered command interval');
 return list;
}

export function paletteTiming(rows){
 if(!rows.length)return;
 const [first,last,ready]=rows[0].map(Number);
 check(rows.length===1&&rows[0].length===3&&[first,last,ready].every(Number.isSafeInteger)&&
  first>=0&&last>=first&&ready>=last,'Invalid palette capture interval');
 return {readFrames:last-first,prepareFrames:ready-last};
}
// Legacy traces did not split pending OAM time at ff3_effect_wait.
export function wipePosted(rows){
 if(!rows.length)return;
 const [hz,work,wait]=rows[0].map(Number);
 check(rows.length===1&&rows[0].length===3&&hz>0&&wait>0&&work>=0&&
  [hz,work,wait].every(Number.isSafeInteger),'Invalid pending wipe clocks');
 const ms=n=>Math.round(n*10000/hz)/10;
 return {beforeWaitMs:ms(work),waitLoopMs:ms(wait),totalMs:ms(work+wait)};
}
export function sceneCosts(log){
 const rows=traceRows(log,'phase'),fade=traceRows(log,'fade');
 const steps=traceRows(log,'step').map(r=>{
  const [frame,length,turn,menu,command,active,ticket,kind,op]=r.map(Number);
  return {length,turn,menu,active,op};
 });
 return {posted:wipePosted(traceRows(log,'posted')),palette:paletteTiming(traceRows(log,'palette')),phases:rows.length?phaseCosts(rows,steps):undefined,fadeColors:fade.length?verifyFade(fade):undefined};
}

// The first four counters partition wall time. Audio work performed
// during DMA or a pending OAM page is recorded once, under audio.
export function phaseCosts(rows,steps){
 const report={},counts={};
 for(const {turn,menu,active,op,length} of steps){
  const k=turn===7?(active?'notice':'reward'):turn===2?
   (!active||op===255?'transition':op<10?'messages':op===10?'hold':op<13?'animation':'status'):
   turn===1?(menu===3?'transition':'commands'):null;
  if(k)counts[k]=(counts[k]??0)+length;
 }
 for(const [name,...v] of rows){
  const [hz,work,audio,dma,oam,overlap,calls,packets,transfers,frames]=v.map(Number);
  check(v.length===10&&hz>0&&v.every(x=>Number.isSafeInteger(+x)&&+x>=0)&&
   !Object.hasOwn(report,name)&&frames===counts[name]&&overlap<=audio,'Invalid phase cost '+name);
  const ms=n=>Math.round(10000*n/hz)/10;
  report[name]={frames,foregroundMs:ms(work),audioMs:ms(audio),dmaMs:ms(dma),oamMs:ms(oam),
   overlappedAudioMs:ms(overlap),calls,packets,transfers};
 }
 check(Object.keys(report).length===Object.keys(counts).length,'Incomplete phase costs');
 return report;
}

// Check all four images before the FA5B timer starts, independently
// of the packed RGB555 runtime implementation.
export function verifyFade(rows){
 check(rows.length===1&&rows[0].length===3,'Missing fade capture');
 const [before,pages,hardware]=rows[0].map(buf);
 check(before.equals(hardware),'Fade snapshot differs from hardware palette');
 check(before.length===128&&pages.length===512,'Fade page size');
 for(let i=0;i<128;i+=2)for(let j=0;j<4;j++){
  const v=before.readUInt16LE(i);
  const channel=shift=>((((v>>shift)&31)*(3-j))>>2)<<shift;
  check(pages.readUInt16LE(j*128+i)===(channel(0)|channel(5)|channel(10)),'Fade color mismatch');
 }
 return 256;
}

export function sewerSourcePhases(data,q,scripts,steps){
 const ids=displaySerials(steps,scripts);
 const entry=q.entries.find(e=>e.formation===401);
 const v=q.victories.find(v=>v.label==='campaign-'+q.entries.indexOf(entry));
 const set=q.storyShots.find(s=>s.label==='sewer-all'),partyState=buf(set.state);
 const rows=[0,1,2,3].map(i=>partyState[527+i*64]&1);
 const {m}=initializedBattle(data,{formation:401,back:false,counts:[...buf(entry.counts)],rows,terrain:entry.terrain,partyState});
 const c=m.c,w=c.m,select=p=>{c.banks=[p*2,p*2+1,62,63];};
 const measure=pc=>{const start=m.waits.length;m.call(pc);return m.waits.length-start;};
 const step=c.step,buttons=[],events=[];
 // Down into Magic, level 5 through 1, first spell, then four left
 // gestures to all enemies. Steal on enemy 0 and Guard in between.
 const magic=[32,1,32,32,32,32,1,64,64,64,64,1];
 const keys=[...magic,32,1,1,32,1,...magic];
 let mode='commands',acks=0;
 m.begin();
 const entrance=measure(0xb469);
 select(0x1a);
 w.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 w[0x7cf3]=1;w[0x7ce8]=w[0x7ceb]=w[0x52]=0;
 w.set(buf(set.flight.party),0x7575);w.set(buf(set.flight.enemies),0x7675);
 measure(0x9d06);
 const actions=[];
 c.step=function(){
  if(mode==='action'&&this.banks[0]===0x34&&this.pc===0x9037){
   actions.at(-1).ops.push({at:m.waits.length,op:w[0x4b]});
   if(w[0x4b]===13&&actions.length===scripts.length){w.set(buf(v.records).subarray(256,768),0x7675);for(let i=0;i<8;i++)w[0x7ec4+i]=w[0x7676+i*64];}
  }
  if(this.pc===0xfbaa){
   let key=0;
   if(mode==='commands'){
    key=keys[buttons.length];
    check(key!==undefined,'Unexpected 401 source pad read');
    buttons.push({at:m.waits.length,actor:w[0x52],key});
   }else if(this.banks[0]===0x34&&w[0x4b]===9){key=1;acks++;}
   w[0x12]=w[0x13]=key;
   this.pc=((this.pop()|this.pop()<<8)+1)&65535;return;
  }
  if(mode==='result'&&this.banks[0]===0x34){
   if(this.pc===0x8ff7)events.push({id:w[0x78da],open:m.waits.length});
   if(this.pc===0x9056)events.at(-1).end=m.waits.length;
  }
  step.call(this);
 };
 const commands=measure(0x986f);
 check(buttons.length===keys.length&&w[0x52]===4&&[250,14,5,250].every((cmd,i)=>w[0x78cf+i]===cmd)&&
  [0,3].every(i=>w[0x7575+64*i+47]===255&&w[0x7575+64*i+48]===192),'NES four decisions and two all casts');
 select(0x17);
 const transition=measure(0xb2eb);
 mode='action';select(0x1a);
 w[0x7cf3]=1;w[0x7ce8]=255;
 for(const [id,raw,anim]of scripts){
  const seed=buf(raw),a=buf(anim);
  check(+id===ids[actions.length]&&seed.length===19&&a.length===103&&a[0]===seed[1]&&
   seed[2]===(partyState[16]&7),'Ordered NES display boundaries');
  w[0x78d3]=seed[3];w.fill(255,0x78d6,0x78ee);w.fill(0,0xe0,0x100);
  w[0x78d5]=seed[0];w.set(seed.subarray(5),0x78d6);w[0x72]=seed[4];
  w[0x95]=seed[5];w[0x7e89]=a[11];
  for(const [src,at,n]of [[0,0x7ec2,2],[2,0x7e9a,1],[3,0x7e88,1],[4,0x7e9d,1],
   [7,0x7ee1,1],[10,0x7e98,2],[12,0x7e9b,1],[13,0xbb,2],[15,0xcc,1],
   [24,0x78bb,8],[40,0x7da7,8],[48,0x7e4f,32],[80,0x7e26,8],[96,0xca,1]])w.set(a.subarray(src,src+n),at);
  actions.push({id:+id,script:seed[0],effect:seed[1],ops:[]});
  actions.at(-1).length=measure(0x8ff7);
 }
 // Rejoin at the actual result boundary. The cast itself uses replay()
 // and BB0A. Do not invent CPU cost for intervening enemy AI.
 mode='result';select(0x1a);
 const state=buf(v.state),rng=buf(v.rng),records=buf(v.records);
 const params={state,records,ids:buf(entry.monsters).subarray(8),counts:buf(v.counts),uses:buf(v.uses),
  rng:Buffer.concat([motionRngTable(data,rng[0]*2),rng.subarray(1)])};
 const ref=victoryReference(data,params);
 w.set(state,0x6000);
 for(let i=0;i<32;i++){w[0x60c0+i*2]=state[192+i];w[0x60c1+i*2]=state[224+i];}
 w.set(records.subarray(0,768),0x7575);w.set(params.ids,0x7d6b);
 w.set(params.counts,0x7dd3);w.set(params.uses,0x78f0);
 w.set(params.rng.subarray(0,256),0x7be3);w.set(rng.subarray(1),0x15);
 w.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 w[0x78d3]=records[816];w[0x78ba]=records[818];w[0x7cf3]=1;w[0x7ce8]=255;
 const result=measure(0x811c);
 check(events[0].id===29&&events.length===1+ref.messages.length&&acks===ref.messages.length&&
  ref.messages.every(([id],i)=>events[i+1].id===id)&&events.every(e=>e.end>e.open),'NES reward notice order');
 // FA34 returns from battle code at FA5B. Complete the palette fade,
 // context restore and carry/result handoff to the field caller.
 mode='return';
 const handoff=measure(0xfa5b);
 const totals={entrance,commands,transition,messages:0,animation:0,hold:0,status:0,result,handoff};
 for(const {ops,length}of actions){
  check(ops.length>0,'No source commands');
  for(const [i,{at,op}]of ops.entries()){
   const end=ops[i+1]?.at??ops[0].at+length;
   totals[op<10?'messages':op===10?'hold':op<13?'animation':'status']+=end-at;
  }
 }
 const total=Object.values(totals).reduce((a,b)=>a+b,0);
 check(total===m.waits.length,'Source wait accounting');
 return {totals,total,buttons,actions,events,acks,handoff};

}

// Exclusive LCD ownership. Include phase 2 acquisition and the field
// loader (4). VerifyDungeon's input counter starts later and can skip
// IRQ cleanup frames. Never subtract that counter from LCD timestamps.
export function splitSewerFrames(scope,steps){
 check(scope.length===1&&scope[0].length===4,'One sewer round trip');
 const [start,battle,exit,field]=scope[0].map(Number);
 check(start<=battle&&battle===steps[0]?.frame&&exit<field,'Scene acquisition order');
 const totals={entrance:battle-start,commands:0,transition:0,messages:0,animation:0,
  hold:0,status:0,result:0,handoff:field-exit};
 const timeline=[];
 let cursor=battle,lastTurn=0;
 for(const s of steps){
  check(s.frame===cursor&&s.length>0&&[0,1,2,7].includes(s.turn)&&s.turn>=lastTurn,'Phase timeline hole');
  cursor+=s.length;lastTurn=s.turn;
  const phase=s.turn===0?'entrance':s.turn===1?(s.menu===3?'transition':'commands'):
   s.turn===7?'result':!s.active||s.op===255?'transition':s.op<10?'messages':
   s.op===10?'hold':s.op<13?'animation':'status';
  totals[phase]+=s.length;
  timeline.push({at:s.frame-start,length:s.length,phase,command:s.command,op:s.op,owner:s.owner});
 }
 check(lastTurn===7&&cursor===exit&&Object.values(totals).reduce((a,b)=>a+b,0)===field-start,'Unaccounted LCD interval');
 return {totals,total:field-start,timeline};
}

export function victoryTiming(steps){
 let total=0,messageWait=0,button=0;
 for(const {turn,active,kind,op,length} of steps){
  if(turn!==7)continue;
  total+=length;
  if(active===1&&kind===3)button+=length;
  else if(active===1&&op===10)messageWait+=length;
 }
 return {total,messageWait,button,other:total-messageWait-button};
}

// Do not count the wipe twice: it already runs inside the status commit.
export function timingDelta(before,after){
 const split=({frames:f,battle})=>{
  const rows={magic:f.magic,numbers:f.numbers,wipe:f.wipeOwner,
   status:f.commit-f.wipeOwner,delay:f.delay,
   remaining:f.script-f.magic-f.numbers-f.commit-f.delay};
  check(Object.values(rows).every(n=>Number.isSafeInteger(n)&&n>=0)&&battle>=f.script,'Overlapping action windows');
  return {...rows,script:f.script,outsideScript:battle-f.script,battle};
 };
 const a=split(before),b=split(after);
 return Object.fromEntries(Object.keys(a).map(k=>[k,b[k]-a[k]]));
}

async function matchedMelee(data,q,log,dir,timing){
 const {auditJourneyAudio}=await import('./journey-audio.mjs');
 const index=q.entries.findIndex(e=>e.formation===401),e=q.entries[index];
 const v=q.victories.find(r=>r.label==='campaign-'+index);
 const returned=q.storyShots.find(s=>s.label==='rescued'&&s.frames>timing.returned);
 check(q.boots===1&&e&&v?.rng&&returned?.state&&q.stack.untouched>32,'Missing melee roundtrip');
 const combat=auditMelee(q,log,true),wipes=meleeWipes(data,log),scene=sceneCosts(log);
 const sound=await auditJourneyAudio(data,dir+'/..',q,log);
 const calls=battleCalls(q.audio,log,e.frames,returned.frames);
 const withoutTime=tag=>traceRows(log,tag).map(r=>r.slice(1));
 const panels=withoutTime('panel'),actions=withoutTime('action');
 const pages=traceRows(log,'page'),raw=traceRows(log,'shadow');
 check(raw.length===pages.length,'Melee OAM count');
 const shadows=wipes.flatMap((_,i)=>meleeShadows(pages.slice(i*74,i*74+74),raw.slice(i*74,i*74+74)));
 check(sound.sparse&&panels.length&&shadows.length===592&&scene.fadeColors===256&&scene.phases?.status,
  'Missing melee HUD, OAM, fade or cost coverage');
 const key=[e.seed,e.party,e.leaderEntry,e.monsters,e.type,e.counts,e.terrain,actions,panels,
  withoutTime('wait'),shadows,pages.map(r=>r.slice(1,4)),traceRows(log,'fade'),
  v.records,v.rng,v.uses,v.counts,v.reward,returned.state,calls];
 const sum=k=>wipes.reduce((n,w)=>n+w.cost[k],0);
 return {key,summary:{seed:e.seed,battle:timing.frames,attacks:combat.length,actions:actions.length,
  panels:panels.length,requests:calls.length,posted:scene.posted,status:scene.phases.status,wipeFrames:sum('frames'),
  wipeDmaMs:+sum('transferMs').toFixed(1),descriptors:sum('descriptors'),wipes}};
}

// Recheck the same spell independently of the outcome of later encounters.
// The full campaign verifier still requires all its own completion gates.
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const dirs=process.argv.slice(2);
 const observed=dirs[0]==='--observed';if(observed)dirs.shift();
 const melee=dirs[0]==='--matched-melee';if(melee)dirs.shift();
 const matched=dirs[0]==='--matched';
 const rescue=matched||dirs[0]==='--through-rescue';
 const audio=rescue||dirs[0]==='--audio';if(audio)dirs.shift();
 check(!(observed&&audio)&&!(melee&&(observed||audio))&&dirs.length===2,'Usage: node tools/battle-cadence.mjs [--observed|--audio|--through-rescue|--matched|--matched-melee] BEFORE_DIR AFTER_DIR');
 const {data}=await input();
 const {auditSewerVolley}=await import('./shrine-audit.mjs');
 const {campaignBossTiming}=await import('./boss-timing.mjs');
 const runs=[];
 for(const dir of dirs){
  const file=dir+'/result.json';
  const q=JSON.parse(await fs.readFile(file,'utf8')),log=await fs.readFile(file+'.audit.log','utf8');
  if(melee){runs.push(await matchedMelee(data,q,log,dir,campaignBossTiming(q,401)));continue;}
  const z=auditCadence(data,q,log);
  const first=z.lcdSteps.find(s=>s.owner===10&&s.request===10);
  const flight=q.storyShots.find(s=>s.label==='sewer-all');
  const entry=q.entries.find(e=>e.formation===401);
  check(q.inputOnly&&q.boots===1&&flight&&first&&entry,'Single-boot controller trace');
  const volley=auditSewerVolley(data,q);
  const key=[volley,flight.state,flight.flight.party,flight.flight.enemies,entry.type,entry.counts,entry.terrain,z.actor,z.damage,z.nesOps];
  if(matched){
   // Compare every published action, ignoring only its LCD timestamp.
   // Check the actual party records again after rewards and field return.
   const victory=q.victories.find(v=>v.label==='campaign-'+q.entries.indexOf(entry));
   const returned=q.storyShots.find(s=>s.label==='rescued');
   const pictures=traceRows(log,'action').map(row=>row.slice(1));
   check(victory?.rng&&returned?.state&&pictures.length&&z.hardware?.length&&z.numberHashes?.length,'Incomplete matched capture');
   key.push(entry.seed,entry.party,entry.leaderEntry,entry.monsters,pictures,
    victory.records,victory.uses,victory.counts,victory.rng,victory.reward,returned.state);
   const {auditJourneyAudio}=await import('./journey-audio.mjs');
   const sound=await auditJourneyAudio(data,dir+'/..',q,log);
   check(sound.sparse&&q.stack.untouched>32,'Paired audio bus and stack reserve');
  }
  const summary={rom:q.romSha256,completedRoute:q.done,battle:campaignBossTiming(q,401).frames,frames:z.gbcFrames,victory:victoryTiming(z.lcdSteps),cast:z.cast,delayTickets:z.delayTickets,transfers:z.transfers,costs:z.costs,producer:z.producer,spellPages:z.spellHashes.length,
   firstPicture:z.frames[0].gbcLcd-first.frame,maxGap:Math.max(...z.frames.map(f=>f.delta))};
  if(matched){summary.seed=entry.seed;summary.actionPages=traceRows(log,'action').length;}
  if(matched&&traceRows(log,'scope').length){
   if(traceRows(log,'select').length){
    const {motion,hands,order,digits,pages,...selection}=selectionTiming(traceRows(log,'select'),traceRows(log,'order'));
    summary.selection=selection;
    key.push(motion,hands,order,digits);
    summary.selection.pages=pages;
   }
   const lcd=splitSewerFrames(traceRows(log,'scope'),z.lcdSteps);
   const panels=traceRows(log,'panel').map(row=>row[1]);
   const waits=traceRows(log,'wait').map(row=>row.slice(1));
   const scripts=traceRows(log,'seed');
   check(panels.length&&scripts.length&&waits.length,'Missing UI or command trace');
   check(waits.length===scripts.length*z.nesWaits.delay,'Unaccelerated action holds');
   for(const [id]of scripts)meleeHolds(waits.filter(r=>r[0]===id).map(r=>[0,...r.map(Number)]),z.nesWaits.delay);
   key.push(panels,waits,scripts,traceRows(log,'page').map(row=>row.slice(1,4)));
   const shadows=traceRows(log,'shadow').map(row=>row.map(Number));
   if(shadows.length){
    summary.wipeTimeline=wipeTimeline(z.frames,first.frame,z.gbcFrames.wipeOwner,shadows);
    key.push(shadows.map(row=>row[2]));
   }
   summary.source=sewerSourcePhases(data,q,scripts,z.lcdSteps);
   summary.palette=z.palette;summary.phases=z.phases;summary.fadeColors=z.fadeColors;
   if(z.fadeColors)key.push(traceRows(log,'fade'));
   summary.lcd=lcd;summary.panels=panels.length;
   check(summary.source.totals.hold===waits.length&&summary.source.actions.at(-1).length===z.nesWaits.script,'Final action replay duration');
   summary.nesWaits=z.nesWaits;
  }
  if(audio){
   // A field song can enter the VM one tick either side of return.
   // Keep --audio strict. The extended comparison includes every call
   // through the same story marker without changing the battle timer.
   const returned=entry.frames+summary.battle;
   const end=rescue?q.storyShots.find(s=>s.label==='rescued'&&s.frames>returned)?.frames:returned;
   check(Number.isSafeInteger(end),'Missing rescue marker');
   const calls=battleCalls(q.audio,log,entry.frames,end);
   summary.requests=calls.length;
   key.push(calls);
  }
  runs.push({key,summary,spell:z.spellHashes,hardware:z.hardware,digits:z.numberHashes,
   actor:z.actor,damage:z.damage,formation:[entry.formation,entry.counts,entry.type,entry.terrain]});
 }
 if(melee){
  check(JSON.stringify(runs[0].key)===JSON.stringify(runs[1].key),'Melee battle, display, sound or return mismatch');
  console.log(JSON.stringify({before:runs[0].summary,after:runs[1].summary},null,2));
 }else if(observed){
  // Play time contributes to the battle seed. Independently replay both
  // sets of numbers, compare only identical published Blizzard artwork.
  const [a,b]=runs;
  check(a.actor===b.actor&&JSON.stringify(a.formation)===JSON.stringify(b.formation)&&
   a.hardware?.length&&JSON.stringify(a.hardware)===JSON.stringify(b.hardware),'Different caster, formation or hardware OAM');
  console.log(JSON.stringify({scope:'Independent 401 battles with matching spell OAM. Damage and turn order may differ.',
   runs:runs.map(({summary,damage})=>({...summary,damage}))},null,2));
 }else{
  check(JSON.stringify(runs[0].key)===JSON.stringify(runs[1].key),'Different party, enemies, caster, damage, NES script or audio requests');
  if(runs.every(r=>r.spell.length))check(JSON.stringify(runs[0].spell)===JSON.stringify(runs[1].spell),'Changed magic source or published OAM');
  if(runs.every(r=>r.hardware)){
   check(JSON.stringify(runs[0].hardware)===JSON.stringify(runs[1].hardware),'Changed hardware spell OAM');
   check(JSON.stringify(runs[0].digits)===JSON.stringify(runs[1].digits),'Changed hardware damage OAM');
  }
  const [before,after]=runs.map(r=>r.summary);
  if(after.selection){
   let common=0;
   for(const [state,hashes] of after.selection.pages){
    const old=before.selection.pages.get(state);
    if(!old)continue;
    common++;
    check(old.size===hashes.size&&[...hashes].every(hash=>old.has(hash)),'Selection hardware OAM mismatch '+state);
   }
   check(common>0,'No matching selection pages');
   for(const s of [before,after]){
    s.selection.common=common;
    s.selection.pages=s.selection.pages.size;
   }
  }
  if(after.lcd)check(JSON.stringify(before.source)===JSON.stringify(after.source),'Source replay mismatch');
  check(after.transfers,'Missing post-change counters');
  const lcdDelta=after.lcd?Object.fromEntries([...Object.keys(after.lcd.totals).map(k=>[k,after.lcd.totals[k]-before.lcd.totals[k]]),
   ['total',after.lcd.total-before.lcd.total]]):undefined;
  console.log(JSON.stringify({lcdDelta,scope:matched?'401 matched commands, action pages, victory and requests through rescued':rescue?'401 timing, request equality through rescued':'401 only, excludes subsequent field and audio checks',before,after,deltaFrames:timingDelta(before,after)},null,2));
 }
}
