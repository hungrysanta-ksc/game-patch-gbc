import {sourceCommand} from './battle-command-source.mjs';
import {motionRngTable} from './battle-motion-sprites.mjs';
import {check} from './source.mjs';
import {R,sourceResult} from './battle-result-source.mjs';
import {Q} from './battle-command-cast-source.mjs';

// Controlled battle records for combinations that do not occur reliably
// on one map. Only input fields are writable, before the 8F57 sort.
const foe=(id,mask,flags,...inputs)=>({id,ops:[[4,44,0x90],[4,46,id],[4,47,mask],[4,48,flags],...inputs]});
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

export function auditMixture(data,id,q,main,replay){
 const get=label=>q.menuShots.find(x=>x.label===label),battle=mixtures[id];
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
