import test from 'node:test';
import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {convertTiles} from '../tools/map-assets.mjs';
import {cannonReference,cannonResources} from '../tools/battle-opening-source.mjs';
import {encounterEntryOriginal} from '../tools/encounter-entry-source.mjs';
import {npcOriginal} from '../tools/dialogue-source.mjs';
import {cabinRoute,earthRoom,worldDoors} from '../tools/story-field-source.mjs';
import {travelTables,vehicleHeader,vehiclePose,worldSlot} from '../tools/world-source.mjs';
import {segment,sourceInitialState,sourceSeal,stateCpu} from '../tools/state-source.mjs';
import {journeyCatalog} from '../tools/encounter-catalog.mjs';
import {statusVideoOracle} from '../tools/battle-status-video.mjs';
import {terrainAssets,terrainApply,terrainColor} from '../tools/battle-terrain.mjs';
import {entryAssets} from '../tools/battle-entry-source.mjs';
import {residentEnemy,storyPlacement} from '../tools/battle-resident-bg.mjs';
import {initializedBattle} from '../tools/battle-transition-source.mjs';
import {physicalRng} from '../tools/battle-physical-source.mjs';
import {reinforcementAssets} from '../tools/reinforcement-source.mjs';
import {magicAssets} from '../tools/battle-magic-assets.mjs';
import {magicSource} from '../tools/battle-magic-source.mjs';
import {blizzardAssets} from '../tools/live-command-assets.mjs';
import {deathMachine,deathOwnership} from '../tools/battle-death-resources.mjs';
const {data}=await input();

test('C0CD camera and C6A1 terrain retain actual gates and wrapped rows in both worlds',()=>{
 for(const [world,x,y,slot,gateY,id]of [[0,37,23,1,23,107],[3,196,49,3,48,181]]){
  const battery=Buffer.alloc(8192),s=sourceInitialState(data);
  s[46]=world?63:1;
  const sealed=sourceSeal(data,s,[world,0,x-7,y-7]);sealed.copy(battery,slot*1024);
  const {region:r,state}=worldSlot(data,battery,slot);
  assert.deepEqual(state,sealed);assert.deepEqual([r.x,r.y],[x,y]);
  const c=stateCpu(data);c.banks=[58,59,62,63];c.m.set(state,0x6000);c.m[0x78]=world;c.call(0x8f43);
  for(const row of [255,0,63,64,127,128,191,192,gateY]){
   c.m[0x2c]=row;c.m[0x30]=1;c.call(0xcc47);
   assert.deepEqual(r.cells.subarray(row*256,row*256+256),Buffer.from(c.m.subarray(0x7100,0x7200)));
  }
  const tile=r.cells[gateY*256+x];
  assert.equal(r.collision[tile*2]&129,128);assert.equal(r.gates[r.collision[tile*2+1]],id);
  if(world){
   const exit=data[0x401b+16*(id+256)]&63;
   assert.deepEqual([r.exits[exit],r.exits[exit+64]],[x,y]);
  }
 }
});
test('Do not silently dismount, load a flooded map or accept corrupted SRAM',()=>{
 const b=Buffer.alloc(8192),s=sourceInitialState(data);
 for(const [world,vehicle,flag]of [[3,8,0],[3,0,128],[2,0,0]]){
  s[17]=flag;sourceSeal(data,s,[world,vehicle,0,0]).copy(b,1024);
  assert.throws(()=>worldSlot(data,b,1),/Vehicle/);
 }
 b[1300]^=1;assert.throws(()=>worldSlot(data,b,1),/AE97/);
 assert.throws(()=>worldSlot(data,b,0),/slot/);
});
test('Entrance groups, separate lower row and every masked terrain pixel',()=>{
 const maps=journeyCatalog(data,true);
 assert.deepEqual(maps.formations,[35,36,38,39,37,326,327,328,329,330]);
 for(const id of [38,39])assert.equal(storyPlacement(id,[2,0,0,0],true).bottom,2);
 const masks=entryAssets(data).tables.find(t=>t.name==='masks').bytes;
 for(const [formation,counts,terrain]of [[35,[1,1,0,0],9],[326,[2,0,0,0],84],...[0,1,2,3,4,5,7].map(t=>[60,[2,0,0,0],t])]){
  const p=statusVideoOracle(data,{formation,counts,terrain,partyStatus:[0,0,0,0],back:false});
  const a=terrainAssets(p,true),bytes=Buffer.alloc(256);
  assert.equal(a.map.every((t,i)=>t>=8*(i/20|0)&&t<8+8*(i/20|0)),true);
  for(let m=0;m<masks.length;m+=8){
   const src=a.source.map((v,i)=>v&masks[m+(i&7)]);
   for(let r=0;r<4;r++)terrainApply(a,bytes,r,src.subarray(r*64,r*64+64));
   for(let y=0;y<11;y++)for(let x=0;x<160;x++){
    const sx=Math.floor(x*256/160),at=p.initialPpu[0x2020+32*(y>>3)+(sx>>3)]*16-1536+(y&7),bit=7-(sx&7);
    const color=((src[at]>>bit)&1)|(((src[at+8]>>bit)&1)<<1);
    const pal=a.attributes[(y>>3)*20+(x>>3)]&3;
    assert.equal(terrainColor(a,bytes,p.bgPalette,x,y),p.bgPalette.readUInt16LE(8*pal+color*2));
   }
  }
 }
});

