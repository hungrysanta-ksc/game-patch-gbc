import {enemyWaveAssets} from './battle-magic-assets.mjs';
import {sourceCommand} from './battle-command-source.mjs';
import {motionRngTable} from './battle-motion-sprites.mjs';
import {check} from './source.mjs';
import {R,sourceResult} from './battle-result-source.mjs';
import {Q} from './battle-command-cast-source.mjs';

// Controlled battle records for combinations that do not occur reliably
// on one map. Only input fields are writable, before the 8F57 sort.
const foe=(id,mask,flags,...inputs)=>({id,ops:[[4,44,0x90],[4,46,id],[4,47,mask],[4,48,flags],...inputs]});
// The key is the ally's menu choice, not the opponent's attack ID.
export const splitProbe={4:foe(56,64,0,[5,56,79],[5,3,224],[5,4,46])};
export const specials={
 4:foe(56,64,0),9:foe(62,64,0,[4,16,99],[1,19,0]),10:foe(65,240,64),
 11:foe(66,240,64),12:foe(70,64,0,[4,16,99],[1,19,0],[5,44,145],[5,46,78],[5,47,64],[5,48,128]),
 24:foe(71,240,64,[4,16,99],[1,19,0]),25:foe(74,240,64),
 26:foe(58,240,64,[5,44,145],[5,46,67],[5,47,64],[5,48,0],[5,3,32],[5,4,0]),38:foe(57,240,64),49:foe(59,240,64),
 52:foe(68,64,0,[4,16,99],[1,19,0]),54:foe(69,64,0,[4,16,99],[1,19,0])
};
export const mixtures={
 4:foe(46,64,0,[4,16,99],[1,19,0]),                    // Raise + Toad
 9:foe(12,128,128,[5,18,128]),                          // Reflect on own side, Drain vs undead
 10:foe(38,128,128,[4,18,128],[4,19,0]),                // enemy self-heal reverses
 11:foe(30,64,0,[1,36,153]),                             // resisted status, Esuna
 12:foe(49,240,64,[1,38,1],[2,38,1],[3,32,16],[4,32,16],[5,32,16]),
 24:foe(47,64,0,[4,16,99],[1,19,0]),                    // controlled Mini
 25:foe(49,240,64,[0,38,1],[1,36,1],[1,32,16],[2,32,16]),
 26:foe(2,240,64,[1,32,2],[2,36,1]),                    // Meteor and Protect
 38:foe(61,240,64,[1,32,64],[2,36,1],[2,32,64]),          // enemy earthquake
 49:foe(38,128,128,[4,38,1],[4,18,128],[4,19,0]),        // party Fire returns, undead Cure
 51:foe(47,64,0,[4,16,99],[1,19,0]),                    // Sleep cancels Mini before its turn
 52:foe(49,128,128,[4,2,32],[4,38,1],[4,19,0]),         // same side, no reflect
 54:foe(46,64,0,[4,16,99],[1,19,0],[1,36,32])           // toggle is not a status attack
};
const buf=s=>Buffer.from(s,'hex');
export function checkCommit(data,q,step,{ref}){
 const after=q.menuShots.find(t=>t.label==='job-commit-'+step.serial),record=buf(after.records);
 const source=sourceResult(data,ref.state.subarray(0,Q.cast),0);
 check(source.ok,'9369 status consumer');
 const diffs=Array.from(record,(x,i)=>x!==source.state[i]&&(i<808||i===R.near)?i:-1).filter(i=>i>=0);
 check(!diffs.length,'9369 '+step.serial+' differences '+diffs.slice(0,10).map(i=>[i,record[i],source.state[i]]));
 const mask=ref.reflect[0],shown=buf(step.reflect);
 check(shown[0]===mask&&shown.subarray(1).every((v,i)=>!(mask&(128>>i))||v===ref.reflect[i+1]),'B9FA redirects');
 const numbers=buf(step.animation).subarray(48,80);
 return {serial:step.serial,redirect:mask,hit:buf(step.call)[5],second:numbers.subarray(16).some(b=>b!==255)};
}

