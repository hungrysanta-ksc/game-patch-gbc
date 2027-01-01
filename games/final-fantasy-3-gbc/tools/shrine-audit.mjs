import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {medusaRoom,sewerRescue} from './encounter-catalog.mjs';
import {rewardTables} from './battle-victory-source.mjs';
import {check} from './source.mjs';
import {stateCpu} from './state-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {originalTreasure} from './treasure-source.mjs';
import {sourceFieldScroll,sourceMenuClear,sourceFieldCast,sourceEquip,sourceUnequip,sourceJobChange} from './field-jobs-source.mjs';
import {originalSelectionView} from './battle-select-view-source.mjs';
import {auditWalkingParty} from './campaign-resume.mjs';
import {miniEntry,springParty} from './tozus-audit.mjs';
import {lodge,purchaseItems} from './vikings-audit.mjs';
import {urAssets} from './ur-town.mjs';

const unpack=s=>Buffer.from(s,'hex');
const gil=p=>p.readUIntLE(28,3);
const hp=p=>[0,1,2,3].map(i=>p.readUInt16LE(268+64*i));
const ops=(r,id)=>decodeEvent(r,r.readUInt16LE(0x58610+id*2)).commands;

export function selector(r,p,table,id){
 const c=stateCpu(r),m=c.m;
 m.set(p,0x6000);
 const at=0x50010+r.readUInt16LE(table+2*id);
 m.set(r.subarray(at,at+64),0x7b00);
 if(table===0x58890)c.call(0x9274);
 c.call(table===0x58810?0x92ee:table===0x58210?0x92f3:0x9319);
 return m[0x6c];
}

// Only the persistent operations in these scripts are applied to the
// reference copy. F7, dialogue, sound and movement are checked separately.
export function eventState(r,p,id){
 const c=stateCpu(r),m=c.m;
 c.banks=[58,59,62,63];m.set(p,0x6000);
 const calls={0xf2:0xb6e0,0xf4:0xb6ea,0xf5:0xb6ef,0xf6:0xb6f4,0xe7:0xb673};
 for(const {op,operand} of ops(r,id)){
  if(op===0xf7)break;
  if(calls[op]){m[0x71]=operand;c.call(calls[op]);}
 }
 return Buffer.from(m.subarray(0x6000,0x6400));
}

function samples(q){
 const first=q.storyShots.findIndex(t=>t.label==='vikings');
 const shots=q.storyShots.slice(first<0?0:first);
 function shot(label){
  const matches=shots.filter(s=>s.label===label);
  check(matches.length===1,'Unique shrine sample '+label);
  return matches[0];
 }
 return {shot,shots,state:l=>unpack(shot(l).state),field:l=>unpack(shot(l).field)};
}

export function harbor(r,q,sound){
 const {shot,state,field}=samples(q);
 const before=state('viking-spring'),raised=state('viking-revived');
 check(before[322]===136&&hp(before)[1]===0&&selector(r,before,0x58210,206)===148&&
  before.equals(state('arc-again-text-0'))&&shot('arc-again-text-0').text===750&&
  springParty(r,before,148).equals(raised)&&raised[322]===8&&hp(raised)[1]===1,'CE revives Arc in Mini');
 const fx=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).filter(t=>t.op===7).map(t=>t.arg);
 check(fx('viking-spring','viking-revived').join()==='80,81'&&
  fx('viking-west','viking-fired').slice(-3).join()==='76,88,88','Spring and 147 cannon sounds');
 const {groups:g}=makeMapAssets(r,{verify:false});
 let party=state('viking-fired');
 const loot=[];
 for(const key of ['bolt','flame','ice']){
  const label=key+'-book-text-0',f=field(label);
  const open=originalTreasure(r,party,0,52,(f[0]+7)&63,(f[1]+6)&63,g);
  check(open&&open.state.equals(state(label))&&open.text===shot(label).text,'EA3D '+key);
  party=open.state;loot.push(open.item);
 }
 check(loot.join()==='237,235,236'&&party.equals(state('viking-books')),'All three spell chests');
 const {shops}=urAssets(r,[54]);
 for(const [k,id] of [['items',227],['magic',234]]){
  const prefix='viking-'+k;
  check(shops.some(t=>t.id===id)&&shot(prefix+'-desk').screen.oam.startsWith('4708e80f4710e90f4f08ea0f4f10eb0f')&&
   shot(prefix+'-list').screen.oam.startsWith('5f08e80f5f10e90f6708ea0f6710eb0f')&&
   state(prefix+'-desk').equals(state(prefix+'-list')),'Viking merchant '+id);
 }
 party=state('viking-items-list');
 const start=gil(party);
 for(const id of [236,9,36]){
  const c=stateCpu(r),m=c.m,slot=party.subarray(192,224).indexOf(id);
  check(slot>=0&&party[224+slot]===(id===36?10:1),'Sale quantity '+id);
  c.banks=[60,61,62,63];m.set(party,0x6000);m[0x64]=+(id===36);m[0x8e]=slot;c.call(0xb248);
  party[192+slot]=party[224+slot]=0;
  party.writeUIntLE(gil(party)+m[97]+256*m[98]+65536*m[99],28,3);
  check(party.equals(state('viking-sold-'+id)),'B248 '+id);
 }
 const potion=purchaseItems(r,party,shops.find(s=>s.id===227).list[0],10);
 check(potion.state.equals(state('viking-stock'))&&potion.state.equals(state('viking-magic-list')),'B281 Viking potions');
 const book=purchaseItems(r,potion.state,shops.find(s=>s.id===234).list[3],1);
 check(book.state.equals(state('viking-scrolls')),'B281 Thunder');
 let taught=book.state;
 {
  const i=0,slot=taught.subarray(192,224).indexOf(242);
  check(slot>=0,'Thunder in stock');
  const study=sourceFieldScroll(r,taught,i,slot);
  check(study.result===1&&study.state.equals(state('viking-study-'+i)),'A170 Thunder '+i);
  taught=study.state;
 }
 const bed=lodge(r,state('viking-inn-desk'),224),full=state('viking-rested');
 check(taught.equals(state('viking-inn-desk'))&&bed.fee===40&&bed.state.equals(full)&&
  shot('viking-sleep-text-0').text===227&&hp(full).every((v,i)=>v===full.readUInt16LE(270+64*i)),'224 / 8E27 inn');
 const calls=sound.requests.slice(shot('viking-inn-desk').serial,shot('viking-rested').serial);
 check(calls.filter(t=>t.op!==7).map(t=>t.op+'-'+t.arg).join()==='5-127,2-0,4-126','Sleep and resume');
 return {raised:hp(raised),rested:hp(full),loot,start,credit:gil(party)-start,potions:potion.bill,books:book.bill,fee:bed.fee,remaining:gil(full)};
}

