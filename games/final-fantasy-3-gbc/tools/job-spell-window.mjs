import fs from 'node:fs/promises';
import {check} from './source.mjs';
import {fontMap,glyphFor,parseTsv} from './korean-text.mjs';
import {extractText} from './text-source.mjs';
import {originalActionFlow} from './battle-action-source.mjs';
import {compactOriginalBox} from './battle-action-ui.mjs';
import {hpGlyphs} from './battle-hp-font.mjs';
import {liveUiRgb} from './battle-live-ui.mjs';
import {liveSpellIds} from './live-command-assets.mjs';
import {screen} from './battle-screen.mjs';
import {originalSpellMenu} from './job-magic-entry-source.mjs';

// Do not read live_ui_book, the generated font atlas or the GBC class masks.
// Take the school from the NES name, and index the supplied Korean list by
// school and level. Compare the entire backing window including blank slots.
const cache=new WeakMap();
async function source(data,local){
 if(cache.has(data))return cache.get(data);
 const {menuTiles,menuPalette}=originalActionFlow(data);
 const entries=extractText(data,{verify:false}).entries;
 const font=await fs.readFile(local.text.font),map=fontMap(font);
 const labels=parseTsv(await fs.readFile(local.text.translationDir+'/system_ko.txt','utf8'));
 const schools={0x72:'<IC_SMGC>',0x74:'<IC_WMGC>',0x75:'<IC_BMGC>'};
 const names=Array.from({length:56},(_,id)=>{
  const school=entries[0x4c8+id].raw[0],tier=7-Math.floor(id/7);
  const index=school===0x72?49+tier:(school===0x75?25:1)+3*tier+(id%7)%3;
  const label=labels.get('MSG_MAGIC_NAME_'+String(index).padStart(2,'0'));
  check(schools[school]&&label?.startsWith(schools[school]),'Spell school '+id);
  return {school,letters:[...label.slice(9)].map(ch=>glyphFor(ch,map))};
 });
 const assets={menuTiles,menuPalette,names,font};
 cache.set(data,assets);return assets;
}

function panel(q,{menuTiles,font,menuPalette},width){
 const pixels=new Uint8Array(160*40),frame=compactOriginalBox(menuTiles,width,38);
 for(let y=0;y<38;y++)pixels.set(frame.subarray(y*width,(y+1)*width),(y+2)*160+160-width);
 // Schools 72 and 75 have the same white highlight. Compare both CHR
 // planes, including dark outlines and the blue ink behind the slash.
 function icon(x,y,id){
  for(let dy=0;dy<8;dy++)for(let dx=0;dx<8;dx++){
   const at=id*16+2*dy,bit=7-dx;
   pixels[160*(y+dy)+x+dx]=(menuTiles[at]>>bit&1)|((menuTiles[at+1]>>bit&1)<<1);
  }
 }
 function ink(x,y,id,tiles=menuTiles){
  for(let r=0;r<8;r++){
   const at=16*id+2*r,bits=id>=256?font[(id-256)*8+r]:tiles[at]&tiles[at+1];
   for(let dx=0;dx<8;dx++)if(bits&(128>>dx))pixels[160*(y+r)+x+dx]=3;
  }
 }
 function compare(left,top,height){
  // Inspect the background beneath OBJ so the hand cannot hide stale text.
  const actual=screen({...q.screen,oam:'00'.repeat(160)}),expected=liveUiRgb(Buffer.alloc(actual.length),pixels,menuPalette);
  for(let y=top+104;y<top+104+height;y++)for(let x=left;x<160;x++)for(let c=0;c<3;c++){
   const k=(y*160+x)*3+c;
   if(actual[k]!==expected[k])throw Error(q.label+' spell pixel '+x+','+y+' expected '+expected[k]+' got '+actual[k]);
  }
  return (160-left)*height;
 }
 return {icon,ink,compare};
}

