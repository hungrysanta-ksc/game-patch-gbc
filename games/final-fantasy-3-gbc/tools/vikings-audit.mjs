import {check} from './source.mjs';
import {stateCpu} from './state-source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {worldDoors} from './story-field-source.mjs';
import {tozusFacilities,urAssets} from './ur-town.mjs';
import {originalTreasure} from './treasure-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {auditWalkingParty} from './campaign-resume.mjs';
import {sourceFieldScroll,sourceJobChange,sourceMenuClear,sourceUnequip} from './field-jobs-source.mjs';
import {miniEntry,springParty} from './tozus-audit.mjs';

const bytes=s=>Buffer.from(s,'hex');
const hp=s=>[0,1,2,3].map(i=>s.readUInt16LE(268+64*i));
const gil=s=>s.readUIntLE(28,3);
const record=(rom,table,id)=>0x50010+rom.readUInt16LE(table+2*id);
const script=(rom,id)=>decodeEvent(rom,rom.readUInt16LE(0x58610+id*2)).commands;

// 8E27 counts eligible guests before charging. The inn's 175 script
// restores HP/MP and clears some conditions, but never invokes DF.
export function lodge(rom,before,keeper=225){
 const c=stateCpu(rom),m=c.m,at=record(rom,0x58210,keeper);
 m.set(before,0x6000);m.set(rom.subarray(at,at+64),0x7b00);
 c.call(0x8e27);
 const fee=m[97]+256*m[98]+65536*m[99];
 check(gil(before)>=fee&&rom[at+1]===175,'Tozus inn script or funds');
 const paid=Buffer.from(before);paid.writeUIntLE(gil(before)-fee,28,3);
 m.set(paid,0x6000);c.banks=[58,59,62,63];
 const stay=script(rom,175);
 check(!stay.some(t=>t.op===0xdf),'Unexpected revival command at the inn');
 for(const {op,operand} of stay){
  if(op===0xd4)c.call(0xb881);
  if(op===0xd5)c.call(0xb862);
  if(op===0xe8){m[0x71]=operand;c.call(0xb7b0);}
 }
 return {fee,state:Buffer.from(m.subarray(0x6000,0x6400))};
}

// Resolve both the NPC and presentation tables. A repeat request must
// select the post-treatment path without removing a second item.
export function clinic(rom,party){
 const c=stateCpu(rom),m=c.m;
 m.set(party,0x6000);
 function select(table,id,entry){
  const at=record(rom,table,id);
  c.banks=[60,61,62,63];m.set(rom.subarray(at,at+64),0x7b00);
  c.call(entry);return m[0x6c];
 }
 const dialogue=select(0x58210,86,0x92f3),use=select(0x58810,23,0x92ee);
 check(m[0x7b00]===86,'Doctor recipient');
 const lines=[],walls=[];
 if(use===182){
  c.banks=[58,59,62,63];
  for(const {op,operand} of script(rom,use)){
   if(op===0xe7||op===0xf2){
    m[0x71]=operand;c.call(op===0xe7?0xb673:0xb6e0);
   }
   if(op===0xf1)lines.push(operand);
   if(op===0xd6||op===0xd7)walls.push(op);
  }
 }
 return {dialogue,use,lines,walls,state:Buffer.from(m.subarray(0x6000,0x6400))};
}

export function sellBook(rom,before){
 const c=stateCpu(rom),m=c.m;c.banks=[60,61,62,63];
 const state=Buffer.from(before);
 check(state[192]===244&&state[224]===1,'Single Blind scroll');
 m.set(state,0x6000);m[0x64]=0;m[0x8e]=0;c.call(0xb248);
 const credit=m[0x61]+256*m[0x62]+65536*m[0x63];
 state[192]=state[224]=0;state.writeUIntLE(gil(before)+credit,28,3);
 return {state,credit};
}

export function purchaseItems(rom,before,id,units=1){
 const c=stateCpu(rom),m=c.m;c.banks=[60,61,62,63];
 const price=rom.readUInt16LE(0x21e10+2*id);
 m[0x7ba8]=price;m[0x7bb0]=price>>8;m[0x7bb8]=0;m[0x64]=units===10?2:0;
 c.call(0xb281);
 const bill=(m[0x7b90]+256*m[0x7b98]+65536*m[0x7ba0])*(units===10?1:units);
 // The ten-pack uses the original discount. Four separate purchases do not.
 const state=Buffer.from(before),bag=state.subarray(192,224);
 const slot=bag.indexOf(bag.includes(id)?id:0);
 check(slot>=0&&state[224+slot]+units<=99&&gil(state)>=bill,'Stock and funds for '+id);
 bag[slot]=id;state[224+slot]+=units;state.writeUIntLE(gil(state)-bill,28,3);
 return {bill,state};
}

