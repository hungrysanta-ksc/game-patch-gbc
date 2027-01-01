import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';import {liveUiAssets} from '../tools/battle-live-ui.mjs';
import {hash} from '../tools/source.mjs';
import {hpGlyphs,hpGlyphIndex,hpAdvance,hpTextX} from '../tools/battle-hp-font.mjs';
import {originalActionFlow} from '../tools/battle-action-source.mjs';
import {liveSpellIds,liveStatusMagic,learnedSpellAssets,precastAssets} from '../tools/live-command-assets.mjs';
import {magicSource} from '../tools/battle-magic-source.mjs';
import {C,ordinaryDamageIds} from '../tools/battle-status-cast-source.mjs';
import {Q,commandCastSeed,sourceCommandCast} from '../tools/battle-command-cast-source.mjs';
import {initializedBattle} from '../tools/battle-transition-source.mjs';
import {animationAssets} from '../tools/battle-animation-source.mjs';
import {magicSequenceReference} from '../tools/battle-magic-frames.mjs';
import {sourceMagicTargetMode} from '../tools/battle-select-source.mjs';
import {sourceMessage} from '../tools/battle-message-source.mjs';

test('supported live medicines also have the Korean action-name message required by the original caller',async()=>{
 const {data,local}=await input(),a=await liveUiAssets(data,local.text,{items:true});
 for(const item of [166,167,168,169,170,174,175]){
  const source=sourceMessage(data,[6,item,1,255,1,0,0,0,0,255]);
  assert.equal(source.sourceId,0x400+item);let entry;
  for(let i=0;i<a.message_index.length;i+=5)if(a.message_index.readUInt16LE(i)===source.sourceId)entry=a.message_index.subarray(i,i+5);
  assert.ok(entry,'Original item action message '+item);assert.ok(entry[4]>0);
  const words=a.message_words.subarray(entry.readUInt16LE(2),entry.readUInt16LE(2)+entry[4]);assert.equal(words.length,entry[4]);assert.ok(words.every(v=>v<a.glyphCount));
 }
});

test('9DE4 Phoenix Down feeds B922 the dead or living target and trims only a successful Life body',async()=>{
 const {data}=await input(),sounds=animationAssets(data).tables.sounds;
 for(const dead of [false,true]){
  const seed=commandCastSeed(data,25,{item:169,mask:64});
  if(dead){seed[65]=128;seed.writeUInt16LE(0,67);}
  const {ok,state}=sourceCommandCast(data,seed),cast=state.subarray(Q.cast,Q.command);
  assert.equal(ok,1);
  assert.deepEqual([...cast.subarray(C.spell,C.hit+1)],[25,1,169,1,64,dead?64:0]);
  assert.equal(state[65],0);
  assert.equal(state.readUInt16LE(67),dead?2:seed.readUInt16LE(67));
  assert.equal(state[Q.bag+32],seed[Q.bag+32]-1);
  assert.deepEqual(state.subarray(7,15),seed.subarray(7,15));
  // Run the party item branch. A zero hit mask still has a selected target.
  const {m}=initializedBattle(data,{formation:3,rows:[0,1,0,1],terrain:0,back:false}),c=m.c;
  m.call(0xb469);m.call(0xb304);m.call(0xafd8);
  c.m[0x7e88]=cast[C.spell];c.m[0x7e9d]=cast[6];c.m[0x7e9a]=state[Q.command+3];
  c.m[0x7e99]=c.m[0x7e89]=cast[C.mask];c.m[0x7e9b]=cast[C.hit];
  c.m[0x52]=c.m[0x7eb8]=c.m[0xc9]=0;c.m[0xcc]=cast[C.item];c.m[0xca]=sounds[cast[C.spell]];
  c.x=c.m[0x95]=0;c.m[0x7e98]=128;
  const step=c.step.bind(c),counts=new Uint16Array(65536);
  c.step=function(){if(this.banks[1]===0x33)counts[this.pc]++;step();};
  m.call(0xb15e);
  assert.deepEqual([counts[0xac40],counts[0xb922],counts[0xb70e],counts[0xbb12]],[1,1,1,1]);
  assert.equal(counts[0xb7ad],magicSequenceReference(data,25,dead?16:0).waits);
 }
});