export function auditMixture(data,id,q,main,replay,collection=mixtures){
 const get=label=>q.menuShots.find(x=>x.label===label),battle=collection[id];
 const start=get('mixed-ready'),prior=get('job-queued-3'),expected=buf(prior.records);
 for(const [slot,k,v] of battle.ops)expected[slot*64+k]=v;
 check(expected.equals(buf(start.records))&&start.rng===prior.rng&&start.canonical===prior.canonical,'Mixture inputs');
 const actions=q.menuShots.filter(t=>t.label.startsWith('job-execute-'));
 const actor=t=>buf(t.records)[R.actor],enemy=actions.find(t=>actor(t)===4),hero=actions.find(t=>actor(t)===0);
 check(enemy&&hero&&get('job-next'),'Mixed turn incomplete');
 const player=checkCommit(data,q,hero,main),others=[];
 for(const s of actions)if(actor(s)>4&&buf(s.call)[0]===20){
  const spell=buf(s.call)[6]&127;
  others.push({spell,...checkCommit(data,q,s,replay(s,spell))});
 }
 const committed=t=>buf(get('job-commit-'+t.serial).records),before=buf((get('job-commit-'+(enemy.serial-1))??start).records);
 if(id===51){
  const prev=get('job-commit-'+(enemy.serial-1)),rng=buf(prev.rng),s=Buffer.from(before);
  s[R.actor]=4;
  const src=sourceCommand(data,{s,f:Buffer.alloc(175),counters:rng.subarray(1)},motionRngTable(data,rng[0]*2));
  check(src.ok&&before[302]===47&&(before[258]&64)&&src.call[0]===1&&src.call.equals(buf(enemy.call))&&
   src.counters.equals(buf(enemy.rng).subarray(1))&&src.s.subarray(0,800).equals(buf(enemy.records).subarray(0,800))&&
   !get('mixed-name-'+enemy.serial)&&!get('mixed-body-'+enemy.serial),'9E84 cancelled Mini');
  return {spell:47,player,others,cancelled:true};
 }
 check(buf(enemy.call)[0]===20&&buf(enemy.call)[6]===(128|battle.id)&&get('mixed-name-'+enemy.serial),'Enemy spell name '+battle.id);
 const second=replay(enemy,battle.id),monster=checkCommit(data,q,enemy,second);
 const after=committed(enemy),body=get('mixed-body-'+enemy.serial);
 if(collection===splitProbe){
  const strike=actions.find(t=>actor(t)===1);
  check(strike&&buf(strike.call)[0]===4&&buf(strike.call)[2]===129,'Fight target '+strike?.call);
  check(buf(strike.messages).includes(111)&&get('mixed-appear-'+strike.serial),'BF53 split after impact '+strike.messages);
  const now=buf(get('job-next').records);
  check(now[R.types+2]===2&&!now[R.dead+2]&&now.readUInt16LE(387)>0,'Missing divided monster');
  return {spell:battle.id,split:true,player,monster,others};
 }
 if(collection===specials){
  check(body&&monster.hit,'Missing enemy picture '+battle.id);
  const impact=get('mixed-impact-'+enemy.serial);
  if([65,66].includes(battle.id)){
   const wave=get('mixed-wave-'+enemy.serial),a=enemyWaveAssets(data),beam=battle.id===66;
   check(impact&&wave&&(wave.screen.lcdc&4)&&buf(wave.screen.oam)[3]===11,'Missing tall wave '+battle.id);
   const at=buf(wave.rng)[0]*864,tiles=beam?a.beam_tiles:a.sea_tiles.subarray(at,at+864);
   check(buf(wave.screen.vram).subarray(8192,8192+tiles.length).equals(tiles)&&
    buf(wave.screen.objPalette).subarray(24,32).equals(beam?a.beam_ink:a.sea_ink),'Wave VRAM or palette');
  }
  if(id===12){
   const copy=others.find(x=>x.spell===78);
   check(copy&&get('mixed-name-'+copy.serial)&&get('mixed-appear-'+copy.serial)&&
    buf(get('job-next').records)[R.types+2]===2,'B9A0 clone and B93A publication');
  }
  if(id===26)check(others.some(x=>x.spell===67)&&buf(get('job-next').records)[R.types+1]===255,'B51F self destruction');
  // No input editing has taken place at the surprise-round boundary.
  const summon=q.menuShots.find(t=>t.label.startsWith('job-surprise-')&&buf(t.call)[6]===200&&buf(t.call)[0]===20);
  const reserve=summon&&buf(summon.call)[4];
  if(summon)check(reserve>=1&&reserve<=3&&buf(get('job-ambush').records)[R.types+1]===255&&
   buf(prior.records)[R.types+1]===reserve,'B936 natural reserve');
  return {spell:battle.id,player,monster,others,extended:!!impact,reserve};
 }
 check(body||(!monster.hit&&id===11),'Missing enemy picture');
 if(id===4||id===25)check(!(committed(hero)[193]&128)&&committed(hero).readUInt16LE(195)>0,'Resurrection');
 if(id===4||id===54||id===24)check(after[65]&(id===24?8:32),'Ally form at 9369');
 if(id===9)check(after[294]===1&&player.second&&buf(hero.animation).readUInt16LE(50)&32768,'Undead Drain inversion');
 if(id===10||id===49)check(after.readUInt16LE(259)<before.readUInt16LE(259),'Undead healing damage');
 if(id===11)check(!monster.hit&&after[66]===before[66],'Resistance');
 if(id===12||id===25)check(monster.redirect===(id===12?96:128)&&monster.second,'Missing split reflection');
 if(id===12)check(after[102]===0&&after[166]===0,'Reflect charges');
 if(id===25)check(buf(enemy.animation).readUInt16LE(50)&32768,'Absorbed hit');
 if(id===49)check(player.redirect&&player.second,'Player rebound');
 if(id===52)check(!monster.redirect&&after[294]===1&&after.readUInt16LE(259)<before.readUInt16LE(259),'Confused same-side cast');
 return {spell:battle.id,player,monster,others,cancelled:false};
}