export function shrineEvents(r,q){
 const {shot,shots,state,field}=samples(q);
 const key=(l,table,id)=>selector(r,state(l),table,id);
 const at=(l,x,y)=>shot(l).world&&[x,y].every((v,i)=>((shot(l).origin[i]+field(l)[i]+7)&255)===v);
 check(at('north',83,80)&&at('coast',73,72)&&at('port',83,80),'Shrine landings');
 check(key('statue',0x58890,37)===63&&shot('enter-text-0').text===26&&state('statue').equals(state('cave')),
  '9274, 9319 and FA 97');
 const rats=q.entries.filter(e=>e.formation===79);
 check(rats.length===1,'Unique F7 rat');
 const rat=rats[0],i=q.entries.indexOf(rat),end=q.shots.find(s=>s.label==='return'&&s.cycles===i+1);
 check(key('rat',0x58210,105)===128&&shot('rat-line-0').text===651&&shot('rat').frames<rat.frames&&
  eventState(r,state('rat'),128).equals(unpack(rat.party))&&end.result===64&&end.party===shot('victory').state&&
  end.frames<shot('victory').frames,'F5 105, F7 79, victory and F4 106');
 check(key('victory',0x58210,106)===129&&shot('eye-text-0').text===652&&
  eventState(r,state('victory'),129).equals(state('jewel')),'Separate pickup at object 106');
 check(key('back-statue',0x58890,37)===203&&shot('prompt-text-0').text===173&&
  state('back-statue').equals(state('offer'))&&key('offer',0x58810,3)===176,'Return prompt and Eye recipient');
 const texts=[...new Set(shots.filter(t=>t.label.startsWith('restore-eye-text-')).map(t=>t.text))];
 check(texts.join()==='133,134,135'&&eventState(r,state('offer'),176).equals(state('fang'))&&
  key('fang',0x58890,37)===0,'Water Fang, Eye removal and switch 24');
 check(key('north',0x58210,99)===1&&key('return',0x58210,99)===2&&shot('captain-text-0').text===637&&
  key('north',0x58890,6)===22&&key('port',0x58890,6)===0,'Captain and sea gate');
 const ship=state('port');
 check(ship[0]===1&&at('enterprise',ship[1],ship[2])&&field('enterprise')[79]===3&&
  at('open-sea',79,75)&&field('open-sea')[79]===3,'Board the saved Enterprise and cross 86h');
 return rat;
}
function visit(q,visits,begin){
 const {shot,state,field}=samples(q);
 let frame=shot(begin).frames;
 for(const [label,map] of Object.entries(visits)){
  const p=state(label);
  check(shot(label).frames>frame&&field(label)[24]===map&&p[11]===3&&
   [258,322,386,450].every(k=>p[k]&8),'Mini, guest and order '+label);
  frame=shot(label).frames;
 }
 return Object.keys(visits);
}
function changedSize(r,q,label,small){
 const {state,field}=samples(q);
 const prev=state(label+'-target'),next=state(label);
 const change=sourceFieldCast(r,prev,3,247,4,...field(label+'-target').subarray(14,16));
 check(change.result&&change.state.equals(next)&&next.equals(state(label+'-cast'))&&
  [258,322,386,450].every(i=>(next[i]&8)===(small?8:0)),label+' full party at 99EB');
}
function checkFights(q,small){
 const fights=q.storyShots.filter(s=>s.label.startsWith('mini-encounter-'));
 check(fights.length===q.entries.length&&fights.length>0,'Every encounter has a live party');
 for(const [i,t] of fights.entries()){
  const e=q.entries[i];
  check(e.frames===t.frames&&e.party===t.state,'Live formation and party');
  check((t.flight.rules&16)===(e.terrain&32)>>1,'B88D Mini restriction');
  if(small)miniEntry(unpack(t.state),unpack(t.flight.records));
  else check([258,322,386,450].every(k=>!(unpack(t.state)[k]&8)),'Training without Mini');
 }
}
export function auditCoast(r,q,sound,phase){
 const {shot,shots,state}=samples(q);
 const drill=shots.some(s=>s.label==='ashore-0');
 let facilities,labels=[],legs=[];
 if(!drill){
  facilities=harbor(r,q,sound);
  labels=visit(q,{'viking-hall':52,'viking-spring':53,'viking-revived':53,'viking-west':52,'viking-fired':52,
   'viking-books':52,'viking-south':160,'viking-lodge':163,'viking-study-0':163,
   'viking-rested':163,'viking-out':160,'viking-harbor':52,north:255},'vikings');
  let gear=state('viking-rested');
  for(let actor=0;actor<3;actor++){
   const label='viking-gear-'+actor;
   const actual=state(label);
   for(const part of [3,5,0,1]){
    const id=actual[512+64*actor+part];
    check(id,'Missing equipment '+part);
    const slot=gear.subarray(192,224).indexOf(id);
    check(slot>=0,'Available equipment '+id);
    const z=sourceEquip(r,gear,actor,part,slot);
    check(z.result===1,'9C3C equip '+id);
    gear=z.state;
   }
   check(gear.equals(actual),'Equipped party '+actor);
  }
  check(gear.equals(state('viking-out')),'Equipped party leaves the inn');
  changedSize(r,q,'train-normal',false);
  legs=[
   ['resumed','hideout','vikings'],
   ['vikings','viking-hall','viking-spring','arc-again-text-0'],
   ['viking-revived','viking-west','viking-fired'],
   ['viking-books','viking-south','viking-lodge','viking-items-list'],
   ['viking-study-0','viking-inn-desk'],
   ['viking-out','viking-harbor','north','train-normal-target']
  ];
  labels.push('train-normal','train-grass');
 }
 let path=drill?['resumed']:['train-normal','train-grass'];
 const nights=[],revivals=[];
 for(const s of shots.filter(s=>s.label.startsWith('sea-rested-'))){
  const n=s.label.slice(11),desk='sea-inn-'+n+'-desk';
  const bed=lodge(r,state(desk),224);
  check(bed.state.equals(state(s.label))&&shot('sleep-'+n+'-text-0').text===227,'Coastal inn '+n);
  nights.push(bed.fee);
  const trail=[...path,'ashore-'+n,'rest-south-'+n];
  if(shots.some(t=>t.label==='fallen-'+n)){
   const before=state('fallen-'+n),after=state('raised-'+n);
   check(shot('spring-'+n+'-text-0').text===750&&hp(before).includes(0)&&
    springParty(r,before,148).equals(after)&&hp(after).every(Boolean),'Coastal revival '+n);
   revivals.push(n);
   legs.push([...trail,'fallen-'+n],['raised-'+n,desk]);
  }else legs.push([...trail,desk]);
  path=[s.label,'sail-'+n];
 }
 legs.push([...path,'ashore-'+q.entries.length,'save-before']);
 const routes=legs.map(l=>auditWalkingParty(r,q,l,'Vikings',()=>3));
 check(routes.reduce((n,l)=>n+l.encounters,0)===q.entries.length,'All training fights');
 checkFights(q,false);
 const last=state('save-before');
 const goal=phase==='study'?8:7;
 check(last[257]>=goal&&last[321]>=goal&&last[27]>=32&&hp(last).every(Boolean),'Live party ready for both jobs');
 const volleys=phase==='volley'?auditVolleys(r,q):undefined;
 return {volleys,labels:[...labels,'save-before'],facilities,nights,revivals,
  levels:routes.at(-1).levels,hp:hp(last),gil:gil(last),cp:last[27]};
}