test('BC68, BCE6 and BD2C select the source slot on the correct page',()=>{
 for(const [world,x,y,group] of [[0,37,24,60],[3,196,49,103],[3,159,57,91]]){
  const catalog=journeyCatalog(data,true,world),row=catalog.groups.find(g=>g.id===group);
  const c=stateCpu(data);c.banks=[46,61,62,63];
  c.m[0x78]=world;c.m[0x27]=x-7;c.m[0x28]=y-7;
  const seen=new Set();
  for(let i=0;i<256;i++){
   c.m[0xf5]=i;c.m[0xf6]=0;c.m[0xf7]=i;c.call(0xbc68);
   assert.equal(c.m[0xf7],(i+(data[0x7fe10+((i+1)&255)]<5))&255);
   c.m[0xf5]=60;c.m[0xf6]=0;c.m[0xf7]=i;c.call(0xbc68);
   const slot=data[0x7bd88+(data[0x7fe10+((i+1)&255)]&63)];
   seen.add(slot);assert.equal(c.m[0x6a]+(world?256:0),row.slots[slot]);
  }
  assert.equal(seen.size,8);
 }
});
test('AF77/B936 uses the first vacant slot, or message 68 with no new record',()=>{
 const {record}=reinforcementAssets(data);
 for(let i=1;i<=6;i++){
  const {m}=initializedBattle(data,{formation:327,counts:[1,0,0,0],back:false,terrain:84,rows:[0,0,0,0]});
  const c=m.c,b=c.m;c.banks=[52,53,62,63];b[0x7cf6]=26;c.call(0x8213);
  b.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
  b.set(physicalRng(data),0x7be3);b.set([17,0,239],21);
  b[0x7ac2]=0;b[0x7acb]=128;b.fill(255,0x78da,0x78ee);b.fill(255,0x7e4f,0x7e6f);
  b.fill(1,0x7db0,0x7daf+i);b.fill(1,0x7da8,0x7da7+i);b.fill(128,0x7ec5,0x7ecc);
  b.set([144,0,72,128,128],0x7675+44);
  const before=Buffer.from(b.subarray(0x76b5,0x7875));
  c.call(0x9de4);
  assert.equal(b[0x7ec2],20);assert.equal(b[0x7e99],i<6?1:255);
  assert.equal(b[0x78da],i<6?255:68);assert.equal(b[22],i<6?3:1);
  if(i<6){record.copy(before,(i-1)*64);before[(i-1)*64+44]=128+i;}
  assert.deepEqual(Buffer.from(b.subarray(0x76b5,0x7875)),before);
 }
});