export function auditVikings(rom,q,live,sound,plan){
 const shot=l=>{
  const matches=q.storyShots.filter(t=>t.label===l);
  check(matches.length===1,'Unique Viking sample '+l);return matches[0];
 };
 const state=l=>bytes(shot(l).state),field=l=>bytes(shot(l).field);
 const world=(l,x,y)=>shot(l).world&&[x,y].every((v,i)=>((shot(l).origin[i]+field(l)[i]+7)&255)===v);
 const steps=l=>field(l).readUInt16LE(28);
 const leg=labels=>auditWalkingParty(rom,q,labels,'Vikings',()=>3);
 const inn=live?'tozus-lodge':'inn',vault=live?'clinic-vault':'vault';
 const visits={
  ...(live?{'arc-exit':255,'arc-grove':185,'arc-revive-done':185,'arc-restore-done':185,
   'arc-clearing':255,'arc-reentry':43,'arc-village':43}:{}),
  [inn]:46,'tozus-rested':46,'inn-exit':43,'magic-store':47,'bread-store':50,
  clinic:44,ill:44,healed:44,[vault]:45,treasures:45,tunnel:123,'tunnel-west':183,valley:255,hideout:51,vikings:51
 };
 const labels=Object.keys(visits);
 let frame=shot('village').frames;
 for(const [l,map] of Object.entries(visits)){
  const p=state(l);
  check(shot(l).frames>frame&&field(l)[24]===map&&p[11]===3&&
   [258,322,386,450].every(k=>p[k]&8),'Map, Mini and Desch at '+l);
  frame=shot(l).frames;
 }
 let revival,training;
 if(live){
  const start=state('village'),raised=state('arc-revive-done'),full=state('arc-restore-done');
  check(start[322]===0x88&&!hp(start)[1]&&world('arc-exit',95,96)&&world('arc-clearing',92,81),'Arc before the copse');
  leg(['village','arc-exit','arc-grove','arc-revive-text-0']);
  check(shot('arc-revive-text-0').text===750&&springParty(rom,state('arc-revive-text-0'),148).equals(raised)&&
   raised[322]===8&&hp(raised)[1]===1,'E8 3F + DF revive Arc in Mini');
  check(raised.equals(state('arc-restore-text-0'))&&shot('arc-restore-text-0').text===751&&
   springParty(rom,raised,149).equals(full)&&hp(full).every((v,i)=>v===full.readUInt16LE(270+64*i)),'Copse D4 D5');
  leg(['arc-restore-done','arc-clearing','arc-reentry','arc-village']);
  let party=state('arc-village');
  const capacity=party[27];
  for(let i=0;i<3;i++){
   const stripped=sourceUnequip(rom,party,i);
   const job=sourceJobChange(rom,stripped.state,i,5);
   party=sourceMenuClear(rom,job.state);
   check(job.check===0x70&&party.equals(state('passage-mage-'+i)),'9D9B and AB8F Red Mage '+i);
  }
  leg(['passage-mage-2',inn]);
  training={capacity,remaining:party[27]};
  const alt=lodge(rom,start);
  check(alt.state[322]===0x88&&!hp(alt.state)[1],'Lodging alone cannot revive Arc');
  revival={before:hp(start),innOnly:hp(alt.state),after:hp(raised),full:hp(full)};
 }
 const {shops}=urAssets(rom,tozusFacilities);
 for(const [name,map] of [['remedies',46],['spells',47],['bread',50]]){
  const desk=name+'-desk',list=name+'-list';
  check(field(desk)[24]===map&&state(desk).equals(state(list))&&
   shot(desk).screen.oam.startsWith('4708e80f4710e90f4f08ea0f4f10eb0f')&&
   shot(list).screen.oam.startsWith('5f08e80f5f10e90f6708ea0f6710eb0f'),'Counter and list hand '+name);
 }
 const item=shops.find(t=>t.map===46).list[2],purchase=purchaseItems(rom,state('remedies-list'),item);
 check(item===175&&state(inn).equals(state('remedies-list'))&&purchase.state.equals(state('purchase'))&&
  state(live?'passage-potions':'purchase').equals(state('tozus-inn-desk')),'B220/B281 buy one antidote');
 const bed=lodge(rom,state('tozus-inn-desk'));
 check(bed.state.equals(state('tozus-rested'))&&shot('tozus-sleep-text-0').text===227,'8E27 and event 175');
 leg(['tozus-rested','inn-exit','magic-store','spells-list']);
 if(live){
  const stockUp=['supplies','stock'].includes(plan);
  const sale=stockUp?sellBook(rom,state('purchase')):{state:state('purchase'),credit:0};
  if(stockUp)check(sale.state.equals(state('passage-sale')),'B248 Blind sale');
  const potions=purchaseItems(rom,sale.state,shops.find(t=>t.map===46).list[0],stockUp?10:4);
  const id=shops.find(t=>t.map===47).list[1];
  const scrolls=purchaseItems(rom,state('spells-list'),id,4);
  let party=scrolls.state;
  check(potions.state.equals(state('passage-potions'))&&party.equals(state('passage-books')),'Potion and spell purchases');
  training.credit=sale.credit;training.potions=potions.bill;training.scrolls=scrolls.bill;
  training.spells=Array(4).fill(id);
  for(const [i,id] of training.spells.entries()){
   const slot=party.subarray(192,224).indexOf(id);
   check(slot>=0,'Passage scroll '+i);
   const study=sourceFieldScroll(rom,party,i,slot);
   check(study.result===1&&study.state.equals(state('passage-ice-'+i)),'A170 scroll '+i);
   party=study.state;
  }
 }
 leg([live?'passage-ice-3':'spells-list','bread-store','bread-list','clinic','ill']);
 const treated=clinic(rom,state('ill')),again=clinic(rom,state('healed'));
 const lines=[...new Set(q.storyShots.filter(s=>s.label.startsWith('antidote-text-')).map(s=>s.text))];
 check(shot('doctor-text-0').text===613&&treated.dialogue===1&&treated.use===182&&
  lines.join()===treated.lines.join()&&treated.state.equals(state('healed'))&&
  again.dialogue===126&&again.use===14&&again.state.equals(treated.state),'Doctor, treatment and repeat protection');
 check(state('healed').equals(state(vault)),'Secret wall traversal');
 const {groups:g}=makeMapAssets(rom,{verify:false}),loot=[];
 let bag=state(vault);
 for(const side of ['west','east']){
  const l=side+'-treasure-text-0',f=field(l);
  const opened=originalTreasure(rom,bag,0,45,(f[0]+7)&63,(f[1]+8)&63,g);
  check(opened&&opened.state.equals(state(l))&&opened.text===shot(l).text&&
   opened.item===rom[0x3c10+40+loot.length],'EA3D '+side);
  loot.push(opened.item);bag=opened.state;
 }
 check(bag.equals(state('treasures'))&&world('valley',86,92),'Vault contents and west exit');
 const passage=leg(['treasures','tunnel','tunnel-west','valley','hideout','vikings']);
 const fights=q.storyShots.filter(s=>s.label.startsWith('mini-encounter-')&&
  s.frames>shot('treasures').frames&&s.frames<shot('vikings').frames);
 check(fights.length===passage.encounters,'All passage battles recorded');
 for(const s of fights)miniEntry(bytes(s.state),bytes(s.flight.records));
 const route=q.commands.filter(t=>{
  const n=bytes(t.after).readUInt16LE(28);
  return n>steps(live?'arc-village':'village')&&n<=steps('vikings');
 });
 const doors=worldDoors(rom,true);
 const rooms=route.map(s=>bytes(s.after)).filter(f=>f[10]===128&&f[24]!==255).map(f=>{
  const door=doors.find(([w,m,x,y])=>!w&&m===f[24]&&x===f[11]&&y===f[12]);
  check(door,'E2AF room exit '+f[24]);return door[4];
 });
 check(rooms.join()==='46,47,50,44,45,123,183'&&route.every(s=>s.speed===1),'Facility and tunnel order');
 // A continuous stream alone cannot detect a missing event request.
 const calls=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial);
 for(const [a,b,id] of [['tozus-inn-desk','tozus-rested',175],['ill','healed',182]]){
  const expected=script(rom,id).filter(t=>t.op===0xf8).map(t=>t.operand);
  const actual=calls(a,b).filter(t=>[2,4,5].includes(t.op)).map(t=>t.arg);
  check(expected.length&&expected.join()===actual.join(),'F8 music and fades '+id);
 }
 const fx=(a,b)=>calls(a,b).filter(t=>t.op===7).map(t=>t.arg);
 if(live)for(const [spring,id] of [['arc-revive',148],['arc-restore',149]]){
  const expected=script(rom,id).filter(t=>t.op===0xf8).map(t=>t.operand&127);
  check(fx(spring+'-text-0',spring+'-done').join()===expected.join(),'Spring sounds '+id);
 }
 check(fx('ill','healed').includes(88)&&fx(vault,'treasures').join()==='63,63','Wall and both treasure sounds');
 const c=stateCpu(rom);
 c.m.set(state('hideout'),0x6000);c.m[0x4d]=rom[0x401a+51*16];c.call(0xe8ce);
 const song=c.m[0x7f43],last=calls('valley','hideout').filter(t=>t.op===2).at(-1);
 check(c.m[0x7f42]===1&&last?.arg===song,'E8CE conditional hideout music');
 return {labels,revival,training,song,bill:purchase.bill,fee:bed.fee,lines,loot,rooms,passage,steps:steps('vikings')-steps('village'),
  hp:hp(state('vikings')),gil:gil(state('vikings'))};
}
