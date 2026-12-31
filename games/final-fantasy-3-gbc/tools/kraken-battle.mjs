import {check} from './source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {krakenRoom} from './encounter-catalog.mjs';
import {bossPages} from './shrine-audit.mjs';

const buf=s=>Buffer.from(s,'hex');

// A4F6 constructs the enemy independently of the cartridge. A732 can
// choose a strike without advancing the eight-slot spell script.
export function auditKrakenBattle(data,q,profiles,log){
 const site=krakenRoom(data),c=battleCpu(data,0x18);
 c.m[0x7d6b]=site.monster;c.m.set(physicalRng(data),0x7be3);
 c.a=c.y=0;c.call(0xa4f6);
 const ref=Buffer.from(c.m.subarray(0x7675,0x76b5));
 const shots=q.storyShots.filter(t=>t.label.startsWith('kraken-round-'));
 const entry=q.entries.at(-1),won=q.victories.find(t=>t.label==='campaign-'+(q.entries.length-1));
 check(shots.length&&entry.formation===site.formation&&won&&won.frames>shots.at(-1).frames,'Kraken turn boundaries');
 const pages=bossPages(profiles,entry,log,72,'Kraken');
 let cursor=1;
 const rounds=shots.map(({label,frames,flight},i)=>{
  const plan=buf(flight.plan),enemy=buf(flight.enemy),party=buf(flight.party);
  const next=i+1<shots.length?buf(shots[i+1].flight.party):buf(won.records);
  const command=enemy[46],hp=enemy.readUInt16LE(3);
  check(label==='kraken-round-'+i&&(i?frames>shots[i-1].frames:frames>=entry.frames)&&
   plan.length===6&&plan[2]===site.monster&&enemy.length===64&&party.length===256&&next.length>=256,
   'Kraken turn sequence '+i);
  check(enemy.subarray(55).equals(ref.subarray(55))&&enemy[0]===ref[0]&&
   enemy.readUInt16LE(5)===ref.readUInt16LE(5)&&hp>0&&hp<=ref.readUInt16LE(5)&&
   (i||hp===ref.readUInt16LE(3))&&enemy[18]===ref[18]&&enemy[32]===ref[32],'Kraken enemy record '+i);
  check(command===4||command===ref[55+cursor],'Kraken script '+i);
  if(command!==4)cursor=cursor%8+1;
  check(plan[1]===cursor&&[128,64,32,16].includes(enemy[47])&&enemy[48]===0,'Kraken target and cursor '+i);
  const spent=Array.from({length:4},(_,actor)=>{
   let tier=0;
   for(let j=0;j<8;j++){
    const at=64*actor+7+j,n=party[at]-next[at];
    if(!n)continue;
    check(n===1&&!tier,'One MP charge per caster '+i);
    tier=j+1;
   }
   return tier;
  });
  return {frames,hp,command,target:enemy[47],cursor,spent};
 });
 check(rounds.some(r=>r.spent[0]===3)&&rounds.some(r=>r.spent[1]===3),'Both black mages cast');
 return {...pages,rounds};
}
