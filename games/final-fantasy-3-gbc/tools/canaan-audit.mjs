import {check} from './source.mjs';
import {stateCpu,segment} from './state-source.mjs';
import {boulderTiles} from './boulder.mjs';
import {cgbPalette} from './field-source.mjs';
import {decodeEvent} from './registry-core.mjs';

// Replay the original caller and the stateful consumers. The tag chooses
// the contact, never the event. 92F3 reads the NPC dialogue suffix. E6DD
// refreshes the vehicle/status switches only on the floor/world path.
export function canaanEvent(rom,initial,tag,vehicle=0){
 const c=stateCpu(rom),m=c.m,npc=tag==='smith';
 const id=npc?47:tag==='rock'?1:27;
 check(npc||tag==='rock'||tag==='leave','Unknown Canaan contact');
 const start=0x50010+rom.readUInt16LE((npc?0x58210:0x58890)+2*id);
 m.set(initial,0x6000);m[0x42]=m[0x46]=vehicle;
 m.set(rom.subarray(start,start+64),0x7b00);
 if(!npc)c.call(0x9274);
 c.call(npc?0x92f3:0x9319);
 const event=m[0x6c],lines=[],calls=[];
 const selected=Buffer.from(m.subarray(0x6000,0x6400));
 c.banks=[58,59,62,63];
 if(event){
  const commands=decodeEvent(rom,rom.readUInt16LE(0x58610+event*2)).commands;
  for(const {op,operand} of commands){
   m[0x71]=operand??0;
   if(op===0xf0||op===0xf1){
    c.call(op===0xf0?0xb6bf:0xb6d5);
    lines.push(((m[0x95]-0x80)<<7)+m[0x76]);
   }else if(op===0xf8){
    m[0x7f42]=m[0x7f49]=0;c.call(0xb71c);
    if(m[0x7f49])calls.push('7-'+(m[0x7f49]&127));
    else if(m[0x7f42]===1)calls.push('2-'+m[0x7f43]);
    else {check(m[0x7f42]===2,'B71C resume');calls.push('4-126');}
   }else if(op===0xef){
    // The animation has a separate OAM audit. 9ACC commits the
    // vehicle, boulder and parked ship before D219 advances to E1.
    check(event===17&&operand===1,'EF 01 explosion');
    c.call(0x9acc);
   }else if(op===0xee){
    check(operand===0,'EE guest departure');c.call(0xb6a6);
   }else if(op===0xf2||op===0xf3)c.call(op===0xf2?0xb6e0:0xb6e5);
   else check(op<0xc0||[0xc6,0xc7,0xe0,0xe1,0xfc,0xfe,0xff].includes(op),'Unexpected Canaan state command '+op);
  }
 }
 // The settled world sample follows the D8F4 spin. Use the original
 // $19 accumulator and carry, including the final toggle of $602F.
 if(event===17){
  check(m[0x602f]&64,'9ACC spin request');
  for(let i=0;i<64;i++)segment(c,0xd8f4,0xd91d);
  check(!(m[0x602f]&64),'D904 spin end');
 }
 return {event,lines,calls,selected,vehicle:m[0x42],state:Buffer.from(m.subarray(0x6000,0x6400))};
}