export async function verifySpellWindow(data,local,state,q,actor){
 const records=Buffer.from(q.records,'hex'),m=Buffer.from(q.menu,'hex');
 const book=originalSpellMenu(data,state,records,actor,records[819]);
 const [top,row,col,scroll,hand]=m;
 check(q.mode===9&&q.screen.itemRaster.active&&!book.blocked&&top+1===book.rows.length&&
  row<=top&&row>=scroll&&row-scroll<4&&col<3&&hand===33+36*col,'Spell viewport '+q.label);
 const assets=await source(data,local),{menuTiles,names}=assets;
 const oam=Buffer.from(q.screen.oam,'hex'),vram=Buffer.from(q.screen.vram,'hex'),cursor=[];
 check(!(q.screen.lcdc&4)&&oam.length===160&&vram.subarray(89*16,93*16).equals(menuTiles.subarray(89*16,93*16)),
  'Spell hand tiles '+q.label);
 for(let j=0;j<160;j+=4)if(oam[j+2]>=89&&oam[j+2]<=92)cursor.push(...oam.subarray(j,j+4));
 const expectedHand=Array.from({length:4},(_,i)=>[120+8*(row-scroll+(i>>1)),hand+8+8*(i&1),89+i,3]);
 check(Buffer.from(cursor).equals(Buffer.from(expectedHand.flat())),'Spell hand position '+q.label);
 const {ink,icon,compare}=panel(q,assets,160),rows=book.rows.slice(scroll,scroll+4);
 const result={rows:rows.length,slots:0,pixels:0,denied:0,unsupported:0,empty:0,selectable:0};
 for(const [i,r] of rows.entries()){
  const y=5+8*i,mp=String(r.mp).padStart(2)+'/'+String(r.max).padStart(2);
  check(mp.length===5,'MP label '+q.label);
  ink(3,y,r.level+1,hpGlyphs);
  for(const [k,ch] of [...mp].entries())if(ch!==' ')ink(8+k*5,y,ch==='/'?11:1+Number(ch),hpGlyphs);
  for(const [j,slot] of r.slots.entries()){
   if(!slot){result.empty++;continue;}
   result.slots++;
   const x=33+36*j+(j>=col?16:0),{id,allowed,valid}=slot;
   const {school,letters}=names[id],supported=school===0x72||liveSpellIds.includes(id);
   if(!allowed)result.denied++;
   else if(!supported)result.unsupported++;
   else if(valid)result.selectable++;
   icon(x,y,!allowed?0x73:supported?school:0xc7);
   letters.forEach((code,k)=>ink(x+8+7*k,y,code));
  }
 }
 result.pixels=compare(0,2,38);
 return result;
}

// B8DA replaces the Magic command with the selected spell. The HP panel
// keeps its 8px pitch, unlike the 7px spell list. Include the four HP
// positions and slash so a longer name cannot overwrite the number.
export async function verifyQueuedSpell(data,local,q,actor,id){
 const records=Buffer.from(q.records,'hex'),ui=Buffer.from(q.ui,'hex'),at=64*actor;
 check(q.mode===1&&!q.screen.itemRaster.active&&id>=0&&id<56&&ui[2+actor]===200+id&&
  records[at+46]===200+id&&!!(ui[54]&(128>>actor))===(id===55),'Queued spell '+q.label);
 const assets=await source(data,local),{school,letters}=assets.names[id];
 const {ink,icon,compare}=panel(q,assets,112);
 const x=letters.length===4?86:94,y=5+actor*8;
 const hp=String(records.readUInt16LE(at+3)%10000).padStart(4);
 for(const [i,ch] of [...hp].entries())if(ch!==' ')ink(x+i*6,y,1+Number(ch),hpGlyphs);
 ink(x+24,y,11,hpGlyphs);
 icon(x+30,y,school);
 letters.forEach((code,k)=>ink(x+38+8*k,y,code));
 return {id,actor,pixels:compare(86,y,8)};
}
