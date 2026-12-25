import {check} from './source.mjs';
import fs from 'node:fs/promises';
import {originalSelectionView} from './battle-select-view-source.mjs';
import {sourceTarget,sourceMagicTargetMode,sourceAutoTargets} from './battle-select-source.mjs';
import {sourceItemUse} from './battle-item-use-source.mjs';
import {sharedCalls} from './rpg-catalog.mjs';
import {addTextAssets,fontMap,glyphFor} from './korean-text.mjs';
import {itemAssets} from './battle-item-assets.mjs';
import {originalActionFlow} from './battle-action-source.mjs';
import {sourceItemCursor,sourceInventory,sourceItemScroll} from './battle-items-source.mjs';
import {sourceItemEligibility,sourceItemQuantity} from './battle-item-use-source.mjs';
import {sourceEquipmentSwap,sourceEquipmentStats} from './battle-equipment-source.mjs';
import {screen} from './battle-screen.mjs';
import {compactOriginalBox,drawOriginalUiText,projectMessageWindows} from './battle-action-ui.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {runPartyOam,v6PartyOam,nativePartyTiles} from './battle-party-oam-source.mjs';
const buf=s=>Buffer.from(s,'hex');
export function auditItemPose(rom,log,automatic=false){
 const bus=[...log.matchAll(/item-scroll-bus:(\d+):(\d+):(\d+)/g)].at(-1);check(bus&&+bus[1]>0&&+bus[2]===0&&+bus[3]===0,'Bounded hardware splits and zero VRAM writes during six-step movement');
 const hands=[...log.matchAll(/item-hand-retained:(\d+):(\d+)/g)].at(-1);check(hands&&+hands[1]===(automatic?34:33)&&+hands[2]===0,'Every item input retains physical hands while preparing');
 const count=Number([...log.matchAll(/item-pose-count:(\d+)/g)].at(-1)?.[1]);check(count===32,'All 32 original item pose publications');
 const rows=[...log.matchAll(/item-pose:(\d+):([a-f0-9]+):([a-f0-9]+):([a-f0-9]+)/g)].slice(-count),{m}=initializedBattle(rom,{formation:3,back:false,rows:[0,1,0,1],terrain:0});check(rows.length===count,'Complete item pose observations');
 for(const [,job,p,o,chr]of rows){const state=buf(p),source=runPartyOam(m.c,state);check(v6PartyOam(source,state[24]===136).equals(buf(o)),'Original complete item-use party dots');m.c.banks=[0x2e,0x2f,0x3e,0x3f];m.c.m[0x7cf6]=0x17;m.c.m[0x7d8b]=+job;m.c.x=0;m.call(0xa9cf);check(nativePartyTiles(m.ppu.bytes.subarray(0x1390,0x1490)).equals(buf(chr)),'Original current-job item-use tiles');}
 return {rasterSplits:+bus[1],badSplits:+bus[2],movingVramWrites:+bus[3],frames:count,retainedHands:+hands[1],source:'33/B0BC..B0D1; 32/90D8; 2F/A9CF',completePartyOam:true,completeJobTiles:true};
}
export async function auditLiveItems(rom,local,actual,episode=null,sharedItem=0){
 const {text}=await addTextAssets(rom,{groups:{},provenance:[]},local.text,{verify:false}),flow=originalActionFlow(rom),a=await itemAssets(rom,text,flow.menuTiles,local.text,{live:true,episode});
 let actionFrame,words=episode?.words,selection;
 if(sharedItem){
  const e=actual.entries[0],names=JSON.parse(await fs.readFile(local.text.itemNames));
  const font=fontMap(await fs.readFile(local.text.font)),icon=text.analysis.entries[0x400+sharedItem].raw[0];
  words=[...names.entries[sharedItem].ko].map(ch=>glyphFor(ch,font));
  if(icon>=0x60&&icon<0x80)words.unshift(icon);
  selection=checkTargets(rom,e,actual.menuShots,sharedItem);
 }
 if(words){
  const box=projectMessageWindows(flow.windowDescriptors)[1];
  if(words.reduce((w,id)=>w+(id===255?3:8),0)>box.w-7){box.x=32;box.w=72;}
  const {w,h}=box;
  const pixels=compactOriginalBox(flow.menuTiles,w,h);
  drawOriginalUiText(pixels,w,flow.menuTiles,words,4,3,{hangul:text.glyphs});
  actionFrame=actual.commands.flatMap(c=>c.episodeWindows).findIndex(frame=>{
   const bg=screen({...frame,oam:'00'.repeat(160)});
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const color=flow.menuPalette.readUInt16LE(pixels[y*w+x]*2);
    const r=color&31,g=color>>5&31,b=color>>10,at=((104+box.y-6+y)*160+box.x+x)*3;
    if(bg[at]!==Math.min(240,(r*26+g*4+b*2)>>2)||bg[at+1]!==Math.min(240,(g*24+b*8)>>2)||bg[at+2]!==Math.min(240,(r*6+g*4+b*22)>>2))return false;
   }
   return true;
  });
  check(actionFrame>=0,'Complete Korean item name and original action box');
 }
 const shots=actual.menuShots;let columns=0,navigation=0,swaps=0,reservations=0,maxObjects=0,maxLine=0;
 function pixels(s,count=2,first=buf(s.item)[2]){const c=buf(s.item),state=buf(s.canonical),actor=c[6],stride=count*80,p=Buffer.alloc(stride*40);
  for(let col=first;col<first+count;col++){const left=(col-first)*80,kind=!col?0:col===1?1:col===8?3:2;
   for(let y=0;y<40;y++)for(let x=0;x<80;x++){const at=kind*800+((y>>3)*10+(x>>3))*16+(y&7)*2,bit=128>>(x&7);p[y*stride+left+x]=+!!(a.base[at]&bit)+2*+!!(a.base[at+1]&bit);}
   for(let row=0;row<4;row++){const at=col?192+(col-1)*4+row:515+actor*64+(row>=2?2:0),id=state[at],qty=state[at+(col?32:1)],label=!col&&!(row&1),name=label?256+(row>>1):id,shift=col===c[1]&&row===c[0]?c[7]:0;
    if(label||id)for(let y=0;y<8;y++)for(let x=0;x<36;x++){const xx=x+shift;if(xx<128&&(a.names[name*128+y*16+(xx>>3)]&(128>>(xx&7))))p[(5+row*8+y)*stride+left+16+x]=3;}
    if(label)continue;const q=sourceItemQuantity(rom,qty),glyphs=[0xc8,...q];if(col&&!sourceItemEligibility(rom,id===episode?.slot?episode.presetId:id,state[256+actor*64]))glyphs.push(0x73);
    glyphs.forEach((id,i)=>{if(id===255)return;for(let y=0;y<8;y++)for(let x=0;x<8;x++){const at=id*16+y*2;if((i===3?flow.menuTiles[at]:flow.menuTiles[at]&flow.menuTiles[at+1])&(128>>x))p[(5+row*8+y)*stride+left+(i===3?4:52+i*8)+x]=3;}});
   }
  }return p;
 }
 for(const [i,s]of shots.entries()){
  const o=buf(s.screen.oam),v=buf(s.screen.vram);let count=0;for(let j=0;j<40;j++)if(o[j*4])count++;maxObjects=Math.max(maxObjects,count);
  for(let y=0;y<144;y++){let n=0;for(let j=0;j<40;j++)if(o[j*4]&&y>=o[j*4]-16&&y<o[j*4]-8)n++;maxLine=Math.max(maxLine,n);check(n<=10,'Complete item/party OAM line '+i+'/'+y);}
  check(v.subarray(8192,8192+6144).equals(buf(actual.menuBase.vram).subarray(8192,8192+6144)),'Item owner preserves resident enemies '+i);
  if(s.mode===5){const p=pixels(s),bg=screen({...s.screen,oam:'00'.repeat(160)});
   for(let y=2;y<40;y++)for(let x=0;x<160;x++){const c=flow.menuPalette.readUInt16LE(p[y*160+x]*2),r=c&31,g=c>>5&31,b=c>>10,at=((104+y)*160+x)*3;check(bg.subarray(at,at+3).equals(Buffer.from([Math.min(240,(r*26+g*4+b*2)>>2),Math.min(240,(g*24+b*8)>>2),Math.min(240,(r*6+g*4+b*22)>>2)])),'Original item frame/name/quantity pixels '+i+'/'+x+','+y);}columns+=2;
  }
  if(!i)continue;const prev=shots[i-1],old=buf(prev.item),key={A:1,B:2,U:16,D:32,L:64,R:128}[s.label];if(prev.mode!==5||!key)continue;
  const r=sourceItemCursor(rom,old.subarray(0,6),key);navigation++;
  if(r.event===2){const canonical=buf(prev.canonical),actor=old[6],cursor=r.state,col=cursor[1]||cursor[5],row=cursor[1]?cursor[0]:cursor[4],id=canonical[192+(col-1)*4+row];
   const seed=Buffer.concat([canonical.subarray(192,256),canonical.subarray(512+actor*64,520+actor*64),cursor]),swap=sourceEquipmentSwap(rom,seed,sourceItemEligibility(rom,id,canonical[256+actor*64]));check(swap.result,'Original equipment exchange');
   const after=buf(s.canonical);check(after.subarray(192,256).equals(swap.state.subarray(0,64))&&after.subarray(512+actor*64,520+actor*64).equals(swap.state.subarray(64,72)),'Original canonical bag and equipped counts');
   const c=Buffer.from(canonical.subarray(256+actor*64,320+actor*64)),e=Buffer.from(canonical.subarray(512+actor*64,576+actor*64)),battle=buf(prev.records).subarray(actor*64,actor*64+64);e.set(swap.state.subarray(64,72));const rowBit=e[15]&1;e[15]=(e[15]&254)|(battle[51]&1);const stats=sourceEquipmentStats(rom,Buffer.concat([c,e,battle]));stats[79]=(stats[79]&254)|rowBit;
   check(after.subarray(256+actor*64,320+actor*64).equals(stats.subarray(0,64))&&after.subarray(512+actor*64,576+actor*64).equals(stats.subarray(64,128)),'Original rebuilt equipment properties');swaps++;
  }else check(buf(s.item).subarray(0,6).equals(r.state),'Original item cursor '+i);
 }
 for(let i=1;i<shots.length;i++){const before=shots[i-1],s=shots[i];if(before.mode!==(selection?.automatic?5:6)||s.label!=='A'||s.mode!==1)continue;const item=buf(before.item),actor=item[6],bag=buf(before.bag),seed=Buffer.alloc(72);if(selection?.automatic&&sourceItemCursor(rom,item.subarray(0,6),1).event===2)continue;seed.set(bag);const slot=(item[1]-1)*4+item[0],r=sourceInventory(rom,seed,3,Buffer.from([slot,actor]));check(buf(s.bag).equals(r.state.subarray(0,64)),'Original selected-item reservation');check(buf(s.records)[actor*64+63]===r.state[64],'Original reserved item record');reservations++;}
 check(swaps===1&&reservations===2&&navigation===(selection?.automatic?34:33),'Equipment, cancel/reselect and item ownership covered');check(shots.some(s=>s.label==='marquee'&&buf(s.item)[7]>0),'Only selected long-name marquee exercised');
 const scrolls=actual.itemScrollShots??[],groups=new Map();
 for(const v of scrolls){if(!groups.has(v.before))groups.set(v.before,[]);groups.get(v.before).push(v);}
 let scrollInputs=0;const scrollTimes=[];
 for(let i=1;i<shots.length;i++){const prev=shots[i-1],s=shots[i],old=buf(prev.item),key={L:64,R:128}[s.label];if(prev.mode!==5||!key)continue;const r=sourceItemCursor(rom,old.subarray(0,6),key);if(old[2]===r.state[2])continue;
  scrollInputs++;const rows=groups.get(i);check(rows?.length===6,'Every source scroll picture '+i);const original=sourceItemScroll(rom,old[2],key===128),right=key===128;
  for(const [j,v]of rows.entries()){const video=buf(v.video),c=buf(v.item),x=right?Math.round(original[j]*2/3):80-Math.round(original[j]*2/3);check(video[0]===x&&video[8]===0,'Source hardware scroll coordinate/deadline '+i+'/'+j);check(v.screen.itemRaster.active===1&&v.screen.itemRaster.x===x,'Published viewport');if(j)check(v.frame===rows[j-1].frame+1,'Six consecutive frames, no hidden hold');
   const p=pixels(v,3,right?c[2]-1:c[2]),bg=screen({...v.screen,oam:'00'.repeat(160)});
   for(let y=2;y<40;y++)for(let xx=0;xx<160;xx++){const c=flow.menuPalette.readUInt16LE(p[y*240+xx+x]*2),r=c&31,g=c>>5&31,b=c>>10,at=((104+y)*160+xx)*3;check(bg.subarray(at,at+3).equals(Buffer.from([Math.min(240,(r*26+g*4+b*2)>>2),Math.min(240,(g*24+b*8)>>2),Math.min(240,(r*6+g*4+b*22)>>2)])),'Complete scrolling original column pixels '+i+'/'+j+'/'+xx+','+y);}
  }scrollTimes.push({input:i,direction:right?'right':'left',inputMs:s.inputMs,pictures:rows.length,frameSpan:rows.at(-1).frame-rows[0].frame+1});
 }
 check(scrollInputs===groups.size&&scrolls.length===scrollInputs*6&&scrollInputs>0,'All and only source horizontal shifts captured');
 return {actionFrame,selection,scrolls:scrollTimes,scrollPictures:scrolls.length,columns,navigation,swaps,reservations,maxObjects,maxLine,maximumInputMs:Math.max(...shots.map(s=>s.inputMs)),scope:'Actual buttons, source cursor/equipment/stat/reservation calls, complete private Korean names and original frame/quantity pixels. Item execution audited separately against 6502.'};
}