// The legacy shared dictionary is still used for items and enemies. The
// remaining learned spells render directly from the three-column book.
const legacy=[...ordinaryDamageIds,33,40,44];
test('live status casts require complete messages and preserve original spell-school tiles',async()=>{
 const {data,local}=await input(),a=await liveUiAssets(data,local.text,{items:true}),source=originalActionFlow(data,{enemy:true});
 assert.deepEqual([...liveStatusMagic(data)].flatMap((v,i)=>v?[i]:[]),liveSpellIds);
 for(const spell of legacy){
  const tile=spell%7<3?0x75:0x74;
  const c=a.cases.find(c=>c.profile===2&&c.semantic[0]===6&&c.semantic[1]===128+spell);
  assert.equal(c.error,0);assert.equal(c.sourceId,0x4c8+spell);
  const glyph=c.request[3];assert.deepEqual(a.glyphs.subarray(glyph*16,glyph*16+16),source.menuTiles.subarray(tile*16,tile*16+16));
 }
 const summons=Array.from({length:8},(_,i)=>0x4c8+55-7*i);
 for(let i=0;i<24;i++)summons.push(0x607+i,0x698+i);
 for(const id of [...summons,0x65b,0x636,0x117,0x11f,0x11e,0x11c,0x114,0x670,0x672,0x673])assert.ok(a.cases.some(c=>c.profile===2&&c.sourceId===id&&c.error===0&&c.draw),'Usable source message '+id.toString(16));
});

test('B308 has one common origin and preserves independent arrivals for every enabled attack',async()=>{
 const {data}=await input();
 for(const spell of ordinaryDamageIds){
  const group=!!(sourceMagicTargetMode(data,spell).flags&1),count=group?8:1,pre=[];
  const {frames}=magicSource(data,{spell,mask:group?255:128,profile:0,counts:[2,3,3,0],enemy:true,itemActor:1,traceCast:f=>pre.push(f)});
  assert.equal(pre.findIndex(f=>f.pc===0xb288),[5,17,45].includes(spell)?64:44);
  const first=pre.find(f=>f.pc===0xb308).raw;
  for(let i=1;i<count;i++)assert.deepEqual(first.subarray(24+4*i,28+4*i),first.subarray(24,28));
  const hold=pre.filter(f=>f.pc===0xb31b);
  assert.equal(hold.length,10);
  const arrivals=raw=>Array.from({length:count},(_,i)=>raw[24+i*4]*256+raw[27+i*4]);
  assert.equal(new Set(arrivals(hold[0].raw)).size,count);
  for(const f of hold.slice(1))assert.deepEqual(arrivals(f.raw),arrivals(hold[0].raw));
  assert.equal(new Set(frames.filter(f=>f.pc===0xb7ad).map(f=>f.target)).size,count);
 }
});