export function auditShrine(r,q,sound,log,profiles){
 const {state,shot}=samples(q),rat=shrineEvents(r,q);
 let party=state('resumed');
 for(const [i,book] of [235,237].entries()){
  const stripped=sourceUnequip(r,party,i).state;
  const change=sourceJobChange(r,stripped,i,4);
  const changed=sourceMenuClear(r,change.state);
  check(change.check===112&&changed.equals(state('black-'+i)),'AB8F Black Mage '+i);
  const slot=changed.subarray(192,224).indexOf(book);
  check(slot>=0,'Retained book '+book);
  const spell=sourceFieldScroll(r,changed,i,slot);
  check(spell.result===1&&spell.state.equals(state('learn-'+i)),'Learn '+book);
  party=spell.state;
  for(const [part,id] of (i===0?[98,115,142]:[98,115]).entries()){
   const at=party.subarray(192,224).indexOf(id);
   check(at>=0,'Available armor '+id);
   party=sourceEquip(r,party,i,part,at).state;
  }
  check(party.equals(state('robe-'+i)),'Armor '+i);
 }
 const {shops}=urAssets(r,[54]);
 const scroll=purchaseItems(r,state('arc-thunder-list'),shops.find(s=>s.id===234).list[3],1);
 const bag=scroll.state.subarray(192,224).indexOf(242);
 check(bag>=0&&state('arc-thunder-desk').equals(state('arc-thunder-list'))&&
  scroll.state.equals(state('arc-purchase'))&&sourceFieldScroll(r,scroll.state,1,bag).state.equals(state('arc-study')),
  'Buy and learn Thunder before sleeping');
 const bed=lodge(r,state('final-inn-desk'),224);
 check(bed.state.equals(state('final-rested'))&&shot('final-sleep-text-0').text===227,'Final recovery');
 changedSize(r,q,'train-mini',true);
 const labels=visit(q,{temple:96,statue:96,cave:97,east:99,nest:100,rat:100,victory:100,jewel:100,
  'back-east':99,'back-cave':97,'back-statue':184,offer:184,fang:184,coast:255,return:161,granted:161,port:255,
  enterprise:255,'open-sea':255},'train-mini');
 const legs=[
  ['robe-1','training-return','training-south','arc-thunder-desk'],['arc-study','final-inn-desk'],
  ['final-rested','north','train-mini-target'],['train-mini','temple','statue'],
  ['cave','east','nest','rat'],['jewel','back-east','back-cave','back-statue'],
  ['fang','coast','return','granted','port','enterprise','open-sea']
 ].map(path=>auditWalkingParty(r,q,path,'Shrine',()=>3));
 check(q.entries.length===legs.reduce((n,l)=>n+l.encounters,1),'Every fight and the rat');
 checkFights(q,true);
 const start=state('rat'),end=state('victory');
 const stock=p=>p.subarray(192,224).reduce((n,id,k)=>n+(id===177?p[224+k]:0),0);
 check([308,372].every(i=>start[i]===2&&!end[i])&&stock(start)===2&&!stock(end)&&hp(end).every(Boolean),
  'Two level-three charges per Black Mage, two battle items and four survivors');
 const {rise,fall}=ratPages(profiles,rat,log);
 const last=state('open-sea');
 return {victoryHp:hp(end),labels:['training-return','final-rested','north','train-mini',...labels],rise,fall,levels:legs.at(-1).levels,hp:hp(last),gil:gil(last),
  fights:q.entries.map(e=>e.formation)};
}