function checkTargets(rom,e,shots,id){
 const back=e.type===136,view=originalSelectionView(rom,{formation:e.formation,counts:[...buf(e.counts)],back});
 const spell=sharedCalls(rom).find(row=>row.id===id).spell;
 const mode=sourceMagicTargetMode(rom,spell),keys={A:1,B:2,U:16,D:32,L:64,R:128};
 if(mode.kind==='automatic-enemies'){
  let accepted=0;
  check(!shots.some(s=>s.mode===6),'No manual cursor for forced group');
  for(const [i,s] of shots.entries()){
   const prev=shots[i-1];if(prev?.mode!==5||s.mode!==1||s.label!=='A')continue;
   if(sourceItemCursor(rom,buf(prev.item).subarray(0,6),1).event===2)continue; // equipment swap
   const actor=buf(prev.item)[6],record=buf(s.records).subarray(actor*64);
   const ref=sourceItemUse(rom,id,buf(prev.canonical)[256+actor*64]);
   check(ref.valid&&ref.property===mode.property&&record[46]===id&&record.subarray(47,49).equals(sourceAutoTargets(rom,buf(prev.records))),'Original automatic enemy mask');
   accepted++;
  }
  check(accepted===2,'Forced confirmation and reselection');
  return {spell,automatic:true,accepted};
 }
 let state,steps=0,accepts=0,cancels=0,all=0;
 for(let i=1;i<shots.length;i++){
  const s=shots[i],prior=shots[i-1];
  if(prior.mode===5&&s.mode===6){
   const item=buf(s.item),job=buf(s.canonical)[256+item[6]*64],original=sourceItemUse(rom,id,job);
   check(original.valid&&original.property===mode.property&&item[10]===id&&item[11]===mode.property,'Source job and spell target property');
   state=sourceTarget(rom,view.env,Buffer.alloc(11),mode.flags,{begin:true});
  }else if(prior.mode===6){
   state=sourceTarget(rom,view.env,state,keys[s.label]);steps++;
   if(s.label==='A')accepts++;
   if(s.label==='B')cancels++;
  }else continue;
  check(buf(s.menu).subarray(0,11).equals(state),'Original selection state after '+s.label+' at '+i);
  if(s.mode!==6)continue;
  if(state[4]===5||state[4]===1)all++;
  const o=buf(s.screen.oam),v=buf(s.screen.vram),motion=buf(s.motion),expected=[],found=[];
  for(let j=0;j<(state[0]?8:4);j++)if((state[0]||state[1])&(128>>j)){
   const parts=view.cursors[state[0]?j:j+8];
   let x=Math.min(...parts.map(p=>p.x)),y=Math.min(...parts.map(p=>p.y));
   if(!state[0])x+=(back?-1:1)*(motion[13+j]-208-(motion[1+j]&1)*16);
   for(let k=0;k<4;k++)expected.push([y+16+(k>>1)*8,x+8+((k^Number(back))&1)*8,89+k,back?35:3].join());
  }
  for(let j=0;j<160;j+=4)if(o[j]&&o[j+2]>=89&&o[j+2]<=92&&(o[j+3]&~32)===3)found.push([...o.subarray(j,j+4)].join());
  check(expected.sort().join('|')===found.sort().join('|')&&v.subarray(89*16,93*16).equals(view.menuTiles.subarray(89*16,93*16)),'All selected hands and dots at '+i);
 }
 check(accepts===2&&cancels===1&&all>=3,'Whole-side cancel, reserve, rollback and reselect');
 return {id,spell,steps,all,accepts,cancels};
}
