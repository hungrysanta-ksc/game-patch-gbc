import {cgbPalette} from './field-source.mjs';
import {summonProgram} from './summon-program.mjs';
import {summonGraphics} from './battle-summon-source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {segment} from './state-source.mjs';
import {check} from './source.mjs';
import {contextReference} from './battle-context-source.mjs';
import {Q,COMMAND_CAST_BYTES,sourceCommandCast} from './battle-command-cast-source.mjs';
import {C} from './battle-status-cast-source.mjs';
import {sourceResult,R} from './battle-result-source.mjs';
import {turnSeed,sourceTurn,TURN,PLAN,OP} from './battle-turn-source.mjs';
import {sourceCommand,sourceDeath,sourceEnd,sourceEndAnimation} from './battle-command-source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {deathOwnership,deathPictures,sourceCoordinate,deathSourceVisible} from './battle-death-resources.mjs';
import {magicSource,magicSourcePixels} from './battle-magic-source.mjs';
import {numeralReference} from './battle-numerals-source.mjs';
import {screen} from './battle-screen.mjs';
import {denseSchedule} from './battle-dense-oam-audit.mjs';
import {sourceMagicTargetMode,sourceTarget} from './battle-select-source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {nativePartyTiles,partyOamInput,runPartyOam,v6PartyOam} from './battle-party-oam-source.mjs';
import {originalSelectionView} from './battle-select-view-source.mjs';
import {sourceMessage} from './battle-message-source.mjs';
import {hpGlyphs,hpGlyphIndex} from './battle-hp-font.mjs';
import {livePartyAssets} from './live-party-source.mjs';
import {statusOamReference} from './battle-status-oam-source.mjs';

const buf=s=>Buffer.from(s,'hex');
const objects=b=>Array.from({length:b.length/4},(_,i)=>b.subarray(i*4,i*4+4)).filter(q=>q[0]);
function checkHP(data,pic,records,i){
 const digits=sourceMessage(data,[15,i,0,255,1,...records.subarray(64*i+3,64*i+7)]).raw;
 for(const [j,g]of digits.entries())for(let y=0;y<7;y++)for(let x=0;x<6;x++){
  const ink=hpGlyphs[hpGlyphIndex(g)*16+y*2]&(128>>x);
  check((pic[((109+i*8+y)*160+103+j*6+x)*3]>160)===!!ink,'Restored HP '+i+'/'+j);
 }
}
function castBoundary(log,actor){
 const count=Number([...log.matchAll(/turn-cycle-count:(\d+)/g)].at(-1)?.[1]);
 const rows=[...log.matchAll(/turn-cycle:([BACTOP]):([^\r\n]+)/g)].slice(-count).map(([,tag,text])=>{
  const [request,,records,fight,rng,order,,bag,,,call,credit]=text.split(':');
  return {tag,request:+request,fight:buf(fight),order:buf(order),call:buf(call),records:buf(records),rng:buf(rng),bag:buf(bag),credit:buf(credit)};
 });
 const at=rows.findIndex(r=>r.tag==='A'&&r.request===actor+1);
 check(rows.length===count&&at>0&&rows[at+1].tag==='C','Actual 9DE4 caller and post-death boundary');
 return [rows[at],rows[at+1],rows];
}
// Use the instruction hooks even for effect zero. Sampling once per
// video frame can miss a whole cancelled dispatch between two scripts.
function auditQueued(data,rows,shot,kind,party,original,actor,ownerLog){
 const spell=kind==='spell',slot=2,base=slot*64,id=spell?237:179,level=2;
 const pending=shot('pending'),selected=buf(pending.records),target=shot('pending-target');
 check(party[384]===(spell?20:21)&&party[384+12]===12&&party[384+13]===0,'Controlled job and entry HP');
 const ordered=rows.find(v=>v.tag==='O'),actions=rows.filter(v=>v.tag==='A');
 const seed=turnSeed(1);seed.set(ordered.records);seed.fill(0,TURN,TURN+17);
 for(let i=0;i<4;i++)seed[TURN+13+i]=party[280+64*i];
 const turn=sourceTurn(data,seed,[...ordered.rng.subarray(1)],original.table);
 const order=turn.state.subarray(TURN,TURN+17);
 check(turn.ok&&order[12]===255&&actions.length===12,'Twelve original action slots');
 const steps=actions.map((v,i)=>{
  const out=rows[rows.indexOf(v)+1],who=order[i]<4?order[i]:order[i]-124;
  check(v.order[17]===i&&v.order.subarray(0,17).equals(order)&&v.request===who+1&&out.tag==='C','Original order slot '+i);
  return {who,v,out};
 });
 const cast=steps.findIndex(s=>s.who===actor),cancel=steps.findIndex(s=>s.who===slot);
 check(cast>=0&&cast<cancel&&cancel+1<steps.length,'A later action after the fallen ally');
 const {v,out}=steps[cancel],following=steps[cancel+1];
 const count=s=>buf(shot(s).bag)[32];
 check(count('start')===3&&count('all')===2&&count('pending')===(spell?2:1),'Inventory while choosing');
 check(target.mode===6&&buf(target.menu)[0]&&buf(pending.ui)[0]===3&&
  buf(pending.ui)[2+slot]===(spell?id:20)&&selected[base+46]===id&&
  selected[base+47]===buf(target.menu)[0]&&selected[base+48]===128&&
  selected[base+63]===(spell?0:id)&&!!(selected[base+44]&8)===!spell,'Pending command before reflection');
 const b=Buffer.alloc(COMMAND_CAST_BYTES);b.set(selected);b.set(buf(pending.bag),Q.bag);b[Q.operation]=1;
 const returned=sourceCommandCast(data,b).state;
 check(ordered.bag.equals(returned.subarray(Q.bag,Q.bag+64))&&ordered.bag[32]===3,'8374 returns all reservations');
 for(const a of [actor,slot])check(!ordered.records.readUInt16LE(a*64+62)&&!returned.readUInt16LE(a*64+62),'Released exactly once');
 const mp=s=>s.subarray(base+7,base+15),initial=mp(selected);
 const bounced=steps[cast].out.records;
 check(bounced[base+1]&128&&bounced[base+46]===id&&bounced[base+47]===selected[base+47]&&
  !(bounced[base+63]||bounced[base+62]),'Death leaves a pending action but no reservation to refund');
 if(spell)check(initial[level]===3&&party[649]===4,'Equipped level-three spell and current MP');
 for(const [i,s]of steps.entries()){
  check(mp(s.v.records).equals(initial)&&mp(s.out.records).equals(initial),'MP before/after '+i);
  check(s.v.bag[32]===(i<=cast?3:2)&&s.out.bag[32]===(i<cast?3:2),'Only acting caster pays '+i);
 }
 check(v.records[base+1]&128&&v.records[base+46]===id&&!(out.records[base+44]&24)&&!out.records[base+46],'9E5F cancels on the original turn');
 check(v.bag.equals(out.bag)&&v.rng.equals(out.rng)&&v.credit.equals(out.credit)&&!ownerLog.some(([n,owner])=>n===cancel+1&&owner),'No refund, RNG, kill or video on cancellation');
 for(const step of [steps[cancel],following]){
  const {v,out,who}=step,s=Buffer.from(v.records),f=Buffer.from(v.fight);
  s[R.actor]=who;f[135]=s[R.flags];
  if(who<4){f[128]=party[515+who*64];f[129]=party[517+who*64];}
  const expected=sourceCommand(data,{s,f,jobs:Array.from({length:4},(_,i)=>party[256+64*i]),counters:[...v.rng.subarray(1)]},original.table);
  const post=expected.call[0]?sourceResult(data,expected.s,0,expected.counters,original.table).state:expected.s;
  check(expected.ok&&out.call.equals(expected.call)&&out.records.equals(post)&&out.fight.equals(expected.f)&&out.rng.subarray(1).equals(expected.counters),'9DE4 action, result and RNG '+who);
 }
 check(!out.call[0]&&following.out.call[0]&&following.v.rng.equals(out.rng)&&following.v.bag.equals(out.bag),'Next live action without intervening cost');
 check(count('next')===2&&mp(buf(shot('next').records)).equals(initial),'Next input retains exact costs');
 return {kind,order:steps.map(s=>s.who),cancelIndex:cancel+1,following:following.who,mp:initial[level],bag:[3,2,count('pending'),3,2,count('next')]};
}


async function verifyDigits({data,linked,e,cast,before,party,back,mixed,frames,numbers,read,save,rgb,homePicture,allyOnly=false,foe=false}){
 const seed=Buffer.from(linked('effect_seeds',e.profile*96,96)),anchors=linked('effect_anchors',e.profile*16,16);
 if(allyOnly)seed.fill(255,0,16);else cast.copy(seed,0,C.numbers,C.numbers+16);before.records.copy(seed,16,R.types,R.types+8);
 const enemyTrace=numeralReference(data,seed),damage=Array.from({length:8},(_,i)=>seed.readUInt16LE(i*2));
 const countDigits=values=>values.reduce((n,d)=>n+((d&16383)===16383?0:d&16384?2:String(d&16383).length),0);
 const digitCount=countDigits(damage),other=Buffer.from(seed);
 const origin=C.numbers+(allyOnly?0:16);
 cast.copy(other,0,origin,origin+16);other[48]=0;
 for(let i=0;i<4;i++)other[40+i]=208+16*((party[527+i*64]&1)^Number(back));
 const rebound=Array.from({length:4},(_,i)=>other.readUInt16LE(i*2));
 const allyTrace=numeralReference(data,other);
 check(enemyTrace.length===(allyOnly?1:33)&&allyTrace.length===(mixed||allyOnly?33:1),'Original AD2B pages');
 const home=frames[frames.indexOf(numbers[0])-1];
 check((home.owner===29||home.owner===30)&&(foe||!home.tall)&&home.picture===homePicture,'Original item retreat before AD2B');
 const settled=await read(home),tiles=linked('effect_tiles',0,528),palette=linked('effect_palette',0,8);
 for(const [i,f]of numbers.entries()){
  const ally=allyOnly||i>=32,trace=ally?allyTrace:enemyTrace,wait=i%32;
  const raw=trace[wait].oam,expected=[];
  const shadow=buf(f.source).subarray(0,ally?64:128);
  // AD91 changes Y in place, one cell at a time. This shadow can
  // straddle two waits. The physical OAM below must be wholly current.
  if(mixed&&i===31){
   // A42B clears the next page before AD2B writes four new groups.
   // The producer can be interrupted at any byte. The displayed enemy
   // page is still checked in full against physical OAM and scanout.
   const prefix=(prev,next)=>{
    let k=0;while(k<shadow.length&&shadow[k]===next[k])k++;
    return shadow.subarray(k).equals(prev.subarray(k,shadow.length));
   };
   const blank=Buffer.alloc(128,240);
   check(prefix(raw,blank)||prefix(blank,allyTrace[0].oam),'Ordered second numeral page preparation');
  }else check(shadow.every((x,k)=>x===raw[k]||(!(k&3)&&x===trace[wait+1].oam[k])),'Original numeral groups '+i);
  for(let slot=0;slot<(ally?4:8);slot++){
   const k=slot*16,x=ally?(back?-8:-72):anchors[slot*2]-raw[k+3]+8;
   const y=16+Math.max(0,Math.min(136,raw[k]+(ally?-33-slot*4:anchors[slot*2+1]-seed[32+slot])));
   for(let j=k;j<k+16;j+=4)if(raw[j+1]&&raw[j]<239)expected.push(y,x+raw[j+3],223+raw[j+1]-0x56,3);
  }
  check(expected.length===4*(ally?countDigits(rebound):digitCount)&&buf(f.screen.oam).subarray(0,expected.length).equals(Buffer.from(expected)),'All visible damage digits '+i);
  check(buf(f.screen.vram).subarray(0xdf0,0x1000).equals(linked('effect_tiles',0,528)),'All original numeral tiles '+i);
  // Dense OBJ slots are reused during scanout. The physical OAM at
  // LY144 alone cannot reproduce this frame. Composite the NES glyphs
  // above the independent 8x8 retreat page in original priority order.
  // An enemy cast ends on the tall effect page. The party refresh
  // changes the underlying picture. Check every ink pixel against
  // the actual scanout as well as the complete OAM and numeral tiles.
  const pic=await read(f),raster=Buffer.from(foe?pic:settled);
  for(let k=expected.length-4;k>=0;k-=4){
   const y=expected[k]-16,x=expected[k+1]-8,t=expected[k+2]-223;
   for(let dy=0;dy<8;dy++)for(let dx=0;dx<8;dx++){
    const bit=7-dx,index=t*16+dy*2,n=(tiles[index]>>bit&1)|((tiles[index+1]>>bit&1)<<1);
    if(n)raster.set(rgb(palette.readUInt16LE(2*n)),((y+dy)*160+x+dx)*3);
   }
  }
  check(pic.equals(raster),'Physical damage scanout '+i+' byte '+pic.findIndex((x,k)=>x!==raster[k]));
 }
 await save('numbers',numbers[16]);
 if(mixed)await save('ally-numbers',numbers[48]);
 return {damage,digitCount,rebound,countDigits};
}

