import {check} from './source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {goldorRoom} from './encounter-catalog.mjs';
import {bossPages} from './shrine-audit.mjs';

import {scriptState} from './story-field-audit.mjs';
import {decodeEvent} from './registry-core.mjs';
import {originalTreasure} from './treasure-source.mjs';
import {auditLandings} from './division-route.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {worldRegion} from './world-source.mjs';
import {sourceJobChange,sourceMenuClear,sourceEquip,sourceUnequip} from './field-jobs-source.mjs';
import {auditWalkingParty} from './campaign-resume.mjs';
import {dialogueWindows} from './kraken-audit.mjs';

const buf=s=>Buffer.from(s,'hex');

// A4F6 constructs the enemy independently of the cartridge. A732 can
// choose a strike without advancing the eight-slot spell script.
export function auditGoldorBattle(data,q,profiles,log){
 const site=goldorRoom(data),c=battleCpu(data,0x18);
 c.m[0x7d6b]=site.monster;c.m.set(physicalRng(data),0x7be3);
 c.a=c.y=0;c.call(0xa4f6);
 const ref=Buffer.from(c.m.subarray(0x7675,0x76b5));
 const shots=q.storyShots.filter(t=>t.label.startsWith('goldor-round-'));
 const index=q.entries.findIndex(e=>e.formation===site.formation);
 const entry=q.entries[index],won=q.victories.find(t=>t.label==='campaign-'+index);
 check(shots.length&&entry.formation===site.formation&&won&&won.frames>shots.at(-1).frames,'Goldor turn boundaries');
 const pages=bossPages(profiles,entry,log,112,'Goldor');
 let cursor=1;
 const rounds=shots.map(({label,frames,flight},i)=>{
  const plan=buf(flight.plan),enemy=buf(flight.enemy),party=buf(flight.party);
  const command=enemy[46],hp=enemy.readUInt16LE(3);
  check(label==='goldor-round-'+i&&(i?frames>shots[i-1].frames:frames>=entry.frames)&&
   plan.length===6&&plan[2]===site.monster&&enemy.length===64&&party.length===256,
   'Goldor turn sequence '+i);
  check(enemy.subarray(55).equals(ref.subarray(55))&&enemy[0]===ref[0]&&
   enemy.readUInt16LE(5)===ref.readUInt16LE(5)&&hp>0&&hp<=ref.readUInt16LE(5)&&
   (i||hp===ref.readUInt16LE(3))&&enemy[18]===ref[18]&&enemy[32]===ref[32],'Goldor enemy record '+i);
  check(command===4||command===ref[55+cursor],'Goldor script '+i);
  if(command!==4)cursor=cursor%8+1;
  check(plan[1]===cursor&&[128,64,32,16].includes(enemy[47])&&enemy[48]===0,'Goldor target and cursor '+i);
  return {frames,hp,command,target:enemy[47],cursor};
 });
 return {...pages,rounds};
}

// B765 borrows 8x16 objects until release. The physical page includes
// all six residual enemy pieces and the transparent half of each pair.
export function auditManorMagic(log){
 const pages=[...log.matchAll(/manor-magic:(\d+):(\d+):(\d+)/g)].map(m=>m.slice(1).map(Number));
 check(pages.every(([,n,k])=>n<=40&&k<=10),'Manor 8x16 hardware limits');
 return {pages:pages.length,advanced:pages.filter(([mode])=>mode===2).length,
  objects:Math.max(0,...pages.map(p=>p[1])),peak:Math.max(0,...pages.map(p=>p[2]))};
}

export function auditVault(data,q,calls){
 const {groups}=makeMapAssets(data,{verify:false});
 const shot=label=>q.storyShots.find(s=>s.label===label);
 const state=label=>buf(shot(label).state);
 const loot=[];
 for(let x=13;x<=24;x++){
  const box=originalTreasure(data,state('box-'+x),3,96,x,22,groups);
  check(box?.tile===125&&box.item===(x===24?3:38)&&box.state.equals(state('opened-'+x))&&
   shot('loot-'+x+'-text-0').text===box.text&&calls('box-'+x,'opened-'+x).split(',').includes('7/'+box.sound),
   'EA3D chest '+x);
  check(!originalTreasure(data,state('vault-done'),3,96,x,22,groups),'Spent chest '+x);
  loot.push(box.item);
 }
 return loot;
}