export function ratPages(profiles,rat,log){
 return bossPages(profiles,rat,log,48,'Giant Rat');
}
export function bossPages(profiles,entry,log,rows,name){
 const {reveal,fallHashes}= profiles.find(p=>p.profile===entry.profile);
 const rise=[...log.matchAll(/world-rise:([0-9:,]+)/g)].slice(-Math.ceil(reveal.length/20)).flatMap(m=>m[1].split(','));
 const lines=[...log.matchAll(/world-fall:(\d+):(\d+):([0-9:,]+)/g)];
 const count=Number(lines.at(-1)?.[2]),end=lines.slice(-Math.ceil(count/20));
 const fall=end.flatMap(m=>m[3].split(','));
 check(reveal.length===rows&&rise.length===rows&&rise.every((s,i)=>s===i+1+':'+reveal[i]),name+' appearance');
 check(fallHashes.length===rows&&[rows,rows+1].includes(count)&&end.every(m=>m[1]==='1'&&Number(m[2])===count)&&
  fall.length===count&&fall.every((s,i)=>s===Math.min(i,rows-1)+':'+fallHashes[Math.min(i,rows-1)]),name+' removal');
 return {rise:rise.length,fall:fall.length};
}
export function auditEnterprise(r,q){
 const labels=[];
 const {shot,state,field}=samples(q);
 changedSize(r,q,'crew-normal',false);
 for(const [label,x,y,vehicle] of [['sea-start',79,75,3],['landed',61,81,0],
  ['tokkul-exit',61,82,0],['village-exit',15,94,0],['shore',61,81,0],['aboard',61,80,3],['offshore',63,35,3]]){
  const t=shot(label),f=field(label);
  check(t.world&&f[79]===vehicle&&[x,y].every((v,i)=>((t.origin[i]+f[i]+7)&255)===v),'Enterprise position '+label);
 }
 for(const l of ['landed','tokkul','ancient','shore']){
  check(state(l).subarray(0,4).join()==='1,61,80,0','Mooring '+l);
 }
 for(const [l,map] of [['tokkul',55],['ancient',60],['sanctuary',64],['ancient-shop',66],['ancient-return',60]])
  check(field(l)[24]===map,'Town entrance '+l);
 check(state('resumed').equals(state('crew-normal-target'))&&state('crew-normal').equals(state('sea-start'))&&
  state('offshore').equals(state('save-before')),'Voyage begins and ends with the loaded party');
 check(springParty(r,state('at-spring'),148).equals(state('revived'))&&
  shot('resurrection-text-0').text===750,'Ancient spring');
 const bed=lodge(r,state('ancient-inn-desk'),226);
 check(bed.fee===120&&bed.state.equals(state('rested')),'Ancient lodging');
 const paths=[
  ['sea-start','landed','tokkul','tokkul-exit','ancient','sanctuary','at-spring'],
  ['revived','ancient-shop','ancient-items-desk','ancient-inn-desk'],
  ['rested','ancient-return','village-exit','shore','aboard','offshore']
 ];
 labels.push(...paths.flat().filter(l=>!l.endsWith('-desk')));
 const sea=q.entries.filter((e,i)=>field('mini-encounter-'+i)[79]===3);
 check(sea.length>0,'Natural sailing encounter');
 const walks=paths.map(path=>auditWalkingParty(r,q,path,'Enterprise',()=>3));
 check(walks.reduce((n,w)=>n+w.encounters,0)===q.entries.length,'All voyage battles');
 checkFights(q,false);
 const last=state('offshore');
 return {labels,sea:sea.map(e=>e.formation),fee:bed.fee,hp:hp(last),gil:gil(last),levels:walks.at(-1).levels};
}