test('ordinary spell rows fit with all three learned slots and retain both school pages',async()=>{
 const {data,local}=await input(),ui=await liveUiAssets(data,local.text,{items:true});
 const arrays=Object.fromEntries([...((learnedSpellAssets(data)+precastAssets(data)).matchAll(/uint8_t (\w+)\[\]=\{([\d,]+)\}/g))].map(([,name,v])=>[name,Buffer.from(v.split(',').map(Number))]));
 const {pre_tiles:tiles,pre_school:school,pre_stars:stars,live_learned_spells:learned}=arrays;
 assert.equal(tiles.length,512);assert.equal(stars.length,256);
 // Compare the four additional 24x24 canvases with B129's eight
 // individually flipped stars, taking the first opaque NES dot.
 const grid=arrays.star_grid,frames=[];
 assert.equal(grid.length,4*144);
 magicSource(data,{profile:0,spell:40,mask:128,itemActor:3,rows:[0,0,0,0],
  traceCast:f=>{if(f.pc===0xb129)frames.push(f);}});
 assert.equal(frames.length,16);
 for(const [frame,{raw,chr}]of frames.slice(8,12).entries()){
  for(let y=0;y<24;y++)for(let x=0;x<24;x++){
   let dot=0;
   for(let i=24;i<56&&!dot;i+=4){
    const u=x+raw[3]-4-raw[i+3],v=y+raw[0]-raw[i];
    if(u<0||u>=8||v<0||v>=8)continue;
    const row=raw[i+2]&128?7-v:v,bit=128>>u;
    dot=(chr[row]&bit?1:0)+(chr[8+row]&bit?2:0);
   }
   const at=144*frame+16*(3*(y>>3)+(x>>3))+2*(y&7),bit=128>>(x&7);
   assert.equal((grid[at]&bit?1:0)+(grid[at+1]&bit?2:0),dot);
  }
 }
 assert.deepEqual(stars.subarray(0,16),tiles.subarray(256,272));
 assert.deepEqual(stars.subarray(224),tiles.subarray(480));
 assert.deepEqual(liveSpellIds,Array.from({length:56},(_,id)=>id).filter(id=>id%7!==6));
 const labels=new Map();
 assert.equal(learned.length,56*5);
 for(let i=0;i<learned.length;i+=5){
  assert.equal(learned[i]&63,i/5);
  assert.equal(!!(learned[i]&64),[10,24,38,52].includes(i/5));
  const book=ui.book.subarray(i,i+5);
  const col=i/5%7;
  assert.equal(book[0],col===6?3:col<3?5:4);
  // Spell 22 has a one-syllable translation.
  assert.ok(book[1]&&(i/5===22?!book[2]:book[2]));
  assert.deepEqual([...book].slice(book.filter(Boolean).length).every(v=>!v),true);
  for(const glyph of book.filter(Boolean)){
   const start=56*5+16*glyph;
   assert.ok(start+16<=ui.book.length&&ui.book.subarray(start,start+16).some(Boolean));
  }
  const id=learned[i]&63;assert.equal(school[id],Number(col>=3&&col<6));
  const {kind,flags,property}=sourceMagicTargetMode(data,id);
  assert.equal(learned[i+1],property);
  if(col===6){assert.equal(kind,'no-selector');assert.equal(flags,null);}
  else if([2,7,22].includes(id)){assert.equal(kind,'automatic-enemies');assert.equal(flags,null);}
  else {assert.equal(kind,'manual');assert.equal(flags,((property&32)?0:1)|((property&128)?2:0));}
  if(col!==6&&!legacy.includes(id)){
   labels.set(id,book.filter(Boolean).length);
   for(const glyph of book.subarray(1).filter(Boolean)){
    const k=56*5+16*glyph;
    assert.ok(ui.book.subarray(k,k+16).every(b=>!(b&1)),'Seven ink columns '+id);
   }
   continue;
  }
  const entry=ui.cases.find(c=>c.profile===2&&c.sourceId===0x4c8+id);
  assert.ok(entry&&!entry.error);
  for(let k=0;k<ui.message_index.length;k+=5)if(ui.message_index.readUInt16LE(k)===entry.sourceId)labels.set(id,ui.message_index[k+4]);
  assert.ok(labels.get(id)>=3&&labels.get(id)<=5);
  for(let k=0;k<ui.message_index.length;k+=5)if(ui.message_index.readUInt16LE(k)===entry.sourceId){
   const start=ui.message_index.readUInt16LE(k+2);
   for(const glyph of ui.message_words.subarray(start+1,start+labels.get(id)))
    assert.ok(ui.glyphs.subarray(glyph*16,glyph*16+16).every(b=>!(b&1)),'Seven ink columns '+id);
  }
 }
 for(let tier=0;tier<8;tier++)for(let bits=1;bits<128;bits++){
  const slots=Array.from({length:7},(_,j)=>j).filter(j=>bits&(1<<j)).slice(0,3);
  for(let focus=0;focus<3;focus++)for(const [col,j] of slots.entries()){
   const length=labels.get(tier*7+j);
   const x=33+36*col+(col>=focus?16:0),end=x+8+7*(length-1);
   assert.ok(end<=157&&(end<=33+36*focus||x>=49+36*focus),'Label outside hand lane');
  }
 }
});