test('BB61 snow preserves every source dot across both patterns and directions',()=>{
 const tiles=magicAssets(data).records[58],ice=blizzardAssets(data,tiles);
 const poses=magicSource(data,{spell:58,enemySpecial:17,mask:240,profile:0}).frames.filter(f=>f.pc===0xbb94);
 assert.deepEqual([ice.ice_a.length/4,ice.ice_b.length/4,Math.max(...ice.ice_lines)],[29,30,6]);
 for(const back of [false,true])for(const [i,oam] of [[0,ice.ice_a],[4,ice.ice_b]]){
  const src=Buffer.alloc(160*144),dst=Buffer.alloc(src.length);
  function draw(bytes,at,h,x,y,pixels){
   for(let row=0;row<h;row++)for(let k=0;k<8;k++){
    const v=((bytes[at+row*2]>>(7-k))&1)|(((bytes[at+row*2+1]>>(7-k))&1)<<1);
    if(!v)continue;
    const px=back?159-x-k:x+k;
    assert.ok(px>=0&&px<160&&row+y>=0&&row+y<144);
    const address=160*(y+row)+px;
    assert.equal(pixels[address],0);pixels[address]=v;
   }
  }
  for(let j=0;j<160;j+=4){
   const [y,t,,x]=poses[i].raw.subarray(j,j+4);
   draw(tiles,(t-73)*16,8,x-88,y-24,src);
  }
  for(let j=0;j<oam.length;j+=4)draw(ice.ice_tiles,oam[j+2]*16,16,oam[j+1]-8,oam[j]-16,dst);
  assert.deepEqual(dst,src);
 }
});

test('B959 publishes one through six enemies without changing previously visible pixels',()=>{
 for(const back of [false,true]){
  const o={formation:327,counts:[1,0,0,0],terrain:84,back};
  const {owner,base}=deathOwnership(data,{...o,reserve:true});
  for(let count=1;count<=6;count++){
   const {m,p}=deathMachine(data,o),c=m.c,mask=256-(256>>count);
   c.m.fill(1,0x7db0,0x7daf+count);
   c.a=mask;segment(c,0xb959,0xb985);
   c.a=0xa0;c.x=0x20;m.call(0xba4a);
   p.initialPpu=Buffer.from(m.ppu.bytes);
   const actual=residentEnemy(p);
   assert.equal(c.m[0x7dd2],count);
   for(let i=0;i<owner.length;i++){
    const j=(i/160|0)*448+i%160;
    assert.equal(actual.words[j],(owner[i]&mask)?base.words[j]:0);
   }
  }
 }
});

test('918D numbers identical doors in scan order and E2AF indexes the right destination',()=>{
 assert.deepEqual(worldDoors(data),[[107,0,30,108],[108,1,15,109],[181,2,3,182],[181,15,25,219],
  [182,30,3,183],[182,29,30,148],[148,2,3,182],[148,15,25,219],
  [109,3,1,149],[109,22,4,110],[109,10,23,149],[183,0,3,149],[183,31,3,184],
  [149,30,3,183],[149,29,30,148],[110,3,1,149],[110,22,4,110],[110,10,23,149]]);
});