export async function auditGoldorCampaign(data,q,sound,local,log,profiles,preparation){
 const shot=label=>{
  const s=q.storyShots.find(t=>t.label===label);
  check(s,'Missing shot '+label);return s;
 };
 const state=l=>Buffer.from(shot(l).state,'hex'),f=l=>Buffer.from(shot(l).field,'hex');
 const xy=l=>shot(l).origin.map((o,i)=>(o+f(l)[i]+7)&255);
 const calls=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>[r.op,r.arg].join('/')).join();
 const commands=id=>decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
 const rooms=['manor-road','manor','locked','unlocked','side','corridor','maze','throne'];
 check(rooms.map(l=>f(l)[24]).join()==='255,91,91,91,93,99,97,98'&&rooms.every(l=>f(l)[23]===3),'Goldor room sequence');
 check(xy('manor-road').join()==='184,208','Manor checkpoint');
 check(q.entries.some(e=>e.formation>=287&&e.formation<=291),'Manor ordinary encounter');
 const locked=state('locked');
 check(locked[256+locked[14]]===8&&!(locked[33]&64)&&shot('lock-text-0').text===378&&
  state('unlocked')[33]&64&&!(state('side')[33]&64),'Thief door and one-step permission');
 check(calls('unlocked','side')==='7/18,7/19,2/2','E6F2 unlock, doorway and room audio');
 check(f('vault')[24]===96&&f('hall')[24]===91,'Vault stairs and return');
 const loot=auditVault(data,q,calls);
 const change=(before,i,job)=>sourceMenuClear(data,sourceJobChange(data,before,i,job).state);
 let gear=change(change(state('manor-ready'),0,2),1,2);
 gear=change(sourceUnequip(data,gear,3).state,3,2);
 for(const i of [0,1,3])for(const [slot,id] of [[0,98],[1,115]]){
  const index=gear.subarray(192,224).indexOf(id);
  check(index>=0,'Held armour '+id);
  gear=sourceEquip(data,gear,i,slot,index).state;
 }
 const road=change(sourceUnequip(data,state('manor-exit'),0).state,0,8);
 check(gear.equals(state('manor-jobs'))&&change(sourceUnequip(data,road,1).state,1,8).equals(state('road-jobs')),
  'Actual job costs on both sides of the fight');
 const end=['approach','defeated','free','manor-exit','ship','air'];
 check(end.map(l=>f(l)[24]).join()==='98,98,98,255,255,255'&&end.every(l=>f(l)[23]===3)&&xy('manor-exit').join()==='184,207','Goldor exit');
 const boss=q.entries.filter(e=>e.formation===360);
 check(boss.length===1&&boss[0].monsters.slice(16,18)==='d4'&&q.entries.length>1,'F7 68 and ordinary encounters');
 const pages=prefix=>[...new Set(q.storyShots.filter(s=>s.label.startsWith(prefix)).map(s=>s.text))].join();
 check(pages('goldor-intro-')==='814'&&pages('goldor-end-text-')==='194,195'&&pages('key-text-')==='818,819','Goldor and key texts');
 // BEA4 emits one BC per block before victory. F8 then owns the
 // scene audio, including the silent break between the two speeches.
 const before=shot('goldor-end-text-0').serial;
 const tail=sound.requests.slice(before-17,before).map(r=>r.op+'/'+r.arg);
 check(tail.slice(0,14).every(t=>t==='7/60')&&tail.slice(14).join()==='2/7,2/2,2/61'&&
  calls('goldor-end-text-0','defeated').split(',').filter(t=>t!=='7/89').join()==='7/60,8/127'&&
  calls('before-key','free').split(',').filter(t=>t!=='7/89').join()==='2/23,5/127,2/2','BEA4 and F8 Goldor cue order');
 for(const [start,end,id] of [['goldor-end-text-0','defeated',155],['before-key','free',156]]){
  check(scriptState(data,{fieldWorld:3},state(start),commands(id)).equals(state(end)),'Original event state '+id);
 }
 check(state('defeated')[32]&32&&state('defeated')[40]&2&&!(state('free')[32]&32),'Chain removed only by the key');
 const escape=state('free');
 check(escape[192]===176&&escape[224]===1,'Held escape item');
 escape[192]=escape[224]=0;
 check(escape.subarray(192).equals(state('manor-exit').subarray(192)),'One escape item used');
 check(xy('ship').join()==='169,184'&&f('ship')[79]===3&&f('air')[79]===4,'Enterprise boarding and takeoff');
 const battle=auditGoldorBattle(data,q,profiles,log);
 const magic=auditManorMagic(log);
 const confused=q.storyShots.filter(t=>t.label.startsWith('manor-round-')&&
  [0,64,128,192].some(i=>buf(t.flight.records)[i+2]&32));
 // Pin coverage for the assisted regression route only. Other parties
 // can leave the formation before the enemy confuses a caster.
 if(q.bossRest&&preparation?.level===23)
  check(confused.length&&magic.advanced,'Manor confusion and magic coverage');
 magic.confusedRounds=confused.length;
 const windows=q.storyShots.filter(s=>/^(goldor-intro-|goldor-end-text-|key-text-)/.test(s.label));
 const dialoguePixels=await dialogueWindows(data,q,local,windows);
 // 'saved' still owns the save confirmation, not the field plane.
 const captures=q.storyShots.filter(t=>t.flight?.submitted&&t.label!=='saved');
 const labels=captures.map(s=>s.label);
 const pixels=await auditLandings(data,worldRegion(data,state('resumed')),{home:q.home,storyShots:captures});
 check(pixels===labels.length*160*144&&labels.includes('air')&&labels.includes('vault-done'),'Goldor field captures');
 const walks=[
  ['resumed','swamp','manor-road','manor','vault','box-13'],
  ...Array.from({length:11},(_,i)=>['opened-'+(13+i),'box-'+(14+i)]),
  ['opened-24','vault-done','hall','locked'],
  ['unlocked','side','corridor','maze','throne','manor-ready'],
  [q.bossRest?'challenge':'manor-jobs','approach'],['defeated','before-key'],['road-jobs','ship']
 ].map(leg=>auditWalkingParty(data,q,leg,'Goldor',()=>0));
 check(walks.reduce((n,w)=>n+w.encounters,1)===q.entries.length&&
  walks.reduce((n,w)=>n+w.steps,0)===q.commands.length,'Complete Goldor walk and event battle');
 return {labels,pixels,dialoguePixels,loot,walks,battle,magic};
}
