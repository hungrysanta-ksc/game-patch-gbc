import {check} from './source.mjs';
import {encounterEntryOriginal} from './encounter-entry-source.mjs';
import {stateCpu} from './state-source.mjs';
import {sourceUnequip,sourceJobChange,sourceMenuClear,sourceFieldCast,sourceMedicine} from './field-jobs-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {scriptState} from './story-field-audit.mjs';
import {worldRegion} from './world-source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {auditLandings} from './division-route.mjs';

import {dialogueWindows} from './kraken-audit.mjs';
// B765 has up to six cells per row. Reserve all six, even for a
// transparent frame. Bound a stationary all-Mini cast over the original
// residual cells in both normal and reversed views, before any kills.
// This bound is separate from the actual encounters below.
export function checkCircleViews({keys,parts}){
 let views=0,peak=0;
 for(const [i,[formation]] of keys.entries()){
  if(formation<292||formation>295)continue;
  const cells=parts[i].objects,lines=new Uint8Array(144);
  function pair(y){
   for(let j=y;j<y+16;j++)if(j>=0&&j<144)lines[j]++;
  }
  // 295 uses the stationary BG for the first three feet. Each Mini
  // occupies one column. The fourth crosses the footer and remains OBJ.
  for(const y of [26,50,74,98])if(formation!==295||y===98)pair(y);
  for(let offset=0;offset+4<cells.length;offset+=5){
   const y=cells[offset+2];
   pair(formation===295&&y===24?y-8:y);
  }
  const demand=6+Math.max(...lines);
  check(demand<=10&&4+Math.floor(cells.length/5)+18<=40,'B765 Mini object capacity '+keys[i]);
  peak=Math.max(peak,demand);views++;
 }
 check(views===26,'Both directions of all circle formations');
 return {views,peak};
}
// C1E4 checks the button edge and C7A5 reads the actual tile. A shoreline
// with the same attributes as the open sea still rejects the dive.
function originalPress(data,shot,field,party,name,key){
 const c=stateCpu(data),m=c.m,s=shot(name),f=field(name);
 c.banks=[58,59,62,63];m.set(party(name),0x6000);m[0x78]=f[23];m[0x42]=m[0x46]=6;
 m[0x27]=s.origin[0]+f[0];m[0x28]=s.origin[1]+f[1];
 c.call(0x8f43);m[0x2c]=m[0x28]+7;m[0x30]=7;c.call(0xcc47);
 m[0x20]=key;c.call(0xd29a);c.push(0x4f);c.push(255);c.pc=0xc1e4;
 for(let i=0;i<300;i++){
  if([0xd710,0xd6a7,0xd6f2,0x5000].includes(c.pc))
   return [c.pc,c.p&1,m[0x7f49]];
  c.step();
 }
 throw Error('No C1E4 result for '+name);
}

export function auditDive(data,shot,field,party,sound,{ceiling=false,short=false,temple=false}={}){
 const ascent=temple?'water':short?'submerged-b':'return',top=short?'resurfaced':'surface';
 const sw=party('wind'),event=decodeEvent(data,data.readUInt16LE(0x58610+2*42)).commands;
 const gate=stateCpu(data);
 gate.banks=[60,61,62,63];gate.m.set(sw,0x6000);gate.m[0x42]=6;gate.call(0x9274);
 check((sw[47]&1)&&!(party('outside')[47]&1)&&scriptState(data,{fieldWorld:3},Buffer.from(gate.m.subarray(0x6000,0x6400)),event).equals(party('outside')),'9274, F3 78 and forced C2 step');
 const requests=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>r.op+'/'+r.arg);
 for(const [before,after,key,pc,carry,call]of [
  ['coast','coast-refused',128,0xd710,1,0],['sea','sea-b',64,0x5000,null,0],
  ['sea-b','submerged',128,0xd6f2,null,169],['submerged','submerged-b',64,0x5000,null,0],
  ...(ceiling?[['ceiling','denied',128,0x5000,1,0]]:[]),
  [ascent,top,128,0xd6a7,null,173],...(!short&&!temple?[['grass','landed',128,0xd710,0,164]]:[])
 ]){
  const [dest,cue,fx]=originalPress(data,shot,field,party,before,key);
  check(dest===pc&&(carry===null||cue===carry)&&fx===call,'NES command '+before);
  const trace=requests(before,after);
  if(call)check(trace[0]==='7/'+(fx&127),'Command sound '+before+' '+trace);
  else check(!trace.length&&party(before).equals(party(after))&&shot(before).revision===shot(after).revision,'Rejected '+before);
 }
 const down=requests('sea-b','submerged'),up=requests(ascent,top);
 check(down.join()==='7/41,2/21,7/43'&&up.join()==='7/45,2/10,7/39,7/82,7/39','C93A world music, splash and engine');
 for(const [a,b]of [['sea-b','submerged'],[ascent,top]]){
  const pre=field(a),post=field(b);
  check(party(a).equals(party(b))&&[14,15,76].every(i=>pre[i]===post[i]),'State continuity '+a);
 }
 check(shot('submerged').worldSound===171&&shot(top).worldSound===167,'C93A engine selection');
 return {down,up};
}