test('C6AD, CD7E, A006 and BC68 apply to each saved vehicle, including the air flag',()=>{
 for(const world of [0,3]){
  const tables=travelTables(data,world),catalog=journeyCatalog(data,true,world);
  for(const [v,[mask,speed,landing,song,sound,rate,group]] of tables.entries()){
   const c=stateCpu(data),m=c.m;
   m[0x42]=m[0x46]=v;m[0x78]=world;
   for(let tile=0;tile<64;tile++){
    m[0x44]=tile;c.call(0xc6ab);
    assert.equal(c.p&1,+( (tile&mask)===mask ));
    if(v>=4){c.a=tile;c.y=v;segment(c,0xc7d5,0xc7d8);assert.equal(c.a,tile&landing);}
   }
   c.call(0xcd7e);assert.equal(m[0x34],Math.min(speed,4));c.call(0xcd7e);assert.equal(m[0x34],speed);
   c.banks[1]=59;c.call(0xa006);assert.deepEqual([m[0x7f43],m[0x7f49]],[song,sound]);
   c.banks=[46,61,62,63];m[0x27]=world?189:30;m[0x28]=world?42:17;
   for(const flag of [0,1]){
    let battles=0;
    m[0x602f]=flag;
    const enabled=!!rate&&(v<4||!!flag);
    for(let i=0;i<256;i++){
     m[0xf5]=i;m[0xf6]=0;m[0xf7]=i;m[0x44]=64;c.call(0xbc68);
     assert.equal(m[0xf5],(i+Number(enabled))&255);
     if(m[0xf7]===i)continue;
     battles++;
     const row=catalog.groups.find(r=>r.id===(v?group:world?103:60));
     const pick=data[0x7bd88+(data[0x7fe10+((i+1)&255)]&63)];
     assert.equal(m[0x6a]+(world?256:0),row.slots[pick]);
    }
    assert.equal(battles,enabled?rate:0);
   }
  }
 }
});

test('AE5C resumes a mounted party and D8D3 keeps full direction and phase parts',()=>{
 assert.match(vehicleHeader(data),/vehicle_index/);
 const b=Buffer.alloc(8192),s=sourceInitialState(data);
 for(let v=1;v<=7;v++){
  sourceSeal(data,s,[3,v,189,42]).copy(b,1024);
  const {state,region:r}=worldSlot(data,b,1);
  assert.equal(state[15],v);assert.equal(r.vehicles.length,2560);
  // Independent PRG cross-check of the original PPU transfer ranges.
  const bank=16+11*8192,alt=state[32]&1?0xf80:state[32]&64?0xe00:0xc80;
  assert.deepEqual(r.vehicles,convertTiles(Buffer.concat([data.subarray(bank+0x800,bank+0xc80),
   data.subarray(bank+alt,bank+alt+384),data.subarray(bank+0x1a80,bank+0x1e80)])));
  for(const dir of [1,2,4,8])for(const phase of [0,1]){
   const parts=vehiclePose(data,v,dir,phase);
   assert.ok(parts.length>=4&&parts.length<=20);
   assert.ok(parts.every(([,,t,a])=>t>=32&&t<192&&(a&15)===12));
  }
 }
});

test('A9CE can select the scratch actor before B936 chooses a free slot',()=>{
 const {m}=initializedBattle(data,{formation:327,counts:[1,0,0,0],back:false,terrain:84,rows:[0,0,0,0]});
 const c=m.c,b=c.m;c.banks=[48,49,62,63];b.set(physicalRng(data),0x7be3);
 b.set([0x75,0x76],0x24);b[0x16]=22;b[0x62]=0;b[0x63]=128;c.call(0xa9ce);
 assert.deepEqual([b[0x22],b[0x16],b[0x7675+47],b[0x7675+48]],[12,23,data[0x7fd3c],128]);
});

