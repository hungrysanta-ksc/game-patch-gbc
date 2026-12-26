import {auditDenseCast} from './battle-dense-cast-audit.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {makeObjectAssets} from './object-assets.mjs';
import {fieldPixels} from './exploration-pixels.mjs';
import {denseSchedule} from './battle-dense-oam-audit.mjs';
// Explicit worst-case display intervention in the SAME field/battle ROM.
// The encounter seed, back flag and normalized status are diagnostic inputs;
// the source count, B5B8 refresh and AD2B numeral consumers still execute.
import fs from 'node:fs/promises';import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {ROOT,input,hash,check} from './source.mjs';import {parseSymbols,checkSceneLayout} from './scene-link-layout.mjs';
import {animationSeed} from './battle-animation-source.mjs';import {scriptSeed} from './battle-script-source.mjs';
import {memoryAudit,checkMemoryAudit} from './memory-audit.mjs';import {nativeReference} from './native-reference.mjs';import {sourceAction} from './engine-fixtures.mjs';
import {partyEntryOracle} from './battle-party-oam-source.mjs';import {residentEnemy} from './battle-resident-bg.mjs';import {stoneAssets,stoneTop} from './battle-stone.mjs';
import {effectsAssets} from './battle-effects-assets.mjs';import {numeralReference} from './battle-numerals-source.mjs';
import {screen} from './battle-screen.mjs';import {screenshotRgb} from './map-pixels.mjs';
import {livePartyOriginal,livePartyAssets} from './live-party-source.mjs';
import {statusOamReference} from './battle-status-oam-source.mjs';
import {runPartyOam,v6PartyOam} from './battle-party-oam-source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {originalSelectionView} from './battle-select-view-source.mjs';
import {sourceMagicTargetMode,sourceTarget} from './battle-select-source.mjs';
import {hpGlyphs,hpGlyphIndex} from './battle-hp-font.mjs';
import {sourceMessage} from './battle-message-source.mjs';
import {png} from './render-budget-pixels.mjs';