export function checkFlight(data,q,party,world,battles,continues=false){
 const cpu=stateCpu(data),m=cpu.m,w=3,unpack=v=>Buffer.from(v,'hex');
 cpu.banks=[46,61,62,63];m.set(party('nautilus'),0x6000);m[0x42]=6;m[0x78]=w;
 let wind=true,x=126,y=192,steps=0,accelerated=0;
 const first=battles;
 for(const step of q.commands){
  const pre=unpack(step.before),post=unpack(step.after),d=post[4];
  if(continues&&pre[23]===4)break;
  if(pre[79]!==6)continue;
  if(!steps++){m[0xf5]=pre[14];m[0xf6]=pre[15];m[0xf7]=pre[76];}
  // A neutral poll clears fast. A continuing direction may reach the full CD76 speed.
  const speed=world.travel[6][1];
  check(pre[23]===w&&post[23]===w&&post[79]===6&&
   (2*step.speed===speed||(step.speed===speed&&steps>1&&pre[4]===d)),'Wind ride speed');
  if(step.speed===speed)accelerated++;
  check(pre[14]===m[0xf5]&&pre[15]===m[0xf6]&&pre[76]===m[0xf7],'Flight cursor continuity');
  m[0x27]=x-7;m[0x28]=y-7;m[0xab]=m[0x6c]=0;m[0x44]=64;
  x=(x+(d===1)-(d===2))&255;y=(y+(d===4)-(d===8))&255;
  const cell=world.cells[256*y+x],mask=world.collision[2*cell],terrain=world.collision[2*cell+1];
  if(wind&&x===96&&y===218){
   check(terrain===148&&mask&128,'World event 42');wind=false;y++;m[0x602f]&=254;
  }else{
   check((mask&208)===64,'Traversable '+[x,y,w]);
   cpu.call(0xbc68);
  }
  check(post[14]===m[0xf5]&&post[15]===m[0xf6]&&post[76]===m[0xf7]&&post[10]===(pre[76]===m[0xf7]?0:32),'BC68 decision '+[x,y,w]);
  if(post[10]===32){
   const e=q.entries[battles++],original=encounterEntryOriginal(data,e.formation,e.seed,unpack(e.party),pre[79]);
   check(e.formation===256+m[0x6a]&&e.terrain===terrain&&e.type===original.type&&
    e.monsters===Buffer.from([...original.types,...original.ids]).toString('hex')&&
    e.counts===Buffer.from(original.counts).toString('hex'),'BC68 entry '+battles);
  }
 }
 check(!wind&&x===96&&y===228&&(continues||battles===q.entries.length),'Wind and sea route');
 return {steps,accelerated,battles:battles-first};
}

