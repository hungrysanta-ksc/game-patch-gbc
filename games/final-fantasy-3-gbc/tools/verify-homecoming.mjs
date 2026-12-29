// Re-evaluate 2C/AF75..B16A with the actual carried party, then
// compare the GBC route at each FC flight hold, F1 and DD handoff.
import {check} from './source.mjs';
import {homecoming} from './homecoming-source.mjs';
import {worldRegion} from './world-source.mjs';
import {auditLandings} from './division-route.mjs';

const unpack=s=>Buffer.from(s,'hex');
const guards='a7'.repeat(64);

export async function auditHomecoming(data,g,q,sound,busLog){
 const after=q.storyShots.findIndex(s=>s.label==='ending');
 check(after>=0&&q.storyShots[after].pc===0x2f75,'AF75 reunion handoff');
 const ending=q.storyShots[after],ref=homecoming(data,g,unpack(ending.state));
 const tour=q.storyShots.slice(after+1);
 const rooms=tour.filter(s=>s.label.startsWith('homecome-'));
 const flights=tour.filter(s=>s.label.startsWith('flight-'));
 const pages=tour.filter(s=>s.label.startsWith('home-text-'));
 function compare(s,t){
  const f=unpack(s.field);
  check(f[23]===t.world&&f[24]===t.map&&s.world===Number(t.outside),'C1BB map '+s.label);
  const xy=[0,1].map(i=>t.outside?(s.origin[i]+f[i]+7)&255:(f[i]+7)&63);
  check(xy.join()===t.position.join()&&f[79]===t.vehicle,'Coordinates and vehicle '+s.label);
  check(unpack(s.state).equals(t.state),'Persistent event changes '+s.label);
  // D219 increments PC by two before FC decrements it for the
  // remaining wait. Mesen can stop between those stores. The C#
  // sampler enters only on the active FC and verifies every tick.
  const dwell=s.label==='flight-'+t.pc.toString(16)&&data[0x58010+t.pc]===0xfc;
  check(s.pc===t.pc||dwell&&s.pc===t.pc+2,'D219 PC '+s.label);
 }
 check(rooms.length===ref.rooms.length&&flights.length===ref.flights.length,'F9/FB/FA and C966');
 for(const [i,s]of rooms.entries()){
  check(s.revision===((ending.revision+1+i)&255),'Publication '+s.label);
  compare(s,ref.rooms[i]);
 }
 for(const [i,s]of flights.entries())compare(s,ref.flights[i]);
 check(pages.filter(s=>s.page===1).map(s=>s.text).join()===ref.pages.map(p=>p.id).join(),'Homecoming F1 messages');
 let page=-1;
 for(const s of pages)compare(s,ref.pages[s.page===1?++page:page]);
 // Both worlds can use room 255, independently of the overworld.
 // Feed the live $78 binding to the reference, preserving $6008.
 let flightPixels=0;
 for(const binding of [3,0]){
  const storyShots=flights.filter(s=>unpack(s.field)[23]===binding);
  const state=unpack(storyShots[0].state);state[8]=binding;
  flightPixels+=await auditLandings(data,worldRegion(data,state),{home:q.home,storyShots});
 }
 check(flightPixels===flights.length*160*144,'Published airship pictures');
 const requests=sound.requests.slice(ending.serial).map(r=>[r.op,r.arg]);
 // B6FB clears the effect latch at the airship's last pass, just
 // before B701 calls FAE9. This is a separate request from the song.
 const cue=16+31*8192+0x16fb;
 check(data.readUInt16LE(cue+3)===0x7f49&&data.readUInt16LE(cue+8)===0xfae9,'B6FB audio dispatch');
 const expected=[...ref.audio,[5,127],[8,data[cue+1]&127],[2,data[cue+6]]];
 check(requests.length===expected.length&&requests.every((r,i)=>r.join()===expected[i].join()),'C93A, E8CE, B71C and DD requests');
 check([ending,...tour].every(s=>s.flight.guards===guards),'Guards through DD');
 const staff=tour.filter(s=>s.label.startsWith('roll-')||s.label==='credits');
 check(staff.length>0&&staff.every(s=>s.pc===ref.pc&&unpack(s.state).equals(ref.state)),'Permanent DD owner');
 const order=[0,31,32,33,34,...Array.from({length:29},(_,i)=>1+i)];
 check(staff.map(s=>s.label).join()===['roll-intro','roll-pulse',...order.map(i=>'roll-page-'+i),
  'roll-end','roll-stars','credits'].join(),'B5B6 title, party, guests and staff order');
 const stars=staff.find(s=>s.label==='roll-stars'),end=staff.at(-1);
 check(stars&&end.label==='credits'&&end.flight.stage===4&&end.frames-stars.frames>=180&&
  end.flight.step>stars.flight.step&&end.serial===stars.serial,'Terminal B9EF loop across input');
 const split=[...busLog.matchAll(/home-split:([\d,]+)/g)].at(-1)?.[1].split(',').map(Number);
 check(split&&split[0]>0&&split[0]%32===0&&!split[1]&&split[2]>=28&&split[3]<76,'Ur crowd OAM '+split);
 const dma=[...busLog.matchAll(/staff-dma:([\d,]+)/g)].at(-1)?.[1].split(',').map(Number);
 const copy=[...busLog.matchAll(/staff-copy:([\d,]+)/g)].at(-1)?.[1].split(',').map(Number);
 check(dma&&dma[0]>0&&dma[1]>0&&dma[1]<=dma[0]&&dma[2]===0&&dma[3]===3,'DD HBlank DMA and LCD off '+dma);
 check(copy&&copy[0]===copy[1]&&copy[0]>=608*dma[0]&&!copy[2]&&!copy[3],'DD HDMA writes '+copy);
 console.log({split,flightPixels,rooms:rooms.length,homePages:pages.length,homeSongs:requests.length,
  staffStart:staff[0].frames,staffPages:staff.length,stars:stars.frames,credits:end.frames,dma,copy});
 return {pages,messages:ref.pages};
}