// Run the same 35/B655 list builder on the actual canonical character,
// including the empty rows above the learned cells. B877 consumes the
// scroll-relative cursor only after converting to an absolute row.
function originalList(data,party,actor,records,chosen){
 const c=battleCpu(data,0x1a);
 c.m.set(party,0x6000);c.m.set(records.subarray(0,768),0x7575);
 c.m.set([0,0x61,0,0x62,0x75,0x75],0x57);
 c.m[0x52]=actor;c.m[0x5f]=actor*64;
 segment(c,0xb655,0xb6cc);
 const top=c.m[0x46],slots=Buffer.from(c.m.subarray(0x7400,0x7418));
 c.m[0x24]=chosen[1];c.m[0x26]=chosen[2];
 segment(c,0xb877,0xb8c0);
 return {top,slots,id:c.a,level:c.m[0x7ac7+actor]};
}
// A page can move the 16px hand lane between three occupied cells.
// Verify every school/letter against the linked, unscaled glyphs.
function listLabels(pic,linked,slots,focus){
 for(let col=0;col<Math.min(3,slots.length);col++){
  const left=34+36*col+(col>=focus?16:0),id=0x4c8+slots[col];
  let label;
  for(let i=0;i<256;i++){
   const record=linked('live_ui_message_index',5*i,5);
   if(record.readUInt16LE()!==id)continue;
   label=linked('live_ui_message_words',record.readUInt16LE(2),record[4]);break;
  }
  check(label?.length>=3&&label.length<=5,'School and label '+col);
  let at=left;
  for(const [j,g] of label.entries()){
   const glyph=linked('live_ui_glyphs',16*g,16),width=j?7:8;
   for(let y=0;y<8;y++)for(let x=0;x<width;x++){
    const ink=glyph[y*2]&glyph[y*2+1]&(128>>x);
    check((pic[((109+y)*160+at+x)*3]>160)===!!ink,'List text '+[focus,col,j,x,y]);
   }
   at+=width;
  }
 }
}
function listInk(pic,top,scroll,mp,party,actor){
 for(let i=0;i<4;i++){
  const tier=top-scroll-i;if(tier<0)break;
  const current=mp[tier],max=party[305+actor*64+2*tier];
  const digits=n=>[n<10?0:1+Math.floor(n/10),1+n%10];
  const glyphs=[tier+2,...digits(current),11,...digits(max)];
  for(const [j,g]of glyphs.entries())for(let y=0;y<7;y++)for(let x=0;x<5;x++){
   const ink=hpGlyphs[g*16+y*2]&(128>>x);
   check((pic[((109+i*8+y)*160+(j?4+j*5:3)+x)*3]>160)===!!ink,'MP row '+tier+' glyph '+j);
  }
 }
}
// The captured foreground can already be preparing the next shadow.
// Compare the physical scanout against the original, unlimited logical
// sprite list. This also proves that B129's 8 -> 4 -> 1 fold is lossless.
async function auditCharge({actor,back=false,pose,pre,charge,job,read}){
 const fixed=objects(buf(pose.screen.oam).fill(0,32+24*actor,56+24*actor));
 let peak=0;
 for(const [i,f] of pre.entries()){
  const {raw,chr,palette,pc}=charge[i],vram=buf(f.screen.vram);
  check(vram.subarray(0x390,0x490).equals(job)&&buf(f.screen.objPalette).subarray(24,32).equals(palette),'Original job and magic palette '+i);
  const projected=[];
  for(let k=0;k<160;k+=4){
   let [y,t,a,x]=raw.subarray(k,k+4);if(y>=239||!t)continue;
   const shot=k>=24&&(pc===0xb308||pc===0xb31b);
   if(shot&&back)x=247-x;
   const px=x<160?x>>1:x>232?152:x-80;
   projected.push(Buffer.from([shot?16+(y<44?y>>2:11+((y-44)*7>>3)):y-17-actor*4,shot?8+(back?152-px:px):x-(back?8:72),t,(a&3)|((a&192)>>1)]));
  }
  const page=buf(f.screen.oam),cells=objects(page.subarray(0,104)),plan=buf(f.plan),moving=[...objects(page.subarray(104,128)),...objects(buf(f.initial))];
  denseSchedule(buf(f.initial),plan,f.count);
  for(let j=0;j<f.count;j++)moving.push(plan.subarray(j*6+2,j*6+6));
  check(moving.length===fixed.length&&fixed.every(dot=>moving.some(o=>o.equals(dot))),'Retained party and enemy cells '+i);
  for(let y=0;y<144;y++)peak=Math.max(peak,[...cells,...moving].filter(q=>y>=q[0]-16&&y<q[0]-8).length);
  check(peak<=10,'No scanline omission');
  nativePartyTiles(chr).copy(vram,0x490);
  const expected=screen({...f.screen,vram:vram.toString('hex'),oam:Buffer.concat([...projected,...fixed]).toString('hex')},true);
  const pic=await read(f);
  check(pic.equals(expected),'Original school dots '+i+' byte '+pic.findIndex((x,k)=>x!==expected[k]));
 }
 return peak;
}
async function auditLearned({actor,learned,cure,actual,data,log,read,save,catalog,linked,rgb}){
 const e=actual.entries[0],party=buf(e.party),enemy=learned===37;
 const options={formation:3,counts:[2,3,3,0],back:false};
 const shot=label=>actual.menuShots.find(s=>s.label===label);
 const selected=shot('second-target'),next=shot('next'),slot=actor*64;
 const mp=s=>buf(s.records).subarray(slot+7,slot+15);
 const list=originalList(data,party,actor,buf(shot('start').records),buf(shot(enemy?'second-down4':'second-white').menu));
 check(list.top===6&&list.id===learned&&list.level===2&&list.slots[0]===255&&list.slots[12]===37&&list.slots[13]===40,'Actual B655 and B877 slots');
 const initial=mp(shot('start')),spent=Buffer.from(initial);spent[2]--;
 check(e.formation===3&&e.profile===46&&e.counts==='02030300'&&initial[2]===3,'Learned spell fixture');
 const view=originalSelectionView(data,options),mode=sourceMagicTargetMode(data,learned);
 const target=sourceTarget(data,view.env,Buffer.alloc(11),mode.flags,{begin:true});
 for(const s of actual.menuShots.slice(0,actual.menuShots.indexOf(shot('all'))+1)){
  check(mp(s).equals(initial)&&s.bag===shot('start').bag,'No MP or item debit during input '+s.label);
  if(s.mode!==9)continue;
  const [top,row,col,scroll]=buf(s.menu);
  const third=['third-slot','reject-zero'].includes(s.label),middle=['disabled','reject-disabled','middle'].includes(s.label);
  const x=34+36*col;
  check(top===list.top&&scroll===(row===4?1:0)&&col===(third?2:middle||s.label.endsWith('white')?1:0),'B655 scroll and column '+s.label);
  const hand=objects(buf(s.screen.oam)).filter(q=>q[2]>=89&&q[2]<=92);
  check(hand.length===4&&hand.every((q,i)=>q.equals(Buffer.from([120+(row-scroll)*8+(i>>1)*8,8+x+(i&1)*8,89+i,3]))),'All spell cursor cells '+s.label);
  const pic=await read(s);
  listInk(pic,list.top,scroll,initial,party,actor);
  check(pic.subarray(106*480).equals(screen(s.screen).subarray(106*480)),'Actual spell list scanout '+s.label);
 }
 if(cure)check(list.slots.subarray(9,12).equals(Buffer.from([28,30,33]))&&shot('reject-disabled').mode===9&&shot('reject-zero').mode===9&&!initial[3],'Third column and exhausted MP');
 check(shot('empty').mode===9&&shot('close').mode===1&&shot('cancel-target').mode===1&&buf(shot('cancel-target').ui)[0]===actor,'Reject empty, cancel list and target');
 for(const s of [shot('first-target'),selected])check(s.mode===6&&buf(s.menu).subarray(0,11).equals(target),'Original B8CD target');
 const chosen=buf(shot('all').records);
 check(chosen[slot+46]===200+learned&&chosen[slot+47]===(enemy?target[0]:target[1]&240)&&chosen[slot+48]===(enemy?128:0),'Confirmed learned command');
 const [before,after,rows]=castBoundary(log,actor),v=actual.commands.find(s=>buf(s.records)[R.actor]===actor);
 const b=Buffer.alloc(COMMAND_CAST_BYTES);
 b.set(before.records);b[R.actor]=actor;b.set(before.bag,Q.bag);b.set(party.subarray(256,512),Q.party);b[Q.level]=2;
 const q=sourceCommandCast(data,b,[...before.rng.subarray(1)],original.table),cast=q.state.subarray(Q.cast,Q.cast+69);
 check(q.ok&&cast[C.spell]===learned&&!cast[C.item]&&buf(v.cast).equals(cast)&&buf(v.call).equals(q.state.subarray(Q.command,Q.command+11)),'9DE4 active spell');
 check(buf(v.records).equals(q.state.subarray(0,828))&&buf(v.rng).subarray(1).equals(q.counters),'Original records, damage, RNG and MP');
 check(before.records.subarray(slot+7,slot+15).equals(initial)&&before.bag.equals(after.bag)&&mp(v).equals(spent)&&mp(next).equals(spent),'One MP only at execution');
 check(rows.filter(s=>s.tag==='A').length===12&&next.mode===1&&shot('retarget').mode===2,'Complete turn and following command');
 const walk=[],charge=[],ms=magicSource(data,{...options,profile:0,spell:learned,mask:cast[C.hit],targets:cast[C.mask],enemy,itemActor:actor,
  offsets:catalog.profiles.find(p=>p.profile===e.profile).enemyYOffsets,traceCast:f=>charge.push(f),traceParty:c=>walk.push(partyOamInput(c)),
  jobs:Array.from({length:4},(_,i)=>party[256+i*64]),rows:Array.from({length:4},(_,i)=>party[527+i*64]&1)});
 const frames=actual.castRuns.slice(actual.castRuns.findIndex(f=>f.owner===29&&f.picture===1));
 check(enemy||!!cast[C.hit]===cure,'White hit from original RNG');
 if(cure)check((before.records[1]&4)&&!(after.records[1]&4)&&!(buf(next.records)[1]&4),'Actual blindness removed');
 const steps=walk.length/2,waits=enemy?32:0,pre=frames.slice(steps,steps+charge.length);
 const pose=frames[steps+charge.length],magic=frames.filter(f=>f.owner===29&&f.tall),numbers=frames.filter(f=>f.owner===28);
 check(steps===8&&charge.filter(f=>f.pc===0xb0e6).length===(enemy?44:0)&&charge.filter(f=>f.pc===0xb129).length===(enemy?0:16),'BEA0, black and white source waits');
 check(frames.length===walk.length+charge.length+2+ms.frames.length+waits&&frames.every((f,i)=>f.picture===i+1)&&numbers.length===waits&&magic.length===(cast[C.hit]?ms.frames.length:0),'Every original publication '+[frames.length,walk.length,charge.length,ms.frames.length,numbers.length,magic.length]);
 const tick=f=>buf(actual.audio.find(a=>a.frame===f.frames).consumed).readUInt32LE();
 const requests=actual.requests.filter(r=>r.tick>=tick(frames[0])&&r.tick<=tick(frames.at(-1)));
 const sounds=[...ms.sounds];sounds.splice(1,0,255);
 check(requests.length===sounds.length&&requests.every((r,i)=>r.op===(sounds[i]===255?8:7)&&r.arg===(sounds[i]&127)),'Ordered B0D8, AC40 and body audio '+JSON.stringify(requests));
 const {m}=initializedBattle(data,{...options,rows:[0,0,0,0],terrain:0});
 m.c.banks=[0x2e,0x2f,0x3e,0x3f];m.c.m[0x7cf6]=0x17;m.c.m[0x7d8b]=party[256+actor*64];m.c.x=0;m.call(0xa9cf);
 const job=nativePartyTiles(m.ppu.bytes.subarray(0x1390,0x1490));
 const peak=await auditCharge({actor,pose,pre,charge,job,read});
 const base=await read(pose);
 for(const f of frames.filter(f=>!f.tall&&f.owner===29&&!pre.includes(f)))check((await read(f)).equals(screen(f.screen)),'Advance and retreat '+f.picture);
 const ink=screen({...pose.screen,bgPalette:'00'.repeat(64),objPalette:'ff'.repeat(64),oam:pose.screen.oam.slice(0,256)+'00'.repeat(32)});
 for(const [i,f] of magic.entries()){
  const expected=magicSourcePixels(ms.frames[i],base,false);
  if(enemy&&ms.frames[i].pc===0xb7ad)for(let k=0;k<ink.length;k++)if(ink[k])expected[k]=base[k];
  const pic=await read(f);
  check(pic.equals(expected),'Actual spell body '+i+' byte '+pic.findIndex((x,k)=>x!==expected[k]));
 }
 if(enemy)await verifyDigits({data,linked,e,cast,before,party,back:false,mixed:false,frames,numbers,read,save,rgb,homePicture:walk.length+charge.length+ms.frames.length+2});
 for(let i=0;i<4;i++)checkHP(data,await read(next),buf(next.records),i);
 await save('list',shot(enemy?'second-down4':'second-white'));await save('target',selected);await save('charge',pre[12]);await save('release',pre.at(-2));
 if(magic.length)await save('effect',magic[magic.length>>1]);await save('next',next);
 const clock=new Map(actual.audio.map(t=>[t.frame,t.master]));
 const interval=last=>Math.round((clock.get(last.frames)-clock.get(pre[0].frames))*1000/actual.audio[0].rate);
 const timingMs={firstToLastCharge:interval(pre[enemy?43:63]),throughLastProjectile:enemy?interval(pre.at(-1)):null};
 return {timingMs,actor,spell:learned,level:3,mp:[initial[2],spent[2]],peak,steps,charge:enemy?44:64,travel:enemy?charge.length-44:0,magic:magic.length,numbers:waits,requests:sounds.length,actions:actual.commands.length};
}