test('35 uses B51F full HP message, fourfold damage, death and BB38 flash',()=>{
 for(const hp of [143,142,41]){
 const {m}=initializedBattle(data,{formation:35,back:false,terrain:0,rows:[0,0,0,0]});
 const c=m.c,b=c.m;c.banks=[52,53,62,63];b[0x7cf6]=26;c.call(0x8213);
 b.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 b.set(physicalRng(data),0x7be3);b.set([17,0,239],21);
 b[0x7ac2]=0;b[0x7acb]=128;b.fill(255,0x78da,0x78ee);b.fill(255,0x7e4f,0x7e6f);
 b.set([144,0,67,128,0],0x7675+44);
 b.set([0,0,hp,0,143,0],0x7675+1);b.set([0,0,244,1,244,1],0x7575+1);
 for(let i=0;i<4;i++)b[0x7575+44+i*64]=i;
 c.call(0x9de4);
 const full=hp===143;
 assert.deepEqual([b[0x78d7],b[0x78d8],b[0x78da],b[0x7e99],b[0x7e9b]],full?[255,255,68,0,128]:[195,0,255,128,128]);
 assert.equal(b[0x7676],full?0:128);
 assert.equal(b[0x7e4f]|b[0x7e50]<<8,full?65535:hp*4);
 assert.equal(b[0x7578]|b[0x7579]<<8,full?500:Math.max(0,500-hp*4));
 assert.equal(b[0xe0],hp===142?128:0);
 }
 for(const mask of [0,128]){
  const {frames,sounds}=magicSource(data,{spell:67,enemySpecial:12,mask,profile:0});
  assert.equal(frames.filter(f=>f.pc===0x8785&&f.ink===22).length,mask?8:0);
  assert.equal(sounds.length,mask?1:0);
 }
});

test('8876 adds all four shadow cells to the parked and flying Invincible',()=>{
 const shadow=vehiclePose(data,12,1,0);
 assert.equal(shadow.length,4);
 for(const d of [1,2,4,8])for(let phase=0;phase<2;phase++){
  const c=stateCpu(data),m=c.m;
  m[0x33]=d;m[0xf0]=phase*4+1;c.y=m[0x42]=7;c.call(0xd8d3);
  const all=vehiclePose(data,7,d,phase).concat(shadow);
  assert.equal(all.length*4,m[38]);
  all.forEach(([x,y,t,a],i)=>{
   const [py,tile,flags,px]=m.slice(512+i*4,516+i*4);
   assert.deepEqual([x,y,t,a],[px-112,py-111,tile-64,12|((flags&192)>>1)|((flags&32)<<2)]);
  });
 }
});

test('C292 terrain and 9319 switches gate the Invincible ladder and helm',()=>{
 const {id,stairs}=cabinRoute(data);
 assert.deepEqual([id,...stairs],[180,18,11,61]);
 const c=stateCpu(data),at=0x50010+data.readUInt16LE(0x58890+stairs[2]*2);
 c.banks=[60,61,62,63];c.m.set(data.subarray(at,at+64),0x7b00);
 for(const unlocked of [false,true]){
  c.m[0x6028]=unlocked?16:0;
  for(let a=0;a<256;a++){
   c.m[0x602b]=0x55;c.a=a;c.call(0xc295);c.call(0x9319);
   assert.equal(c.m[0x602b],0x55|((a&129)?128:0));
   assert.equal(c.m[0x6c],unlocked&&!(a&129)?91:0);
  }
  const flags=c.m.subarray(0x6020,0x6030);
  assert.equal(npcOriginal(data,3,141,flags).event,unlocked?163:162);
  assert.equal(npcOriginal(data,0,141,flags).event,163);
 }
});

test('87BE, A487 and 84C9 keep every Invincible target, draw and separate random stream',()=>{
 const art=cannonResources(data),party=Buffer.alloc(1024);
 assert.deepEqual([art.tiles.length,art.angle.length,art.shapes.length],[384,32,208]);
 for(const [id,seed]of [[268,255],[269,1],[270,2]]){
  const entry=encounterEntryOriginal(data,id,seed,party,7),ref=cannonReference(data,entry,party);
  assert.equal(ref.frames,96);assert.equal(ref.objects,960);
  const n=entry.counts.reduce((a,b)=>a+b,0);
  assert.deepEqual([...ref.after],[(entry.rng[1]+34)&255,(entry.rng[2]+n)&255,entry.rng[3]]);
  for(let i=0;i<16;i++){
   const v=ref.numbers.readUInt16LE(i*2);
   if(i<n)assert.ok(v>=250&&v<=312);
   else assert.equal(v,65535);
  }
 }
});