/** Summary of controlled reservations. Never merge these counts into
 * controller-only route or ordinary spell coverage. */
export function specialProof(proof,sha,mixed,split){
 const reaction=split.results[0];
 check(split.verified&&split.romSha256===sha&&split.results.length===1&&reaction.mixture.split&&
  reaction.exit==='choice'&&reaction.sampledLine<=10&&reaction.stack>0&&reaction.timerSpreadMs<0.5&&
  reaction.sfx>0&&reaction.writes>0,'Missing BF53 reaction');
 const expected=new Set(Object.keys(specials).map(Number)),ids=new Set(),rows=proof.results;
 check(proof.verified&&proof.romSha256===sha&&rows?.length===expected.size,'Stale special evidence');
 for(const r of rows){
  const m=r.mixture;
  check(expected.delete(r.id)&&m?.spell===specials[r.id].id&&r.formation===327&&r.owner===29&&
   r.exit==='choice'&&r.mp.join()==='4,4,4,3,3'&&r.window.selectable===1&&r.queued.id===r.id&&
   r.frames>0&&r.stack>0&&r.sampledLine>0&&r.sampledLine<=10&&r.writes>0&&r.sfx>0&&
   r.timerSpreadMs>=0&&r.timerSpreadMs<0.5,'Invalid special evidence '+r.id);
  check(m.monster.hit>0&&m.monster.serial>0&&m.player.serial>0&&m.monster.serial!==m.player.serial,'Missing commands');
  if(m.spell===65||m.spell===66)check(m.extended,'Missing wave');
  ids.add(m.spell);
  if(m.reserve)ids.add(72);
  for(const other of m.others)if(other.spell===67||other.spell===78)ids.add(other.spell);
 }
 mixedProof(mixed,sha);
 check(mixed.results.some(r=>r.mixture.spell===61&&r.mixture.monster.hit),'Missing Quake');
 ids.add(61);
 const attacks=[...ids].sort((a,b)=>a-b);
 check(attacks.join()==='56,57,58,59,61,62,65,66,67,68,69,70,71,72,74,78','A4F6 coverage');
 const total=k=>rows.reduce((sum,r)=>sum+r[k],0);
 return {attacks,splitFrames:reaction.frames,cases:rows.length,frames:total('frames'),effects:total('sfx'),apuWrites:total('writes'),
  stackMargin:Math.min(...rows.map(r=>r.stack)),sampledLine:Math.max(...rows.map(r=>r.sampledLine)),
  maxSpreadMs:Math.max(...rows.map(r=>r.timerSpreadMs))};
}
export function mixedProof(proof,sha){
 const rows=proof.results,expected=new Set(Object.keys(mixtures).map(Number));
 check(proof.verified&&proof.romSha256===sha&&rows?.length===expected.size,'Stale mixed evidence');
 let allies=0,enemies=0,cancelled=0,reflected=0;
 for(const r of rows){
  const m=r.mixture;
  check(expected.delete(r.id)&&m?.spell===mixtures[r.id].id&&r.formation===327&&r.owner===29&&
   r.exit==='choice'&&r.mp.join()==='4,4,4,3,3'&&r.window.selectable===1&&r.queued.id===r.id&&
   r.frames>0&&r.stack>0&&r.sampledLine>0&&r.sampledLine<=10&&r.writes>0&&r.sfx>0&&
   r.timerSpreadMs>=0&&r.timerSpreadMs<0.5,'Invalid mixed evidence '+r.id);
  check(m.cancelled===(r.id===51)&&m.cancelled===!m.monster&&m.player.serial>0&&Array.isArray(m.others),'Missing action');
  const foe=m.cancelled?m.others:[m.monster,...m.others];
  const order=new Set([m.player.serial]);
  for(const x of foe){
   check(x.serial>0&&!order.has(x.serial),'Missing or duplicate enemy action');
   order.add(x.serial);
  }
  allies++;enemies+=foe.length;cancelled+=+m.cancelled;
  const mask=r.id===12?96:r.id===25?128:0;
  if(!m.cancelled)check(m.monster.redirect===mask&&(!mask||m.monster.second),'Enemy reflection');
  if(r.id===11)check(!m.monster.hit,'Status resistance');
  if(r.id===49)check(m.player.redirect&&m.player.second,'Player reflection');
  for(const a of [m.player,...foe])for(let b=a.redirect;b;b>>>=1)reflected+=b&1;
 }
 const total=k=>rows.reduce((sum,r)=>sum+r[k],0);
 return {cases:rows.length,allies,enemies,cancelled,reflected,frames:total('frames'),effects:total('sfx'),apuWrites:total('writes'),
  stackMargin:Math.min(...rows.map(r=>r.stack)),sampledLine:Math.max(...rows.map(r=>r.sampledLine)),
  maxSpreadMs:Math.max(...rows.map(r=>r.timerSpreadMs))};
}
