import {check} from './source.mjs';
import {worldRegion,pairedPages,vehicleGraphics} from './world-source.mjs';
import {scriptState} from './story-field-audit.mjs';
import {worldBoundary,boundaryFade} from './world-boundary-source.mjs';
import {decodeEvent} from './registry-core.mjs';
import {cgbPalette} from './field-source.mjs';
import {convertTiles} from './map-assets.mjs';
import {stateCpu} from './state-source.mjs';
import {auditLandings} from './division-route.mjs';
import {auditWalkingParty} from './campaign-resume.mjs';

const buf=s=>Buffer.from(s,'hex');
const legs=[
 ['released','ship','before-upgrade','harbor','argus','stairs','hall','throne','king'],
 ['repeat','coast','board','canaan','home','workshop'],
 ['after','port','sea','lift','landed','land-blocked','edge','flood']
];

// 9319 consumes two different condition directories. EB16 matches the
// target NPC before handing the following list to the same selector.
export function argusSelection(data,state,id,item=false){
 const c=stateCpu(data);
 c.m.set(state,0x6000);
 const index=item?0x58810+(id-0x98)*2:0x58210+id*2;
 const at=0x50010+data.readUInt16LE(index);
 if(item)check(data[at]===192,'EB16 Cid offer');
 c.m.set(data.subarray(at+Number(item),at+64),0x7b00);
 c.call(0x9319);
 return c.m[0x6c];
}

