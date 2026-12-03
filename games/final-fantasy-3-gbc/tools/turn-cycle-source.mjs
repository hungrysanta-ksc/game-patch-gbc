import {selectionTables,sourceTarget} from './battle-select-source.mjs';
import {check} from './source.mjs';
import {sourceTurn,turnSeed,OP,TURN,NUMBERS} from './battle-turn-source.mjs';
import {sourceCollection,COLLECTION as K} from './battle-collection-source.mjs';
import {commandLoadout,commitCommandLoadout,sourceCommand,sourceCommandStrike,sourceDeath} from './battle-command-source.mjs';
import {sourceResult,R} from './battle-result-source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {numeralReference} from './battle-numerals-source.mjs';
import {contextReference} from './battle-context-source.mjs';
const buffer=h=>Buffer.from(h,'hex');
const equal=(a,b,why)=>{const at=a.findIndex((v,i)=>v!==b[i]);check(a.equals(b),why+'; first byte '+at+' actual='+a[at]+' expected='+b[at]);};
export function auditTurnCycle(rom,log,actual,gb,symbols,{retarget=false,stock=false}={}){
 const count=Number([...log.matchAll(/turn-cycle-count:(\d+)/g)].at(-1)?.[1]);
 const rows=[...log.matchAll(/turn-cycle:([BACTOP]):([^\r\n]+)/g)].slice(-count).map(([,tag,text])=>{
  const [request,phase,...hex]=text.split(':'),[s,f,rng,order,ui,bag,animation,script,call,credit,cover,canonical]=hex.map(buffer);
  check(s.length===828&&f.length===175&&rng.length===4&&(!stock||canonical?.length===1024),'Complete cycle observation');return {tag,request:+request,phase:+phase,s,f,rng,order,ui,bag,animation,script,call,credit,cover,canonical};
 });check(count>0&&rows.length===count,'Every automatic cycle boundary observed');
 const e=actual.entries[0],original=encounterEntryOriginal(rom,e.formation,e.seed,buffer(e.before)),initialCanonical=buffer(e.party),normalize=contextReference(rom);
 let canonical=initialCanonical,stockDebits=0,begin,ordered,previous,pending,poison,turns=0,actions=0,guard=0,poisonTargets=0,removed=0,partyDeaths=0,retargeted=0,attackDeaths=0,physicalActions=0,attackInputs=[],credits=Buffer.alloc(4);
 for(const v of rows){
  if(v.canonical)equal(v.canonical,canonical,'Canonical equipment/character bytes at every action boundary');
  if(v.tag==='B'){
   if(poison){const after=Buffer.from(poison.s);let mask=0;for(let i=0;i<8;i++)if(after[R.dead+i]&128&&after[R.types+i]!==255)mask|=128>>i;
    if(mask){const d=sourceDeath(rom,e.type===136,mask,1,[...after.subarray(R.types,R.types+8)],[...credits]);after.set(d.types,R.types);after[R.remaining]=d.remaining;credits=d.counts;removed++;}
    const result=sourceResult(rom,after,4).state;check(result[R.result]===0,'Fixture continues after original result check');result[R.first]&=8;
    equal(v.s,result,'Poison/death/check/first-flag state before next enemy preparation');equal(v.rng,poison.rng,'Poison/death does not consume RNG');equal(v.credit,credits,'Original poison death credit');
    partyDeaths+=Array.from({length:4},(_,i)=>+(!!(v.s[i*64+1]&128)&&!(poison.before[i*64+1]&128))).reduce((a,b)=>a+b,0);poison=null;
   }
   begin=v;ordered=null;previous=null;
  }else if(v.tag==='O'){
   check(begin&&!ordered,'One confirmation per turn');let b=turnSeed(3);b.set(begin.s);b=sourceTurn(rom,b).state;b[OP]=0;
   const ai=sourceTurn(rom,b,[...begin.rng.subarray(1)],original.table);check(ai.ok,'Original enemy preparation');
   let c=Buffer.alloc(K.bytes);c.set(ai.state.subarray(0,828));c.set(begin.f,K.fight);c.set(begin.bag,K.bag);c[K.ui+1]=255;
   const collect=(op,args=[0,0,0])=>{c[K.op]=op;c.set(args,K.args);const r=sourceCollection(rom,c);check(r.ok,'Original automatic-cycle collector');c=r.state;};
   collect(6);while(c[K.ui+1]===0){if(retarget||stock){const env=Buffer.from([...selectionTables(rom).tables.ff3_target_layouts.subarray(original.layout*8,original.layout*8+8),...c.subarray(R.types,R.types+8),0,1,2,3,...Array.from({length:4},(_,i)=>c[i*64+2]&1),+(e.type===136)]);const initial=sourceTarget(rom,env,Buffer.alloc(11),0,{begin:true}),selected=sourceTarget(rom,env,initial,1);collect(3,[0,4,0]);collect(4,[4,selected[7],selected[8]]);}else{collect(3,[1,5,0]);collect(4,[5,0,0]);}}collect(5);
   equal(v.s,c.subarray(0,828),'Source clear/AI/button selection/confirmation records');equal(v.f,c.subarray(K.fight,K.ui),'Defense restored at next selection');equal(v.ui,c.subarray(K.ui,K.bag),'Source collector state');equal(v.bag,c.subarray(K.bag,K.op),'Reservation return once');
   equal(v.rng,Buffer.concat([begin.rng.subarray(0,1),ai.counters]),'Enemy preparation RNG cadence');
   b=turnSeed(1);b.set(v.s);b.fill(0,TURN,TURN+17);for(let i=0;i<4;i++)b[TURN+13+i]=canonical[280+i*64];
   const o=sourceTurn(rom,b,[...v.rng.subarray(1)],original.table);ordered={bytes:o.state.subarray(TURN,TURN+17),ids:[...o.state.subarray(TURN,TURN+13)],cursor:0,rng:Buffer.concat([v.rng.subarray(0,1),o.counters])};previous=v;turns++;
  }else if(v.tag==='A'){
   check(ordered&&!pending,'Exclusive original action caller');const id=ordered.ids[ordered.cursor++],actor=id&128?(id&7)+4:id;
   check(id!==255&&v.request===actor+1&&v.order[17]===ordered.cursor-1,'Original order automatically dispatched');equal(v.order.subarray(0,17),ordered.bytes,'Resident order and agility match original');const row=turnSeed(5);row.set(previous.s);row[TURN+13]=original.layout;const updated=sourceTurn(rom,row);check(updated.ok,'Original dynamic enemy rows');equal(v.s,updated.state.subarray(0,828),'Canonical records and source enemy rows carried between actions');equal(v.rng,ordered.cursor===1?ordered.rng:previous.rng,'Uninterrupted RNG between actions');
   const s=Buffer.from(v.s),f=Buffer.from(v.f);s[R.actor]=actor;f[135]=s[R.flags];if(actor<4){f[128]=canonical[515+actor*64];f[129]=canonical[517+actor*64];}
   const r=sourceCommand(rom,{s,f,loadout:commandLoadout(canonical,s,actor),jobs:Array.from({length:4},(_,i)=>canonical[256+i*64]),counters:[...v.rng.subarray(1)]},original.table);check(r.ok,'Source ordered command accepted');
   if(actor<4){const next=commitCommandLoadout(canonical,r.loadout,actor);for(const hand of [516,518])if(next[hand+actor*64]!==canonical[hand+actor*64])stockDebits++;canonical=next;}
   pending={...r,rng:Buffer.concat([v.rng.subarray(0,1),r.counters])};if(r.call[0])pending.s=sourceResult(rom,r.s,0,r.counters,original.table).state;
   if(r.call[0]===5)guard++;
   if(r.call[0]===4){
    physicalActions++;const targetValues=Buffer.alloc(16,255),actorValues=Buffer.alloc(16,255);r.f.copy(targetValues,r.f[138]*2,169,171);r.f.copy(actorValues,(actor<4?actor:actor-4)*2,171,173);
    const common={types:Buffer.from(s.subarray(R.types,R.types+8)),attacker:128>>(actor<4?actor:actor-4),targets:r.call[4],hit:r.call[5]};attackInputs.push({...common,enemy:+!!(r.call[3]&64),values:targetValues},{...common,enemy:+(actor>=4),values:actorValues});
    if(r.call[4]!==s[actor*64+47])retargeted++;
    const counters=actor<4?sourceCommandStrike(rom,{formation:e.formation,counts:original.counts,back:e.type===136,actor,target:r.call[2]&7,partyTarget:!(r.call[3]&64),confused:!!(s[actor*64+2]&32),weapons:r.call.subarray(8,10),hits:r.f.subarray(167,169),table:original.table,counters:r.counters}):r.counters;
    pending.rng=Buffer.concat([v.rng.subarray(0,1),counters]);
    let mask=0;for(let i=0;i<8;i++)if(pending.s[R.dead+i]&128&&pending.s[R.types+i]!==255)mask|=128>>i;
    if(mask){const d=sourceDeath(rom,e.type===136,mask,1,[...pending.s.subarray(R.types,R.types+8)],[...credits]);pending.s.set(d.types,R.types);pending.s[R.remaining]=d.remaining;credits=d.counts;attackDeaths++;}
   }
  }else if(v.tag==='C'){
   check(pending,'Command completion matched to dispatch');equal(v.s,pending.s,'Source command and status commit');equal(v.f,pending.f,'Source damage and defense arithmetic');equal(v.call,pending.call,'Source visual command inputs');equal(v.cover,pending.cover,'Source cover masks and per-action reset');equal(v.rng,pending.rng,'Source action RNG');equal(v.credit,credits,'Original action death credit');pending=null;previous=v;actions++;
  }else if(v.tag==='T'){
   check(ordered&&!pending&&ordered.ids[ordered.cursor]===255,'Poison only after every ordered action');equal(v.s,previous.s,'Final action state feeds poison');equal(v.rng,previous.rng,'No extra end-turn RNG');
   const b=turnSeed(4);b.set(v.s);const p=sourceTurn(rom,b);check(p.ok>0,'Fixture has poison numerals');poisonTargets+=p.ok;poison={s:p.state.subarray(0,828),numbers:p.state.subarray(NUMBERS,NUMBERS+32),rng:v.rng,before:v.s};
  }else if(v.tag==='P'){
   check(poison,'Original poison caller before script');equal(v.s,poison.s,'Whole party/enemy poison records');equal(v.animation.subarray(48,80),poison.numbers,'All original poison numerals submitted');equal(v.rng,poison.rng,'Poison consumes no RNG');check(v.script[0]===5&&v.script[1]===23&&v.script[9]===65&&v.animation[2]===64,'Original poison message/script/numeral sides');
   for(let i=0;i<4;i++){const projected=normalize(2,Buffer.from([v.s[i*64+1],v.s[i*64+2],0,0,0,0,0,0])).state;equal(v.animation.subarray(24+i*2,26+i*2),projected.subarray(2,4),'Post-poison normalized display');}
  }
 }
 check(turns===2&&!pending&&!poison,'Two complete automatic turns and next selection');
 const numbers=auditPoisonNumbers(rom,log,gb,symbols);check(numbers.groups===4&&numbers.frames===128,'Both sides retain all 32 source waits in both turns');
 const attackNumbers=(retarget||stock)?auditPoisonNumbers(rom,log,gb,symbols,'turn-attack-number',attackInputs):null;
 if(retarget||stock)check(attackNumbers.groups===physicalActions*2&&attackNumbers.renderedGroups===physicalActions&&attackNumbers.frames===physicalActions*32,'All automatic attack numerals retained');
 if(retarget)check(retargeted>=3&&attackDeaths===1,'First attack kills selected target; later reservations retarget during actual turns');
 if(stock)check(stockDebits===4,'Each equipped arrow/shuriken consumed exactly once; next attack has no remaining ammunition');
 return {stockDebits,canonical:stock?canonical.toString('hex'):undefined,turns,actions,guard,retargeted,attackDeaths,physicalActions,attackNumbers,poisonTargets,removedGroups:removed,partyDeaths,...numbers};
}
export function auditPoisonNumbers(rom,log,gb,symbols,label='turn-number',inputs=null){
 const get=(name,offset,n)=>{const a=symbols[name],at=(a>>>16)*16384+(a&16383)+offset;check(Number.isInteger(a),'Linked number resource '+name);return gb.subarray(at,at+n);};
 const count=Number([...log.matchAll(new RegExp(label+'-count:(\\d+)','g'))].at(-1)?.[1]),rows=[...log.matchAll(new RegExp(label+':([NFX]):([^\\r\\n]+)','g'))].slice(-count);
 check(count>0&&rows.length===count,'All poison picture observations');let active,groups=0,emptyGroups=0,frames=0,maxObjects=0,maxLine=0;
 for(const [,tag,text]of rows){const args=text.split(':');if(tag==='N'){
   check(!active,'Exclusive poison numeral group');const profile=+args[0],a=buffer(args[1]),party=buffer(args[2]),seed=Buffer.from(get('effect_seeds',profile*96,96));a.copy(seed,0,48,64);a.copy(seed,16,40,48);party.copy(seed,40,0,8);seed[48]=a[89];
   if(inputs){const q=inputs[groups];check(q,'Every numeral call has an original command');equal(a.subarray(48,64),q.values,'Original damage value at actual retarget slot');equal(a.subarray(40,48),q.types,'Original pre-death target population');check(a[89]===q.enemy&&a[10]===q.attacker&&a[11]===q.targets&&a[12]===q.hit,'Original numeral side and physical command masks');}
   active={seed,expected:numeralReference(rom,seed),frames:[],base:buffer(args[3]),anchors:get('effect_anchors',profile*16,16)};
  }else if(tag==='F'){check(active,'Poison picture owner');active.frames.push(args.map(buffer));}
  else{check(active,'Poison completion');check(active.frames.length===active.expected.length-1,'Every original numeral wait');if(active.frames.length===0)emptyGroups++;
   for(let i=0;i<active.frames.length;i++){const [raw,oam,tiles]=active.frames[i],expected=active.expected[i];const n=expected.state[91];equal(raw.subarray(0,n*4),expected.oam.subarray(0,n*4),'Unabridged source poison number OAM');equal(tiles,get('effect_tiles',0,528),'Original poison numeral glyphs');
    let slot=0;const digits=[];const enemy=active.seed[48],back=active.seed[49];
    for(let g=0;g<n/4;g++){if(enemy)while(active.seed[16+slot]===255)slot++;else slot=g;const q=raw.subarray(g*16,g*16+16);let dx=enemy?active.anchors[slot*2]-q[3]:back?-16:-80;let dy=enemy?active.anchors[slot*2+1]-(active.seed[32+slot]+1):10+slot*24-(44+slot*28);
     if(!enemy){const xs=[0,1,2,3].filter(j=>q[j*4+1]&&q[j*4]<239).map(j=>q[j*4+3]+dx);if(xs.length){if(Math.min(...xs)<0)dx-=Math.min(...xs);else if(Math.max(...xs)>152)dx-=Math.max(...xs)-152;}}
     const y=Math.max(0,Math.min(136,q[0]+dy+1))+16;
     for(let j=0;j<4;j++)if(q[j*4+1]&&q[j*4]<239){const p=Buffer.from([y,q[j*4+3]+dx+8,223+q[j*4+1]-0x56,3]);digits.push(p);}if(enemy)slot++;
    }
    const expectedOam=Buffer.from(active.base);if(digits.length>8){expectedOam.fill(0);const retained=Array.from({length:40},(_,j)=>active.base.subarray(j*4,j*4+4)).filter(p=>p[0]);Buffer.concat([...digits,...retained]).copy(expectedOam);}else Buffer.concat(digits).copy(expectedOam);
    equal(oam,expectedOam,'All poison digits AND retained party dots reach physical DMA');
    maxObjects=Math.max(maxObjects,Array.from({length:40},(_,j)=>+!!oam[j*4]).reduce((a,b)=>a+b,0));for(let y=0;y<144;y++){let n=0;for(let j=0;j<40;j++)if(oam[j*4]&&y>=oam[j*4]-16&&y<oam[j*4]-8)n++;check(n<=10,'Poison scanline capacity');maxLine=Math.max(maxLine,n);}
   }groups++;frames+=active.frames.length;active=null;
  }
 }check(!active,'Completed poison numeral owners');if(inputs)check(groups===inputs.length,'Every original numeral-side call observed');return {groups,renderedGroups:groups-emptyGroups,emptyGroups,frames,maxObjects,maxLine};
}