export async function auditDogaCampaign(data,q,sound,local,{storage=false,campaign=true}={}){
 const unpack=s=>Buffer.from(s,'hex'),shot=name=>q.storyShots.find(s=>s.label===name);
 const home=q.home,supplied=unpack(shot('parked').state);
 const field=name=>unpack(shot(name).field),party=name=>unpack(shot(name).state);
 const pages=name=>[...new Set(q.storyShots.filter(s=>s.label.startsWith(name+'-text-')).map(s=>s.text))].join();
 const ops=id=>decodeEvent(data,data.readUInt16LE(0x58610+id*2)).commands;
 const at=(name,map,x,y)=>{
  const f=field(name),s=shot(name);
  const cell=[0,1].map(i=>s.world?(s.origin[i]+f[i]+7)&255:(f[i]+7)&63);
  check(f[23]===3&&f[24]===map&&cell.join()===[x,y].join(),'Route '+name+' '+[f[24],...cell]);
 };
 at('parked',255,campaign?127:126,campaign?191:192);at('manor',57,10,3);at('hall',58,8,31);
 let storageStats;
 if(storage||campaign){
  at('called',58,21,24);at('counter-exit',58,20,21);
  const before=party(campaign?'greens-purchase':'hall'),summoned=scriptState(data,{fieldWorld:3},before,ops(179));
  check(pages('summon')==='120'&&summoned.equals(party('called')),'E7 greens and summoned actors');
  const deposited=party('storage'),slot=deposited.subarray(192,224).indexOf(167);
  check(slot>=0&&!deposited.subarray(768).some(Boolean),'Initial storage and potion');
  deposited[768+167]=deposited[224+slot];deposited[192+slot]=deposited[224+slot]=0;
  check(deposited.equals(party('deposit'))&&deposited.equals(party('withdraw-list')),'Stored whole stack');
  const back=party('storage');
  check(back.equals(party('withdraw'))&&back.equals(party('counter-exit')),'Returned entire stack');
  const {auditStorage}=await import('./field-menu-audit.mjs');
  storageStats={menuPixels:await auditStorage(data,q),potions:back[224+slot]};
  if(storage){
   const captures=q.storyShots.filter(s=>s.flight?.submitted);
   const pixels=await auditLandings(data,worldRegion(data,supplied),{home,storyShots:captures});
   check(pixels===5*160*144,'Storage landings');
   return {pixels,...storageStats};
  }
 }
 at('library',59,8,6);
 at('passage',59,8,4);at('hole',59,25,3);at('refused',59,25,3);
 at('circle-1',100,29,2);at('circle-2',101,16,15);at('circle-3',103,25,4);
 at('ritual',61,15,21);at('ritual-door',61,15,9);at('surface',255,127,191);
 at('ship',255,126,192);at('nautilus',255,126,192);
 for(const name of ['items','spells']){
  check(shot(name+'-desk').screen.oam.startsWith('4708e80f4710e90f4f08ea0f4f10eb0f')&&
   field(name+'-list')[24]===58,'Counter and hand '+name);
 }
 const quote=party('items-list'),ptr=data.readUInt16LE(0x58410+227*2)+0x50010,item=data[ptr+1];
 const price=data.readUInt16LE(0x21e10+2*item),slot=quote.subarray(192,224).indexOf(item);
 check(slot>=0&&item===167&&data[ptr]===9&&data[0x50010+data.readUInt16LE(0x58410+247*2)]===10,'Vendor data');
 quote[224+slot]++;quote.writeUIntLE(quote.readUIntLE(28,3)-price,28,3);
 check(quote.equals(party('items-purchase')),'Single potion purchase');
 if(campaign){
  const greens=data[ptr+8],pos=quote.subarray(192,224).indexOf(0);
  check(greens===153&&pos>=0&&quote.equals(party('greens-list')),'Doga shop greens');
  quote[192+pos]=greens;quote[224+pos]=1;
  quote.writeUIntLE(quote.readUIntLE(28,3)-data.readUInt16LE(0x21e10+2*greens),28,3);
  check(quote.equals(party('greens-purchase'))&&party('counter-exit').equals(party('library')),'Greens purchase and exit');
 }
 check(quote.equals(party('spells-list')),'Spell shop');
 let expected=party('library');
 for(const member of [1,2,3]){
  const un=sourceUnequip(data,expected,member),job=sourceJobChange(data,un.state,member,member===3?3:8);
  check(job.check===112,'3C/96A5 approval '+member);
  expected=sourceMenuClear(data,job.state);
 }
 check(expected.equals(party('casters')),'9D9B and AB8F unequip and change jobs');
 const c=stateCpu(data),m=c.m;
 c.banks=[58,59,62,63];m.set(expected,0x6000);m[0x71]=63;c.call(0xb7b0);c.call(0xb5fc);c.call(0xb881);c.call(0xb862);
 check(pages('revive')==='994'&&pages('restore')==='995'&&party('rested').equals(m.subarray(0x6000,0x6400)),'Spring messages and D4/D5');
 // EF 0D temporarily replaces sprites 4..10. This room has four
 // active slots there, including the switch behind the wall. The other
 // actors can be offscreen, so check the entire live CHR range too.
 const actorsAfterWarp=name=>unpack(shot(name).screen.vram).subarray(0x2400,0x2800);
 for(const label of ['rested','passage'])check(actorsAfterWarp(label).equals(actorsAfterWarp('casters')),
  'Surface actor CHR restored after the spring '+label);
 const opened=scriptState(data,{fieldWorld:3},party('rested'),ops(196));
 check(opened.equals(party('passage'))&&(opened[40]&1),'D6/D7 and candle switch');
 check(pages('too-large')==='102'&&!(party('refused')[46]&128),'Ordinary party cannot enter the hole');
 const cast=sourceFieldCast(data,party('small-target'),3,247,4,...field('small-target').subarray(14,16));
 const actors=[258,322,386,450],small=b=>actors.every(k=>b[k]&8);
 check(cast.state.equals(party('small-cast'))&&small(party('small')),'99EB Mini, all four targets and MP');
 check((party('circle-1')[46]&128)&&[1,2,3].every(n=>small(party('circle-'+n))),'C2 and FA into the cave');
 // Replay BDB9 on each walkable step, checking the exact random cursor,
 // selected formation, entrance terrain flags, counts and back attack.
 const {groups:g}=makeMapAssets(data,{verify:false});
 const cpu=stateCpu(data),ram0=cpu.m;
 cpu.banks=[46,61,62,63];
 let rolls=0,battles=0;
 for(const step of q.commands){
  const pre=unpack(step.before),post=unpack(step.after),map=pre[24];
  if(![100,101,103].includes(map))continue;
  const key=map+256,tile=g.layout[g.selection[key][0]][post[11]+32*post[12]],col=g.collision[g.properties[key][0]>>5];
  if((col[tile*2]&192)!==64)continue;
  rolls++;
  ram0[0x78]=3;ram0[0x48]=map;ram0[0xf8]=pre[25];ram0[0x6c]=ram0[0xab]=0;
  ram0[0xf5]=pre[14];ram0[0xf6]=pre[15];ram0[0xf7]=pre[76];ram0[0x6a]=pre[77];
  cpu.call(0xbdb9);
  check([14,15,76,77,10].every((k,i)=>post[k]===ram0[[0xf5,0xf6,0xf7,0x6a,0xab][i]]),'BDB9 decision '+rolls);
  if(post[10]===32){
   const e=q.entries[battles++],original=encounterEntryOriginal(data,e.formation,e.seed,unpack(e.party));
   check(e.formation===256+post[77]&&e.terrain===data[0x73c10+key]&&e.type===original.type&&
    e.monsters===Buffer.from([...original.types,...original.ids]).toString('hex')&&
    e.counts===Buffer.from(original.counts).toString('hex'),'Cave encounter '+battles);
  }
 }
 check(rolls&&battles&&(campaign||battles===q.entries.length),'One ordinary encounter per successful roll');
 const upgrade=ops(86),start=party('diving-text-0');
 const result=scriptState(data,{fieldWorld:3},start,upgrade);
 result[11]=upgrade.find(t=>t.op===238).operand;
 // A20C clears the temporary F2 7E spin switch on the final turn of EF 0D.
 check(result[47]&64&&upgrade.some(t=>t.op===239&&t.operand===13),'Spin set before warp');
 result[47]&=0xbf;
 check(pages('diving')===upgrade.filter(t=>t.op===241).map(t=>t.operand).join(),'Upgrade dialogue');
 check(!(start[32]&128)&&start[11]===7&&(result[32]&128)&&!result[11]&&result.equals(party('surface')),'EE, F2 and F5 after eight FD returns');
 check(party('surface').subarray(1,4).equals(supplied.subarray(1,4))&&field('ship')[79]===0&&field('nautilus')[79]===6,'Nautilus retains its parking position');
 // Each FD returns through one parent and emits a return cue followed by
 // that parent's own song. The eighth FD already faces the world and is quiet.
 const calls=sound.requests.slice(shot('ritual-door').serial,shot('surface').serial).map(r=>r.op+'/'+r.arg);
 const route=[103,101,100,59,58,57].flatMap(id=>['7/20','2/'+g.properties[256+id][10]]);
 const music=[];
 let returns=0;
 for(const {op,operand}of upgrade){
  if(op===0xf8)music.push((operand===126?4:operand===127?5:2)+'/'+operand);
  if(op===0xd1)music.push('7/89');
  if(op===0xfd&&++returns===7)music.push(...route,'7/20','2/30','8/127');
 }
 check(returns===8,'Seven parents and final FD');
 check(calls.join()===music.join(),'F8 / D1, seven return cues, engine and restored music '+calls);
 const captures=q.storyShots.filter(s=>s.flight?.submitted&&s.label!=='saved'&&field(s.label)[23]===3);
 const pixels=await auditLandings(data,worldRegion(data,supplied),{home,storyShots:captures},(g,map,s)=>{
  if(map!==315||s.frames<shot('passage').frames)return;
  g.layout=[...g.layout];
  const id=g.selection[map][0],t=g.layout[id]=Buffer.from(g.layout[id]);
  for(const op of ops(196)){
   if(op.op!==214&&op.op!==215)continue;
   const index=t.indexOf(op.op-123);
   if(index>=0)t[index]+=2;
  }
 });
 check(captures.length>=17&&pixels===captures.length*160*144,'All field captures');
 if(!campaign)return {rolls,battles,pixels};
 const windows=await dialogueWindows(data,q,local,q.storyShots.filter(s=>s.label.includes('-text-')));
 const labels=captures.map(s=>s.label);
 const reverse=sourceFieldCast(data,party('normal-target'),3,247,4,...field('normal-target').subarray(14,16));
 let healed=party('normal'),rng=field('normal').subarray(14,16),revives=0,potions=0;
 check(reverse.state.equals(party('normal-cast'))&&healed.equals(reverse.state)&&actors.every(i=>!(healed[i]&8)),'Undo Mini');
 for(let i=0;i<4;i++){
  const k=268+i*64,max=healed.readUInt16LE(k+2);
  for(let j=0;j<32;j++){
   const hp=healed.readUInt16LE(k);
   if(hp&&hp+80>=max)break;
   const pos=healed.subarray(192,224).indexOf(hp?167:169);
   check(pos>=0,'Recovery stock');
   const use=sourceMedicine(data,healed,i,pos,...rng);
   check(use.result===1&&use.state.readUInt16LE(k)>hp,'A033 recovery '+i);
   if(hp)potions++;else revives++;
   healed=use.state;rng=use.rng;
  }
 }
 check(healed.equals(party('recovered'))&&healed.equals(party('save-before'))&&
  Buffer.from(rng).equals(field('recovered').subarray(14,16))&&actors.every(k=>!(healed[k]&200)&&healed.readUInt16LE(k+10)>0),'Recovery and save');
 check(party('save-closed')[20]===26&&party('save-closed')[32]&128,'Saved dive ability');
 const locate=(name,w,x,y,v=6)=>{
  const f=field(name),s=shot(name);
  const cell=s.origin.map((o,i)=>(o+f[i]+7)&255);
  check(s.world&&f[23]===w&&f[24]===255&&f[79]===v&&cell.join()===[x,y].join(),
   name+' expected '+[w,x,y,v]+' got '+[f[23],...cell,f[79]]);
 };
 locate('wind',3,96,217);locate('outside',3,96,219);
 locate('coast',3,96,227);locate('coast-refused',3,96,227);
 locate('sea',3,96,228);locate('sea-b',3,96,228);
 for(const name of ['submerged','submerged-b'])locate(name,4,96,228);
 locate('resurfaced',3,96,228);
 const flight=checkFlight(data,q,party,worldRegion(data,supplied),battles);
 const dive=auditDive(data,shot,field,party,sound,{short:true});
 const under=party('submerged');under[8]=4;under[15]=6;
 const storyShots=q.storyShots.filter(s=>s.flight?.submitted&&field(s.label)[23]===4);
 const seaPixels=await auditLandings(data,worldRegion(data,under),{home,storyShots});
 check(storyShots.length===2&&seaPixels===2*160*144,'Underwater scenes');
 labels.push(...storyShots.map(s=>s.label));
 return {rolls,battles,pixels:pixels+seaPixels,labels,windows,storage:storageStats,revives,potions,flight,dive};
}