// Both the private historical checkpoint and the actual slot run use
// these tests. Only the latter has exact save and resume boundaries.
export async function auditArgusCampaign(data,q,sound,region,{previous,heal}={}){
 const shot=label=>{
  const s=q.storyShots.find(t=>t.label===label);
  check(s,'Missing shot '+label);return s;
 };
 const state=l=>buf(shot(l).state),f=l=>buf(shot(l).field);
 const xy=l=>shot(l).origin.map((o,i)=>(o+f(l)[i]+7)&255);
 const calls=(a,b)=>sound.requests.slice(shot(a).serial,shot(b).serial).map(r=>[r.op,r.arg].join('/')).join();
 const stock=l=>{
  const bag=state(l);
  return bag.subarray(192,224).reduce((n,id,i)=>n+(id===156?bag[224+i]:0),0);
 };
 function event(a,b,actor,item=false){
  const id=argusSelection(data,state(a),actor,item);
  const commands=decodeEvent(data,data.readUInt16LE(0x58610+2*id)).commands;
  const run=ops=>scriptState(data,{fieldWorld:0},state(a),ops);
  check(commands.at(-1).op===255&&shot(b).pc===commands.at(-1).offset-0x58010+1&&
   run(commands).equals(state(b)),'Original FF and persistent state '+id);
  // F6 grants the wheel before F0. E7 consumes it before F1. Each
  // cutscene defers F2 until the last text and music have finished.
  const first=commands.findIndex(c=>c.op===0xf0||c.op===0xf1);
  if(first>0){
   const during=run(commands.slice(0,first));
   const pages=q.storyShots.filter(t=>t.frames>shot(a).frames&&t.frames<shot(b).frames);
   check(pages.length&&pages.every(t=>during.equals(buf(t.state))),'Argus grant/consume before dialogue '+id);
  }
  return id;
 }
 check(state('released').equals(previous??state('resumed'))&&shot('released').world&&f('released')[23]===0&&
  !f('released')[79]&&xy('released').join()==='41,66'&&!stock('released'),'Resume full Hein party');
 // The watercraft parked at 6001/6002 must be the same one used
 // after walking back out of each town.
 for(const [from,to] of [['released','ship'],['harbor','board'],['port','sea']]){
  const at=xy(to).join();
  check(f(to)[79]===3&&at===[...state(to).subarray(1,3)].join()&&
   at===(from==='harbor'?xy(from):[...state(from).subarray(1,3)]).join(),'Parked Enterprise '+to);
 }
 check(f('before-upgrade')[79]===3&&xy('ship').join()===xy('before-upgrade').join()&&
  state('ship').equals(state('before-upgrade'))&&!calls('ship','before-upgrade'),'No early takeoff');
 check(['argus','stairs','hall','throne','king','coast','board','canaan','home'].map(l=>f(l)[24]).join()==='78,83,82,81,81,255,255,31,33','Castle and Canaan');
 check(Buffer.from(shot('king').part1,'hex')[0]===183&&!(state('king')[35]&128),'Hein restored the king');
 check(event('king','gift',183)===143&&event('gift','repeat',183)===2,'Argus 9319 gift selector');
 check(stock('gift')===1&&state('repeat').equals(state('gift'))&&calls('king','repeat')==='2/23,4/126','Single gift and song');
 if(heal)check(state('coast')[496]<state('repeat')[496]&&state('coast').readUInt16LE(268)>state('repeat').readUInt16LE(268)&&
  [258,322,386,450].every(i=>!(state('flood')[i]&192)&&state('flood').readUInt16LE(i+10)>0),'Menu Cure and four survivors');
 check(stock('workshop')===1&&['cancel','offer'].every(l=>state(l).equals(state('workshop'))),'Cancel leaves gear intact');
 check(argusSelection(data,state('workshop'),192)===2&&event('offer','ready',156,true)===180&&
  event('ready','after',192)===1&&argusSelection(data,state('after'),156,true)===14,'Cid and EB16 item selector');
 check(!stock('upgrade-text-0')&&!(state('upgrade-text-3')[32]&16)&&(state('ready')[32]&16)&&
  state('after').equals(state('ready'))&&calls('upgrade-text-0','after')==='2/50,4/126,2/23,4/126','E7 before text and F2 after music');
 const actor=l=>Buffer.from(shot(l).part1,'hex');
 check(actor('workshop')[80]===192&&!actor('mechanic')[80]&&actor('mechanic')[96]===217&&
  actor('mechanic')[99]===13&&actor('ready')[80]===192&&!actor('ready')[96],'ACD1 slot swap, walk and return');
 for(const [l,id] of [['gift',752],['repeat',753],['workshop',516],['upgrade-text-0',139],['ready',140],['after',765]])
  check(shot(l).text===id,'Message '+l);
 check(['sea','lift','landed','land-blocked','edge','flood'].map(l=>f(l)[79]).join()==='3,4,3,4,4,4'&&
  xy('land-blocked').join()==='84,66'&&calls('sea','lift')==='7/42,2/10,7/38'&&
  calls('lift','landed')==='7/83,2/34,7/4'&&calls('landed','edge')==='7/42,2/10,7/38','Water landing and land refusal');
 const [ex,ey]=xy('edge'),ref=worldBoundary(data,{state:state('edge'),world:0,vehicle:4,x:ex,y:ey,direction:1});
 check(ref?.world===2&&ref.move&&ref.state.equals(state('flood'))&&xy('flood').join()===[ref.x,ref.y].join()&&
  f('flood')[23]===ref.world&&f('flood')[4]===ref.direction&&shot('flood').revision===shot('edge').revision+1&&
  shot('flood').worldSound===ref.sound&&calls('edge','flood')==='2/'+ref.song+',7/'+(ref.sound&127),'C556 / C859 flooded surface');
 const frames=q.crossingFrames.filter(v=>v.lcdc===129);
 const changes=v=>v.filter((x,i)=>!i||x!==v[i-1]);
 check(changes(frames.map(v=>v.world)).join()==='0,2'&&frames.every(v=>v.transition===192&&v.bank===pairedPages[v.world?3:0]),'Page handoff');
 for(const l of ['edge','flood']){
  const w=f(l)[23],observed=frames.filter(v=>v.world===w).map(v=>v.bgPalette.slice(0,64).toLowerCase());
  const expected=boundaryFade(data,state(l),w,!!w).map(p=>cgbPalette([...p]).toString('hex'));
  const starts=observed.flatMap((v,i)=>!i||v!==observed[i-1]?[i]:[]);
  check(changes(observed).join()===changes(expected).join()&&starts.slice(2).every((v,i)=>v-starts[i+1]===4),'D469 fade '+l);
 }
 const labels=[...legs[0],'gift',...legs[1],'cancel','ready',...legs[2]];
 const captures=labels.map(shot);
 check(captures.every((s,i)=>s.flight?.submitted&&(!i||captures[i-1].frames<s.frames)),'Argus submitted captures');
 const surface=state('flood');surface[8]=ref.world;
 const flooded=worldRegion(data,surface),vram=Buffer.from(shot('flood').screen.vram,'hex');
 // D81E modifies exactly four tiles during the transformation. A
 // rejected landing and C966 preserve them. D789 restores the ship.
 const lastLift=convertTiles(data.subarray(0x174d0,0x17510));
 for(const label of ['sea','lift','landed','land-blocked','edge','flood']){
  const party=state(label);party[8]=f(label)[23];
  const expected=vehicleGraphics(data,party).vehicles;
  if(f(label)[79]===4)lastLift.copy(expected,0x400);
  check(expected.equals(Buffer.from(shot(label).screen.vram,'hex').subarray(8704,11264)),'BDE0/D81E resident vehicles '+label);
 }
 check(flooded.continent.equals(vram.subarray(8192,8448))&&
  flooded.graphics.equals(Buffer.concat([vram.subarray(4096,6144),vram.subarray(2048,4096)])),'Resident and replaced CHR');
 const pixels=await auditLandings(data,region,{home:q.home,storyShots:captures.filter(s=>s.label!=='flood')})+
  await auditLandings(data,flooded,{home:q.home,storyShots:[shot('flood')]});
 check(captures.length===26&&pixels===26*160*144,'Complete picture set');
 const walks=[];
 if(!previous){
  for(const [a,b] of [['resumed','released'],['flood','save-before']]){
   check(shot(a).frames<shot(b).frames&&state(a).equals(state(b))&&
    f(a)[23]===f(b)[23]&&f(a)[79]===f(b)[79]&&xy(a).join()===xy(b).join(),'Argus save boundary '+a);
  }
  for(const leg of legs)walks.push(auditWalkingParty(data,q,leg,'Argus',()=>0));
  check(walks.reduce((n,w)=>n+w.encounters,0)===q.entries.length&&
   walks.reduce((n,w)=>n+w.steps,0)===q.commands.length,'All Argus walking steps and encounters');
 }
 return {labels,pixels,walks,steps:q.commands.length,encounters:q.entries.length,
  gift:156,events:[143,180],boundary:{world:ref.world,x:ref.x,y:ref.y,frames:frames.length}};
}