test('HP preserves the existing V6 5x7 ink and separates every full-width digit',()=>{
 // Independently decoded from the earlier V6 ASCII font, stripping only
 // its empty left bearing. This catches cropping/resampling/font swaps.
 assert.equal(hash(hpGlyphs),'3b9e9e6796750a68f3eeed616cdc2583a2c48fb2d64555464e746adadab55abf');
 assert.deepEqual([255,...Array.from({length:10},(_,i)=>128+i),199].map(hpGlyphIndex),Array.from({length:12},(_,i)=>i));
 assert.throws(()=>hpGlyphIndex(138),/Unsupported HP/);
 assert.equal(hpTextX+9*hpAdvance,109); // right edge leaves the frame's 3px
 assert.ok(5+6*8<hpTextX); // six full name cells stay separate
 for(let i=0;i<12;i++){const b=hpGlyphs.subarray(i*16,i*16+16);assert.equal(b[14]|b[15],0);for(let y=0;y<7;y++){assert.equal(b[y*2],b[y*2+1]);assert.equal(b[y*2]&7,0);}}
});
test('original window calls restore Korean HP and retain all four digit positions',async()=>{
 const {data,local}=await input(),a=await liveUiAssets(data,local.text);
 assert.equal(a.seed.length,60);assert.equal(a.rect.length,36);
 assert.ok(a.cases.some(c=>c.kind==='open')&&a.cases.some(c=>c.kind==='close')&&a.cases.some(c=>c.kind==='hp'));
 for(const profile of [0,1]){const calls=a.cases.filter(c=>c.profile===profile);const lastClose=calls.filter(c=>c.kind==='close').at(-1);assert.equal(lastClose.live,0);assert.equal(lastClose.pixels,a.initial.toString('hex'));}
 for(const c of a.cases){assert.ok(c.request.slice(3).every(id=>id<a.glyphCount));if(c.draw){assert.equal(Buffer.from(c.pixels,'hex').length,6400);assert.ok(c.patternBytes>=320&&c.patternBytes<=960);}else assert.equal(c.patternBytes,0);}
 // Dictionary carries only glyphs; immutable boxes have no embedded text.
 assert.equal(a.glyphs.length,a.glyphCount*16);assert.equal(a.boxes.length,2212);
 for(let y=0;y<8;y++){assert.equal(a.glyphs[y*2]&a.glyphs[y*2+1],0);assert.equal(hpGlyphs[y*2]&hpGlyphs[y*2+1],0);}
 assert.equal(a.advances[0],3);assert.ok(a.seed.slice(6,15).every(id=>id!==0),'9999/9999 must keep all nine positions');
});
test('unformatted message probes retain original routing, unsupported branches and decimal edges',async()=>{
 const {data,local}=await input(),a=await liveUiAssets(data,local.text),c=a.cases.filter(c=>c.profile===2);
 for(const op of [6,8])assert.equal(c.filter(c=>c.semantic[0]===op).length,256);
 assert.equal(c.filter(c=>c.semantic[0]===9).length,144);
 assert.deepEqual(c.filter(c=>c.rewind).map(c=>c.rewind),[4,5,5]);
 assert.ok(c.some(c=>c.semantic[0]===6&&c.semantic[1]===32&&c.sourceId===0x633));
 assert.ok(c.some(c=>c.semantic[0]===8&&c.semantic[1]===0&&c.sourceId===0x10c&&c.error===3));
 assert.ok(c.some(c=>c.semantic[0]===7&&c.semantic[1]===136&&c.sourceId===0x636));
 assert.ok(c.some(c=>c.error===2));assert.ok(c.filter(c=>c.error).every(c=>!c.draw));
 assert.equal(a.message_types.length,72);assert.equal(a.message_index.length,a.messageCount*5);
 for(const row of c.filter(c=>c.kind==='hp'))assert.equal(row.request.length,18);
});

test('battle panel DMA only publishes aligned owned runs inside the 100 UI tiles',{skip:!process.env.FF3_HOST_CC},async()=>{
 const source=await fs.readFile('src/text-vblank.c','utf8');
 const panel=source.match(/^void ff3_text_panel\([\s\S]*?^\}/m)[0];
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff3-panel-'));
 try{
  await fs.writeFile(path.join(dir,'panel.c'),`
#include <assert.h>
#include <stdint.h>
#define NONBANKED
#define FF3_VIDEO_BATTLE 1
#define FF3_WRAM_IS_HOME(x) (((x)&6)==0)
static struct {uint16_t map;} battle_workspace={0xd200};
static uint8_t pending,scene_video_owner,SVBK_REG,text_transfer_fault,transfer_bank;
static uint16_t transfer_source,transfer_address,transfer_count;
static unsigned publications;
void finish(void){
 assert(pending==1&&!transfer_bank);
 assert(!((transfer_address|transfer_source|transfer_count)&15));
 assert(transfer_address>=0x8700&&transfer_address+transfer_count<=0x8d40);
 assert(transfer_source>=0xd200&&transfer_source+transfer_count<=0xd340);
 ++publications;pending=0;
}
${panel}
int main(void){
 for(int row=0;row<=5;row++)for(int first=0;first<=20;first++)for(int end=0;end<=21;end++)
 for(int bank=0;bank<8;bank++)for(int owner=0;owner<2;owner++)for(int busy=0;busy<2;busy++){
  int allowed=row<5&&first<end&&end<=20&&bank<=1&&owner&&!busy;
  pending=busy;scene_video_owner=owner;SVBK_REG=bank;transfer_bank=7;
  text_transfer_fault=0;publications=0;
  ff3_text_panel(row,first,end);
  assert(publications==allowed&&text_transfer_fault==!allowed&&pending==busy);
  if(allowed){
   assert(transfer_address==0x8700+320*row+16*first);
   assert(transfer_source==0xd200+16*first&&transfer_count==16*(end-first));
  }else assert(transfer_bank==7);
 }
 return 0;
}
`);
  const cc=process.env.FF3_HOST_CC,msvc=/^cl(\.exe)?$/i.test(path.basename(cc)),exe=msvc?'panel.exe':'panel';
  for(const [cmd,args]of [[cc,msvc?['/nologo','/std:c11','panel.c','/Fe:'+exe]:['-std=c11','panel.c','-o',exe]],[path.join(dir,exe),[]]]){
   const r=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});assert.equal(r.status,0,r.stdout+r.stderr);
  }
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