// A4F6 builds the same ordinary record for each of the eight slots.
// A732 only changes actor, action and target. Compare the remaining
// bytes before the party confirms its spell, not after damage commits.
export function auditSewerVolley(data,q){
 const {formation,monster}=sewerRescue(data),i=q.entries.findIndex(e=>e.formation===formation);
 const {shot}=samples(q),start=shot('sewer-all'),picture=shot('sewer-picture');
 const before=unpack(start.flight.party),enemies=unpack(start.flight.enemies);
 const won=q.victories.find(v=>v.label==='campaign-'+i);
 check(won&&before.length===256&&enemies.length===512&&start.frames<picture.frames&&
  picture.frames<won.frames&&picture.flight.mode===2,'Sewer magic with all eight slots');
 const entry=q.entries[i],source=encounterEntryOriginal(data,formation,entry.seed,unpack(entry.party));
 check(entry.type===source.type&&unpack(entry.counts).equals(Buffer.from(source.counts)),'401 entry rules');
 // 34/8081 skips the entire enemy planner on a first strike.
 // Both entry types look like 0 on screen. Derive the branch from
 // 87BE rather than accepting either record based on observed bytes.
 const first=!!(source.first&1);
 const cpu=battleCpu(data,0x18);
 cpu.m[0x7d6b]=monster;cpu.m.set(physicalRng(data),0x7be3);cpu.a=cpu.y=0;cpu.call(0xa4f6);
 const ref=Buffer.from(cpu.m.subarray(0x7675,0x76b5)),after=unpack(won.records);
 for(let k=0;k<8;k++){
  const enemy=enemies.subarray(k*64,k*64+64);
  ref[44]=128+k;
  if(!first){
   ref[46]=4;ref[47]=enemy[47];
   check([16,32,64,128].includes(ref[47]),'A732 party target '+k);
  }
  check(enemy.equals(ref)&&
   after.readUInt16LE(259+k*64)===0,'A4F6 / A732 goblin '+k);
 }
 const spent=[0,64,128,192].map(at=>before[at+7]-after[at+7]);
 const [cast]=auditVolleys(data,q,[formation]);
 check(cast.spell===50&&cast.handCells===32&&cast.values.every(n=>n>=ref.readUInt16LE(3))&&
  ['1,0,0,0','0,0,0,1'].includes(spent.join()),'One Blizzard before cancelling the other reservation');
 return {...cast,spent,first};
}

function auditVolleys(r,q,formations=[47,48]){
 const {shot}=samples(q);
 return formations.map(formation=>{
  const i=q.entries.findIndex(e=>e.formation===formation);
  check(i>=0,'Missing all-target formation '+formation);
  const e=q.entries[i],target=shot('all-target-'+i),cast=shot('all-cast-'+i),damage=shot('all-damage-'+i);
  const mask=unpack(e.monsters).subarray(0,8).reduce((v,t,k)=>t===255?v:v|(128>>k),0);
  const a=unpack(cast.flight.animation),d=unpack(damage.flight.animation);
  const end=q.shots.find(s=>s.cycles===i+1&&s.label==='return');
  check((formation===401?mask===255:mask&&!(mask&3))&&target.frames<cast.frames&&cast.frames<damage.frames&&damage.frames<end.frames&&
   unpack(target.flight.menu)[0]===mask&&a[11]===mask&&a[95]===mask&&d[11]===mask&&
   a[3]===d[3]&&a[10]===d[10]&&end.result===64,'All-target selection, cast, damage, victory '+formation);
  // 9A93 pages through the physical slot nibbles. Inspect all four
  // quadrants on the LCD, including empty phases of the second page.
  const view=originalSelectionView(r,{formation,counts:[...unpack(e.counts)],back:e.type===136});
  const expected=new Set(),shown=new Set();
  for(let j=0;j<8;j++)if(mask&(128>>j)){
   for(const p of view.cursors[j])expected.add([p.y+16,p.x+8,p.tile,p.attr].join());
  }
  for(const sample of q.storyShots.filter(s=>s.label.startsWith('hand-'+i+'-'))){
   const oam=unpack(sample.flight.oam);
   for(let k=0;k<160;k+=4)if(oam[k]&&oam[k+2]>=89&&oam[k+2]<=92&&(oam[k+3]&15)===3)
    shown.add(oam.subarray(k,k+4).join());
  }
  check(expected.size&&shown.size===expected.size&&[...shown].every(obj=>expected.has(obj)),
   'Original hand positions and tiles '+formation);
  const values=[];
  for(let j=0;j<8;j++)if(mask&(128>>j))values.push(d.readUInt16LE(48+2*j));
  const picture=shot('digits-'+i),payload=unpack(picture.flight.animation);
  const oam=unpack(picture.flight.oam),digits=[];
  for(let k=0;k<160;k+=4)if(oam[k]&&oam[k+3]===3&&oam[k+2]>=223)digits.push(oam[k+2]-223);
  check(payload[3]===a[3]&&payload[11]===mask&&payload.subarray(48,64).equals(d.subarray(48,64))&&
   digits.every(v=>v<=9)&&digits.join('')===values.join(''),'Every damage digit on the first cast '+formation);
  return {formation,profile:e.profile,mask,handCells:shown.size,spell:a[3],values};
 });
}