async function verifyInput(){
 const buf=x=>Buffer.from(x,'hex'),assets=livePartyAssets(data),mode=sourceMagicTargetMode(data,37);
 const obj=o=>Array.from({length:o.length/4},(_,i)=>o.subarray(i*4,i*4+4)).filter(b=>b[0]);
 const signature=o=>o.map(b=>b.toString('hex')).sort().join('/');
 for(let cycle=0;cycle<2;cycle++){
  const e=actual.entries[cycle],back=!!cycle,shots=actual.menuShots.filter(s=>s.cycle===cycle);
  check(e.profile===46+cycle&&e.formation===3&&e.counts==='02030300'&&e.type===(back?136:0),'Eight native slots');
  const options={formation:3,counts:[2,3,3,0],back},view=originalSelectionView(data,{...options,handMasks:[255]});
  check(view.pages[0].join()==='15,240','Original 32/9A69 hand pages');
  const {m}=initializedBattle(data,{...options,terrain:0,rows:[0,0,0,0]});
  const icons=livePartyOriginal(data,buf(e.before)).icons;
  check(icons.every(x=>x<8),'Four active icon owners');
  const resident=buf(e.screen.oam).subarray(128),prefix=back?'back':'normal';
  let peak=0,peakLogical=0,seen=0,changes=0,prior=0,selection,whole=0;
  const phases=new Set(),iconCache=new Map(),shown=new Set(),saved=new Set();
  let numbered=0,allNumbers=0,withHands=0;
  for(const s of shots){
   const key=prefix+' '+s.label+' '+s.frames,physical=buf(s.screen.oam),v=buf(s.screen.vram),status=buf(s.icons),menu=buf(s.menu);
   const pic=screenshotRgb(await fs.readFile(home+'/Screenshots/'+files[ordered.indexOf(s)]));
   const party=v6PartyOam(runPartyOam(m.c,buf(s.party)),back);
   if(s.state===2){
    const initial=buf(s.initial),plan=buf(s.plan),timeline=denseSchedule(initial,plan,s.count,3);
    const moving=obj(initial);for(let j=0;j<s.count;j++)moving.push(plan.subarray(j*6+2,j*6+6));
    check(signature(moving)===signature([...obj(party),...obj(resident)])&&timeline.logical===30,'All original actor objects '+key);
    const fixed=obj(physical.subarray(0,128));
    const targets=buf(s.ui).subarray(22,26);
    check(targets.equals(status.subarray(12,16)),'Collector and 9F11 masks '+key);
    // This route confirms the first target of attack, then all, then
    // the first target again. Re-entering an actor releases its mask.
    const actor=buf(s.ui)[0];
    check(targets.toString('hex')===['00000000','01000000','01ff0000','01ff0100'][actor],'Reservation lifetime '+key);
    if(s.label==='undo-second')check(actor===1&&s.mode===1,'B releases confirmed all and retains single '+key);
    if(s.label==='cancel-third')check(actor===2&&s.mode===1,'B retains previous two reservations '+key);
    peakLogical=Math.max(peakLogical,fixed.length+moving.length);
    for(let y=0;y<144;y++){
     const line=timeline.lines[y]+fixed.filter(b=>y>=b[0]-16&&y<b[0]-8).length;
     check(line<=10,'Scanline '+y+' '+key);peak=Math.max(peak,line);
    }
    // The four 24px V6 bands are disjoint. Compare each with the real
    // Mesen scanout, using the six original actor objects in that band.
    const full=Buffer.alloc(160*144*3);
    for(let i=0;i<4;i++){
     const band=[...fixed,...obj(party.subarray(i*24,i*24+24)),...obj(resident)].filter(q=>
       (!i||q[0]-8>10+i*24)&&(i===3||q[0]-16<34+i*24));
     check(band.length<=40,'Reference band '+key);
     const raw=Buffer.concat(band,160);
     const rows=screen({...s.screen,oam:raw.toString('hex')});
     const from=(i?10+i*24:0)*480;rows.copy(full,from,from,i===3?full.length:from+(i?24:34)*480);
    }
    check(pic.equals(full),'Physical raster including both hands, icons and actors '+key+' byte '+pic.findIndex((x,i)=>x!==full[i]));
    check(status.subarray(8,12).equals(icons),'Canonical status priority '+key);
    for(let i=0;i<4;i++)check(v.subarray(0x490+i*64,0x4d0+i*64).equals(assets.live_party_icons.subarray(icons[i]*64,icons[i]*64+64)),'Both original icon phases '+key);
    // The logical producer may already be preparing the next page.
    // Compare with the exact displayed phase, independently of CPU lead.
    const phase=physical[2]-73;
    check(phase===0||phase===2,'Original icon phase '+key);phases.add(phase);
    // A captured screen may lag the producer by one preparation. Match
    // the displayed eight-update phase against actual 6502 output.
    const numbers=obj(physical.subarray(96,128));
    const matches=[];
    for(let lead=1;lead<=2;lead++){
     const slot=((status[34]-lead)&24)>>3;
     if((slot&1)*2!==phase)continue;
     const seed=Buffer.from(status);seed[34]=slot*8;
     const key=seed.toString('hex');
     if(!iconCache.has(key))iconCache.set(key,statusOamReference(data,seed).oam);
     const source=iconCache.get(key).subarray(32),expected=[];
     for(let j=0;j<8;j++){
      const [y,t,a,x]=source.subarray(4*j,4*j+4);
      if(y===240)continue;
      const left=Math.floor(((back?248-x:x)-16)*7/8)-8;
      expected.push(Buffer.from([32+Math.floor((y+1-48)*7/8),back?160-left:8+left,t,a]));
     }
     if(signature(expected)===signature(numbers))matches.push(slot);
    }
    check(matches.length,'Confirmed target mask, tile, palette and position '+key+' '+signature(numbers)+' counter '+status[34]);
    if(numbers.length){
     const slot=matches[0];shown.add(slot);numbered++;
     if(numbers.length===8){
      allNumbers++;
      if(s.label==='reserved'&&s.mode===6&&menu[0]===255){
       if(!withHands)await fs.writeFile(out+'/'+prefix+'-target-hands.png',png(pic));
       withHands++;
      }
     }
     if(!saved.has(slot)&&s.mode===1){await fs.writeFile(out+'/'+prefix+'-target-'+(slot+1)+'.png',png(pic));saved.add(slot);}
    }
    check(v.subarray(58*16,62*16).equals(view.menuTiles.subarray(58*16,62*16)),'Resident original 1..4 tiles '+key);
    status[34]=phase<<2;
    const signatureKey=status.toString('hex');
    if(!iconCache.has(signatureKey))iconCache.set(signatureKey,statusOamReference(data,status).oam);
    const raw=iconCache.get(signatureKey);
    for(let j=0;j<8;j++){
     const [sy,t,a,sx]=raw.subarray(j*4,j*4+4);
     check(physical.subarray(j*4,j*4+4).equals(Buffer.from([sy-17-(j>>1)*4,sx-(back?8:72),t,(a&3)|((a&192)>>1)])),'Original status OAM '+key+' '+j);
    }
    const hand=physical.subarray(32,96),anchors=[];
    if(s.label==='third')check(menu[7]===255&&menu[8]===192&&buf(s.ui)[0]===2,'Full eight-bit item reservation');
    if(s.label==='cancel-all')check(s.mode===1&&buf(s.ui)[0]===1,'Release all eight without advancing');
    if(s.mode===1)anchors.push([4,104+menu[11]*8]);
    if(s.mode===5){anchors.push([0,104]);if(s.label==='pin')anchors.push([4,104]);}
    if(s.mode===2||s.mode===6){
     if(s.mode===6){
      if(s.label==='single')selection=sourceTarget(data,view.env,Buffer.alloc(11),mode.flags,{begin:true});
      if(s.label==='outward')selection=sourceTarget(data,view.env,selection,back?128:64);
      check(menu.subarray(0,11).equals(selection),'Original target state '+key);
     }
     let mask=menu[0];
     if(mask===255){
      mask=Math.min(hand[1],hand[5])===Math.min(...view.cursors[0].map(q=>q.x))+8?240:15;
      if(mask!==prior){
       if(prior)check(mask===view.pages[0][Number(prior===view.pages[0][0])],'Hand page order '+key);
       changes++;
      }
      prior=mask;seen|=mask;whole++;
      if(s.label==='whole')await fs.writeFile(out+'/'+prefix+'-'+mask+'.png',png(pic));
     }
     for(let j=0;j<8;j++)if(mask&(128>>j)){
      const parts=view.cursors[j];anchors.push([Math.min(...parts.map(q=>q.x)),Math.min(...parts.map(q=>q.y))]);
     }
    }
    check(anchors.length&&obj(hand).length===4*anchors.length&&v.subarray(89*16,93*16).equals(view.menuTiles.subarray(89*16,93*16)),'Source cursor count and tiles '+key);
    for(const [j,[x,y]]of anchors.entries())for(let k=0;k<4;k++){
     const at=j*16+k*4,flip=(s.mode===2||s.mode===6)&&!!(view.cursors[0][k].attr&64);
     check(hand.subarray(at,at+4).equals(Buffer.from([y+16+(k>>1)*8,x+8+((k^Number(flip))&1)*8,89+k,flip?35:3])),'Hand anchor '+key);
    }
   }else check(s.label==='ready'&&!s.state&&status.readUInt32LE(12)===0&&
      !obj(physical).some(q=>q[2]>=58&&q[2]<=61&&q[3]===3)&&screen(s.screen).equals(pic),'Released menu '+key);
   if(s.label==='open'||s.label==='ready'){
    await fs.writeFile(out+'/'+prefix+'-'+s.label+'.png',png(pic));
    for(let i=0;i<4;i++){
     const digits=sourceMessage(data,[15,i,0,255,1,...buf(s.records).subarray(64*i+3,64*i+7)]).raw;
     for(const [j,g]of digits.entries())for(let y=0;y<7;y++)for(let x=0;x<6;x++){
      const ink=hpGlyphs[hpGlyphIndex(g)*16+y*2]&(128>>x);
      const at=((109+i*8+y)*160+103+j*6+x)*3;
      check((pic[at]>160)===!!ink,'All HP pixels '+key+' '+i+'/'+j+'/'+x+'/'+y);
     }
    }
   }
  }
  check(seen===255&&changes>=4&&phases.size===2&&shots.at(-1).mode===3,'Both hand pages, both icon phases and confirmation');
  check(shown.has(0)&&shown.has(1)&&shown.has(2)&&withHands>0&&peakLogical===62,'Single, all and overlapping cursor coverage '+[...shown]+'/'+withHands+'/'+peakLogical);
  runs.push({back,peak,peakLogical,whole,changes,numbered,allNumbers,withHands,states:shots.length});
 }
}
const denseCast=process.argv.includes('--cast'),menu=denseCast||process.argv.includes('--menu');
const arg=process.argv.find(x=>x.startsWith('--caster=')),back=process.argv.includes('--back');
check((!arg&&!back)||denseCast&&(!arg||/^--caster=[1-4]$/.test(arg)),'Use --cast [--caster=1..4] [--back]');
const actor=arg?Number(arg.slice(9))-1:1;
const mixed=process.argv.includes('--reflect');
check(!mixed||denseCast&&actor===1,'Use --cast --reflect [--back] with caster 2');
const lastHero=process.argv.includes('--last-hero');
const casterKO=lastHero||process.argv.includes('--caster-ko');
check(!casterKO||mixed,'Use --cast --reflect --caster-ko');
const queued=process.argv.find(x=>x.startsWith('--queued='))?.slice(9)??'';
check(!queued||mixed&&!casterKO&&['item','spell'].includes(queued),'Use --cast --reflect --queued=item|spell');
const learned=Number(process.argv.find(x=>x.startsWith('--learned='))?.slice(10)??0);
check(!learned||denseCast&&!mixed&&!back&&actor===1&&[37,40].includes(learned),'Use --cast --learned=37|40');
const cure=process.argv.includes('--cure');
check(!cure||learned===40,'Use --cast --learned=40 --cure');
// A position case specifies a tier. The Conjurer's actual branch
// stays unknown until 9FD6 consumes the real turn's random stream.
const position=process.argv.find(a=>a.startsWith('--position='))?.slice(11);
const [formation,seed,tier]=(position??'3,22,0').split(',').map(Number);
const family=position?(tier-1)*3:Number(process.argv.find(a=>a.startsWith('--family='))?.slice(9)??-1);
const summonJob=Number(process.argv.find(a=>a.startsWith('--summon='))?.slice(9)??0);
check(position===undefined||summonJob&&/^(?:[0-3]|83|365),\d{1,3},[1-8]$/.test(position)&&seed<=255&&!process.argv.some(a=>a.startsWith('--family=')),'Use --position=formation,seed,tier with --summon');
check(!summonJob||[15,19,20].includes(summonJob)&&denseCast&&!mixed&&!learned&&(position||actor===1)&&!process.argv.some(a=>a.startsWith('--group=')),'Use --cast --summon=15|19|20');
const groupArg=process.argv.find(x=>x.startsWith('--group='));
check(!groupArg||denseCast&&!learned&&/^--group=(35|45)$/.test(groupArg)&&(!mixed||groupArg==='--group=35'&&!queued&&!lastHero),'Use --cast --group=35|45 or --cast --group=35 --reflect [--caster-ko]');
check(position||family===-1||summonJob&&Number.isInteger(family)&&family>=0&&family<24&&Math.floor(family/3)!==4,'Use --family=0..11|15..23 with --summon');
const group=summonJob?27:groupArg?Number(groupArg.slice(8)):0;
const vanished=process.argv.includes('--lost-single');
check(!vanished||group===35&&!mixed&&actor===1,'Use --cast --group=35 --lost-single');
const combined=process.argv.includes('--lost-target');
check(!combined||group===35&&mixed&&casterKO,'Use --cast --group=35 --reflect --caster-ko --lost-target');
const boss=process.argv.includes('--boss'),raster=boss||process.argv.includes('--raster');
check(!raster||position,'Use --position for raster/boss fixtures');
const foe=process.argv.find(a=>a.startsWith('--foe='))?.slice(6),escapeReturn=process.argv.includes('--escape-return'),filtered=process.argv.includes('--filtered');
check(!foe||position&&formation===(foe.startsWith('hein')?83:365)&&seed===22&&['hein','hein-2','hein-3','amon','hein-shift','amon-shift'].includes(foe),'F7 caller and formation must agree');
check(!escapeReturn||position&&tier===1&&summonJob===15&&!foe&&!boss,'Escape needs the first conjurer level');
check(!filtered||position&&actor<3&&!foe,'Filtered party needs a living caster');
const story=process.argv.includes('--story');
const castDir=position?[story?'story':process.argv.includes('--victory')?'victory':foe?'ai-'+foe:escapeReturn?'escape':filtered?'filtered':boss?'summon-boss':raster?'summon-raster':'summon-pos',formation,seed,tier,summonJob,actor+1,back?'back':'front'].join('-'):family>=0?'summon-family-'+family+(family===0?'-dash':''):summonJob?'summon-'+summonJob+'-'+(back?'back':'front'):combined?'book-group-combined-'+(back?'back':'front'):vanished?'book-reflect-empty-'+(back?'back':'front'):group&&mixed?'book-group-'+(casterKO?'ko-':'loss-')+(back?'back':'front'):group?'group-'+group+'-'+(back?'back':'front')+'-'+(actor+1):cure?'cast-book-cure':learned?'cast-book-'+learned:queued?(queued==='spell'?'cast-book-queued':'cast-queued-item')+'-'+(back?'back':'front'):lastHero?'cast-defeat-'+(back?'back':'front'):casterKO?'cast-ko-'+(back?'back':'front'):mixed?'cast-mixed-'+(back?'back':'front'):!back&&actor===1?'cast-release':'cast-'+(back?'back':'front')+'-'+(actor+1);
const {data,local}=await input(),dir=ROOT+'/build/scene-dungeon',out=ROOT+'/evidence/'+(denseCast?castDir:menu?'menu-dense':'stone-dense');await fs.mkdir(out,{recursive:true});
const rom=dir+'/ff3-scene-layout.gbc',built=JSON.parse(await fs.readFile(dir+'/report.json')),romSha256=hash(await fs.readFile(rom));check(romSha256===built.romSha256,'Exact linked ROM');
const coreSha256=hash(await fs.readFile(local.mesenCore));check(coreSha256==='1ba99d2c848e007c60cbd7fceca058440758eb44837a93a6724d29d72723c994','Pinned native core');
const symbols=Object.fromEntries(Object.entries(parseSymbols(await fs.readFile(rom.replace('.gbc','.noi'),'utf8'))).filter(([k])=>k.startsWith('_')).map(([k,v])=>[k.slice(1),v]));
const layout=checkSceneLayout(parseSymbols(await fs.readFile(rom.replace('.gbc','.noi'),'utf8'))),config=out+'/config.json',output=out+'/result.json';let home;
let entryProfile=46;
const controlled={foe,escapeReturn,filtered,victory:process.argv.includes('--victory')};
check(!controlled.victory||position&&family>=0&&!escapeReturn&&!foe&&!filtered&&!boss,'Victory requires a damage summon position');
const eventBattle=formation===83||formation===365;
if(story){
 check(controlled.victory&&eventBattle,'Story route requires an event victory');
 controlled.story=true;
}
if(eventBattle){
 const {eventEncounterCatalog}=await import('./encounter-catalog.mjs');
 const site=eventEncounterCatalog(data).find(e=>e.formation===formation);
 Object.assign(controlled,{eventId:site.event,eventIndex:site.index,eventWorld:site.world,monster:site.monster});
 if(foe)controlled.cursor=foe==='hein-2'?2:foe==='hein-3'?3:1;
 if(foe)controlled.clock=foe.endsWith('-shift')?1:255;
}
if(position){
 const {encounterEntryOriginal}=await import('./encounter-entry-source.mjs');
 const {profiles}=JSON.parse(await fs.readFile(dir+'/encounter-resources.json'));
 const {counts}=encounterEntryOriginal(data,formation,seed,Buffer.alloc(1024));
 entryProfile=profiles.find(p=>p.key.join()===[formation,...counts,0].join()).profile;
}
if(process.argv.includes('--reuse')){const old=JSON.parse(await fs.readFile(config));check(old.romSha256===romSha256&&old.coreSha256===coreSha256&&old.position===position&&Object.entries(controlled).every(([k,v])=>old[k]===v)&&!!old.boss===boss&&(!denseCast||old.caster===actor&&old.back===back&&!!old.mixed===mixed&&!!old.casterKO===casterKO&&!!old.lastHero===lastHero&&(old.queued??'')===queued&&(old.learned??0)===learned&&!!old.cure===cure&&(old.family??-1)===family&&(old.summonJob??0)===summonJob&&(old.group??0)===group&&!!old.vanished===vanished&&!!old.combined===combined),'Fresh dense evidence');home=old.home;}
else {
 home=await fs.mkdtemp(ROOT+'/.local/mesen-stone-dense-');
 const animation=animationSeed(23,{flags:64});for(let i=0;i<8;i++)animation.writeUInt16LE(9999,48+i*2);
 const auditPath=ROOT+'/tools/scene-roundtrip-audit.lua';
 const turnAudit=denseCast?'\nlocal tcFamily='+(foe?128:family>=0?actor:-1)+'\nlocal tcCommand='+symbols.ff3_live_command_update+'\nlocal tcTurn='+symbols.ff3_live_turn_update+'\nlocal tcScript='+symbols.ff3_script_video+'\nlocal tcNumberStart='+symbols.ff3_numerals_start+'\nlocal tcNumberAck='+symbols.ff3_animation_ack+'\n'+await fs.readFile(ROOT+'/tools/turn-cycle-audit.lua','utf8'):'';
 const audit='local sym={'+Object.entries(symbols).filter(([,v])=>v>=0xc000&&v<=65535).map(([k,v])=>k+'='+v).join(',')+'}\n'+await fs.readFile(auditPath,'utf8')+'\nlocal memoryDmaBegin='+symbols.ff3_text_wram_dma_begin+'\nlocal memoryDmaEnd='+symbols.ff3_text_wram_dma_end+'\n'+await memoryAudit()+turnAudit+`
 ${story?`-- FF3 may publish two requests while the LCD is off between frames.
 local storyRequests={}
 local function word(a) return read(a)+256*read(a+1) end
 local function captureRequest()
  local n=word(sym.native_external_serial)
  if n>0 then storyRequests[n]=table.concat({n,word(sym.native_external_tick),read(sym.native_external_op),read(sym.native_external_arg)},',') end
 end
 captureRequest()
 emu.addMemoryCallback(function(_,v) if v==0 then captureRequest() end end,emu.callbackType.write,sym.native_request,sym.native_request,emu.cpuType.gameboy)
 emu.addEventCallback(function() emu.log('story-requests:'..table.concat(storyRequests,':')) end,emu.eventType.codeBreak)`:''}
 -- Diagnostic intervention only, before original count/selection consumers.
 local mem=emu.memType.gameboyDebug
 emu.addMemoryCallback(function()
  if emu.read(sym._current_bank,mem)==${symbols.ff3_encounter_prepare>>>16} and emu.read(sym.scene_cycles,mem)<2 then
   ${eventBattle?'':'emu.write(sym.scene_formation,'+formation+',mem);'}emu.write(sym.scene_rng_seed,${seed},mem)
  end
 end,emu.callbackType.exec,${symbols.ff3_encounter_prepare&65535},${symbols.ff3_encounter_prepare&65535},emu.cpuType.gameboy)
 emu.addMemoryCallback(function(_,v)
  if v==0 and emu.read(sym.scene_cycles,mem)==${denseCast&&back?0:1} and emu.read(sym._current_bank,mem)==${symbols.ff3_encounter_prepare>>>16} then
   emu.write(sym.scene_profile,${entryProfile+1},mem);emu.write(sym.encounter_type,136,mem)
  end
 end,emu.callbackType.write,sym.scene_rng_ready,sym.scene_rng_ready,emu.cpuType.gameboy)
 local writes,bad,visible=0,0,0;local automatic={};local badSamples={};local publications={}
 local owners={}
 if ${mixed} then
  emu.addMemoryCallback(function(_,v)
   local key=emu.read(sym.command_serial,mem)..':'..v
   if owners[#owners]~=key then owners[#owners+1]=key end
  end,emu.callbackType.write,sym.animation_video_owner,sym.animation_video_owner,emu.cpuType.gameboy)
  emu.addEventCallback(function()emu.log('mixed-owners:'..table.concat(owners,','))end,emu.eventType.codeBreak)
 end
 emu.addMemoryCallback(function(_,v)
  if ${!!position} and emu.read(sym.animation_video_owner,mem)==30 then
   publications[#publications+1]=v
  end
  if emu.read(sym.dense_state,mem)>=2 and emu.read(sym.animation_video_probe,mem)==0 then automatic[#automatic+1]=emu.getState().masterClock end
 end,emu.callbackType.write,sym.animation_video_frames,sym.animation_video_frames,emu.cpuType.gameboy)
 emu.addMemoryCallback(function(a,v)
  local ly=emu.read(0xff44,mem);local mode=emu.read(0xff41,mem)&3
  if emu.read(sym.scene_phase,mem)==3 and (emu.read(0xff40,mem)&128)~=0 then writes=writes+1;if mode>=2 then bad=bad+1;if #badSamples<8 then badSamples[#badSamples+1]=a..":"..ly..":"..mode..":"..emu.read(sym.dense_state,mem)end end
   if ly<144 then visible=visible+1;if a<0xfe80 or emu.read(sym.dense_state,mem)<2 then bad=bad+1;if #badSamples<8 then badSamples[#badSamples+1]=a..":"..ly..":"..mode..":"..emu.read(sym.dense_state,mem)end end end
  end
 end,emu.callbackType.write,0xfe00,0xfe9f,emu.cpuType.gameboy)
 emu.addEventCallback(function()if ${!!position} then emu.log('summon-publications:'..table.concat(publications,','))end;emu.log('dense-oam:'..writes..','..bad..','..visible);if #badSamples>0 then emu.log('dense-bad:'..table.concat(badSamples,','))end;emu.log('dense-automatic:'..table.concat(automatic,','))end,emu.eventType.codeBreak)
 `;
 await fs.writeFile(config,JSON.stringify({dll:local.mesenCore,home,rom,romSha256,coreSha256,symbols,fieldBytes:layout.fieldBytes,auditPath,audit,output,commands:false,death:false,denseCast,mixed,casterKO,lastHero,queued,learned,cure,group,summonJob,family,position,boss,...controlled,vanished,combined,caster:actor,back,denseMenu:menu,items:menu,stone:!menu,denseStone:!menu,stoneRefresh:[],denseRefresh:{animation:animationSeed(22,{flags:128,previous:Array(8).fill(255),status:[72,0,72,0,72,0,72,0]}).toString('hex'),script:scriptSeed(0,{speed:8,effect:22,result:2,messages:[]}).toString('hex')},denseNumbers:{animation:animation.toString('hex'),script:scriptSeed(5,{speed:8,messages:[]}).toString('hex')}}));
 const run=promisify(execFile),env={...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
 const outcome=position&&process.argv.includes('--outcome-batch');
 const batch=outcome||position&&process.argv.includes('--position-batch');
 const runner=outcome?ROOT+'/build/outcome-runner':batch?ROOT+'/build/position-runner':out+'/verifier';
 const jobs=batch?[]:[[['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','--output',runner,'--configfile',ROOT+'/tools/Capture/NuGet.Config'],'build.log']];
 jobs.push([[runner+'/VerifyDungeon.dll',config],'run.log']);
 for(const [args,file]of jobs){try{const r=await run(local.dotnet,args,{cwd:ROOT,env,timeout:1200000,maxBuffer:8e6});await fs.writeFile(out+'/'+file,r.stdout+r.stderr);}catch(e){await fs.writeFile(out+'/'+file,(e.stdout||'')+(e.stderr||''));throw e;}}
}
const actual=JSON.parse(await fs.readFile(output));check(actual.romSha256===romSha256&&actual.home===home&&actual.done&&actual.boots===1&&actual.entries.length===(lastHero||family>=0?1:3)&&(menu?actual.menuShots.length>0:actual.denseRuns.length===2),'Same ROM and same-boot dense route');
const log=await fs.readFile(output+'.audit.log','utf8'),memory=checkMemoryAudit(log),oam=[...log.matchAll(/dense-oam:([\d,]+)/g)].at(-1)?.[1].split(',').map(Number);check(oam&&oam[0]>0&&oam[1]===0&&oam[2]>0,'Actual safe HBlank OAM writes');
const files=(await fs.readdir(home+'/Screenshots')).filter(n=>n.endsWith('.png')).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})),ordered=[actual.shots[0]];
for(let i=0;i<actual.entries.length;i++){
 if(story)ordered.push(...actual.storyShots.filter(s=>!s.after));
 ordered.push(actual.entries[i]);
 if(menu){
  for(const s of actual.menuShots.filter(x=>x.cycle===i)){
   if(denseCast&&s.label===(lastHero?'defeat':'next'))ordered.push(...actual.castRuns.filter(x=>x.cycle===i));
   ordered.push(s);
  }
 }else if(i<2){
  const r=actual.denseRuns[i];ordered.push(r.denseBase,...r.pics,r.restored);
 }
 if(family>=0)for(const f of actual.castRuns){
  if(f.repeated){f.edge={};ordered.push(f.edge);}
  ordered.push(f);
 }
 else if(!lastHero)ordered.push(actual.shots[i+1]);
}
if(controlled.victory){
 ordered.push(...actual.victories);
 if(story)ordered.push(...actual.storyShots.filter(s=>s.after));
 if(!eventBattle)ordered.push(actual.shots[1]);
}
if(escapeReturn){check(actual.shots[1]?.label==='escape','Automatic return');ordered.push(actual.shots[1]);}
if(!lastHero&&family<0)ordered.push(actual.shots[4]);check(files.length===ordered.length,'Every native screenshot');
const mapAssets=makeObjectAssets(data,makeMapAssets(data,{verify:false}),{verify:false}),fieldEntry=JSON.parse(await fs.readFile(dir+'/field-entry.json'));
for(const shot of actual.shots){const expected=fieldPixels(data,mapAssets,{exploration:story?{...fieldEntry,map:formation===83?139:492}:fieldEntry},shot),file=files[ordered.indexOf(shot)];check(screenshotRgb(await fs.readFile(home+'/Screenshots/'+file)).equals(expected),'Original field pixels after dense release '+shot.label);}
const rgb=c=>Buffer.from([Math.min(240,((c&31)*26+(c>>5&31)*4+(c>>10)*2)>>2),Math.min(240,((c>>5&31)*24+(c>>10)*8)>>2),Math.min(240,((c&31)*6+(c>>5&31)*4+(c>>10)*22)>>2)]);
let checked=0;const runs=[];
if(!menu)for(let r=0;r<2;r++){
 const e=actual.entries[r],v=actual.denseRuns[r],back=!!r;check(e.formation===3&&e.seed===22&&e.profile===46+r&&e.counts==='02030300'&&e.type===(back?136:0),'Explicit catalog intervention');check(v.pics.length===32&&v.automaticPictures===32&&!v.error&&!v.state,'32 original waits and ownership release');
 const opts={formation:3,counts:[2,3,3,0],back,terrain:8},p=partyEntryOracle(data,opts),enemy=residentEnemy(p),stone=stoneAssets(data,p),base=screen(v.denseBase.screen),wanted=Buffer.from(base),col=back?6:12;
 for(let y=16;y<104;y++)for(let x=0;x<160;x++)wanted.set(rgb(enemy.words[(y-16)*448+x]),(y*160+x)*3);
 check(v.denseBase.stoneState==='08080808','Source confused column and normal stone kind');
 for(let actor=0;actor<4;actor++)for(let c=0;c<10;c++)for(let y=0;y<8;y++)for(let x=0;x<8;x++){const at=actor*480+c*16+y*2,bit=7-x,n=(stone.glyphs[at]>>bit&1)|((stone.glyphs[at+1]>>bit&1)<<1);if(n){wanted.set(rgb(p.bgPalette.readUInt16LE(24+n*2)),((stoneTop[actor]*8+(c>>1)*8+y)*160+col*8+(c&1)*8+x)*3);checked++;}}
 check(base.equals(wanted),'Exact underlying enemies and original confused-stone ink');
 const a=effectsAssets(data,[opts]).values,seed=Buffer.from(a.seeds);for(let i=0;i<8;i++)seed.writeUInt16LE(9999,i*2);const source=numeralReference(data,seed),schedule=denseSchedule(Buffer.from(v.pics[0].initial,'hex'),Buffer.from(v.pics[0].records,'hex'),v.pics[0].count);
 let peak=0;const b=ordered.indexOf(v.denseBase);check(screenshotRgb(await fs.readFile(home+'/Screenshots/'+files[b])).equals(base),'Native confused stone base');
 for(let frame=0;frame<32;frame++){const lineCounts=[...schedule.lines];const f=v.pics[frame],raw=source[frame].oam,target=Buffer.from(base);check(f.source===raw.toString('hex')&&f.state===2&&f.count>0,'Source numeric frame and active reuse '+frame);
  for(let slot=7;slot>=0;slot--){const q=raw.subarray(slot*16,slot*16+16),y=Math.max(0,Math.min(136,a.anchors[slot*2+1]+q[0]-seed[32+slot])),x=a.anchors[slot*2];
   for(let yy=0;yy<8;yy++)lineCounts[y+yy]+=4;
   for(let d=3;d>=0;d--)for(let yy=0;yy<8;yy++)for(let xx=0;xx<8;xx++){const t=q[d*4+1]-0x56,at=t*16+yy*2,bit=7-xx,n=(a.tiles[at]>>bit&1)|((a.tiles[at+1]>>bit&1)<<1);if(n)target.set(rgb(a.palette.readUInt16LE(n*2)),((y+yy)*160+x+d*8+xx)*3);}
  }
  peak=Math.max(peak,...lineCounts);check(peak<=10,'Whole-frame scanline capacity '+r+'/'+frame);
  const got=screenshotRgb(await fs.readFile(home+'/Screenshots/'+files[b+1+frame]));check(got.equals(target),'All 32 numerals and retained pixels '+r+'/'+frame);
 }
 check(screen(v.restored.screen).equals(base)&&screenshotRgb(await fs.readFile(home+'/Screenshots/'+files[b+33])).equals(base),'Exact restoration after dense owner');runs.push({back,pictures:v.pics.length,updates:v.pics[0].count,retained:schedule.logical,retainedPeak:schedule.peak,wholeFramePeak:peak,cellPoolPeak:v.denseBase.poolPeak});
}
if(story){
 const rows=[...log.matchAll(/story-requests:([\d,:]+)/g)].at(-1)?.[1].split(':').map(row=>row.split(',').map(Number));
 check(rows?.length===actual.external&&rows.every(([n],i)=>n===i+1),'Every published story sound request');
 const all=rows.map(([,tick,op,arg])=>({tick,op,arg}));
 check(actual.requests.every(a=>all.some(b=>a.tick===b.tick&&a.op===b.op&&a.arg===b.arg)),'Frame sampling matches request trace');
 actual.requests=all;
}
const last=Buffer.from(actual.audio.at(-1).consumed,'hex'),ref=nativeReference(data,await fs.readFile(dir+'/conversion.bin'),{plan:[],ticks:last.readUInt32LE(0)+32,beforeTick(c,t){for(const r of actual.requests)if(r.tick===t)sourceAction(c,r.op,r.arg);}});let end,base;
const baseEvents=Buffer.from(actual.audioBase,'hex').readUInt32LE(4);for(const a of actual.audio){const b=Buffer.from(a.consumed,'hex'),n=b.readUInt32LE(4);if(n){end=ref.advanceToEvent(n);if(n===baseEvents)base={...end};check(end.ticks===b.readUInt32LE(0)&&end.sourceHash===b.readUInt16LE(8)&&end.gbHash===b.readUInt16LE(10),'Original source and converted audio stream');}}
const bus=[...log.matchAll(/roundtrip-bus:([\d,]+)/g)].at(-1)?.[1].split(',').map(Number);check(bus&&[1,3,5,8].every(i=>bus[i]===0)&&base&&bus[6]===end.gbWrites-base.gbWrites&&bus[7]===end.gbHash,'Every native video/APU write');
// As in verify-dungeon, begin after the first consumed packet. Boot's queue
// prefill deliberately precedes TAC start and is not elapsed audio time.
const timerIfLost=Number([...log.matchAll(/roundtrip-timer-if:(\d+)/g)].at(-1)?.[1]);
check(timerIfLost===0,'No pending timer interrupt lost during display');
const timed=actual.audio.filter(a=>Buffer.from(a.consumed,'hex').readUInt32LE(4)>0);check(timed.length>0,'Active audio observations');
let ticks=0,prior=timed[0].timer,min=0,max=0;for(const a of timed){ticks+=(a.timer-prior)&65535;prior=a.timer;const d=ticks/4096-(a.master-timed[0].master)/a.rate;min=Math.min(min,d);max=Math.max(max,d);}check(max-min<0.0005,'Continuous timer during multiplexed OAM');check(actual.stack.guard==='a7'.repeat(16)&&actual.stack.untouched>32,'Guarded stack');
if(menu){
 if(denseCast){
  const bytes=await fs.readFile(rom),catalog=JSON.parse(await fs.readFile(dir+'/encounter-resources.json'));
  check(hash(bytes)===romSha256,'Cartridge changed during native verification');
  const linked=(name,index,n)=>{const a=symbols[name],pos=(a>>>16)*16384+(a&16383)+index;return bytes.subarray(pos,pos+n);};
  const read=async s=>screenshotRgb(await fs.readFile(home+'/Screenshots/'+files[ordered.indexOf(s)]));
  const save=async(name,s)=>fs.writeFile(out+'/'+name+'.png',png(await read(s)));
  const ownerLog=mixed?[...log.matchAll(/mixed-owners:([\d,:]+)/g)].at(-1)?.[1].split(',').map(row=>row.split(':').map(Number)):[];
  if(position){
   const e=actual.entries[0];
   if(boss)check(actual.commands.some(v=>Buffer.from(v.records,'hex')[819]&128),'Controlled boss flag reached the action core');
   check(e.formation===formation&&e.seed===seed&&e.profile===entryProfile+Number(back)&&!e.first,'Expected spatial key and regular turn');
  }
  if(controlled.victory){
   const {auditVictory}=await import('./battle-victory-audit.mjs');
   runs.push(await auditVictory(data,actual,read,save,mapAssets,fieldEntry));
  }
  runs.push(await auditDenseCast({controlled,actor,back,mixed,casterKO,lastHero,queued,learned,cure,group,summonJob,family,position,vanished,combined,ownerLog,data,actual,log:lastHero||family>=0?log:await fs.readFile(output+'.detail.log','utf8'),catalog,linked,read,save,rgb}));
 }else await verifyInput();
 const sounds=actual.requests.filter(r=>r.op===7).map(r=>r.arg);
 check(sounds.includes(5)&&sounds.includes(24),'Selection and confirm sounds');
 const uninitialized=(await fs.readFile(out+'/run.log','utf8')).match(/Uninitialized memory read:/g)?.length??0;
 const report={romSha256,coreSha256,runs,...(position?{formation,seed,profile:actual.entries[0].profile,counts:actual.entries[0].counts}:{}),oam,bus,memory,timerIfLost,uninitialized,stack:actual.stack,audioTicks:end.ticks,timerDriftRangeUs:(max-min)*1e6,screens:files.length,sounds:sounds.length,scope:story?'Actual map and NPC input from a controlled story start. Isolated field RNG, seeded battle, party and prior damage for Amon. Full bag refusal, victory and F7 through FF.':controlled.victory?'Controlled encounter and party with job XP at 99. Original Hein HP, prior damage for Amon and ordinary enemies. Automatic result through field return and F7 continuation when present.':eventBattle?'Registered F7 caller on test terrain. Seed, party, orientation and later AI clock/cursor controlled. Native turn, spell, visuals and commit.':escapeReturn?'Chocobo escape through automatic field return and party commit.':filtered?'One KO before menu selection. Check the surviving targets, effect and audio.':boss?'Controlled formation and boss bit before enemy selection. Native menu, branch, action and handoff.':family>=0?'Controlled party, orientation and learned summon. Real input through the command handoff.':summonJob?'Controlled formation, class, learned summon and HP. Button-driven automatic targeting through next command and diagnostic return.':vanished||group&&mixed?'Controlled formation, sage, HP, learned spells and Reflect. Live list, reserved command and original order. No edits during actions.':group?'Controlled eight-enemy encounter, sage, learned flags and MP. Button-driven list, all targets, automatic turn and next selection.':learned?'Controlled group 3 with a sage, learned school bits, MP and agility. Real list and target inputs. Automatic turn, next input and diagnostic field returns.':queued?'Controlled party, base agility, HP and Reflect. Real inventory and target buttons. Learned spell selected through the live list. Ordered actions then next input and diagnostic exit.':lastHero?'Eight enemy formation, three initial KOs, preset agility and HP, actual command through defeat, A and restart.':mixed?'Real buttons in controlled group 3 with four Reflect flags, party and HP preset. Automatic turn and next selection before diagnostic return.':denseCast?'Controlled group 3, seed 22, orientation, party, inventory and enemy HP. Real buttons and automatic turn, next attack and diagnostic exit.':'Controlled formation 3 seed 22, second orientation forced, canonical status and inventory. Real buttons through confirmation and diagnostic returns.'};
 await fs.writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}else{
const automatic=[...log.matchAll(/dense-automatic:([\d,]+)/g)].at(-1)?.[1].split(',').map(Number);check(automatic?.length===64,'Both ungated original 32-picture runs');
const automaticGapsMs=[0,1].map(r=>automatic.slice(r*32+1,r*32+32).map((t,i)=>(t-automatic[r*32+i])*1000/8388608));
check(actual.requests.filter(r=>r.op===7&&r.arg===49).length===6,'Six simultaneous SFX requests consumed');
const report={romSha256,coreSha256,runs,automaticGapsMs,sourceStonePixels:checked,oam,bus,memory,stack:actual.stack,audioTicks:end.ticks,timerDriftRangeUs:(max-min)*1e6,screens:files.length,scope:'Same-boot field/battle/return with explicit formation 3, seed 22, forced back orientation in the second entry, and normalized confused stone from original effect 22. Original 32 numeral waits and every RGB pixel checked; not normal all-target gameplay calculation. Automatic replay cadence is measured separately.'};await fs.writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
