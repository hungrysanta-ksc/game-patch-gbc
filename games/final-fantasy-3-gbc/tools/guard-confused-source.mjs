import {check} from './source.mjs';
import {motionRngVariants} from './battle-motion-sprites.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {partyOamInput,nativePartyTiles,v6PartyOam} from './battle-party-oam-source.mjs';
import {cgbPalette} from './field-source.mjs';

// The actual B246/B24F consumers, their loaders, movement and OAM routines.
// Only presentationMachine's established NMI/PPU timing boundary is mocked.
export function guardConfusedReference(rom,{owner,party,motion,jobs,animation,weapons,cover=Buffer.alloc(2),status2=Buffer.alloc(4),rng=Buffer.from([0,0,0,0])}){
 const {m}=initializedBattle(rom,{formation:3,rows:[...motion.subarray(1,5)],terrain:0,back:party[24]===136,jobs:[...jobs]}),c=m.c;m.call(0xb469);m.call(0xb304);
 c.m.set(party.subarray(0,8),0xc0);c.m.set(party.subarray(0,4),0x7d7f);c.m.set(party.subarray(8,12),0x7d83);c.m.set(party.subarray(12,16),0x7d93);c.m.set(party.subarray(16,20),0x7d97);c.m.set(party.subarray(20,24),0x7e22);c.m[0x98]=party[25];
 for(let i=0;i<4;i++){c.m[0x7d9b+i*2]=motion[5+i];c.m[0x7d9c+i*2]=status2[i];}
 c.m.set(cover,0x7edf);c.m[0x95]=animation[90];c.x=animation[90];c.m[0xb8]=animation[91];c.m[0xcc]=animation[89];c.m[0x7e96]=animation[100];c.m.set(animation.subarray(13,15),0xbb);c.m.set(weapons,0x7e1f);
 c.m.set(motionRngVariants(rom).tables.subarray(rng[0]*256,rng[0]*256+256),0x7be3);c.m.set(rng.subarray(1),0x15);
 const bodies=[0xac28,0xa3c8,0xa1da,0xa350,0xa195,0xa235,0xa2bf];
 const frames=[],sounds=[],step=c.step.bind(c),write=c.write.bind(c);
 c.write=function(a,v){if(a===0x7f49)sounds.push(v);write(a,v);};
 c.step=function(){const body=this.banks[1]===0x33&&[...bodies,0xac40,0xbea0,0xa923].includes(this.pc),tail=this.banks[1]===0x2f&&(this.pc===0xb5a9||(owner===20&&this.pc===0xb5e3));
  if(body||tail)frames.push({body:bodies.includes(this.pc),rng:Buffer.from(this.m.subarray(0x15,0x18)),pc:this.pc,party:partyOamInput(this),raw:Buffer.from(this.m.subarray(0x200,0x2a0)),partyRaw:Buffer.from(this.m.subarray(0x2a0,0x300)),tiles:nativePartyTiles(m.ppu.bytes.subarray(0x1390,0x1590)),palette:cgbPalette(m.ppu.bytes.subarray(0x3f1c,0x3f20))});step();};
 m.call(owner===21?0xb246:owner===20?0xb201:0xb24f);return {frames,sounds,counters:Buffer.from(c.m.subarray(0x15,0x18))};
}
const native=(q,dx,dy)=>Buffer.from([q[0]+dy+16,q[3]+dx+8,q[1],(q[2]&3)|((q[2]&64)>>1)|((q[2]&128)>>1)]);
export function auditGuardConfused(rom,log){
 const count=Number([...log.matchAll(/guard-call-count:(\d+)/g)].at(-1)?.[1]);check(Number.isInteger(count),'Guard/party-attack observation count');
 const rows=[...log.matchAll(/guard-call:([SEFQ]):([^\r\n]+)/g)].slice(-count);check(rows.length===count,'Complete guard/party-attack evidence');let active,groups=0,frames=0,maxGapMs=0,maxBodyGapMs=0,maxObjects=0,maxLine=0,guard=0,confused=0,hit=0;
 for(const [,kind,text]of rows){const a=text.split(':');if(kind==='S'){check(!active,'Exclusive action owner');const [owner,...hex]=a;const [party,motion,jobs,animation,weapons,base,cover,status2,rng]=hex.map(h=>Buffer.from(h,'hex'));active={owner:Number(owner),party,motion,jobs,animation,weapons,base,cover,status2,rng,actual:[],sounds:[]};}
  else if(kind==='Q'){check(active,'Sound request owner');active.sounds.push(Number(text));}
  else if(kind==='F'){check(active,'Action frame owner');active.actual.push(a.map(h=>Buffer.from(h,'hex')));}
  else{check(active,'Action end owner');const r=guardConfusedReference(rom,active),actor=active.animation[90],back=active.party[24]===136;
   check(r.frames.length===active.actual.length,'Every original action wait '+active.owner+': '+active.actual.length+'/'+r.frames.length);
   check(active.sounds.join()===r.sounds.join(),'Original action sound requests');
   let lastClock,lastBody=false;for(const [i,e]of r.frames.entries()){const [raw,party,oam,tiles,clock,palette,rng]=active.actual[i];check(party.subarray(0,12).equals(e.party.subarray(0,12)),'Original action position/pose '+groups+'/'+i);
    check(rng.subarray(1).equals(e.rng),'Original action RNG '+groups+'/'+i);
    const expected=Buffer.from(active.base);if(e.body){check(raw.equals(e.raw),'Original action raw OAM '+groups+'/'+i);const head=[];
     for(let j=0;j<40;j++){const q=e.raw.subarray(j*4,j*4+4);if(!q[1]||q[0]>=239)continue;let dx=back?-16:-80;if(active.owner===21&&j>=6&&party[actor]>216)dx+=back?8:-8;let dy=-33-actor*4;if(active.owner===21&&j>=6&&party[actor+4]+32+dy>106)dy=74-party[actor+4];const p=native(q,dx,dy);check(p[0]>=16&&p[0]<=152&&p[1]>=8&&p[1]<=160,'Unclipped effect dots');if(active.owner===21&&j>=6)check(p[0]+8<=122,'Guard effect stays above HP window');head.push(p);}
     const retained=[];for(let j=0;j<40;j++)if((j<8+actor*6||j>=14+actor*6)&&active.base[j*4])retained.push(active.base.subarray(j*4,j*4+4));expected.fill(0);Buffer.concat([...head,...retained]).copy(expected);
     const n=active.owner===21?320:512;check(tiles.subarray(0,n).equals(e.tiles.subarray(0,n)),'Source actor/effect pattern bytes '+groups+'/'+i);
     check(palette.equals(e.palette),'Original action palette '+groups+'/'+i);
    }else{const p=v6PartyOam(e.partyRaw,back);if(active.owner===20&&active.cover?.[0]){let protectedId=0;while(!(active.cover[1]&(128>>protectedId)))protectedId++;const moved=e.party[actor+4]!==active.party[actor+4];if(moved)for(let j=0;j<6;j++)p[actor*24+j*4]+=(actor-protectedId)*4;}p.subarray(actor*24,actor*24+24).copy(expected,32+actor*24);if(active.owner===20){/* The hit owner refreshes every party slot; source tile 0 is blank, so native OAM disables its Y even on an uninvolved small-form actor. */for(let j=8;j<32;j++)if(!expected[j*4+2])expected[j*4]=0;check(tiles.subarray(0,96).equals(e.tiles.subarray(0,96)),'Source hit pattern bytes');}}
    check(oam.equals(expected),'Physical DMA action pixels/order '+groups+'/'+i);
    maxObjects=Math.max(maxObjects,Array.from({length:40},(_,j)=>+!!oam[j*4]).reduce((a,b)=>a+b,0));
    for(let y=0;y<144;y++){let n=0;for(let j=0;j<40;j++)if(oam[j*4]&&y>=oam[j*4]-16&&y<oam[j*4]-8)n++;maxLine=Math.max(maxLine,n);check(n<=10,'Action scanline capacity');}
    const now=clock.readUInt16LE();if(lastClock!==undefined){const gap=((now-lastClock)&65535)/4096*1000;maxGapMs=Math.max(maxGapMs,gap);if(lastBody&&e.body)maxBodyGapMs=Math.max(maxBodyGapMs,gap);}lastClock=now;lastBody=e.body;
   }frames+=r.frames.length;groups++;if(active.owner===21)guard++;else if(active.owner===18)confused++;else hit++;active=null;
  }
 }check(!active,'Completed observed action');return {groups,guard,confused,hit,frames,maxGapMs,maxBodyGapMs,maxObjects,maxLine};
}