// Continue from the battery, with no pre-learned Toad or borrowed party.
function auditOwenParty(data,q,shot,state,f,sound){
 // Match both F8 sequences in order. The field request path can also
 // issue footsteps, dialog clicks and a map song between commands.
 for(const [id,from,to] of [[133,'elder','gift'],[135,'victory','released']]){
  const segment=sound.requests.slice(shot(from).serial,shot(to).serial);
  let index=0;
  for(const {op,operand} of ops(data,id)){
   if(op!==0xf8)continue;
   const command=operand&128?7:operand===126?4:2,arg=operand&127;
   while(index<segment.length&&(segment[index].op!==command||segment[index].arg!==arg))index++;
   check(index++<segment.length,'F8 sound order '+id+' '+operand);
  }
 }
 check(state('resumed').equals(state('tower-sea')),'Start from the loaded Enterprise party');
 for(let i=0;i<4;i++){
  const offset=527+64*i;
  check(!(state('tower-sea')[offset]&1)&&(state('supply-rested')[offset]&1)&&
   (state('summit')[offset]&1),'Rear row retained for member '+i);
 }
 const {shops}=urAssets(data,[54]),items=shops.find(s=>s.id===227).list;
 const potions=purchaseItems(data,state('supply-items-list'),items[0],10);
 const herbs=purchaseItems(data,potions.state,items[2],3);
 check(potions.state.equals(state('supply-potions'))&&herbs.state.equals(state('supply-stock')),'Viking supplies');
 const bed=lodge(data,state('supply-inn-desk'),224);
 check(bed.fee===40&&bed.state.equals(state('supply-rested'))&&shot('supply-sleep-text-0').text===227,'Viking rest');
 check(shot('toad-text-0').text===691&&shot('again-text-0').text===692&&
  state('gift').equals(state('once')),'Gulgan repeat conversation preserves the whole save');
 const bag=state('once').subarray(192,224).indexOf(246);
 check(bag>=0&&sourceFieldScroll(data,state('once'),3,bag).state.equals(state('learn')),'A170 learn Toad');
 for(const [from,to] of [['dry','frogs'],['deep','human']]){
  const spell=sourceFieldCast(data,state(from),3,246,4,...f(from).subarray(14,16));
  check(spell.state.equals(state(to))&&f(to).subarray(14,16).equals(Buffer.from(spell.rng)),'Toad party, MP and RNG '+to);
 }
 // Recreate each 133 chest and the actual field menu changes before F7.
 for(const [name,y,id] of [['sword',7,43],['thunder',11,179]]){
  const chest=originalTreasure(data,state(name+'-before'),0,133,10,y);
  check(chest?.item===id&&chest.state.equals(state(name+'-after'))&&
   chest.text===shot(name+'-text-0').text,'EA3D '+name);
 }
 const stripped=sourceUnequip(data,state('before-gear'),2);
 const change=sourceJobChange(data,stripped.state,2,1);
 let equipped=sourceMenuClear(data,change.state);
 check(change.check===112&&equipped.equals(state('warrior')),'AB8F Warrior and CP');
 for(const [part,id] of [[3,43],[5,30],[0,98],[1,115]]){
  const slot=equipped.subarray(192,224).indexOf(id);
  check(slot>=0,'Missing field gear '+id);
  const use=sourceEquip(data,equipped,2,part,slot);
  check(use.result===1,'9C3C Warrior gear '+id);
  equipped=use.state;
 }
 check(equipped.equals(state('summit')),'Equipped Warrior before Medusa');
 const victory=state('victory');
 check(!(victory[655]&1)&&!victory.subarray(192,224).includes(179),'A71C front row and Zeus consumption');
 const paths=[
  ['tower-sea','supply-port','supply-hall','supply-items-list'],
  ['supply-stock','supply-inn-desk'],
  ['supply-rested','supply-exit','supply-ship','offshore','ashore','valley','elder'],
  ['learn','exit','board','tower','pool','dry'],
  ['frogs','deep'],
  ['human','voice',...Array.from({length:8},(_,i)=>'floor'+(126+i)),'sword-before'],
  ['sword-after','thunder-before'],['thunder-after','before-gear']
 ];
 const walks=paths.map(path=>auditWalkingParty(data,q,path,'Owen',()=>3));
 check(walks.reduce((n,w)=>n+w.encounters,0)+1===q.entries.length,'All Owen encounters and Medusa');
 check(shot('challenge').text===703&&state(q.bossRest?'test-rest':'summit').equals(state('challenge')),'Medusa introduction');
 check(state('released').equals(state('save-before')),'Desch departure to battery');
 return walks;
}

