// Spatial resource compiler: one immutable 448-pixel-wide enemy plane, not
// observed frames or a table indexed by the entry animation's frame number.
import {check,hash} from './source.mjs';
import {compilePixelComposition} from './npc-composition.mjs';
import {scenePixels} from './battle-scene-pixels.mjs';
import {nativePartyTiles,v6PartyOam} from './battle-party-oam-source.mjs';
export const cloudPlane=n=>n===376||n===377||n===400;
export function residentScroll(state){
 const scroll=state[29],page=state[32]&1;
 check(!(scroll&15),'Unsupported enemy scroll granularity');
 return (scroll*7/8+page*224)%448;
}
// Single tall layout 6 starts at NES x=16. The ordinary V6 retreat
// wraps eight columns. Leave ten pixels of air and six residual OBJs.
export const divides=id=>id>=314&&id<=321;
// Layout 3. Each NES attribute square stays inside its own CGB cells.
// Keep the two outer bands at original resolution, sample the middle
// band at 2:1. All six slots have identical tile phase, including A738.
export function divisionAxis(n){
 const v=n%40;
 return Math.floor(n/40)*48+(v<16?v:v<24?v*2-15:v+8);
}
export function storyPlacement(formation,counts=[],back){
 // Layout 3, two rows of projected 42px bodies. Repeat the first
 // column's attribute phase 48px later, including the A738 hit plane.
 // Doga's layout 3 floor encounters have two 42px columns. Leave
 // the poses intact and align the three attribute bands like 308.
 if(formation>=322&&formation<=325)return {dx:back?-10:10,dy:0,bottom:4,gap:0,columns:[44,42,6]};
 if(formation>=296&&formation<=311){
  const offsets={296:[12,4],297:[12,4],298:[12,4],299:[14,0,4],301:[12,0,4],302:[12,4],
   303:[10,-1,4],304:[12,2,0],305:[12,2,0],306:[14,0,4],307:[12,2,0],
   308:[10,0,4],309:[12,4],310:[10,0,4],311:[12,4]}[formation];
  if(offsets){
   const [x,dy,bottom=dy]=offsets;
   return {dx:back?-x:x,dy,bottom,gap:0,columns:[296,301,302].includes(formation)?undefined:[34+x,42,6]};
  }
 }
 // The first projected 48-pixel column can start at -8. Keep the
 // projection intact, with the same horizontal phase on both copies.
 // Keep the 28/42 pixel footprint. Move the second column by
 // 4/6 pixels, so its source attribute seams share the first phase.
 if(formation===279||formation===280||formation===281||formation===282||formation===283){
  const x=formation===283?18:12;
  return {dx:back?-x:x,dy:formation===283?4:2,gap:0,columns:[34+x,formation===279||formation===282?28:42,formation===279||formation===282?4:6,...(formation===283?[283]:[])]};
 }
 if(formation===59)return {dx:back?-10:10,dy:4,bottom:2,gap:6};
 if(divides(formation))return {dx:back?-7:7,dy:7,bottom:5,gap:0};
 // Both 121 duels use the leftmost 48px slot in layout 3. A
 // ten-pixel inset keeps its leading eight samples on the visible page.
 if(formation===363||formation===384)return {dx:back?-10:10,dy:0,gap:0};
 // Keep the two far-edge slots inside the visible page in both directions.
 if(formation===336)return {dx:back?-16:16,dy:4,gap:0};
 if(formation>=366&&formation<=368)return {dx:back?-2:2,dy:4,gap:0};
 if(formation===372||formation===375)return {dx:back?-2:2,dy:4,gap:0};
 // F5A1 traps draw Xande's static layout. Keep the exact same
 // projection and CHR addresses as his completed B909 plane.
 if(formation===373)return {dx:back?-10:10,dy:4,gap:0};
 // The stacked A738 masks would otherwise split five cells on row 40.
 if(formation===350)return {dx:back?-12:12,dy:4,gap:0};
 if(formation===374)return {dx:back?-12:12,dy:2,gap:0};
 if(formation===355||formation===356)return {dx:back?-12:12,dy:0,gap:0};
 if(formation===354)return {dx:back?-2:2,dy:4,gap:0};
 if(formation===371||(formation>=495&&formation<=498))return {dx:back?-6:6,dy:4,gap:0};
 if(cloudPlane(formation))return {dx:back?-4:4,dy:4,gap:0};
 if(formation===313)return {dx:back?-10:10,dy:2,gap:0};
 if(formation===312)return {dx:back?-12:12,dy:4,gap:0};
 const pair=formation===335&&counts[0]===2;
 const tower={339:[12,4],341:[10,4],342:[12,4],343:[10,4],344:[10,4],348:[8,2],349:[18,0],351:[10,4],385:[12,4],386:[12,4],387:[12,4],494:[12,4]}[formation];
 if(tower)return {dx:back?-tower[0]:tower[0],dy:tower[1],gap:0};
 // F5A1 trap battles. Layout 3 and layout 7 otherwise wrap their
 // leading pixels off the plane. Preserve tile phase in both directions
 // and put the wider layout 7's flash seam two pixels farther in.
 if(formation>=503&&formation<=510){
  const inset=formation===508?2:0;
  return {dx:(back?-1:1)*(16+inset),dy:inset,bottom:inset,gap:0};
 }
 // Ur. Align the two attribute rows and the 42/28-pixel columns
 // independently so even the A738 flash fits the residual OBJ page.
 // Raise the upper bodies of 48 one pixel as a unit. Three mixed cells
 // share a scanline with B0E6 instead of four, including in back attacks.
 const outdoor={381:[4,4],272:[4,4],274:[12,4,4,2],294:[4,4],295:[12,0,0,6],361:[2,4],380:[4,4],360:[2,4],290:[4,4],291:[12,-1,4,6],286:[12,-1,4,6],287:[4,4],288:[4,4],289:[12,4,4,2],401:[4,2,2,4],359:[8,4],262:[4,4],43:[4,4],30:[4,4],31:[4,4],32:[4,4,4,6],33:[4,4],34:[4,4],81:[2,4],63:[4,4,2],64:[10,4,4,6],65:[4,4,2],66:[4,4],25:[4,2,0],26:[4,4],27:[4,4],28:[14,2,0,6],29:[4,4],80:[2,4],22:[4,4],23:[4,4],24:[4,4,2],57:[4,4],58:[4,0],16:[4,4],17:[4,4],18:[4,4],19:[4,4],20:[4,4],21:[4,4],79:[2,6],13:[2,4],14:[2,4],15:[12,2,2,4],85:[8,4],3:[4,0,0,6],4:[4,0,0,6],5:[14,2,0,6],6:[10,4,4,4],7:[4,0,0,6],8:[12,2],10:[12,0,0,4],45:[4,4,2],46:[12,0,0,4],47:[9,2,0,6],48:[12,-1,0,4],77:[2,6],78:[2,6],82:[2,4],37:[10,4],53:[4,4],54:[14,4],55:[13,4,2],56:[12,4,4,4],
  256:[12,0,4,6],257:[14,4],258:[12,4,4,6],267:[4,4],268:[12,4],269:[14,4],270:[10,0,4,6],329:[10,4,2,6],330:counts[0]===2?[12,2]:[8,4],364:[18,4],
  60:[4,4,2],61:[4,0,0,6],62:[14,4,2],263:[6,2,2,4],264:[12,4],265:[4,4],266:[6,4,4,4],275:[6,2,2,4],276:[10,0,0,6],277:[14,4],327:[12,4,4,6],340:[11,2,2,6]}[formation];
 if(outdoor)return {dx:back?-outdoor[0]:outdoor[0],dy:outdoor[1],bottom:outdoor[2]??outdoor[1],gap:0,
  columns:outdoor[3]?[34+outdoor[0],[286,32,47,64,256,258,270,276,327,329,340].includes(formation)?42:28,outdoor[3],...(formation===401?[401]:[])]:undefined};
 // Two stacked 48px bodies have a second palette boundary at y=70.
 // Align that edge to 72, keeping both rows and the Odin flash intact.
 if(formation===38)return {dx:back?-18:18,dy:4,bottom:2,gap:0};
 if(formation===39)return {dx:back?-14:14,dy:4,bottom:2,gap:4};
 if(formation===326||formation===327||formation===328){
  const x=formation===326?13:12;
  return {dx:back?-x:x,dy:formation===328?4:0,gap:0};
 }
 if(formation===36)return {dx:back?-8:8,dy:4,gap:0};
 const mixed=formation===41||formation===42;
 const dx=pair||formation===332||formation===333?10:mixed?14:formation>=331&&formation<=334?8:0;
 return {dx:back?-dx:dx,dy:pair||mixed||[331,332,333].includes(formation)?4:0,gap:pair||formation===332||formation===333?6:mixed?4:0};
}
export function columnShift(formation,counts,back,slot){
 if(divides(formation))return (back?2:-2)*(slot>>1);
 if(formation===348&&slot===1)return back?-4:4;
 const {gap,columns}=storyPlacement(formation,counts,back);
 if(columns)return (back?-1:1)*columns[2]*(slot>>1);
 const split=[59,332,333].includes(formation)?2:formation===335?1:4;
 return slot>=split?(back?-gap:gap):0;
}
export function journeyOffsets(profiles){
 const rows=profiles.map(p=>{
  const [id,...a]=p.key,{gap,dy,bottom=dy,columns}=storyPlacement(id,a,false);
  if(divides(id))return '{7,7,254,0,5}'; // 9F11 adds -2 per column in uint8_t.
  if(id===348)return '{8,2,4,1,2}';
  return '{'+[Math.abs(p.enemyXOffset),dy&255,columns?columns[2]:gap,columns?0:id===335?1:[59,332,333].includes(id)?2:4,bottom]+'}';
 });
 return 'static const uint8_t journey_offsets[][5]={'+rows+'};\n';
}
export function enemyOffset(layout,counts,back,formation){
 const {dx}=storyPlacement(formation,counts,back);if(dx)return dx;
 return layout===6&&counts.join()==='1,0,0,0'?(back?-18:18):0;
}
// B959 fills layout 3 with 48x48 actors. Keep the existing 42x42
// projection of type 0. For the new reserve art, align its inner 16px
// attribute rows with GBC cell edges (16,32,56,72 after placement).
// This leaves 14/16/12 and 12/16/14 rows, with no post-composition loss.
// x is the unshifted projection coordinate, including the scroll copy.
export function sourceColumn(p,x){
 const u=((p.back?167-x:x+8)+448)%448;
 let sx=Math.floor((u+.5)*8/7);
 // In the Cloud's 128px wide source the last occupied column ends
 // before the scroll copy. Keep the palette seams at 48, 80 and 128
 // on cell boundaries in both directions and the blank margin monotone.
 if(cloudPlane(p.formation)&&u%224<119){
  const i=u%224;
  sx=256*Math.floor(u/224)+(i<44?Math.floor((i+.5)*12/11):i<68?48+Math.floor((i-44+.5)*4/3):i<108?80+Math.floor((i-68+.5)*6/5):Math.min(136,128+i-108));
 }
 // Garuda, General and Scylla use two attributes that differ at shade 2. Keep the boundary
 // on a cell edge in both directions, including every rising row.
 if((p.formation===354||p.formation===361||p.formation===372||p.formation===375||p.formation===367||p.formation===368)&&u%224>=42&&u%224<98){
  const i=u%224;
  sx=256*Math.floor(u/224)+(i<54?48+Math.floor((i-42+.5)*4/3):i<86?i+10:96+Math.floor((i-86+.5)*4/3));
 }
 if(p.formation===359&&u%224>=42&&u%224<84){
  // Keep the 42-pixel footprint. Align both 16px palette boundaries
  // throughout B909 and BEA4, using the same sampling as the settled map.
  const i=u%224-42;
  sx=48+256*Math.floor(u/224)+(i<14?Math.floor((i+.5)*8/7):i<30?i+2:32+Math.floor((i-30+.5)*4/3));
 }
 // Odin has vertical attribute boundaries 32 and 64 pixels from
 // the plane origin. The same 84 samples put both on 8px edges.
 if(p.formation===381&&u%224>=28&&u%224<84){
  const i=u%224;
  sx=256*Math.floor(u/224)+(i<60?i+4:64+Math.floor((i-60+.5)*4/3));
 }
 if((p.formation===306||p.formation===299)&&u%224<84){
  // 10/16/16: both attribute seams on cell edges at x=16 and 32.
  const i=u%224%42;
  sx=48*Math.floor(u%224/42)+256*Math.floor(u/224)+(i<10?Math.floor((i+.5)*16/10):i+6);
 }
 if((p.formation===283||p.columns?.[3]===283||p.formation===303||p.formation===308||p.formation===310||(p.formation>=322&&p.formation<=325))&&u%224<84){
  // 14/16/12 samples across three source attributes, like row 340.
  const i=u%224%42;
  sx=48*Math.floor(u%224/42)+256*Math.floor(u/224)+(i<14?sx%48:i<30?i+2:32+Math.floor((i-30+.5)*4/3));
 }
 return p.back?239-sx:16+sx;
}
export function sourceRow(p,x,y){
 const base=48+Math.floor((y+.5)*8/7);
 // The first 16 source rows fit before y=16. Preserve the next band.
 if(p.formation===371||cloudPlane(p.formation)||(p.formation>=495&&p.formation<=498))return 48+(y<12?Math.floor((y+.5)*4/3):y<28?y+4:32+Math.floor((y-28+.5)*8/7));
 // Preserve the two 16-row attribute bands at their original scale.
  // General uses 28/16/16/24, Scylla uses 44/16/16/8.
 if(p.formation===367||p.formation===372||p.formation===375)return 48+(y<28?Math.floor((y+.5)*8/7):y<60?y+4:64+Math.floor((y-60+.5)*4/3));
 if(p.formation===354||p.formation===368)return 48+(y<44?Math.floor((y+.5)*12/11):y<76?y+4:80+(y-76)*2+1);
 // 48/16/32 rows -> 44/16/24. The two horizontal attribute edges
 // lie on the y=48 and y=64 GBC cell boundaries after the 4px inset.
 if(p.formation===381)return 48+(y<44?Math.floor((y+.5)*12/11):y<60?y+4:64+Math.floor((y-60+.5)*4/3));
 if(p.formation===361&&y>=28&&y<70)return 48+(y<60?y+4:64+Math.floor((y-60+.5)*16/10));
 if(p.formation===359&&y>=28&&y<56)return 48+(y<44?y+4:48+Math.floor((y-44+.5)*4/3));
 // Sewer layout 3 keeps the 42-row projection on each actor.
 // Give the two central cells independent palette boundaries. Only
 // the empty leading scanline can cross y=0 (checked below).
 if(p.formation===286||p.formation===303){
  if(y<42)return 48+(y<17?Math.floor((y+.5)*16/17):y<33?y-1:32+Math.floor((y-33+.5)*16/9));
  return 96+(y<52?Math.floor((y-42+.5)*16/10):y-36);
 }
 // Preserve 42 samples on both rows. Fit the outer 16px attribute
 // bands to the destination cells before composing the normal/flash maps.
 if(p.formation===299||p.formation===306||p.formation===308||p.formation===310||(p.formation>=322&&p.formation<=325)){
  if(y<42)return 48+(y<32?y:32+Math.floor((y-32+.5)*16/10));
  return 96+(y<52?Math.floor((y-42+.5)*16/10):y-36);
 }
 if((p.formation===401||p.formation===279||p.formation===280||p.formation===281||p.formation===282)&&y>=14&&y<70)
  return 48+(y<30?y+2:y<54?32+Math.floor((y-30)*4/3):y+10);
 if(p.formation!==340||y<14||y>=70)return base;
 const col=(p.back?167-x+448:x+8)%224;
 if(col<42&&y<42*p.counts[0]&&p.replaced!==(y<42?0:1))return base;
 return 48+(y<30?y+2:y<54?32+Math.floor((y-30)*4/3):y+10);
}
export function rowOffset(p,x,y){
 if(p.formation===340&&p.counts[0]===2&&p.replaced!==1&&y>=42&&((p.back?159-x+448:x)%224)<45)return 3;
 return p.enemyYOffsets?.[y<42?0:1]??0;
}
export function residentEnemy(p,seed){
 const b=p.initialPpu,pal=p.bgPalette,patterns=[Buffer.alloc(16)],ids=new Map([[Buffer.alloc(16).toString('hex'),0]]),maps=Buffer.alloc(56*11*2),objects=[];
 // Additional maps may reference a previously compiled dictionary.
 if(seed){
  check(!(seed.length&15)&&seed.subarray(0,16).equals(patterns[0]),'Resident seed tile zero');
  for(let off=16;off<seed.length;off+=16)id(seed.subarray(off,off+16));
  check(patterns.length*16===seed.length,'Unique resident prefix');
 }
 const palettes=Array.from({length:4},(_,i)=>Array.from({length:4},(_,j)=>pal.readUInt16LE(i*8+j*2)));
 function pixel(x,y){x=(x%512+512)%512;const base=0x2000+(x>>8)*1024; x&=255;
  const tx=x>>3,ty=y>>3,t=b[base+ty*32+tx],a=b[base+960+(ty>>2)*8+(tx>>2)],pl=(a>>(((ty&2)<<1)+(tx&2)))&3,bit=7-(x&7),at=t*16+(y&7),v=(b[at]>>bit&1)|((b[at+8]>>bit&1)<<1);
  return pal.readUInt16LE((v?pl*4+v:0)*2);
 }
 // The standalone V6 probe has no encounter counts or projected anchors.
 // Shifting its columns alone would detach the plane from its original OAM.
 const {gap,columns}=p.counts||p.enemyXOffset!==undefined?storyPlacement(p.formation,p.counts,p.back):{gap:0};const edge=gap===6?44:76;
 // The two normal attribute regions share colours. Reuse exact
 // RGB555 entries at projected cell seams, including during A738.
 // 37 and 329 fit their color seams in the residual OBJ budget.
 // A fifth BG palette would collide with frozen party colors on casting.
 // Six actors on the castle plane share a boundary color. Reuse
 // that exact color instead of another OBJ and two flash patterns.
 const seams={323:[[0,2,3,7]],306:[[0,2,3,7]],289:[[0,1,2,6],[0,1,3,6],[0,2,3,6]],283:[[0,1,2,5],[0,1,3,5],[0,2,3,5]],42:p.formation===42&&p.counts.join()==='2,0,2,2'?[[0,1,2,5]]:undefined,64:[[0,1,2,5],[0,1,3,5],[0,2,3,5]],66:[[0,1,3,7],[0,2,3,6],[0,2,3,7]],6:[[0,1,2,6],[0,2,3,6]],7:[[0,1,3,7],[0,1,2,5],[0,2,3,7]],8:[[0,1,3,7],[0,1,2,5],[0,2,3,7]],10:[[0,1,3,7],[0,1,2,5],[0,2,3,7]],46:[[0,1,2,7],[0,1,3,7]],47:[[0,1,2,7],[0,1,3,7]],48:[[0,1,2,7],[0,1,3,7]],313:[[0,1,2,5]],340:[[0,1,2,6],[0,1,3,6],[0,1,3,7]],256:[[0,2,5,6],[0,2,3,6]],270:[[0,1,2,7]]}[p.formation];
 if(seams)palettes.push(palettes[0],...seams.map(row=>row.map(i=>pal.readUInt16LE(2*i))),...(seams.length===1?[palettes[0]]:[]));
 if(gap===6&&p.formation===335){
  // The two source palettes share the grey ramp. Two mixed BG rows
  // keep the boundary colours intact without stealing party OBJ slots.
  palettes.push(palettes[0],...[ [0,1,3,5],[0,2,3,5] ].map(row=>row.map(i=>pal.readUInt16LE(2*i))));
 }
 const words=Uint16Array.from({length:448*88},(_,i)=>{const x=(i%448+448-(p.enemyXOffset??0))%448,y=i/448|0;
  if(divides(p.formation)){
   const col=p.back?159-i%448:i%448;
   return col>=0&&col<120&&y>=8?pixel(p.back?239-divisionAxis(col):16+divisionAxis(col),48+divisionAxis(y-8)):0;
  }
  return y<84?pixel(sourceColumn(p,x),sourceRow(p,x,y)):0;
 });
 if(columns){
  const copy=words.slice();words.fill(0);
  for(let y=0;y<84;y++)for(let x=0;x<448;x++){
   const v=copy[y*448+x];if(!v)continue;
   const xx=(p.back?159-x+448:x)%224;
   const i=p.formation===401&&xx>=columns[0]+2*columns[1]?3:xx>=columns[0]+columns[1]?2:xx>=columns[0]?1:0;
   const d=i*(p.back?-columns[2]:columns[2]),k=y*448+x+d;
   check(x+d>=0&&x+d<448&&!words[k],'Shifted column');words[k]=v;
  }
 }else if(gap)for(let y=0;y<84;y++)for(let x=128;x>=edge;x--){
  const k=y*448+(p.back?159-x:x),d=p.back?-gap:gap;
  check(!words[k+d],'Two-lane enemy collision');words[k+d]=words[k];words[k]=0;
 }
 // 348: separate the lower body's mixed colour edge from the upper
 // one by four pixels. Otherwise the A738 flash needs four objects on
 // a line where Odin already occupies seven. No rows or colours removed.
 if(p.formation===348){
  const d=columnShift(348,p.counts,p.back,1),copy=words.slice(42*448);
  words.fill(0,42*448);
  for(let i=0;i<copy.length;i++)if(copy[i])words[42*448+i+d]=copy[i];
 }
 if(p.enemyYOffsets&&!divides(p.formation)){const before=words.slice();words.fill(0);for(let y=0;y<84;y++)for(let x=0;x<448;x++){const v=before[y*448+x];if(!v)continue;const yy=y+rowOffset(p,x,y);check(yy>=0&&yy<88&&!words[yy*448+x],'Whole enemy dots preserved by row placement');words[yy*448+x]=v;}}
 function id(tile){const key=tile.toString('hex');if(!ids.has(key)){check(patterns.length<256,'Resident bank-1 tile capacity');ids.set(key,patterns.length);patterns.push(tile);}return ids.get(key);}
 for(let y=0;y<11;y++)for(let x=0;x<56;x++){
  const tile=Uint16Array.from({length:64},(_,i)=>words[(y*8+(i>>3))*448+x*8+(i&7)]),c=compilePixelComposition(tile,pal,{width:8,height:8,palettes});
  const at=y*56+x;maps[at]=id(c.background);maps[616+at]=8+c.attributes[0];
  if(p.formation===340&&p.reserve&&x>=20)continue;
  for(const o of c.sprites)objects.push({x:x*8,y:16+y*8,tile:id(c.objGraphics.subarray(o.tile*16,o.tile*16+16)),attr:12+o.palette});
 }
 const residual=Buffer.concat(objects.map(o=>Buffer.from([o.x&255,o.x>>8,o.y,o.tile,o.attr])));
 // Dynamic terrain occupies 0600..06ff. Enemy patterns and maps must stay
 // resident across this prefix; a new owner must explicitly invalidate it.
 for(const f of p.frames){check(f.ppu.subarray(0x700,0x1000).equals(b.subarray(0x700,0x1000))&&f.ppu.subarray(0x2000,0x2800).equals(b.subarray(0x2000,0x2800)),'Enemy resource changed during resident lifetime');}
 return {patterns:Buffer.concat(patterns),maps,residual,objects,words,palette:palettes.length>4?Buffer.concat([pal,...palettes.slice(4).map(row=>Buffer.from(row.flatMap(v=>[v&255,v>>8]))) ]):pal,stats:{tiles:patterns.length,residualTiles:objects.length,assetBytes:patterns.length*16+maps.length+residual.length+pal.length,sourceSha256:hash(b.subarray(0x700,0x1000))}};
}
export function residentMap(a,scroll){const out=Buffer.alloc(704),coarse=scroll>>3;
 for(let y=0;y<11;y++)for(let i=0;i<21;i++){const from=y*56+(coarse+i)%56,to=y*32+((coarse+i)&31);out[to]=a.maps[from];out[352+to]=a.maps[616+from];}return out;
}
export function residentOam(p,f,a){const out=Buffer.alloc(160),party=v6PartyOam(f.original,p.back);party.copy(out);let n=24;const scroll=residentScroll(f.state);
 if(f===p.frames[0])return out; // Source palette is still black at the first wait.
 for(const o of a.objects){let x=(o.x-scroll+448)%448;if(x>440)x-=448;if(x<=-8||x>=160)continue;check(n<40,'Resident native OBJ total');out.set([o.y+16,x+8,o.tile,o.attr],n++*4);}
 for(let y=0;y<144;y++)check(Array.from({length:40},(_,i)=>y>=out[i*4]-16&&y<out[i*4]-8).filter(Boolean).length<=10,'Resident native scanline budget');return out;
}
export const residentColor=v=>{const r=v&31,g=(v>>5)&31,b=v>>10;return [Math.min(240,(r*26+g*4+b*2)>>2),Math.min(240,(g*24+b*8)>>2),Math.min(240,(r*6+g*4+b*22)>>2)];};
export function residentRgb(p,f,a,terrainPixel,options={}){const map=residentMap(a,residentScroll(f.state)),oam=options.oam??residentOam(p,f,a),tiles=options.tiles??nativePartyTiles(p.chr),out=Buffer.alloc(160*144*3),scroll=residentScroll(f.state)&255;
 for(let y=0;y<144;y++)for(let x=0;x<160;x++){
  let color=0;if(f!==p.frames[0]&&y>=16&&y<104){const px=(x+scroll)&255,at=((y-16)>>3)*32+(px>>3),t=map[at]*16+(y&7)*2,bit=7-(px&7),v=(a.patterns[t]>>bit&1)|((a.patterns[t+1]>>bit&1)<<1);color=a.palette.readUInt16LE(((map[352+at]&7)*4+v)*2);}
  if(terrainPixel&&y<11)color=terrainPixel(x,y);
  const patch=options.stone?.cells.find(c=>c.key===(y>>3)*32+(x>>3));if(patch){const t=(patch.tile-options.stone.base)*16+(y&7)*2,b=options.stone.patterns,bit=7-(x&7),v=(b[t]>>bit&1)|((b[t+1]>>bit&1)<<1);color=a.palette.readUInt16LE(((patch.attr&3)*4+v)*2);}
  for(let i=0;i<40;i++){const at=i*4,sx=oam[at+1]-8,sy=oam[at]-16,attr=oam[at+3];if(x<sx||x>=sx+8||y<sy||y>=sy+8)continue;const xx=attr&32?7-(x-sx):x-sx,yy=attr&64?7-(y-sy):y-sy,id=oam[at+2],stoneTile=(attr&8)&&options.stone&&id>=options.stone.base&&id<options.stone.base+options.stone.patterns.length/16,t=(stoneTile?id-options.stone.base:id)*16+yy*2,bits=attr&8?(stoneTile?options.stone.patterns:a.patterns):tiles,v=(bits[t]>>(7-xx)&1)|((bits[t+1]>>(7-xx)&1)<<1);if(v){const palette=attr&8?a.palette:(options.palette??p.pal);color=palette.readUInt16LE((((attr&7)%4)*4+v)*2);break;}}
  out.set(residentColor(color),(y*160+x)*3);
 }return out;
}
export function originalResidentRgb(p,f,terrainHeight=0){const c={m:new Uint8Array(65536)};c.m.fill(0xf0,0x200,0x300);c.m.set(f.original,0x2a0);c.m[15]=f.state[29];c.m[7]=f.state[32];
 const words=scenePixels(c,{bytes:f.ppu},{back:p.back,layout:{shift:8},partyY:[10,34,58,82],terrainHeight}).pixels,out=Buffer.alloc(160*144*3);
 for(let y=0;y<144;y++)for(let x=0;x<160;x++)out.set(residentColor(words[y*168+x]),(y*160+x)*3);return out;
}
