import {check} from './source.mjs';
import {stateCpu} from './state-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {sourceFieldScroll,sourceFieldCast,fieldJobAssets} from './field-jobs-source.mjs';
import {auditWalkingParty} from './campaign-resume.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {fightSeed,sourceFight} from './battle-fight-source.mjs';

const members=[0,1,2,3];
const hp=p=>members.map(i=>p.readUInt16LE(268+64*i));
const mask=p=>members.reduce((bits,i)=>bits|((p[258+64*i]&8)?1<<i:0),0);
const event=(rom,id)=>decodeEvent(rom,rom.readUInt16LE(0x58610+id*2)).commands;

// Run the state consumers in script order. DF only gives 1 HP to a
// zero-HP member. It does not supply the D4/D5 recovery of a second visit.
export function springParty(rom,party,id){
 const c=stateCpu(rom),m=c.m;c.banks=[58,59,62,63];m.set(party,0x6000);
 for(const {op,operand} of event(rom,id)){
  switch(op){
   case 0xe8:m[0x71]=operand;c.call(0xb7b0);break;
   case 0xdf:c.call(0xb5fc);break;
   case 0xd4:c.call(0xb881);break;
   case 0xd5:c.call(0xb862);break;
   case 0xf0:case 0xf8:case 0xef:case 0xe2:case 0xff:break;
   default:throw Error('Unexpected spring operation '+op);
  }
 }
 return Buffer.from(m.subarray(0x6000,0x6400));
}

export function miniEntry(p,b){
 check(mask(p)===15&&b.length>=256,'Four Mini records');
 for(const i of members){
  const k=i*64;
  check((b[k+1]&8)&&b.readUInt16LE(k+3)===p.readUInt16LE(k+268)&&
   b.subarray(k+22,k+37).equals(p.subarray(k+288,k+303)),'Mini entry HP and equipment '+i);
 }
}

// Counterfactual only, never writes to the running party. Use the same
// enemy, hand equipment and RNG cursor for both forms. Exclude the run
// command so that A275 cannot be mistaken for the Mini defense penalty.
export function compareMiniHits(rom,p,b){
 miniEntry(p,b);
 const enemy=[4,5,6,7,8,9,10,11].find(k=>b.readUInt16LE(k*64+3)&&!(b[k*64+1]&192));
 check(enemy!==undefined,'Living monster for Mini comparison');
 const table=physicalRng(rom),record=i=>b.subarray(i*64,i*64+64);
 const compare=(i,received)=>{
  const s=fightSeed();
  s.set(record(received?enemy:i));s.set(record(received?i:enemy),64);
  s[46]=s[110]=4;s[138]=s[108]&7;
  const gear=512+i*64;
  s[128]=received?0:p[gear+3];s[129]=received?0:p[gear+5];
  const offset=received?65:1;
  return [0,8].map(bit=>{
   s[offset]=(s[offset]&~8)|bit;
   let sum=0,crits=0;
   for(let n=0;n<256;n+=8){
    const r=sourceFight(rom,s,[17,n,239],table);
    check(r.ok,'Resolved 9E8A strike');
    sum+=r.state.readUInt16LE(169)&0x3fff;
    if(r.state[136])crits++;
   }
   return {sum,crits};
  });
 };
 return members.map(i=>({out:compare(i,false),incoming:compare(i,true)}));
}