test('Earth trigger and crystal use separate event and visibility switches',()=>{
 const room=earthRoom(data),c=stateCpu(data);
 assert.deepEqual([room.x,room.y,room.trigger,room.event,room.formation,room.background],[10,16,62,92,364,15]);
 const at=0x50010+data.readUInt16LE(0x58890+2*room.trigger);
 c.m.set(data.subarray(at,at+64),0x7b00);c.banks=[60,61,62,63];
 for(const done of [false,true]){
  c.m[0x6027]=done?4:0;c.call(0x9319);
  assert.equal(c.m[0x6c],done?0:92);
  for(const jobs of [false,true]){
   c.m[0x6021]=jobs?8:0;
   const npc=npcOriginal(data,3,138,c.m.subarray(0x6020,0x6030));
   assert.equal(npc.event,jobs?197:93);
  }
 }
 const pc=room.resumeOffset-0x50010;
 c.banks=[58,59,62,63];c.m[0x71]=data[room.resumeOffset-1];c.call(0xb70f);
 assert.deepEqual([c.m[0x6a],c.m[0xab],c.m[0x44]],[108,32,64]);
 assert.equal(data[pc+0x50010],248);
});

test('A09B and A0B1 apply poison before lava only at step completion',()=>{
 for(const hp of [0,1,2,255,256,9999])for(const moving of [0,1]){
  const c=stateCpu(data);c.banks=[58,59,62,63];c.m[0x34]=moving;
  const base=[0,64,128,192].map(n=>0x6100+n);
  for(const [i,a]of base.entries()){c.m[a+2]=[0,2,66,130][i];c.m[a+12]=hp;c.m[a+13]=hp>>8;}
  c.call(0xa0b1);assert.equal(c.m[0x7f49],moving?0:150);
  c.call(0xa09b);assert.equal(c.m[0x7f49],moving?0:192);
  for(const [i,a]of base.entries()){
   assert.equal(c.m[a+12]+256*c.m[a+13],moving||hp<2?hp:Math.max(1,hp-(i===1?2:1)));
  }
  c.m[0x71]=0xe8;c.call(0xb7b0);c.call(0xb881);c.call(0xb862);
  assert.deepEqual(base.map(a=>c.m[a+2]),[0,0,64,128]);
 }
});

test('Cave and maze color seams leave BG 4..7 available for casting without dropping pixels',()=>{
 for(const formation of [37,329])for(const back of [false,true]){
  for(const size of [1,2])for(const other of formation===37?[1,2]:[0]){
   const counts=[size,other,0,0],terrain=formation===37?9:84;
   const p=statusVideoOracle(data,{formation,counts,back,terrain,partyStatus:[0,0,0,0]});
   const {dx,dy,bottom=dy}=storyPlacement(formation,counts,back);
   p.enemyXOffset=dx;p.enemyYOffsets=[dy,bottom];
   const {maps,patterns,objects,palette,words}=residentEnemy(p);
   assert.equal(palette.length,32);
   assert.ok(objects.length<=8&&maps.subarray(616).every(a=>!(a&4)));
   const actual=new Uint16Array(words.length);
   function paint(x,y,t,attr,sprite){
    for(let j=0;j<8;j++)for(let i=0;i<8;i++){
     const k=t*16+j*2,bit=7-i;
     const v=(patterns[k]>>bit&1)|((patterns[k+1]>>bit&1)<<1);
     if(!sprite||v)actual[(y+j)*448+x+i]=palette.readUInt16LE((attr&3)*8+v*2);
    }
   }
   for(let k=0;k<616;k++)paint(k%56*8,(k/56|0)*8,maps[k],maps[k+616],false);
   for(const o of [...objects].reverse())paint(o.x,o.y-16,o.tile,o.attr,true);
   assert.ok(actual.every((v,i)=>v===words[i]),'Formation '+formation+' back='+back+' sizes='+counts);
  }
 }
});