export function auditOwen(data,q,log,profiles,{campaign=false,sound}={}){
 const shot=label=>{
  const s=q.storyShots.find(t=>t.label===label);
  check(s,'Missing shot '+label);return s;
 };
 const state=l=>Buffer.from(shot(l).state,'hex'),f=l=>Buffer.from(shot(l).field,'hex');
 const worldAt=(l,x,y)=>shot(l).world&&[x,y].every((v,i)=>((shot(l).origin[i]+f(l)[i]+7)&255)===v);
 const labels=[
  ...(campaign?['tower-sea','supply-port','supply-hall','supply-rested','supply-exit','supply-ship']:[]),
  'offshore','ashore','valley','elder','gift','once',...(campaign?['learn']:[]),
  'exit','board','tower',...(campaign?[]:['full']),'pool','dry','frogs','deep','human','voice',
  ...Array.from({length:8},(_,i)=>'floor'+(126+i)),'summit','victory','released'
 ];
 const flag=(l,n)=>!!(state(l)[32+(n>>3)]&(1<<(n&7)));
 const qty=l=>state(l).subarray(192,224).reduce((sum,id,i)=>sum+(id===246?state(l)[224+i]:0),0);
 check(worldAt('offshore',63,35)&&f('valley')[24]===67&&f('elder')[24]===68,'Gulgan approach');
 check(!flag('elder',26)&&flag('gift',26)&&qty('gift')===qty('elder')+1&&qty('once')===qty('gift'),'Single Toad grant');
 check(f('dry')[24]===124&&f('deep')[24]===125&&shot('hint-text-0').text===101,'Owen water gate');
 for(let i=0;i<4;i++)check(state('frogs')[258+i*64]&32&&!(state('human')[258+i*64]&32),'Toad status');
 for(const [map,text]of [[125,17],[128,19],[129,18]])check(shot('hint-'+map+'-text-0').text===text,'Owen taunt '+map);
 if(campaign)check(flag('deep',118)&&!flag('voice',118)&&flag('voice',106)&&
  flag('floor129',108)&&!flag('floor129',107)&&flag('floor130',107),'Owen event sequence');
 for(let i=126;i<=133;i++)check(f('floor'+i)[24]===i,'Owen stairs '+i);
 const room=medusaRoom(data);
 check(f('summit')[24]===room.map&&q.entries.filter(e=>e.formation===room.formation).length===1&&flag('victory',47),'Medusa victory');
 check(shot('released').world&&state('victory')[11]===3&&!state('released')[11]&&flag('released',27)&&!flag('released',2),'Desch departure');
 const medusa=q.entries.find(e=>e.formation===room.formation);
 const {reveal,fallHashes}=profiles.find(p=>p.profile===medusa.profile);
 const rise=[...log.matchAll(/world-rise:([0-9:,]+)/g)].slice(-Math.ceil(reveal.length/20)).flatMap(m=>m[1].split(','));
 const lines=[...log.matchAll(/world-fall:(\d+):(\d+):([0-9:,]+)/g)];
 const count=Number(lines.at(-1)?.[2]),end=lines.slice(-Math.ceil(count/20)),fall=end.flatMap(m=>m[3].split(','));
 check(reveal.length===128&&rise.length===128&&rise.every((s,i)=>s===i+1+':'+reveal[i]),'Medusa appearance');
 check(fallHashes.length===128&&[128,129].includes(count)&&end.every(m=>m[1]==='1'&&Number(m[2])===count)&&
  fall.length===count&&fall.every((s,i)=>s===Math.min(i,127)+':'+fallHashes[Math.min(i,127)]),'Medusa removal');
 const pay=rewardTables(data).victory_rows.subarray(room.monster*6,(room.monster+1)*6);
 const old=state('summit'),won=state('victory'),alive=[258,322,386,450].filter(i=>!(won[i]&192)).length;
 check(won.readUIntLE(28,3)-old.readUIntLE(28,3)===pay.readUInt16LE(2)&&
  won[27]===old[27]+(pay[4]?(pay[4]>>2)+1:0)&&!(won[146]&1)&&(old[146]&1),'Medusa rewards and removal');
 for(const i of [258,322,386,450])check(won.readUIntLE(i+1,3)-old.readUIntLE(i+1,3)===
  (won[i]&192?0:Math.floor(pay.readUInt16LE()/alive)),'Medusa EXP '+i);
 check(worldAt('released',63,32)&&flag('offshore',2)&&!flag('victory',27)&&
  [704,705,706,707,708,709].every(id=>q.storyShots.some(s=>s.label.startsWith('desch-text-')&&s.text===id)),'Desch return sequence');
 const whirlpool=l=>{
  const oam=Buffer.from(shot(l).screen.oam,'hex');
  return [...Array(40).keys()].filter(i=>oam[4*i]&&oam[4*i+2]<16&&(oam[4*i+3]&15)===12).length;
 };
 check(whirlpool('offshore')===4&&whirlpool('released')===0,'D54C visible whirlpool before and after F3');
 const walks=campaign?auditOwenParty(data,q,shot,state,f,sound):[];
 return {labels,alive,appearance:rise.length,removal:fall.length,walks};
}

function dwarfSupplies(data,q,shot,state,f){
 check(state('resumed').equals(state('released')),'Loaded after Desch');
 const {shops}=urAssets(data,[87,88,89]),blade=shops.find(s=>s.id===236).list[0];
 const buy=purchaseItems(data,state('blade-list'),blade,1);
 check(blade===40&&buy.state.equals(state('purchase')),'Dwarf weapon price and inventory');
 const empty=sourceUnequip(data,buy.state,2,5).state;
 const equip=sourceEquip(data,empty,2,5,empty.subarray(192,224).indexOf(blade));
 check(equip.result===1&&equip.state.equals(state('equipped'))&&equip.state[643]===43,'Warrior second hand');
 for(const [from,to] of [['dry','frogs'],['deep','human']]){
  const spell=sourceFieldCast(data,state(from),3,246,4,...f(from).subarray(14,16));
  check(spell.state.equals(state(to))&&f(to).subarray(14,16).equals(Buffer.from(spell.rng)),'Lake Toad '+to);
 }
 for(const [name,x,y] of [['bolt1',19,15],['bolt2',11,27],['needle',1,5]]){
  const chest=originalTreasure(data,state(name+'-before'),0,118,x,y);
  check(chest?.item===(name==='needle'?170:179)&&chest.state.equals(state(name+'-after'))&&
   chest.text===shot(name+'-text-0').text,'EA3D '+name);
 }
 check(!state('victory').subarray(192,224).includes(179),'Lake attack items consumed');
 const paths=[
  ['released','ship','cavern','hall','inn','dwarf-inn-desk'],
  ['rested','return','smith','blade-list'],['equipped','lake','dry'],
  ['frogs','deep'],['human','east','lower','bolt1-before'],['bolt1-after','bolt2-before'],
  ['bolt2-after','needle-before'],['needle-after','den','boss'],['horn','back-lower','back-east','back-deep','shore','back-hall','shadow','stand'],
  ['stolen','vault','before-spring'],['after-spring','second-inn','fire-inn-desk'],
  ['supplied','bridge','outside']
 ];
 // The final Up is a menu key. It advances onto the weapon counter
 // tile before ListStock records the desk, outside Walk's command log.
 const desk=f('blade-desk'),smith=f('smith'),k=desk.readUInt16LE(28);
 const penultimate=q.commands.find(t=>Buffer.from(t.after,'hex').readUInt16LE(28)===k-1);
 check(penultimate,"Weapon counter approach");
 const last=Buffer.from(penultimate.after,'hex');
 check(k===smith.readUInt16LE(28)+2&&last[24]===88&&desk[24]===88&&last[0]===desk[0]&&
  last[1]===desk[1]+1&&state('blade-desk').equals(state('blade-list')),'Weapon counter step');
 const trace={...q,commands:[...q.commands,{after:shot('blade-desk').field}]};
 const walks=paths.map(path=>auditWalkingParty(data,trace,path,'Subterranean Lake',()=>path[0]==='horn'?4:0));
 check(walks.reduce((n,w)=>n+w.encounters,0)+1===q.entries.length,'Lake encounters and boss');
 for(const [from,to] of [['dwarf-inn-desk','rested'],['fire-inn-desk','supplied']])
  check(lodge(data,state(from),225).state.equals(state(to)),'Dwarf inn '+to);
 const spring=state('before-spring'),healed=state('after-spring');
 for(const off of [258,322,386,450])
  check(healed[off]===(spring[off]&63)&&healed.readUInt16LE(off+10)===(spring.readUInt16LE(off+10)||1),'E8/DF spring '+off);
 check(state('outside').equals(state('save-before')),'Return to world before saving');
 return walks;
}