export function auditGrove(rom,q,mage,sound){
 const shot=l=>{
  const hits=q.storyShots.filter(s=>s.label===l);
  check(hits.length===1,'Unique grove sample '+l);return hits[0];
 };
 const state=l=>Buffer.from(shot(l).state,'hex'),field=l=>Buffer.from(shot(l).field,'hex');
 const pos=(l,x,y)=>shot(l).world&&[x,y].every((v,i)=>((shot(l).origin[i]+field(l)[i]+7)&255)===v);
 const ordered=['desch','desch-start','grove','revive-done','restore-done','cleanse-done','clearing',
  'learned','closed','mini-target','mini-cast','mini','mini-return','tozus','advice','restricted','protected','village'];
 check(ordered.every((l,i)=>!i||shot(l).frames>shot(ordered[i-1]).frames),'Grove journey order');
 const start=state('desch'),first=field('desch').readUInt16LE(28);
 check(pos('desch-start',90,81)&&start.equals(state('desch-start'))&&start[11]===3&&
  (start[450]&128)&&!hp(start)[3]&&field('desch-start').readUInt16LE(28)===first,'F9 party before revival');
 const last=field('village').readUInt16LE(28);
 const travel=q.commands.filter(t=>{
  const n=Buffer.from(t.after,'hex').readUInt16LE(28);
  return n>first&&n<=last;
 });
 check(travel.length&&travel.every(t=>t.speed===1),'Walking cadence');
 check(field('grove')[24]===185&&pos('clearing',92,81),'Copse and exit');
 let previous='grove';
 for(const [label,id,text] of [['revive',148,750],['restore',149,751],['cleanse',173,749]]){
  const before=label+'-text-0',after=label+'-done';
  check(shot(before).text===text&&field(after)[24]===185&&state(previous).equals(state(before))&&
   springParty(rom,state(before),id).equals(state(after)),'Spring '+label);
  previous=after;
 }
 const restored=state('restore-done');
 check(hp(state('revive-done'))[3]===1&&!(state('revive-done')[450]&128)&&
  hp(restored).every((v,i)=>v===restored.readUInt16LE(270+64*i))&&
  members.every(i=>Array.from({length:8},(_,k)=>304+64*i+2*k).every(k=>restored[k]===restored[k+1])),
  'Revive then full HP/MP');
 const stock=state('clearing'),slot=stock.subarray(192,224).indexOf(247),job=stock[256+64*mage];
 const {masks}=fieldJobAssets(rom);
 check(state(previous).equals(stock)&&slot>=0&&(masks[3*(247-48)+(job>>3)]&(1<<(job&7)))&&
  sourceFieldScroll(rom,stock,mage,slot).state.equals(state('learned'))&&
  (state('learned')[520+64*mage]&32),'A170 Mini scroll and job mask');
 const before=state('mini-target'),after=state('mini-cast'),mp=306+64*mage;
 check(pos('closed',95,96)&&!mask(state('closed'))&&field('closed')[9]===132&&
  !(state('closed')[46]&128)&&pos('mini-target',95,95),'Denied at 84h');
 const magic=sourceFieldCast(rom,before,mage,247,4,...field('mini-target').subarray(14,16));
 check(magic.result&&magic.state.equals(after)&&after[mp]+1===before[mp]&&mask(after)===15&&
  after.equals(state('mini')),'99EB all four at one MP');
 const calls=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial);
 const castSound=r=>r.op===7&&r.arg===(0xdd&127);
 check(calls('mini-target','mini-cast').filter(castSound).length===1&&
  !calls('advice','protected').some(castSound),'Mini confirmation sound only on success');
 const legs=[['desch-start','grove'],['learned','closed','mini-target'],['mini','mini-return','tozus','advice','village']]
  .map(labels=>auditWalkingParty(rom,q,labels,'Tozus',()=>3));
 const fights=q.storyShots.filter(t=>t.label.startsWith('mini-encounter-')&&
  t.frames>shot('mini').frames&&t.frames<shot('mini-return').frames);
 check(fights.length>0&&fights.length===legs[2].encounters,'Natural encounter after transformation');
 const battles=fights.map(t=>{
  const e=q.entries.find(a=>a.frames===t.frames),p=state(t.label),b=Buffer.from(t.flight.records,'hex');
  check(e&&!e.boss&&e.party===t.state&&b.length===768,'Real Mini encounter');
  miniEntry(p,b);return e.formation;
 });
 const entrance=event(rom,20)[0],advice=event(rom,204)[0];
 check(entrance.op===251&&entrance.operand===5&&field('tozus')[24]===43&&(state('tozus')[46]&128)&&
  advice.op===242&&advice.operand===86&&!(state('tozus')[42]&64)&&(state('advice')[42]&64),'FB 05 and F2 86');
 const end=state('village');
 check(['mini-return','tozus','advice','protected','village'].every(l=>mask(state(l))===15)&&
  state('advice').equals(state('restricted'))&&state('protected').equals(state('restricted'))&&
  end[mp]===after[mp]&&end[mp]>0&&field('village')[24]===43&&field('village')[11]===15&&field('village')[12]===12,
  'Town prohibition 77h and village clearing');
 const cures=q.storyShots.filter(s=>s.label.startsWith('cure-before-')&&
  s.frames>shot('mini').frames&&s.frames<shot('tozus').frames).map(s=>{
   const p=state(s.label),next=state(s.label.replace('before','after'));
   // auditCure has already replayed each heal, including the RNG cursor.
   check(mask(p)===15&&mask(next)===15&&p[496]===next[496]+1,'Cure while Mini');
   return {before:hp(p),after:hp(next),mp:next[496]};
  });
 const t=fights[0],comparison=compareMiniHits(rom,state(t.label),Buffer.from(t.flight.records,'hex'));
 return {steps:travel.length,revived:hp(state('revive-done')),restored:hp(restored),mage,job,
  mp:[before[mp],after[mp],end[mp]],battles,cures,comparison,hp:hp(end),
  songs:calls('desch-start','village').filter(r=>r.op===2).map(r=>r.arg)};
}