async function checkEnemyRemoval({data,options,mask,priorDead=0,death,next,numbers,read,rgb}){
 const a=deathOwnership(data,options),source=!death.length?null:deathPictures(data,options,mask);
 for(const [i,f]of (next?[...death,next]:death).entries()){
  const pic=await read(f),picture=f===next?37:i>>1;
  if(f!==next)check(f.picture===numbers.at(-1).picture+1+i&&(f.death===picture||f.death===picture+1)&&screen(f.screen).equals(pic),'Both death waits '+i);
  for(let y=0;y<88;y++)for(let x=0;x<160;x++){
   const at=y*160+x;if(!a.owner[at])continue;
   const [sx]=sourceCoordinate(a.p,x,0),sy=a.sourceY[at];
   const keep=!(a.owner[at]&priorDead)&&(picture<37?deathSourceVisible(source.frames[picture],sx,sy):!(a.owner[at]&mask));
   const pos=((y+16)*160+x)*3;
   check(pic.subarray(pos,pos+3).equals(rgb(keep?a.base.words[y*448+x]:0)),'Death stencil '+picture+'/'+x+','+y);
  }
 }
}
// The final physical OAM scan contains the bottom replacements only.
// Reconstruct the logical list in source order and verify both deadlines,
// the untouched four slots and the actual bytes written by the ISR.
function summonScreen(f){
 // magic_tall is already zero on the last held scanout. Only the
 // physical LCDC in that frame determines its object height.
 if(!(f.screen.lcdc&4)||f.dense<2)return f.screen;
 const initial=buf(f.initial),raw=buf(f.screen.oam),plan=buf(f.plan),tail=Buffer.from(initial);
 check(f.count>=1&&f.count<=4&&!initial.subarray(0,8).some(Boolean),'Tall spill count');
 const logical=[raw.subarray(0,136),initial.subarray(8)];
 for(let i=0;i<f.count;i++){
  const [line,at]=plan.subarray(6*i),q=plan.subarray(6*i+2,6*i+6);
  check(at===136+4*i&&(!i||line>=plan[6*i-6]+4)&&line>initial[at-128]&&line+20<=q[0],'Complete 16-row spill lifetime');
  q.copy(tail,at-128);logical.push(q);
 }
 check(raw.subarray(136).equals(tail.subarray(8)),'Physical bottom slots');
 return {...f.screen,oam:Buffer.concat(logical).toString('hex')};
}
async function summonBudget(poses,read){
 let peak=0,max=0,logical=0,reused=0,quakeWithReuse=0;
 for(const f of poses){
  const tall=!!(f.screen.lcdc&4),dense=!tall&&(f.dense===2||f.dense===3),page=summonScreen(f),os=objects(buf(page.oam).subarray(0,dense?128:undefined)),lines=new Uint8Array(144);
  if(tall){
   const reconstructed=screen({...page,quake:f.scroll},true);
   check((await read(f)).equals(reconstructed),'All tall pixels, including replaced slots and quake '+f.picture);
   if(f.dense>=2){reused++;if(f.scroll)quakeWithReuse++;}
  }
  if(dense)lines.set(denseSchedule(buf(f.initial),buf(f.plan),f.count).lines);
  logical=Math.max(logical,os.length+(dense?objects(buf(f.initial)).length+f.count:0));
  for(const o of os)for(let y=o[0]-16;y<o[0]-(f.screen.lcdc&4?0:8);y++)if(y>=0&&y<144)peak=Math.max(peak,++lines[y]);
  max=Math.max(max,objects(buf(f.screen.oam)).length);
  check(peak<=10,'OAM line '+f.picture+' '+peak);
 }
 return {peak,max,logical,reused,quakeWithReuse};
}
async function auditFamily({data,family,back,actual,read,save,linked,rgb,actor,e,party,cast,before,after,frames,poses,numbers,deaths,q,job,dead,book}){
 const p=summonProgram(data,family),steps=back?16:8,entry=steps+82+33;
 const full=poses[entry+9],home=poses.at(-1),fail=([0,17,22].includes(family)&&cast[C.messages]===59)||(family===18&&!cast[C.hit]);
 const tail=fail?0:p.tail.length*cast[C.mask].toString(2).replaceAll('0','').length;
 const dash=family===0&&!fail;
 const expected=entry+10+(fail?0:p.frames)+(dash?17:33+steps+1)+(p.tail.length?tail+1:0);
 check(poses.length===expected&&poses.every((f,i)=>f.picture===i+1),'B050 waits '+poses.length+'/'+expected);
 check((job===15?family%3<2:family%3===2)&&cast[C.spell]===91+family,'Natural summon branch '+cast[C.spell]);
 check(linked('summon_program_'+family,0,p.bytes.length).equals(p.bytes),'Linked branch dictionary');
 const oam=buf(full.screen.oam),vram=buf(full.screen.vram);
 check(vram.subarray(256,256+p.bytes[1]*16).equals(Buffer.concat(p.patterns)),'Resident source patterns');
 const body=Buffer.from(p.body.flatMap(([y,x,t,a])=>[16+y,back?160-x:8+x,t,a^(back?32:0)]));
 check(oam.subarray(0,body.length).equals(body),'All stationary summon cells');
 check((await read(full)).equals(screen(summonScreen(full),true)),'Native stationary scanout');
 // Verify every publication, not just a peak. Translate the retained
 // fragments back to their original 8x8 tiles and compare both halves.
 const retained=objects(buf(poses[0].screen.oam).subarray(128));
 const colors=cgbPalette(Array.from({length:64},(_,i)=>i));
 const baseColors=buf(full.screen.bgPalette).subarray(0,16);
 const shades=Array.from({length:5},(_,depth)=>cgbPalette(Array.from({length:8},(_,i)=>{
  const code=Array.from({length:64},(_,j)=>j).find(j=>colors.readUInt16LE(2*j)===baseColors.readUInt16LE(2*i));
  return code>=16*depth?code-16*depth:15;
 })));
 const height=p.bytes[0]?16:8;
 let pos=entry,scans=0,flashes=0;
 const selected=Math.clz32(cast[C.mask])-24;
 const target=[4,7,16].includes(family),all=[8,18].includes(family);
 const mark=target?linked('encounter_hit_maps'+e.profile,selected*704,704):null;
 const fragments=target?objects(linked('encounter_hit_objects'+e.profile,selected*64,64)):null;
 for(const cmd of p.commands){
  if(fail&&pos===entry+10)break;
  const expectedBody=[];
  for(const [y,x,t,a]of objectsFromPage(p.pages[cmd[1]])){
   const left=(x+cmd[3])%(family===17&&cmd[8]===9?160:256),top=(y+cmd[4])&255;
   if(left<=152&&top+height<=104)expectedBody.push([16+top,back?160-left:8+left,t,a^(back?32:0)]);
  }
  const fx=family===8&&cmd[8]&&!(cast[C.mask]&(128>>(cmd[8]-1)))?[]:objectsFromPage(p.pages[cmd[2]]);
  for(let j=0;j<cmd[0];j++){
   const f=poses[pos++],os=objects(buf(summonScreen(f).oam));
   const raster=(family===3||family===17)&&cmd[9],ink=(target||all)&&(cmd[9]&127);
   const count=target&&ink?(height===16?null:fragments.length):retained.length;
   check(!!(f.screen.lcdc&4)===(height===16&&!raster)&&(count===null||os.length===expectedBody.length+fx.length+count*(raster?2:1)),'All visible cells '+f.picture+'/'+os.length);
   check(expectedBody.every((cell,i)=>os[i].equals(Buffer.from(cell))),'All moving body cells '+f.picture);
   for(const [i,[,,t,a]]of fx.entries()){
    const q=os[i+expectedBody.length];
    check(q[2]===t&&q[3]===(a^(back?32:0))&&q[0]>=16&&q[0]+height<=120&&q[1]>=8&&q[1]<=160,'Effect dots '+f.picture);
   }
   if(raster){
    const writes=p.src.scans[scans++],wave=family===3;
    const rows=Array.from({length:88},(_,y)=>{
     const nes=48+Math.floor((y+.5)*8/7),at=wave?nes-40:Math.min(3,Math.floor((nes-45)/24));
     return (back?-1:1)*Math.round((writes[at]<<24>>24)*7/(wave?15:24));
    });
    const depth=wave||scans<=65?0:1+Math.floor((scans-66)/8);
    check(buf(f.screen.bgPalette).subarray(0,16).equals(shades[depth])&&buf(f.screen.objPalette).subarray(32,48).equals(shades[depth]),'8C70 BG and residual fade '+f.picture);
    // Move the original fragments directly in RGB space. The reference
    // does not use the native halves, pattern offsets, or ISR buffer.
    const expected=screen({...f.screen,rows,firstFragment:expectedBody.length,
     oam:Buffer.concat([...os.slice(0,expectedBody.length),...retained])},true);
    const actualPixels=await read(f),bad=expected.findIndex((v,i)=>v!==actualPixels[i]);
    check((f.scroll&128)&&bad===-1,'IRQ scanout '+f.picture+' at '+Math.floor(bad/3)%160+','+Math.floor(bad/480)+' scroll '+f.scroll);
    if(scans===36)await save('raster',f);
    await save('line-'+scans,f);
    continue;
   }
   if(ink){
    const bg=buf(f.screen.bgPalette),obj=buf(f.screen.objPalette),offset=family===18?24:16;
    const pal=ink===1?buf(full.screen.bgPalette).subarray(offset,offset+8):p.inks[ink-1];
    const first=target?32:0;
    check(bg.subarray(first+2,first+8).equals(pal.subarray(2))&&obj.subarray(target?58:34,target?64:40).equals(pal.subarray(2)),'Source flash colors '+f.picture);
    flashes++;
    await save('line-'+flashes,f);
    if(all){
     check(bg.subarray(10,16).equals(pal.subarray(2))&&obj.subarray(42,48).equals(pal.subarray(2)),'Both live enemy palettes '+f.picture);
     if(flashes===3)await save('flash',f);
    }
    if(target){
     const ram=buf(f.screen.vram),addr=(f.screen.lcdc&8?0x1c40:0x1840);
     check(ram.subarray(addr,addr+352).equals(mark.subarray(0,352))&&ram.subarray(8192+addr,8192+addr+352).equals(mark.subarray(352).map(v=>v===11?12:v)),'A738 selected-only map '+f.picture);
     const pieces=[];
     for(const [y,x,t,a]of os.slice(expectedBody.length+fx.length))for(let d=0;d<height;d+=8){
      const at=(a&8?8192:0)+16*t+d*2,tile=ram.subarray(at,at+16);
      if(tile.some(Boolean))pieces.push([y+d,x,a&7,tile.toString('hex')].join());
     }
     const wanted=fragments.map(([y,x,t,a])=>[y,x,a&7,ram.subarray(8192+t*16,8208+t*16).toString('hex')].join());
     check(pieces.sort().join()===wanted.sort().join(),'All target fragments '+f.picture);
     check((await read(f)).equals(screen(summonScreen(f),true)),'Native target flash '+f.picture);
     if(flashes===3)await save('flash',f);
     continue;
    }
   }
   for(const [i,a]of retained.entries()){
    const q=os[os.length-retained.length+i];
    if(height===8)check(q.equals(a),'8x8 fragment '+f.picture);
    else{
     check(q[0]===a[0]&&q[1]===a[1]&&q[2]===2*i&&q[3]===(a[3]&247),'8x16 fragment '+f.picture);
     if(pos===entry+1){
      const at=(a[3]&8?8192:0)+16*a[2],tile=buf(poses[0].screen.vram).subarray(at,at+16);
      const pair=Buffer.alloc(32);pair.set(tile,a[3]&64?16:0);
      check(vram.subarray(i*32,i*32+32).equals(pair),'No omitted enemy tile '+i);
     }
    }
   }
  }
 }
 check(scans===(fail?0:p.src.scans.length),'One native publication per IRQ sequence');
 check(!home.scroll&&buf(home.screen.bgPalette).equals(buf(poses[0].screen.bgPalette)),'Restored scroll and BG colors');
 check(pos===entry+10+(fail?0:p.frames),'Program length');
 if(tail){
  let at=poses.length-tail-1;
  for(let slot=0;slot<4;slot++)if(cast[C.mask]&(128>>slot)){
   for(const [page]of p.tail){
    const f=poses[at++],ram=buf(f.screen.vram),oam=buf(f.screen.oam);
    for(const [j,[y,x,t,a]]of objectsFromPage(p.pages[page]).entries()){
     const cell=Buffer.from([26+slot*24+y,back?32-x:128+x,73+j,a^(back?32:0)]);
     check(oam.subarray(j*4,j*4+4).equals(cell),'Returned ally position '+slot+'/'+f.picture);
     check(ram.subarray(0x490+16*j,0x4a0+16*j).equals(p.bytes.subarray(16+(t-16)*16,32+(t-16)*16)),'Returned ally pattern '+slot+'/'+f.picture);
    }
   }
  }
  check(at===poses.length-1,'All ally bursts complete');
 }
 function objectsFromPage(bytes){
  return Array.from({length:bytes[0]},(_,i)=>bytes.subarray(1+4*i,5+4*i));
 }
 const budget=await summonBudget(poses,read);
 const initial=poses[0].screen;
 if(!dash)check(!home.tall&&buf(initial.objPalette).equals(buf(home.screen.objPalette)),'Palette and object height restored');
 if(!dash)for(const [lo,hi]of [[0,0x390],[0x490,0x700]])check(buf(initial.vram).subarray(lo,hi).equals(buf(home.screen.vram).subarray(lo,hi)),'Restore CHR '+lo);
 const clock=new Map(actual.audio.map(t=>[t.frame,t])),tick=f=>buf(clock.get(f.frames).consumed).readUInt32LE();
 const sounds=actual.requests.filter(s=>s.op===7&&s.tick>=tick(poses[0])&&s.tick<=tick(home)).map(s=>s.arg);
 const audio=p.tail.length?summonGraphics(data,Math.floor(family/3),family%3,back,null,{actor,targets:cast[C.mask]}).audio:p.src.audio;
 const expectedSounds=audio.filter((_,i)=>family!==8||!i||(cast[C.mask]&(128>>(i-1)))).map(n=>n&127);
 check(sounds.join()===(fail?expectedSounds.slice(0,1):expectedSounds).join(),'All SFX '+sounds+' vs '+expectedSounds);
 check(buf(home.cursor)[1]===((q.counters[0]+(fail?0:p.src.draws))&255),'Visual RNG');
 const damage=Array.from({length:16},(_,i)=>cast.readUInt16LE(C.numbers+2*i)),enemy=damage.slice(0,8).some(d=>d!==65535),ally=damage.slice(8).some(d=>d!==65535);
 check(numbers.length===(Number(enemy)+Number(ally))*32,'All numeral pages '+numbers.length+' '+damage);
 let digitCount=0;
 if(numbers.length){
  const checked=await verifyDigits({data,linked,e,cast,before,party,back,mixed:enemy&&ally,frames,numbers,read,save,rgb,homePicture:poses.length,allyOnly:!!(cast[5]&128)});
  digitCount=checked.digitCount+checked.countDigits(checked.rebound);
 }
 if(deaths.length)await save('death',deaths[36]);
 const moving=poses.slice(entry+10,entry+10+(fail?0:p.frames));
 // Keep a representative physical scanout rather than an empty hold
 // between the dash and the effect, or the party's final idle pose.
 const countFx=f=>objects(buf(f.screen.oam)).filter(q=>(q[3]&7)===3).length;
 const effect=fail?home:p.tail.length?poses.at(-10):
  moving.reduce((best,f)=>countFx(f)>countFx(best)?f:best,moving[Math.floor(moving.length*.5)]);
 for(const [key,f]of Object.entries({list:book,charge:poses[steps+12],summon:full,effect,home}))await save(key,f);
 return {family,actor,job,back,scans,flashes,boss:!!(before.records[R.flags]&128),kind:family%3,failed:fail,digitCount,mask:cast[C.mask],hit:cast[C.hit],mp:[3,2],dead,damage,...budget,poses:poses.length,numbers:numbers.length,death:deaths.length,sounds,elapsedMs:Math.round((clock.get(home.frames).master-clock.get(poses[0].frames).master)*1000/actual.audio[0].rate)};
}
// 2F/B38E, 33/BEA0 and AFB0. Compare the selected member throughout
// the walk, then the 40+1+40 caster and wand publications. B02A uses
// the NES clipping decision, with half-distance displacement on V6.
async function auditSummonCharge(data,e,party,actor,back,poses,read,level,kind){
 const rows=Array.from({length:4},(_,i)=>(party[527+i*64]&1)^Number(back));
 const jobs=Array.from({length:4},(_,i)=>party[256+64*i]),walk=[],pre=[];
 const ref=summonGraphics(data,level,kind,back,({pc,z})=>{
  if([0xafc9,0xafe1,0xafe7].includes(pc))pre.push(Buffer.from(z.subarray(512,552)));
 },{actor,rows,jobs,walk});
 const steps=rows[actor]?16:8;
 check(walk.length>=steps&&pre.length===81,'BEA0 and AFB0 source waits');
 const {m}=initializedBattle(data,{formation:e.formation,counts:[...buf(e.counts)],rows,jobs,back,terrain:0});
 const slot=24*actor;
 for(let i=0;i<steps;i++){
  const f=poses[i],want=v6PartyOam(runPartyOam(m.c,walk[i]),back).subarray(slot,slot+24);
  check(buf(f.screen.oam).subarray(32+slot,56+slot).equals(want),'B38E caster '+actor+' step '+i);
  check((await read(f)).equals(screen(f.screen)),'Caster approach scanout '+i);
 }
 const retained=objects(buf(poses[0].screen.oam).fill(0,32+slot,56+slot));
 for(const [i,b]of pre.entries()){
  const f=poses[steps+i],os=[],d=Math.max(0,i-40);
  const raw=i<40?b:Buffer.concat([b.subarray(16),b.subarray(0,16)]);
  for(let j=0;j<10;j++){
   const [y,t,a,x]=raw.subarray(j*4);
   if(!t||y>=239)continue;
   const shift=j<6?0:d;
   const px=x-(back?16:80)+(((j&1)!==+back)?-shift:shift);
   const py=y-33-4*actor+((j-6)&2?-shift:shift);
   os.push(Buffer.from([16+(shift?Math.max(0,Math.min(96,py)):py),8+(shift?Math.max(0,Math.min(152,px)):px),t,(a&3)|((a&192)>>1)]));
  }
  const projected=Buffer.concat(os),page=buf(f.screen.oam);
  check(page.subarray(0,40).equals(Buffer.concat(os,40)),'AFB0 caster, wand, release '+actor+'/'+i+' '+projected.toString('hex')+' '+page.subarray(0,40).toString('hex'));
  check(buf(f.screen.vram).subarray(0x490,0x590).equals(ref.resources.charge),'Resident summon charge '+i);
  const rawPage=Buffer.concat([projected,...retained]).toString('hex');
  const rendered=screen({...f.screen,oam:rawPage},true);
  check((await read(f)).equals(rendered),'Physical charge scanout '+i);
  if(f.edge){
   const edge=await read(f.edge);
   check(edge.equals(rendered)||edge.equals(await read(poses[steps+i-1])),'Wand DMA boundary '+i);
  }
 }
}
async function auditSummon({actor,back,data,actual,log,linked,read,save,rgb,family,position}){
 const level=family>=0?Math.floor(family/3):4;
 const e=actual.entries[0],shot=label=>actual.menuShots.find(s=>s.label===label);
 const start=shot('start'),book=shot('book'),all=shot('all'),next=shot('next'),party=buf(e.party);
 const original=encounterEntryOriginal(data,e.formation,e.seed,buf(e.before));
 check(e.counts===Buffer.from(original.counts).toString('hex')&&e.type===(back?136:0),'Source encounter population and orientation');
 if(!position)check(e.formation===3&&e.counts==='02030300','Eight-enemy encounter');
 const list=originalList(data,party,actor,buf(start.records),buf(book.menu)),base=64*actor;
 check(list.top===level&&list.id===55-level*7&&list.level===level&&book.mode===9&&all.mode===(actor===3?3:1),'B877 learned summon, automatic confirm');
 check(!actual.menuShots.some(s=>s.label==='single'||s.label==='outward'),'No target cursor');
 const selected=buf(all.records),initial=selected.subarray(base+7,base+15);
 check(initial[level]===3&&selected.subarray(base+46,base+49).equals(Buffer.from([255-level*7,0,0])),'ID only, no MP at reservation');
 const hand=objects(buf(book.screen.oam)).filter(q=>!(q[3]&8)&&q[2]>=89&&q[2]<=92);
 check(hand.length===4&&hand.every((q,i)=>q.equals(Buffer.from([120+(i>>1)*8,42+(i&1)*8,89+i,3]))),'Full summon cursor');
 listInk(await read(book),level,0,initial,party,actor);
 listLabels(await read(book),linked,list.slots.subarray(0,1),0);
 const [before,after]=castBoundary(log,actor),v=actual.commands.find(x=>buf(x.records)[R.actor]===actor);
 const b=Buffer.alloc(COMMAND_CAST_BYTES);
 b.set(before.records);b[R.actor]=actor;b.set(before.bag,Q.bag);b.set(party.subarray(256,512),Q.party);b[Q.level]=level;
 const q=sourceCommandCast(data,b,[...before.rng.subarray(1)],original.table),cast=buf(v.cast);
 check(q.ok&&cast.equals(q.state.subarray(Q.cast,Q.cast+69))&&buf(v.call).equals(q.state.subarray(Q.command,Q.command+11)),'Original summon call, names, messages and numbers');
 check(buf(v.records).equals(q.state.subarray(0,828))&&buf(v.rng).subarray(1).equals(q.counters),'Original summon calculation, RNG and MP');
 check(before.records[base+7+level]===3&&after.records[base+7+level]===2&&(family>=0||buf(next.records)[base+11]===2)&&before.bag.equals(after.bag),'Exactly one MP, no item');
 const post=q.summonResult;
 let dead=0;
 // Unoccupied enemy slots enter with the KO flag set. Only occupied
 // positions participate in 34/8478 and the two waits per picture.
 for(let i=0;i<8;i++)if(post[R.types+i]!==255&&(post[R.dead+i]&128))dead|=128>>i;
 const removed=sourceDeath(data,back,dead,1,[...post.subarray(R.types,R.types+8)],[...before.credit]);
 post.set(removed.types,R.types);post[R.remaining]=removed.remaining;
 check(after.records.equals(post)&&after.credit.equals(removed.counts),'Summon death and credit '+JSON.stringify({changed:[...post].flatMap((n,i)=>n===after.records[i]?[]:[[i,n,after.records[i]]]),expected:removed.counts.toString('hex'),actual:after.credit.toString('hex'),spell:cast[C.spell]}));
 const job=party[256+base],kind=cast[C.spell]-91-level*3,quake=kind===2;
 check(job===15?kind===0||kind===1:quake,'Conjurer versus fixed third effect');
 if(position)family=level*3+kind;
 const source=level===4?summonGraphics(data,4,kind,back):null,allFrames=actual.castRuns.filter(f=>f.command===v.command);
 // The command serial increments before the previous owner's final
 // shadow is reset. Begin when B050 publishes its first actual frame.
 const frames=allFrames.slice(allFrames.findIndex(f=>f.owner===30&&f.picture===1));
 const pubs=[...log.matchAll(/summon-publications:([\d,]+)/g)].at(-1)?.[1].split(',').map(Number);
 if(pubs?.[0]===0)pubs.shift(); // owner reset, before publication 1
 // A short numeral setup can already own the next request at LY144.
 // Retain the published party page only if all eight leading OBJ slots at the
 // front are empty and the complete restored caster is still visible.
 const firstPage=frames.findIndex(f=>f.owner===28);
 if(pubs&&firstPage>0&&firstPage+1===pubs.length&&frames[firstPage-1].owner===30){
  const f=frames[firstPage],o=buf(f.screen.oam);
  if(!o.subarray(0,32).some(Boolean)&&objects(o.subarray(32+24*actor,56+24*actor)).length===6){
   check((await read(f)).equals(screen(f.screen)),'Retreat at AD2B handoff');
   f.owner=30;
  }
 }
 const poses=frames.filter(f=>f.owner===30),numbers=frames.filter(f=>f.owner===28),deaths=frames.filter(f=>f.owner===10);
 if(position)check(pubs?.length===poses.length&&pubs.every((v,i)=>v===(poses[i].picture&255)),'All B050 publications '+pubs?.length+'/'+poses.length);
 await auditSummonCharge(data,e,party,actor,back,poses,read,level,kind);
 const follow=position?await summonBudget([...numbers,...deaths],read):null;
 if(position)check(deaths.length===(dead?74:0),'Two waits per death picture '+dead+'/'+deaths.length);
 if(position&&deaths.length){
  await checkEnemyRemoval({data,options:{formation:e.formation,counts:original.counts,back},mask:dead,
   death:deaths,numbers:numbers.length?numbers:poses,read,rgb});
 }
 if(level!==4){
  const report=await auditFamily({data,family,back,actual,read,save,linked,rgb,actor,e,party,cast,before,after,frames,poses,numbers,deaths,q,job,dead,book});
  return position?{...report,follow}:report;
 }
 const steps=back?16:8,body=poses.slice(steps+82),end=quake?124:110;
 check(poses.length===steps*2+82+end+33+1&&poses.every((f,i)=>f.picture===i+1),'All summon waits '+poses.length);
 check(numbers.length===32&&numbers.every((f,i)=>f.picture===poses.length+1+i),'Original numeral page');
 check(deaths.length===(dead?74:0),'Both death waits');
 const r=source.resources,mask=cast[C.hit],mp=[3,after.records[base+11]];
 check(quake?mask===cast[C.mask]:mask&&!(mask&(mask-1)),'Automatic target scope');
 if(quake){
  for(let i=0;i<63;i++)check(body[60+i].scroll===(original.table[(q.counters[0]+i)&255]&3),'Quake displacement '+i);
  check(body[123].scroll===0&&poses.at(-1).scroll===0,'Scroll released before numerals');
 }
 const shown=body[42],full=objects(buf(shown.screen.oam).subarray(0,120));
 check(full.length===30,'All 30 body objects');
 check(buf(poses[steps+12].screen.vram).subarray(0x490,0x590).equals(r.charge),'Original charge tiles');
 const map=back?summonGraphics(data,4,kind).resources.oam:r.oam;
 check((await read(shown)).equals(screen(shown.screen)),'Native summon presentation');
 for(const [i,o] of full.entries()){
  const [y,tile,a,x]=map.subarray(i*4,i*4+4);
  check(o.equals(Buffer.from([y-16,back?232-x:x-64,tile,a|(back?32:0)])),'8E76 projected cell '+i);
 }
 const budget=await summonBudget(poses,read);
 for(let i=42;i<end;i++){
  const f=body[i],o=buf(f.screen.oam),vram=buf(f.screen.vram);
  const striking=!quake&&i>=46&&i<109;
  check(vram.subarray(0x390,0x570).equals(r.chr),'Resident Titan dots '+i);
  const fixed=striking?92:120;
  check(o.subarray(0,fixed).equals(buf(shown.screen.oam).subarray(0,fixed)),'Fixed Titan map '+i);
  const retained=objects(buf(poses[0].screen.oam).subarray(128)).map(v=>v.toString('hex'));
  if(striking){
   check(f.dense===(i===108?3:2)&&vram.subarray(16,160).equals(r.impact),'Native impact tiles '+i);
   const moving=objects(buf(f.initial)),plan=buf(f.plan);
   for(let k=0;k<f.count;k++)moving.push(plan.subarray(6*k+2,6*k+6));
   const logical=[...retained,...full.slice(23).map(v=>v.toString('hex'))];
   check(moving.map(v=>v.toString('hex')).sort().join()===logical.sort().join(),'All Titan cells and enemy fragments '+i);
   const logicalOam=Buffer.concat([o.subarray(0,128),...moving]);
   check((await read(f)).equals(screen({...f.screen,oam:logicalOam.toString('hex')},true)),'Physical impact scanout '+i);
   for(let j=0;j<9;j++)check(o[94+j*4]===j+1&&o[95+j*4]===3,'All nine impact cells '+i);
  }else check(objects(o.subarray(128)).map(v=>v.toString('hex')).join()===retained.join(),'Retain enemy fragments '+i);
 }
 const home=poses.at(-1),beforeVRAM=buf(poses[0].screen.vram),afterVRAM=buf(home.screen.vram);
 for(const [lo,hi]of [[16,160],[0x490,0x590]])check(beforeVRAM.subarray(lo,hi).equals(afterVRAM.subarray(lo,hi)),'Restore VRAM '+lo);
 check(buf(poses[0].screen.objPalette).equals(buf(home.screen.objPalette)),'Restore OBJ palettes');
 check(buf(home.cursor)[1]===((q.counters[0]+source.draws)&255),'Original visual RNG count');
 const {damage,digitCount}=await verifyDigits({data,linked,e,cast,before,party,back,mixed:false,frames,numbers,read,save,rgb,homePicture:poses.length});
 if(next)await checkEnemyRemoval({data,options:{formation:e.formation,counts:original.counts,back},mask:dead,death:deaths,next,numbers,read,rgb});
 if(dead)await save('death',deaths[36]);
 const clock=new Map(actual.audio.map(t=>[t.frame,t])),tick=f=>buf(clock.get(f.frames).consumed).readUInt32LE();
 const sounds=actual.requests.filter(s=>s.op===7&&s.tick>=tick(poses[0])&&s.tick<=tick(home)).map(s=>s.arg);
 check(sounds.join()===source.audio.map(n=>n&127).join(),'Original charge and effect SFX '+sounds);
 if(next)for(let i=0;i<4;i++)checkHP(data,await read(next),buf(next.records),i);
 for(const [key,f]of Object.entries({list:book,charge:poses[steps+12],summon:shown,effect:body[60],...(next?{next}:{home})}))await save(key,f);
 return {family:12+kind,...budget,...(position?{follow}:{}),actor,job,back,kind,mask,mp,dead,remaining:removed.remaining,damage,digitCount,poses:poses.length,numbers:numbers.length,death:deaths.length,sounds,elapsedMs:Math.round((clock.get(home.frames).master-clock.get(poses[0].frames).master)*1000/actual.audio[0].rate)};
}
async function auditEventEntry({data,actual,controlled,read,save,back,rgb}){
 const e=actual.entries[0],original=encounterEntryOriginal(data,e.formation,e.seed,buf(e.before));
 const {table,counts,types,ids,rng}=original,field=buf(e.field);
 check(field[10]===32&&field[16]===4&&field[77]===(e.formation&255)&&field.readUInt16LE(28)===e.steps,'F7 dispatch without random step');
 check(e.type===(back?136:original.type)&&e.first===original.first,'F7 orientation and initiative');
 check(e.counts===Buffer.from(counts).toString('hex')&&e.monsters===Buffer.from([...types,...ids]).toString('hex')&&ids[0]===controlled.monster,'F7 encounter names and slots');
 check(e.initialPlan===Buffer.from([255,1,...ids]).toString('hex'),'F7 entry plan');
 const loader=battleCpu(data,0x18);
 loader.m.set(ids,0x7d6b);loader.m.set(table,0x7be3);loader.m.set(rng.subarray(1),0x15);
 loader.a=loader.y=0;loader.call(0xa4f6);
 check(buf(e.rng).subarray(1).equals(loader.m.subarray(0x15,0x18)),'B57A entry RNG');
 check(actual.requests.some(r=>r.op===2&&r.arg===42),'2E/9D82 boss song');
 const visual=deathOwnership(data,{formation:e.formation,counts,back,terrain:e.background});
 const image=await read(e);
 await save('entry',e);
 let dots=0;
 for(let y=0;y<88;y++)for(let x=0;x<112;x++){
  const xx=back?159-x:x,k=((y+16)*160+xx)*3,color=visual.base.words[y*448+xx];
  if(color)dots++;
  check(image.subarray(k,k+3).equals(rgb(color)),'F7 boss pixel '+xx+','+y);
 }
 check(dots>0&&dots===visual.base.words.filter(Boolean).length,'All visible boss dots');
 check(buf(e.initialEnemy).equals(loader.m.subarray(0x7675,0x76b5)),'F7 loader before input');
 return {dots,table,ids,formation:e.formation};
}
async function auditBoss({data,actual,log,controlled,read,save,back,linked,rgb,event}){
 const {dots,table,ids,formation}=event,e=actual.entries[0];
 const [before,after,rows]=castBoundary(log,4),entry=rows.find(x=>x.tag==='B'),order=rows.find(x=>x.tag==='O');
 check(entry&&order,'Boss reservation boundaries');
 const seed=turnSeed(3);seed.set(entry.records);
 const cleared=sourceTurn(data,seed,[...entry.rng.subarray(1)],table).state;
 cleared[OP]=0;cleared.set([(controlled.clock+1)&255,controlled.cursor,...ids],PLAN);
 check(entry.records[R.flags]===(129|((formation>>8)<<3))&&entry.records[R.types]===0&&entry.records.subarray(R.types+1,R.types+8).every(t=>t===255),'Single boss only');
 const plan=sourceTurn(data,cleared,[...entry.rng.subarray(1)],table);
 check(plan.ok&&plan.state.subarray(256,768).equals(order.records.subarray(256,768))&&plan.counters.equals(order.rng.subarray(1)),'A732 enemy reservation and counters');
 const a=actual.commands.find(x=>buf(x.records)[R.actor]===4);
 const b=Buffer.alloc(COMMAND_CAST_BYTES);b.set(before.records);b[R.actor]=4;b.set(before.bag,Q.bag);b.set(buf(a.canonical).subarray(256,512),Q.party);
 const q=sourceCommandCast(data,b,[...before.rng.subarray(1)],table),cast=buf(a.cast),id=cast[C.spell];
 check(id===(controlled.clock===1?77:controlled.monster===210?34+controlled.cursor:57),'Expected natural script action '+id);
 check(q.ok&&buf(a.call).equals(q.state.subarray(Q.command,Q.command+11))&&cast.equals(q.state.subarray(Q.cast,Q.cast+69)),'Boss mask, HP numerals and messages');
 check(buf(a.records).equals(q.state.subarray(0,828))&&buf(a.rng).subarray(1).equals(q.counters),'9DE4 status, element and RNG');
 const ai=buf(a.ai);
 check(ai[0]===(id===77?255:0)&&ai[1]===plan.state[PLAN+1],'Independent script and barrier counters');
 const post=sourceResult(data,q.state.subarray(0,828),0,q.counters,table);
 check(post.ok&&after.records.equals(post.state),'9369 status commit');
 // The command serial may advance while the previous numeral page is
 // still on screen. The new actor's first magic publication starts here.
 const samples=actual.castRuns.filter(x=>x.command===a.command);
 const start=samples.findIndex(x=>x.owner===29);
 check(start===0||start===1&&samples[0].owner===28&&samples[0].picture>samples[1].picture,'Enemy owner handoff');
 // At LY144 the preceding attacker's blink (#8) may already have
 // handed off to owner 29. The spell always starts on publication 9.
 const frames=samples.slice(start),body=frames.filter(f=>f.owner===29&&f.picture>=9),numbers=frames.filter(f=>f.owner===28);
 check(frames.every((f,i)=>f.picture===frames[0].picture+i),'Uninterrupted enemy publications');
 check(body[0]?.picture===9,'Boss animation published');
 const budget=await summonBudget(frames,read);
 if(id===77||id===57){
  const ref=magicSource(data,{profile:back?2:0,spell:id,enemySpecial:cast[6],mask:cast[C.hit]});
  check(actual.requests.some(r=>r.op===7&&r.arg===(ref.sounds.at(-1)&127)),'Original special SFX');
  if(id===77){
   const steps=ref.frames.filter(x=>x.pc===0x8785);
   check(body.length===steps.length&&!numbers.length,'Barrier waits without damage '+body.length);
   for(let i=0;i<steps.length;i++){
    const palette=buf(body[i].screen.bgPalette),color=cgbPalette(Buffer.from([steps[i].ink,15,15,15]));
    for(const off of [0,8,16])check(palette.readUInt16LE(off)===color.readUInt16LE(0),'Barrier backdrop '+i);
   }
  }else{
   const poses=ref.frames.filter(x=>x.pc===0xbb94);
   // The actor handoff precedes two blank load/release pages and
   // all 32 BB94 waits. Compare all 32 cells including transparent bits.
   check(body.length===poses.length+2,'Flame waits '+body.length);
   for(const [i,f] of body.slice(1,-1).entries()){
    const o=buf(f.screen.oam),vram=buf(f.screen.vram),{raw,chr,palette}=poses[i];
    check((f.screen.lcdc&4)&&buf(f.screen.objPalette).subarray(24,32).equals(palette),'Flame palette and height '+i);
    for(let j=0;j<32;j++){
     const col=j&1,row=j>>1,dst=((row>>1)*2+(col^Number(back)))*4;
     const at=0x2000+16*(o[dst+2]+(row&1)),tile=raw[j*4+1]*16;
     check(o[dst]===16+(row>>1)*16&&o[dst+1]===raw[j*4+3]-(back?8:72)&&!(o[dst+2]&1)&&(o[dst+3]&223)===11,'Flame position '+i+'/'+j);
     for(let y=0;y<8;y++)for(let plane=0;plane<2;plane++){
      let bits=chr[tile+plane*8+y];
      if(!!(raw[j*4+2]&64)!==!!(o[dst+3]&32))bits=parseInt(bits.toString(2).padStart(8,'0').split('').reverse().join(''),2);
      check(vram[at+y*2+plane]===bits,'Flame pattern '+i+'/'+j+'/'+y+'/'+plane);
     }
    }
   }
  }
 }
 if(id!==77)check(numbers.length===32,'All damage waits '+numbers.length);
 if(id<57){
  const rows=Array.from({length:4},(_,i)=>buf(e.party)[527+i*64]&1);
  const ref=magicSource(data,{profile:back?2:0,spell:id,mask:cast[C.hit],rows});
  check(body.length===ref.frames.length&&body.every(f=>f.tall),'Hein original waits');
  const base=await read(body[0]);
  for(const [i,f] of body.entries()){
   const expected=magicSourcePixels(ref.frames[i],base,back);
   check((await read(f)).equals(expected),'Hein original spell pixels '+i);
  }
  check(actual.requests.some(r=>r.op===7&&r.arg===(ref.sounds.at(-1)&127)),'Original spell sound');
 }
 await save('effect',body[id===77?1:body.length>>1]);
 let digitCount=0;
 if(numbers.length){
  const checked=await verifyDigits({data,linked,e,cast,before,party:buf(e.party),back,mixed:false,frames,numbers,read,save,rgb,homePicture:body.at(-1).picture,allyOnly:true,foe:true});
  digitCount=checked.countDigits(checked.rebound);
 }
 return {dots,formation,digitCount,foe:controlled.foe,spell:id,back,magic:body.length,numbers:numbers.length,cursor:ai[1],clock:ai[0],weakness:after.records[274],...budget};
}
export async function auditDenseCast({controlled={},actor,learned,cure,group=0,family=-1,position,vanished=false,combined=false,back,mixed=false,casterKO=false,lastHero=false,queued='',ownerLog,data,actual,log,catalog,linked,read,save,rgb}){
 const event=controlled.eventId?await auditEventEntry({data,actual,controlled,read,save,back,rgb}):null;
 if(controlled.foe)return auditBoss({controlled,data,actual,log,read,save,back,linked,rgb,event});
 if(group===27){
  const result=await auditSummon({family,position,actor,back,data,actual,log,linked,read,save,rgb});
  if(event)Object.assign(result,{formation:event.formation,dots:event.dots});
  if(controlled.filtered)check(result.mask===224,'Exclude fallen fourth character');
  if(controlled.escapeReturn){
   const [,after]=castBoundary(log,actor),state=buf(actual.shots[1].state);
   check(after.records[R.result]===2,'Escape from original action');
   await save('field',actual.shots[1]);
   for(let i=0;i<4;i++){
    const p=i*64,a=p+256;
    check(state[a+2]===(after.records[p+1]&254)&&state.readUInt16LE(a+12)===after.records.readUInt16LE(p+3),'8315 status/HP');
    for(let j=0;j<8;j++)check(state[a+48+j*2]===after.records[p+7+j],'8315 all MP');
   }
  }
  return result;
 }
 if(learned)return auditLearned({actor,learned,cure,actual,data,log,read,save,catalog,linked,rgb});
 const e=actual.entries[0],options={formation:3,counts:[2,3,3,0],back};
 check(e.formation===3&&e.seed===22&&e.type===(back?136:0)&&e.profile===46+Number(back)&&e.counts==='02030300'&&e.first===0,'Eight-enemy orientation');
 const shot=label=>actual.menuShots.find(s=>s.label===label);
 const view=originalSelectionView(data,options);
 if(lastHero){
  const {m}=initializedBattle(data,{...options,rows:[0,0,0,0],terrain:0});
  for(const s of actual.menuShots.filter(s=>['start','single','outward'].includes(s.label))){
   const party=v6PartyOam(runPartyOam(m.c,buf(s.party)),back),fixed=buf(s.screen.oam);
   const moving=objects(buf(s.initial)),plan=buf(s.plan);
   denseSchedule(buf(s.initial),plan,s.count,3);
   for(let i=0;i<s.count;i++)moving.push(plan.subarray(6*i+2,6*i+6));
   check(buf(s.icons)[8]===255&&fixed.subarray(0,8).equals(party.subarray(0,8)),'Prone pair in empty icon slots');
   const all=[...objects(fixed.subarray(0,128)),...moving];
   check(objects(party).length===24&&objects(party).every(dot=>all.filter(q=>q.equals(dot)).length===1),'All party cells once');
   const pic=await read(s);
   for(let top=0;top<144;top+=8){
    const band=all.filter(q=>q[0]-8>top&&q[0]-16<top+8);
    check(band.length<=40&&pic.subarray(top*480,(top+8)*480).equals(screen({...s.screen,oam:Buffer.concat(band,160).toString('hex')}).subarray(top*480,(top+8)*480)),'Prone menu raster '+s.label+' '+top);
   }
  }
 }
 const spell=group||37,loss=vanished||combined||!!(group&&mixed&&!casterKO);
 const reservationMask=vanished?1:255,priorDead=loss?1:0;
 const liveMask=reservationMask&~priorDead;
 let selection=sourceTarget(data,view.env,Buffer.alloc(11),sourceMagicTargetMode(data,spell).flags,{begin:true});
 for(const s of actual.menuShots.filter(s=>s.label==='single'||s.label==='outward')){
  if(s.label==='outward')selection=sourceTarget(data,view.env,selection,back?128:64);
  check(buf(s.ui)[0]===actor&&s.mode===6&&buf(s.menu).subarray(0,11).equals(selection),'Original directed selection by caster');
 }
 check(selection[0]===reservationMask&&selection[4]===Number(!vanished),'Original reservation mode');
 const all=shot('all'),next=shot(lastHero?'defeat':'next'),retarget=shot('retarget');
 check(buf(all.records).subarray(actor*64+46,actor*64+49).equals(Buffer.from([group?200+spell:179,reservationMask,vanished?128:192]))&&buf(all.ui)[22+actor]===reservationMask,'Real command and selected slots');
 const [before,after,rows]=castBoundary(log,actor),v=actual.commands.find(x=>buf(x.records)[R.actor]===actor);
 const original=encounterEntryOriginal(data,3,e.seed,buf(e.before)),party=buf(e.party);
 const b=Buffer.alloc(COMMAND_CAST_BYTES);b.set(before.records);b[R.actor]=actor;b.set(before.bag,Q.bag);b.set(party.subarray(256,512),Q.party);
 if(group){
  const start=shot('start'),chosen=shot(group===35?'book':'third'),level=7-Math.floor(spell/7);
  const list=originalList(data,party,actor,buf(start.records),buf(chosen.menu));
  check(list.top===level&&list.id===spell&&list.level===level&&list.slots.subarray(0,3).equals(Buffer.from(group===35?[35,36,37]:[42,43,45])),'Original three-slot selection '+JSON.stringify(list));
  b[Q.level]=level;
  const mp=s=>buf(s.records).subarray(actor*64+7,actor*64+15);
  const initial=mp(start),spent=Buffer.from(initial);spent[level]--;
  for(const s of actual.menuShots.slice(0,actual.menuShots.indexOf(all)+1)){
   check(mp(s).equals(initial)&&s.bag===start.bag,'No early debit '+s.label);
   if(s.mode!==9)continue;
   const col=['book','middle','third'].indexOf(s.label);
   check(col>=0&&buf(s.menu)[2]===col,'Selected spell column');
   const hand=objects(buf(s.screen.oam)).filter(q=>q[2]>=89&&q[2]<=92);
   check(hand.length===4&&hand.every((q,i)=>q.equals(Buffer.from([120+(i>>1)*8,42+36*col+(i&1)*8,89+i,3]))),'Full list hand '+s.label);
   const pic=await read(s);
   listInk(pic,list.top,0,initial,party,actor);
   listLabels(pic,linked,list.slots,col);
   check(pic.subarray(106*480).equals(screen(s.screen).subarray(106*480)),'Full list pixels');
  }
  check(initial[level]===3&&mp(before).equals(initial)&&mp(v).equals(spent)&&mp(next).equals(spent)&&before.bag.equals(after.bag),'Single tier debit only on execution');
  await save('list',chosen);
  if(loss){
   const opener=2,pos=opener*64;
   const [a,z]=castBoundary(log,opener),first=actual.commands.find(x=>buf(x.records)[R.actor]===opener);
   const book=originalList(data,party,opener,buf(start.records),buf(shot('opener-list').menu));
   check(book.id===spell&&book.level===level&&buf(shot('opener-target').menu)[0]===1&&
    buf(shot('opener').records).subarray(pos+46,pos+49).equals(Buffer.from([200+spell,1,128])),'Single opener from third actor list');
   check(first.command<v.command&&a.records[actor*64+47]===reservationMask&&before.records[actor*64+47]===reservationMask,'Unchanged reservation while earlier spell executes');
   const seed=Buffer.from(b);seed.set(a.records);seed[R.actor]=opener;seed.set(a.bag,Q.bag);
   const one=sourceCommandCast(data,seed,[...a.rng.subarray(1)],original.table);
   check(one.ok&&buf(first.cast).equals(one.state.subarray(Q.cast,Q.cast+69))&&buf(first.records).equals(one.state.subarray(0,828))&&buf(first.rng).subarray(1).equals(one.counters),'Original opener effects and RNG');
   const post=sourceResult(data,one.state.subarray(0,828),0,one.counters,original.table).state;
   const kill=sourceDeath(data,back,1,1,[...post.subarray(R.types,R.types+8)],[...a.credit]);
   post.set(kill.types,R.types);post[R.remaining]=kill.remaining;
   check(post.equals(z.records)&&kill.counts.equals(z.credit)&&z.credit.equals(before.credit)&&kill.remaining===7&&
    before.records[R.types+7]===255&&(before.records[11*64+1]&128),'Eighth enemy removed by earlier command');
   check(a.records[pos+7+level]===3&&z.records[pos+7+level]===2&&buf(next.records)[pos+7+level]===2&&mp(z).equals(initial),'Independent MP for opener');
   await save('opener',shot('opener-target'));
  }
 }
 const q=sourceCommandCast(data,b,[...before.rng.subarray(1)],original.table),cast=q.state.subarray(Q.cast,Q.cast+69);
 check(q.ok&&cast[C.mask]===liveMask&&cast[C.hit]===liveMask&&cast[C.spell]===spell&&buf(v.cast).equals(cast),'Original filtered spell, messages and digits');
 check(buf(v.call).equals(q.state.subarray(Q.command,Q.command+11))&&buf(v.records).equals(q.state.subarray(0,828))&&buf(v.rng).subarray(1).equals(q.counters),'Original script, records and RNG');
 check(after.bag.equals(q.state.subarray(Q.bag,Q.bag+64))&&before.bag[32]===3&&after.bag[32]===(group?3:2),'Exact item debit');
 const committed=sourceResult(data,q.state.subarray(0,828),0,q.counters,original.table).state;
 let mask=0;for(let i=0;i<8;i++)if(committed[R.dead+i]&128)mask|=128>>i;
 const removed=sourceDeath(data,back,mask,1,[...committed.subarray(R.types,R.types+8)],[...before.credit]);
 committed.set(removed.types,R.types);committed[R.remaining]=removed.remaining;
 check(mask===(vanished?1:128|priorDead)&&removed.remaining===(loss&&!vanished?6:7)&&after.records.equals(committed)&&after.credit.equals(removed.counts),'Original death, survivor records and single credit');
 if(loss)check(cast.readUInt16LE(C.numbers+14)===65535&&!q.reflect[8]&&removed.types[7]===255,'No damage, redirect or resurrection of lost target');
 if(vanished)check(before.rng.subarray(1).equals(q.counters)&&before.credit.equals(after.credit)&&cast.subarray(C.numbers,C.messages).every(n=>n===255),'Empty spell spends only MP');
 const fallen=casterKO?actor:loss?-1:2,offset=64*fallen;
 const routes=[...q.reflect.subarray(1)],redirects=routes.filter(Boolean).length;
 if(mixed){
  // With nobody else to receive a bounce the back row survives
  // the first redirect, then AD2B combines the two hits.
  const expectedMask=group?(combined?0x50:loss?0x54:back?0x20:0x50):queued&&!back?0x27:lastHero?(back?80:64):casterKO?(back?80:84):85;
  check(q.reflect[0]===expectedMask&&routes.every((v,i)=>expectedMask&(128>>i)?[128,64,32,16].includes(v):!v),'Only executed redirects');
  if(fallen>=0)check(!(before.records[offset+1]&128)&&before.records.readUInt16LE(offset+3)>0&&
   (committed[offset+1]&128)&&!committed.readUInt16LE(offset+3),'Rebound KO');
  if(casterKO){
   const stop=routes.lastIndexOf(128>>actor);
   check(stop>=0&&routes.slice(stop+1).every(v=>!v)&&(group||stop===redirects*2-1),'Final rebound kills its caster');
   for(let i=stop+1;i<8;i++){
    const k=64*(4+i);
    check(cast.readUInt16LE(C.numbers+2*i)===65535&&committed[k+38]===before.records[k+38]&&
     committed.readUInt16LE(k+3)===before.records.readUInt16LE(k+3),'No later damage or reflect consumption '+i);
   }
  }
  const result=sourceResult(data,committed,4,q.counters,original.table).state;
  check(result[R.result]===(lastHero?128:0),'A458 result after both death owners');
  if(lastHero){
   check(buf(next.records).equals(result)&&actual.commands.at(-1)===v,'Final defeat before another command');
  }else{
   const survivors=[0,1,2,3].filter(i=>i!==fallen);
   check(survivors.every(i=>!(committed[i*64+1]&192)),'Surviving party');
   const nextActors=actual.menuShots.slice(actual.menuShots.indexOf(next)).filter(s=>s.label==='guard-row'||s.label==='fight').map(s=>buf(s.ui)[0]);
   check(nextActors.join()===survivors.join(),'Next input skips only the fallen ally');
  }
  const sequence=ownerLog.filter(([id])=>id===v.command).map(([,owner])=>owner);
  check(sequence.filter(x=>[29,28,10,7].includes(x)).join(',')===(fallen<0?'29,28,10':'29,28,10,7'),'34/8475 enemy then ally display '+sequence);
 }
 if(queued){
  check(party[344]===(back?70:9)&&party[408]===(back?1:3),'Entry recomputes effective agility from base stats');
  const cell=sourceTarget(data,view.env,Buffer.alloc(11),sourceMagicTargetMode(data,37).flags,{begin:true});
  check(buf(shot('pending-target').menu).subarray(0,11).equals(cell),'Original single target at pending action');
  await save('pending',shot('pending'));
 }
 const reservation=queued?auditQueued(data,rows,shot,queued,party,original,actor,ownerLog):undefined;
 const order=buf(v.order).subarray(0,12);
 const cancelled=lastHero?order.subarray(actual.commands.length,order.indexOf(255)):[];
 if(lastHero)check(cancelled.length===6&&cancelled.every(x=>x>=128&&x<136),'Six queued enemy actions cancelled');
 check((lastHero||actual.commands.length===12)&&actual.commands.every((a,i)=>buf(a.records)[R.actor]===(order[i]<4?order[i]:order[i]-124)),'Full unmodified action order');
 // The command serial changes before the video owner. At that boundary
 // the previous enemy's numeral page or Guard's 33rd (restored)
 // publication can still be on the LCD. Neither is part of the cast.
 const first=actual.castRuns.findIndex(f=>f.owner===29&&f.picture===1);
 const previous=actual.castRuns[0],prior=actual.commands.indexOf(v)-1;
 const guard=prior>=0&&buf(actual.commands[prior].call)[0]===5&&previous.picture===33&&
  buf(previous.screen.oam).subarray(0,32).every(x=>!x);
 check(first===0||(first===1&&previous.owner===28&&previous.frames===v.frames&&
  (order[prior]>=128||guard)),'Previous action display at dispatch');
 const frames=actual.castRuns.slice(first),magic=frames.filter(x=>x.owner===29&&x.tall),numbers=frames.filter(x=>x.owner===28),death=frames.filter(x=>x.owner===10||(mixed&&x.owner===7&&x.death===36&&x.dead===mask));
 const walk=[],use=[];
 const traceParty=c=>(c.pc===0xbea0?walk:use).push(partyOamInput(c));
 const ms=magicSource(data,{...options,traceParty,traceCast:group?f=>use.push(f):undefined,targets:cast[C.mask],jobs:Array.from({length:4},(_,i)=>party[256+64*i]),profile:back?2:0,spell:cast[C.spell],mask:cast[C.hit],reflect:q.reflect,enemy:true,itemActor:actor,offsets:catalog.profiles.find(p=>p.profile===e.profile).enemyYOffsets,rows:Array.from({length:4},(_,i)=>(party[527+i*64]&1)^Number(back))});
 const steps=walk.length/2,numberWaits=vanished?0:mixed?64:32,deathWaits=vanished?0:74;
 if(vanished)check(use.filter(f=>f.pc===0xb308).length===1&&use.filter(f=>f.pc===0xb31b).length===10&&ms.frames.length===2,'One empty launch, ten holds and two cleanup waits');
 if(mixed)check(magic.every(f=>buf(f.state).subarray(80,88).equals(q.reflect.subarray(1))),'Live destination masks retained across the magic lease');
 check(frames.length===walk.length+use.length+2+ms.frames.length+numberWaits+deathWaits&&frames.every(f=>f.command===v.command),'Exact caster frame sequence');
 check(steps===(back?16:8)&&(group?use.length>(group===35?44:64):use.length===32),'Original approach and preparation waits');
 // Bind requests to this action. A matching sound elsewhere in the
 // encounter cannot stand in for a missing spell or death request.
 const tick=f=>buf(actual.audio.find(a=>a.frame===f.frames).consumed).readUInt32LE();
 const begin=tick(frames[0]),end=tick(frames.at(-1));
 const audio=actual.requests.filter(r=>r.tick>=begin&&r.tick<=end);
 const sounds=ms.sounds.map(value=>[value===255?8:7,value&127]);
 const expectedAudio=group?[sounds[0],[8,127],...sounds.slice(1)]:[[8,127],...sounds];
 if(deathWaits)expectedAudio.push([7,49]);
 check(audio.length===expectedAudio.length&&expectedAudio.every(([op,arg],i)=>audio[i].op===op&&audio[i].arg===arg),'Item stop, original ordered spell sounds and death SFX');
 check(magic.length===(vanished?0:ms.frames.length)&&numbers.length===numberWaits&&death.length===deathWaits,'Every original wait '+[magic.length,numbers.length,death.length]);
 if(!vanished)check(magic.at(-1).frames<numbers[0].frames&&numbers.at(-1).frames<death[0].frames&&death.at(-1).frames<next.frames,'Presentation order');
 // Compare against the last ordinary 8x8 page, before the first
 // borrowed tile. The party, unlike residual enemy BG cells, owns
 // priority above the spell (33/B7B5). Build its ink mask separately.
 const pose=frames[vanished?steps+use.length:frames.indexOf(magic[0])-1],base=await read(pose);
 check(base.equals(screen(pose.screen))&&pose.picture===steps+use.length+1,'Original advance and preparation waits');
 const {m}=initializedBattle(data,{...options,rows:[0,0,0,0],terrain:0});
 m.c.banks=[0x2e,0x2f,0x3e,0x3f];m.c.m[0x7cf6]=0x17;m.c.m[0x7d8b]=party[256+actor*64];m.c.x=0;m.call(0xa9cf);
 const idle=input=>{
  const restored=Buffer.from(input);
  restored[8+actor]=buf(shot('single').party)[8+actor];
  return restored;
 };
 const approach=[...walk.slice(0,steps),...use,idle(walk[steps-1])];
 const retreat=[...walk.slice(steps),idle(walk.at(-1))];
 const motion=new Map(approach.map((s,i)=>[i,s]));
 retreat.forEach((s,i)=>motion.set(approach.length+ms.frames.length+i,s));
 const chr=nativePartyTiles(m.ppu.bytes.subarray(0x1390,0x1490));
 const pre=frames.slice(steps,steps+use.length);
 const chargePeak=group?await auditCharge({actor,back,pose,pre,charge:use,job:chr,read}):undefined;
 if(group){await save('charge',pre[20]);await save('release',pre[group===35?48:68]);}
 for(const [i,f]of frames.entries()){
  check(f.picture===i+1,'Uninterrupted original publication sequence '+i);
  if(group&&i>=steps&&i<steps+use.length)continue;
  if(f.owner!==29||f.tall)continue;
  check((await read(f)).equals(screen(f.screen)),'Item advance, pose and retreat pixels '+i);
  if(vanished&&i>=approach.length&&i<approach.length+ms.frames.length){
   check((await read(f)).equals(base),'No substitute effect after complete loss');
   continue;
  }
  const start=32+actor*24,stance=buf(f.screen.oam).subarray(start,start+24);
  // B15E restores the saved idle pose twice, at the spell anchor
  // and after B25B. Retain the coordinates from the last step.
  const movement=motion.get(i);
  check(movement,'Movement wait at '+i);
  const projected=v6PartyOam(runPartyOam(m.c,movement),back);
  check(stance.equals(projected.subarray(actor*24,actor*24+24)),'Original caster position, pose and facing '+i);
  if(i>=steps&&i<steps+use.length){
   check(buf(f.screen.vram).subarray(0x390,0x490).equals(chr),'Original item job patterns '+i);
   check(objects(stance).length===6&&objects(stance).every((q,j)=>q[2]===67+j),'Full item stance '+i);
  }
 }
 const ink=screen({...pose.screen,bgPalette:'00'.repeat(64),objPalette:'ff'.repeat(64),oam:pose.screen.oam.slice(0,256)+'00'.repeat(32)});
 let peak=0,partialCopies=0;
 for(const [i,f] of magic.entries()){
  const expected=magicSourcePixels(ms.frames[i],base,back);
  // B7B5 is conditional on the CURRENT recipient. The shield and
  // rebounds onto the party are in front of the character pixels.
  if(ms.frames[i].enemy&&ms.frames[i].pc===0xb7ad){
   for(let k=0;k<ink.length;k++)if(ink[k])expected[k]=base[k];
  }
  const o=objects(buf(f.screen.oam));
  for(let y=0;y<144;y++)peak=Math.max(peak,o.filter(q=>y>=q[0]-16&&y<q[0]).length);
  check(peak<=10&&(f.screen.lcdc&4),'All native 8x16 cells '+i);
  // At LY144 the CPU may have staged the next shadow on wait four.
  // Only the current picture is accepted in the actual hardware raster.
  const shadow=buf(f.source),current=ms.frames[i].raw,future=ms.frames[i+1]?.raw;
  if(!shadow.equals(current)&&!shadow.equals(future??Buffer.alloc(0))){
   // commit() copies 160 bytes before publish(). A frame boundary can
   // interrupt that forward memcpy. Require both complete shadows on
   // adjacent samples, one exact split, and the current LCD image below.
   const cut=shadow.findIndex((v,k)=>v!==future?.[k]);
   check(i>0&&future&&cut>0&&shadow.subarray(cut).equals(current.subarray(cut))&&
    buf(magic[i-1].source).equals(current)&&buf(magic[i+1].source).equals(future),'Original magic cells '+i);
   partialCopies++;
  }
  const pic=await read(f);
  check(pic.equals(expected),'Whole magic scanout '+i+' byte '+pic.findIndex((x,k)=>x!==expected[k]));
 }
 await save('caster',frames[steps]);
 if(!vanished)await save('effect',magic[76]);
 if(mixed){
  const shield=ms.frames.findIndex(f=>f.pc===0xb5bf&&f.raw[1]!==240);
  check(shield>0&&ms.frames.filter(f=>f.pc===0xb5bf).length===4*redirects,'Four B5BF waits per reflected target');
  await save('reflect',magic[shield]);
  await save('rebound',magic[shield+8]);
 }
 const {damage,digitCount,rebound,countDigits}=vanished?{damage:[],digitCount:0}:await verifyDigits({data,linked,e,cast,before,party,back,mixed,frames,numbers,read,save,rgb,homePicture:walk.length+use.length+ms.frames.length+2});
 await checkEnemyRemoval({data,options,mask,priorDead,death,next,numbers,read,rgb});
 if(!vanished)await save('death',death[36]);
 if(lastHero){
  for(const label of ['defeat','wait','restart']){
   const f=shot(label);
   check((await read(f)).equals(screen(f.screen)),'Complete '+label+' scanout');
   await save(label,f);
  }
  const end=sourceEnd(data,e.formation,128,e.first),anim=sourceEndAnimation(data,e.formation,128);
  check(end.map(e=>e.request).join()==='1,2,3,7,8,10'&&end[1].message===28&&anim.inputCalls===2,'Original defeat branch');
  check(actual.requests.filter(r=>r.op===2).slice(-2).map(r=>r.arg).join()===anim.song+',1','Requiem then prelude');
  const restart=buf(shot('restart').screen.vram);
  check(restart.subarray(0xdc0,0xe00).equals(linked('restart_cursor_tiles',0,64)),'Restart hand');
  for(let y=0;y<18;y++)check(restart.subarray(0x1800+y*32,0x1800+y*32+20).equals(linked('restart_map',y*20,20)),'Restart row '+y);
  const wait=shot('wait'),ko=buf(wait.screen.vram),assets=livePartyAssets(data),pic=await read(wait);
  check(wait.frames-next.frames>=90&&shot('restart').frames-wait.frames>=110,'Held message and complete fade before restart');
  for(let i=0;i<4;i++){
   checkHP(data,pic,committed,i);
   const first=(party[256+64*i]+22)*224;
   check(ko.subarray(16+i*224,112+i*224).equals(assets.live_party_patterns.subarray(first,first+96)),'Full KO tile set '+i);
  }
 }else{
 const assets=livePartyAssets(data),project=contextReference(data);
 const env=Buffer.from(view.env);env.set(removed.types,8);
 const choice=sourceTarget(data,env,Buffer.alloc(11),0,{begin:true});
 check(buf(retarget.menu).subarray(0,11).equals(choice),'Original next attack selection after removal');
 for(const s of [next,retarget]){
  const pic=await read(s),physical=buf(s.screen.oam),status=buf(s.icons),vram=buf(s.screen.vram),records=buf(s.records);
  check(records.subarray(R.types,R.types+8).equals(removed.types)&&records[R.remaining]===removed.remaining,'No reintroduced dead slot');
  for(let i=4;i<12;i++)check(records.readUInt16LE(i*64+3)===committed.readUInt16LE(i*64+3),'Persistent enemy HP '+i);
  check(!status.readUInt32LE(12)&&!buf(s.ui).readUInt32LE(22),'No stale confirmations');
  const phase=physical[2]-73;
  check(phase===0||phase===2,'Restored status phase');
  status[34]=phase<<2;
  const raw=statusOamReference(data,status).oam;
  for(let j=0;j<8;j++){
   const [y,t,a,x]=raw.subarray(j*4,j*4+4);
   check(physical.subarray(j*4,j*4+4).equals(Buffer.from([y-17-(j>>1)*4,x-(back?8:72),t,(a&3)|((a&192)>>1)])),'Status icon OAM '+j);
  }
  for(let i=0;i<4;i++){
   const icon=status[8+i],condition=project(2,Buffer.from([records[64*i+1],records[64*i+2],0,0,0,0,0,0])).state;
   check(icon===condition[4],'Restored original icon selection '+i);
   if(mixed&&i===fallen){
    const input=buf(s.party),base=(party[256+64*i]+22)*224;
    check((records[i*64+1]&128)&&records.readUInt16LE(i*64+3)===0&&input[8+i]===condition[5]&&icon===255,'KO replaces low HP pose and icon');
    check(vram.subarray(16+i*224,112+i*224).equals(assets.live_party_patterns.subarray(base,base+96)),'Original six KO tiles');
    const ko=v6PartyOam(runPartyOam(m.c,input),back).subarray(i*24,i*24+24);
    const cells=objects(physical);
    if(s.state===2){
     cells.push(...objects(buf(s.initial)));
     const plan=buf(s.plan);
     for(let k=0;k<s.count;k++)cells.push(plan.subarray(k*6+2,k*6+6));
    }
    check(objects(ko).length===6&&objects(ko).every(dot=>cells.some(q=>q.equals(dot))),'All original KO cells in restored OAM');
   }
   if(icon!==255)check(icon<8&&vram.subarray(0x490+i*64,0x4d0+i*64).equals(assets.live_party_icons.subarray(icon*64,icon*64+64)),'Both icon phases '+i);
   checkHP(data,pic,records,i);
  }
  check(buf(s.screen.objPalette).subarray(24,32).equals(buf(shot('start').screen.objPalette).subarray(24,32)),'Restored system palette '+s.label);
  const target=buf(s.menu)[0],slot=Math.clz32(target)-24;
  check(s===next?s.mode===1:s.mode===2&&target&&!(target&(target-1))&&!(mask&target),'Hand selects a survivor');
  const parts=s===next?null:view.cursors[slot],x=parts?Math.min(...parts.map(q=>q.x)):4,y=parts?Math.min(...parts.map(q=>q.y)):104;
  check(vram.subarray(89*16,93*16).equals(view.menuTiles.subarray(89*16,93*16)),'All hand tiles restored');
  const flip=!!(parts&&parts[0].attr&64);
  const hand=objects(physical).filter(q=>q[2]>=89&&q[2]<=92);
  check(hand.length===4&&hand.every((q,i)=>q.equals(Buffer.from([y+16+(i>>1)*8,x+8+((i^Number(flip))&1)*8,89+i,flip?35:3]))),'All four hand cells '+s.label);
  if(s.state===2){
   const plan=buf(s.plan),initial=buf(s.initial),timeline=denseSchedule(initial,plan,s.count,3);
   const moving=objects(initial),fixed=objects(physical.subarray(0,128));
   for(let j=0;j<s.count;j++)moving.push(plan.subarray(j*6+2,j*6+6));
   for(let top=0;top<144;top+=8){
    const visible=[...fixed,...moving].filter(q=>q[0]-8>top&&q[0]-16<top+8);
    check(visible.length<=40&&timeline.peak<=8,'Restored raster band');
    const band=screen({...s.screen,oam:Buffer.concat(visible,160).toString('hex')});
    check(pic.subarray(top*480,(top+8)*480).equals(band.subarray(top*480,(top+8)*480)),'Restored physical scanout '+top);
   }
  }else check(pic.equals(screen(s.screen)),'Restored physical page');
  await save(s.label,s);
 }
 }
 const clock=new Map(actual.audio.map(t=>[t.frame,t.master]));
 const msBetween=(first,last)=>Math.round((clock.get(last.frames)-clock.get(first.frames))*1000/actual.audio[0].rate);
 const span=group=>group.length?msBetween(group[0],group.at(-1)):0;
 const elapsedMs={preparation:span(pre),magic:span(magic),numbers:span(numbers),death:span(death),[vanished?'firstPoseToRetreat':'firstPoseToLastDeath']:span(frames),[lastHero?'firstPoseToDefeat':'firstPoseToNextCommand']:msBetween(frames[0],next)};
 return {reservation,partialCopies,peak,elapsedMs,...(casterKO?{casterHP:before.records.readUInt16LE(offset+3),cancelledActions:cancelled.length,untouchedTargets:7-priorDead-routes.lastIndexOf(128>>actor),result:buf(next.records)[R.result]}:{}),actions:actual.commands.length,actor,back,steps,actionIndex:actual.commands.indexOf(v)+1,priorDisplays:first,item:group?null:179,spell,chargePeak,...(group?{preparation:use.length,mp:[3,2]}:{}),mask:cast[C.hit],damage,digitCount,...(mixed?{reflect:q.reflect[0],routes:[...q.reflect.subarray(1)],rebound,allyDigits:countDigits(rebound),partyKO:fallen<0?null:fallen}:{}),reserved:reservationMask,removed:mask&~priorDead,previouslyRemoved:priorDead,remaining:removed.remaining,magic:magic.length,numbers:numbers.length,death:death.length,retarget:lastHero?null:buf(retarget.menu)[0],spellSounds:sounds.filter(([op])=>op===7).length};
}