export function auditDwarf(data,q,log,profiles,sound,mage,campaign=false){
 const shot=label=>{
  const s=q.storyShots.find(t=>t.label===label);
  check(s,'Missing shot '+label);return s;
 };
 const state=l=>Buffer.from(shot(l).state,'hex'),f=l=>Buffer.from(shot(l).field,'hex');
 const worldAt=(l,x,y)=>shot(l).world&&[x,y].every((v,i)=>((shot(l).origin[i]+f(l)[i]+7)&255)===v);
 const visible=(l,id)=>!!(state(l)[128+(id>>3)]&(1<<(id&7)));
 const labels=['released','ship','cavern','hall','inn','rested','return','lake','dry','frogs','deep','human','east','lower','den','boss','victory','horn','back-lower','back-east','back-deep','shore','back-hall','shadow','stand','stolen'];
 const flag=(l,n)=>!!(state(l)[32+(n>>3)]&(1<<(n&7)));
 const qty=l=>state(l).subarray(192,224).reduce((sum,id,i)=>sum+(id===154?state(l)[224+i]:0),0);
 check(worldAt('released',63,32)&&worldAt('ship',63,35)&&f('ship')[79]===3,'Dwarf approach');
 check(labels.slice(2).map(l=>f(l)[24]).join()==='85,86,87,87,86,90,90,90,116,116,117,118,119,119,119,119,118,117,116,90,86,86,86,86','Lake stair order');
 check(shot('hint-text-0').text===101&&shot('challenge').text===724&&shot('pickup-text-0').text===725,'Hint, challenge and horn');
 const charge=data[0x50010+data.readUInt16LE(0x58210+225*2)]*5;
 const paying=[258,322,386,450].filter(i=>!(state('inn')[i]&192));
 check(state('inn').readUIntLE(28,3)-state('rested').readUIntLE(28,3)===charge*paying.length&&
  paying.every(i=>state('rested').readUInt16LE(i+10)===state('rested').readUInt16LE(i+12)),'Inn price and recovery');
 const mp=306+64*mage;
 check(state('dry')[mp]===state('frogs')[mp]+1&&state('deep')[mp]===state('human')[mp]+1,'Toad charges');
 for(let i=0;i<4;i++)check(state('frogs')[258+i*64]&32&&!(state('human')[258+i*64]&32),'Toad status');
 check(q.entries.filter(e=>e.formation===81).length===1&&state('victory')[11]===4&&!flag('victory',28)&&!qty('victory'),'Shadow after victory');
 check(flag('horn',28)&&qty('horn')===1&&qty('stand')===1&&state('stand')[11]===4&&flag('stand',29),'Horn and barrier');
 check(!flag('stand',87)&&flag('stolen',87)&&!qty('stolen')&&!state('stolen')[11],'Theft');
 check(!visible('boss',156)&&visible('victory',156)&&!visible('horn',156)&&
  [161,191,90].every(id=>visible('stand',id)&&!visible('stolen',id)),'F4/F5 visibility changes');
 check([21,22,23,24].every(id=>q.storyShots.some(s=>s.text===id))&&sound.requests.some(r=>r.op===2&&r.arg===61),
  'Barrier and theft messages and F8 song');
 check(q.entries.some(e=>e.formation!==81),'Lake encounters');
 const gutsco=q.entries.find(e=>e.formation===81);
 const {rise,fall}=bossPages(profiles,gutsco,log,72,'Gutsco');
 const pay=rewardTables(data).victory_rows.subarray(208*6,209*6);
 const old=state('boss'),won=state('victory'),alive=[258,322,386,450].filter(i=>!(won[i]&192)).length;
 check(won.readUIntLE(28,3)-old.readUIntLE(28,3)===pay.readUInt16LE(2)&&
  won[27]===old[27]+(pay[4]?(pay[4]>>2)+1:0)&&!(won[147]&8)&&(old[147]&8),'Gutsco rewards and removal');
 for(const i of [258,322,386,450])check(won.readUIntLE(i+1,3)-old.readUIntLE(i+1,3)===
  (won[i]&192?0:Math.floor(pay.readUInt16LE()/alive)),'Gutsco EXP '+i);
 const walks=campaign?dwarfSupplies(data,q,shot,state,f):[];
 if(campaign)labels.push('smith','vault','before-spring','after-spring','second-inn','supplied','bridge','outside');
 return {labels,alive,appearance:rise,removal:fall,charge,walks};
}
