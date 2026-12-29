// Independent reference for E39E/9319 and EA04/92F3. These are two
// separate interactions. F5 after the fight only changes the next load
// of slots 0..3, while slot 6 belongs to the crystal's live cutscene.
import {check} from './source.mjs';
import {summitTrigger,runSummitEvent} from './tower-mirror-source.mjs';

function crystal(data,g,c,i,event){
 const m=c.m;
 check(m[0x7040]===[201,208,209,210][i]&&m[0x7042]===10&&m[0x7043]===7,'Dark crystal slot');
 m[0x84]=10;m[0x85]=8;
 c.banks=[58,59,62,63];c.a=m[0x7040];c.x=0x84;c.call(0xea04);
 c.banks=[60,61,62,63];c.call(0x92f3);c.call(0xc72c);
 return runSummitEvent(data,g,c,event);
}

export function darkTrace(data,g,state,i,{afterBattle}={}){
 check(Number.isInteger(i)&&i>=0&&i<4,'Dark chamber');
 const c=summitTrigger(data,g,state,220+i,10,13),m=c.m,sites=[];
 const snapshot=()=>Buffer.from(m.subarray(0x6000,0x6400));
 const scene=runSummitEvent(data,g,c,97+i,(pc,formation)=>{
  sites.push({pc,formation,state:snapshot()});
  if(afterBattle){check(afterBattle.length===1024,'F7 party size');m.set(afterBattle,0x6000);}
 });
 const victory=snapshot();
 const release=crystal(data,g,c,i,199+i),saved=snapshot();
 const back=summitTrigger(data,g,saved,220+i,10,13);
 check(!back.m[0x6c],'Guardian already defeated');
 const repeat=crystal(data,g,back,i,1);
 check(repeat.pages.length===1&&repeat.pages[0].id===7&&
  saved.equals(back.m.subarray(0x6000,0x6400)),'Dark crystal repeat');
 const revisit={actors:repeat.actors,dialogue:768+repeat.pages[0].id};
 return {sites,scene,victory,release,saved,revisit,repeatPage:{...repeat.pages[0],id:revisit.dialogue},pages:scene.pages.concat(release.pages),
  audio:scene.audio.concat(release.audio)};
}