// Compare the full persistent party only within each event. The steps
// between contacts can change HP through poison or run ordinary battles.
export function auditCanaan(rom,q,sound){
 const shot=label=>{
  const s=q.storyShots.find(t=>t.label===label);
  check(s,'Missing Canaan sample '+label);return s;
 };
 const bytes=(label,key='state')=>Buffer.from(shot(label)[key],'hex');
 const pos=(label,map,x,y,vehicle=0)=>{
  const f=bytes(label,'field'),s=shot(label),world=map===255;
  const xy=[0,1].map(i=>world?(s.origin[i]+f[i]+7)&255:(f[i]+7)&63);
  check(!!s.world===world&&f[24]===map&&f[79]===vehicle&&xy[0]===x&&xy[1]===y,'Canaan position '+label);
 };
 const audio=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(t=>t.op+'-'+t.arg);
 const verify=(tag,id,start,end,prefix)=>{
  const result=canaanEvent(rom,bytes(start),tag,bytes(start,'field')[79]);
  check(result.event===id&&result.state.equals(bytes(end)),'Canaan state '+id);
  check(result.calls.join()===audio(start,end).join(),'Canaan audio '+id);
  if(prefix){
   const pages=q.storyShots.filter(t=>t.label.startsWith(prefix+'-text-'));
   const lines=pages.map(p=>p.text).filter((n,i,all)=>!i||all[i-1]!==n);
   check(result.lines.join()===lines.join()&&shot(end).text===lines.at(-1),'Canaan dialogue '+id);
  }
  return result;
 };
 pos('smith-gate',14,7,12);
 const smith=verify('smith',119,'smith-text-0','smith-done','smith');
 const repeat=verify('smith',3,'smith-repeat-text-0','smith-repeat-done','smith-repeat');
 check(smith.state[11]===2&&smith.state.equals(repeat.state),'Cid remains with party at forge');
 pos('kazus-upgraded',255,93,59);
 check(bytes('kazus-upgraded').subarray(0,4).join()==='1,92,59,0','Cid airship at Kazus');
 // Both contact tiles lead into the same script. Keep the entire
 // approach, explosion and dismount on the observed approach row.
 const row=(shot('boulder-near').origin[1]+bytes('boulder-near','field')[1]+7)&255;
 check(row===54||row===55,'C911 boulder row');
 pos('boulder-near',255,83,row,5);
 check(audio('kazus-upgraded','boulder-near').join()==='7-45,2-10,7-37','Boarding and engine');
 const rock=verify('rock',17,'boulder-near','boulder-gone');
 pos('boulder-burst',255,82,row,5);
 check(rock.selected.equals(bytes('boulder-burst'))&&audio('boulder-near','boulder-burst').join()==='7-16',
  'C72C movement precedes EF 01 and 9ACC commits only after the blast');
 pos('boulder-gone',255,82,row,rock.vehicle);
 // E0 lends palette zero to the blast. E1 must restore Cid before the
 // first walking frame. The island shares these VBK1 slots in other worlds.
 const tiles=boulderTiles(rom);
 for(const label of ['boulder-near','boulder-burst','boulder-gone']){
  const screen=shot(label).screen,c=stateCpu(rom);
  c.banks=[58,59,62,63];c.m[0x7c]=+(label==='boulder-burst');c.m[0x600b]=2;
  c.call(0x9091);
  const colors=cgbPalette([...c.m.subarray(0x3d8,0x3dc)]);
  check(Buffer.from(screen.objPalette,'hex').subarray(0,8).equals(colors),'9091 palette '+label);
  check(Buffer.from(screen.vram,'hex').subarray(8192,8448).equals(tiles),'BDE0 graphics '+label);
 }
 pos('boulder-crossed',255,81,54);
 check(!(rock.state[32]&1)&&!canaanEvent(rom,rock.state,'rock').event&&
  !(bytes('boulder-crossed')[47]&4),'Re-enter 82,54 on foot');
 pos('canaan',31,16,29);
 const leave=verify('leave',52,'canaan','cid-left','cid-leave');
 const talk=bytes('cid-leave-text-0','part1');
 check(bytes('canaan')[11]===2&&!bytes('cid-leave-text-0')[11]&&talk[16]===31&&
  !bytes('cid-left','part1')[16],'EE 00 and local Cid sprite');
 pos('cid-absent',31,16,28);
 check(!canaanEvent(rom,leave.state,'leave').event&&!canaanEvent(rom,bytes('cid-absent'),'leave').event&&
  !bytes('cid-absent')[11]&&!bytes('cid-absent','part1')[16],'One-time departure after returning');
 return {smith:smith.lines,repeat:repeat.lines,blast:rock.calls,landing:rock.vehicle,leave:leave.lines,guest:leave.state[11]};
}
