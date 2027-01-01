import {check} from './source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {initializedBattle} from './battle-transition-source.mjs';
import {physicalRng} from './battle-physical-source.mjs';
import {fightSeed,originalFightCases} from './battle-fight-source.mjs';
import {R,resultSeed} from './battle-result-source.mjs';
const sid=i=>i<4?i:128+i-4;
const commandBase=new WeakMap();
export function commandLoadout(canonical,s,a){if(a>=4)return undefined;const b=Buffer.concat([canonical.subarray(256+a*64,320+a*64),canonical.subarray(512+a*64,576+a*64)]);b[79]=(b[79]&254)|(s[a*64+51]&1);return b;}
export function commitCommandLoadout(canonical,loadout,a,effect=0){const next=Buffer.from(canonical);if(loadout&&a<4){loadout.copy(next,256+a*64,0,64);loadout.copy(next,512+a*64,64);next[527+a*64]=(next[527+a*64]&254)|((canonical[527+a*64]&1)^Number(effect===2||effect===3));}return next;}
export function commandCase(f=fightSeed(),command=4){
 const s=resultSeed(),a=f[44]&128?4+(f[44]&7):f[44]&7,t=f[108]&128?4+(f[108]&7):f[108]&7;
 s.set(f.subarray(0,64),a*64);s.set(f.subarray(64,128),t*64);s[R.actor]=a;s[R.target]=t<4?0:128;s[a*64+46]=command;s[a*64+47]=128>>(sid(t)&7);s[a*64+48]=s[R.target];s[R.flags]=f[135];
 return {s,f:Buffer.from(f),counters:[17,0,239]};
}
export function validCommand(s,f,loadout){const a=s[R.actor],r=s.subarray(a*64,a*64+64),cmd=r[46],mask=r[47];
 if(a>=12||s[R.result]||(r[44]&135)!==sid(a))return false;
 if((r[1]&192)||(r[2]&192))return true;
 if(cmd<=1&&!(r[44]&24))return !mask||(!(r[48]&63)&&!!((r[48]&128)||(mask&240)));
 if((r[44]&24)||(r[2]&1)||![2,3,4,5,6,7].includes(cmd)||(a>=4&&[2,3,5,7].includes(cmd)))return false;
 if(cmd===6&&a<4&&s.subarray(R.types,R.types+8).every(x=>x===255))return false;
 if(a<4&&[2,3,5,6,7].includes(cmd)&&!mask)return true; // 9F87 fills both target bytes.
 if(!mask||(mask&(mask-1))||(r[48]&127))return false;let slot=0;while(!(mask&(128>>slot)))slot++;if(!(r[48]&128)&&slot>=4)return false;
 const t=slot+(r[48]&128?4:0),p=s.subarray(t*64,t*64+64);
 if(cmd!==4)return true;
 if((p[44]&135)!==sid(t)||!r.readUInt16LE(3)||(a<4&&!loadout&&(((r[49]|r[50])&4)||f[128]===65||f[129]===65)))return false;
 if(a<4&&loadout&&(loadout.length!==128||loadout[0]>=22||loadout.subarray(64,67).some(x=>x>=152)||loadout[67]>=98||loadout[69]>=98||loadout[67]!==f[128]||loadout[69]!==f[129]))return false;
 if((p[1]&192)||(p[2]&1)){for(let j=t<4?0:4;j<(t<4?4:12);j++)if((s[j*64+44]&135)!==sid(j))return false;return true;}
 return p.readUInt16LE(3)>0;
}
// Execute 9DE4's actual dispatch, A104/A881/A8BF/A93B and every called
// physical arithmetic routine. No action/calculation instruction intercepted.
export function sourceCommand(rom,row,table=physicalRng(rom)){
 const s=Buffer.from(row.s),f=Buffer.from(row.f),call=Buffer.alloc(11);
 if(!validCommand(s,f,row.loadout))return {ok:0,s,f,call,loadout:row.loadout&&Buffer.from(row.loadout),cover:Buffer.alloc(2),counters:Buffer.from(row.counters)};
 if(!commandBase.has(rom))commandBase.set(rom,Buffer.from(initializedBattle(rom,{formation:3,back:false,rows:[0,0,0,0],terrain:0}).m.c.m));
 const c=battleCpu(rom,0x1a);c.m.set(commandBase.get(rom));const a=s[R.actor],mask=s[a*64+47];let ti=0;if(mask)while(!(mask&(128>>ti)))ti++;let t=ti+(s[a*64+48]&128?4:0);
 c.banks=[0x34,0x35,0x3e,0x3f];c.m[0x7cf6]=0x1a;c.call(0x8213);
 for(let i=0;i<4;i++)c.m[0x6100+i*64]=(row.jobs??[0,0,0,0])[i];
 if(row.loadout&&a<4){c.m.set(row.loadout.subarray(0,64),0x6100+a*64);c.m.set(row.loadout.subarray(64),0x6200+a*64);}
 c.m.set(s.subarray(0,768),0x7575);c.m.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 c.m.fill(255,0x78da,0x78ee);c.m.set(s.subarray(R.types,R.types+8),0x7da7);c.m.set(s.subarray(R.dead,R.dead+8),0x7ec4);
 c.m[0x78d5]=s[R.script];c.m[0x78d3]=s[R.result];c.m[0x78ba]=s[R.first];c.m[0x7cec]=s[R.near];c.m[0x7ed8]=s[R.flags];c.m[0x7573]=f[160];c.m[0x74]=f[134];c.m.set(f.subarray(130,134),0x7ce4);
 c.m[0x6203+(sid(a)&7)*64]=f[128];c.m[0x6205+(sid(a)&7)*64]=f[129];
 c.m[0x7ceb]=0;c.m[0x7ac2]=0;c.m[0x7acb]=sid(a);
 // 9DE4 inherits the multi-target spell iterator. A repeated status
 // can clear a bit in 7E9B through this slot even on a physical hit.
 if(row.statusSlot!==undefined)c.m[0x7ec1]=row.statusSlot;
 c.m.set(table,0x7be3);c.m.set(row.counters,0x15);c.call(0x9de4);const cmd=c.m[0x7ec2];
 // A300 changes the calculation pointer. Keep 7E99 and 7E9B independent.
 if(cmd===4){t=((c.m[0x70]|c.m[0x71]<<8)-0x7575)/64;check(Number.isInteger(t)&&t>=0&&t<12,'Final physical target pointer');ti=t<4?t:t-4;}
 s.set(c.m.subarray(0x7ec4,0x7ecc),R.dead);s.set(c.m.subarray(0x7575,0x7875));s.set(c.m.subarray(0xf0,0x100),R.actorStatus);s.set(c.m.subarray(0xe0,0xf0),R.targetStatus);s[R.result]=c.m[0x78d3];s[R.escape]=c.m[0x78d4];s[R.script]=c.m[0x78d5];s[R.target]=s[a*64+48];
 if(cmd>=6){s[R.name]=c.m[0x78d7];s[R.message]=c.m[0x78da];s[R.targetName]=c.m[0x78d8];}
 call.set([c.m[0x7ec2],c.m[0x78d6],c.m[0x78d8],c.m[0x7e9a],c.m[0x7e99],c.m[0x7e9b],c.m[0x78d7],c.m[0x78d9],c.m[0x7e1f],c.m[0x7e20],c.m[0x7ceb]]);
 f.set(c.m.subarray(0x78da,0x78ee),139);f[159]=c.m[0x78ee];f[136]=c.m[0xcb];f.set(c.m.subarray(0xbb,0xbd),167);f.set(c.m.subarray(0x7e4f+ti*2,0x7e51+ti*2),169);f.set(c.m.subarray(0x7e5f+(sid(a)&7)*2,0x7e61+(sid(a)&7)*2),171);f[173]=c.m[0x7ee1];f[174]=255;
 if(cmd===4){f.set(s.subarray(a*64,a*64+64));f.set(s.subarray(t*64,t*64+64),64);f[137]=c.m[0x7e9b];f[138]=ti;f[160]=c.m[0x7573];f.set(c.m.subarray(0xf0+(sid(a)&7)*2,0xf2+(sid(a)&7)*2),161);f.set(c.m.subarray(0xe0+ti*2,0xe2+ti*2),163);f.set(c.m.subarray(0x7c,0x7e),165);f[174]=c.m[0x78d9];}
 else{f.fill(0,165,169);f[173]=255;if(cmd===5)f.set(c.m.subarray(0x7ce4,0x7ce8),130);}
 return {ok:1,s,f,call,loadout:row.loadout&&Buffer.concat([Buffer.from(c.m.subarray(0x6100+a*64,0x6140+a*64)),Buffer.from(c.m.subarray(0x6200+a*64,0x6240+a*64))]),cover:Buffer.from([c.m[0x7edf],c.m[0x7edf]?c.m[0x7ee0]:0]),counters:Buffer.from(c.m.subarray(0x15,0x18))};
}
// 2F/B24F -> 33/A000 consumes the same RNG cursor AFTER arithmetic.
// Original fist/impact positions draw randomness even when the hit count is
// zero. Never compare the final renderer cursor to calculation alone.
export function sourceCommandStrike(rom,{formation,counts,back,actor,target,weapons,hits,table,counters,partyTarget=false,confused=false,form=0}){
 const {m}=initializedBattle(rom,{formation,counts,back,rows:[0,1,0,1],terrain:8,partyStatus:[0,0,0,0]}),c=m.c;
 m.call(0xb469);c.m[0x7d9b+actor*2]=((form&32)?4:0)|((form&8)?1:0);if(confused){c.m[0x7d9b+actor*2]|=8;c.m[0xc0+actor]=c.m[0x7d7f+actor]=176;c.m[0x7d83+actor]=130;}m.call(0xb304);c.m[0x95]=actor;c.x=actor;c.m[0xb8]=target;c.m[0xcc]=partyTarget?0:1;c.m[0x7e96]=+partyTarget;c.m[0x7e6f]=1;c.m.set(weapons,0x7e1f);c.m.set(partyTarget?[0,0]:hits,0xbb);c.m.set(table,0x7be3);c.m.set(counters,0x15);m.call(0xb24f,6000000);
 return Buffer.from(c.m.subarray(0x15,0x18));
}
export function sourceEnd(rom,battle,result,first=0){
 const c=battleCpu(rom,0x1a),events=[];c.m[0x7ced]=battle&255;c.m[0x7cee]=battle>>8;c.m[0x78d3]=result;c.m[0x78ba]=first;
 const step=c.step.bind(c),ret=()=>c.pc=((c.pop()|(c.pop()<<8))+1)&65535;
 const add=request=>events.push({request,result:c.m[0x78d3],message:c.m[0x78da],song:255,waitA:0});
 c.m[0x78da]=255;
 c.step=function(){const r=new Map([[0x9ba2,1],[0x8ff7,2],[0xbb49,4],[0x8306,5],[0x88a4,6],[0x8032,7]]).get(this.pc);
  if(r){add(r);ret();return;}
  if(this.pc===0xfa0e){check(this.a===17,'End animation ID');add(3);ret();return;}
  step();
 };c.call(0x811c);add(8);
 // Execute the actual carry propagation and caller branch; fade loop itself
 // remains an external rendering barrier in this control-flow reference.
 const returned=c.m[0x78d3];c.pc=0xfa7c;c.step();c.step();check(c.pc===0xfa80,'End carry instruction boundary');
 c.pc=0xc058;c.step();check(c.pc===0xc05a||c.pc===0xc05d,'Actual defeat branch');const restart=c.pc===0xc05a;
 if(restart){c.step();check(c.pc===0xc000,'Defeat program-start route');}c.m[0x78d3]=returned;add(restart?10:9);
 let message=255,song=255,waitA=0;
 for(const e of events){if(e.request===1)message=255;else if(e.request===2)message=e.message;
  // HP's branch selects the message even for skipped 0173/0178 messages.
  if(e.request!==1&&!(result&2))message=result&128?28:29;
  if(e.request===3){const animation=sourceEndAnimation(rom,battle,result);song=animation.song;waitA=+!!animation.inputCalls;}
  Object.assign(e,{message,song,waitA});
 }
 return events;
}
export function sourceEndAnimation(rom,battle,result){
 const c=battleCpu(rom,0x17);c.m[0x7ced]=battle&255;c.m[0x7cee]=battle>>8;c.m[0x78d3]=result;let song=255,inputCalls=0,waits=0;
 const step=c.step.bind(c),ret=()=>c.pc=((c.pop()|(c.pop()<<8))+1)&65535;
 c.step=function(){
  if(this.pc===0xfae9){song=this.a;ret();return;}
  if(this.pc===0xf8c5){waits++;ret();return;}
  if(this.pc===0xfbaa){inputCalls++;this.m[0x12]=inputCalls===2?1:0;ret();return;}
  // Victory drawing is a separate owner, not exercised by this defeat test.
  if(!(result&128)&&this.pc===0xb289){ret();return;}step();
 };c.call(0xb260);return {song,inputCalls,waits};
}
export function sourceFieldDamage(rom,hp){const c=battleCpu(rom,0x1d);c.m[0x610c]=hp&255;c.m[0x610d]=hp>>8;c.x=0;c.call(0xa10d);return c.m[0x610c]|c.m[0x610d]<<8;}
export function sourceDeath(rom,back=false,mask=128,reward=1,types=[0,1,2,3,0,1,255,255],counts=[0,0,0,0]){
 const {m}=initializedBattle(rom,{formation:3,back,rows:[0,0,0,0],terrain:0}),c=m.c,trace=[];c.m.set(types,0x7da7);c.m.set(counts,0x7dd3);c.a=mask;
 const step=c.step.bind(c);let ticket=1;
 const snapshot=(frame,wait,done)=>{const b=Buffer.alloc(84);b.set(c.m.subarray(0x7300,0x7341));for(let i=0;i<13;i++)b[65+i]=c.m[0x7342+i*2]&31;b.set([+back,frame,wait,done],78);b.writeUInt16LE(ticket++,82);return b;};
 c.step=function(){if(this.pc===0xbc84||this.pc===0xbc87)trace.push(snapshot(37-this.m[0x90],this.pc===0xbc84?2:1,0));step();};
 m.call(reward?0xbb0a:0xbb5e);trace.push(snapshot(37,0,1));check(trace.length===75,'37 two-NMI death pictures');
 return {trace,types:Buffer.from(c.m.subarray(0x7da7,0x7daf)),counts:Buffer.from(c.m.subarray(0x7dd3,0x7dd7)),remaining:c.m[0x7dd2]};
}
export function commandCases(rom){const rows=[];
 for(const actor of [0,1,2,3])for(const defense of [0,1,63,127,128,255])for(const side of [0,128,255]){const row=commandCase(fightSeed({actor}),5);row.s[actor*64+35]=defense;row.s[actor*64+47]=0;row.s[actor*64+48]=side;rows.push({...row,tag:'guard-self-target'});}
 for(const r of originalFightCases(rom)){const row=commandCase(r.state);row.counters=r.counters;rows.push({...row,tag:'original-commands'});}
 for(const command of [4,5,6,7])for(const actor of [0,3,128,135])for(const status of [0,4,8,32,64,128]){const f=fightSeed({actor});f[1]=status;const row=commandCase(f,command);row.s[R.first]=1;rows.push({...row,tag:'dispatch-status'});}
 for(const status of [0,8,16,24,32,64,128])for(const hp of [1,900]){const f=fightSeed();f[66]=status;f.writeUInt16LE(hp,67);f[24]=f[29]=100;f[33]=0;rows.push({...commandCase(f),tag:'post-hit-status'});}
 for(const actor of [0,3,128,135])for(const status1 of [0,64,128,192])for(const status2 of [0,64,72,80,88,128,136,144,152,192,232])for(const original of [4,218]){
  const row=commandCase(fightSeed({actor}),original),a=row.s[R.actor]*64;row.s[a+1]=status1;row.s[a+2]=status2;row.s[a+44]|=original===218?16:0;row.s[a+47]=0;row.s[a+43]=205;rows.push({...row,tag:'execution-status-gates'});
 }
 for(const actor of [0,3,128,135])for(const mask of [0,128,16]){const row=commandCase(fightSeed({actor}),0);row.s[row.s[R.actor]*64+47]=mask;rows.push({...row,tag:'no-effect-target'});}
 for(const script of [0,1,2,3,4,5])for(const status of [72,136]){const row=commandCase();row.s[2]=status;row.s[R.script]=script;rows.push({...row,tag:'recovery-inherits-script'});}
 return rows;
}
export function retargetCases(){const rows=[];
 for(const enemy of [false,true])for(const blocked of [1,3,4,8])for(const status of [64,128,0])for(const cursor of [0,1,73,127,239,255]){
  if(!enemy&&blocked===8)continue;
  const row=commandCase(fightSeed({actor:enemy?0:128,target:enemy?128:0}));row.counters[1]=cursor;if(!enemy&&cursor&1)row.s[R.near]=128;
  for(let i=0;i<(enemy?8:4);i++){const at=(i+(enemy?4:0))*64;row.s[at+1]=i<blocked?status:0;row.s[at+2]=i<blocked&&!status?1:0;row.s[at+39]=17;}
  rows.push({...row,tag:'retarget-eligibility'});
  const running={...row,s:Buffer.from(row.s),f:Buffer.from(row.f),tag:'retarget-running'};running.f[134]=1;rows.push(running);
 }
 // All RNG cursor positions, including candidates above slot three and
 // cancellation/exhaustion. These are exact ROM executions, not a JS port.
 for(const enemy of [false,true])for(let cursor=0;cursor<256;cursor++){
  const row=commandCase(fightSeed({actor:enemy?0:128,target:enemy?128:0}));row.counters[1]=cursor;if(!enemy)row.s[R.near]=128;
  for(let i=0;i<(enemy?8:4);i++){const at=(i+(enemy?4:0))*64;row.s[at+1]=i<4?128:0;row.s.writeUInt16LE(i<4?0:900,at+3);}
  rows.push({...row,tag:'retarget-cursors'});
 }
 return rows;
}

// Independent inputs; expected selection and every side effect come from
// executing 9DE4, including A104/A30F and the complete physical consumer.
export function coverCase(target=0,knight=1){
 const row=commandCase(fightSeed({actor:128,target}));row.jobs=[0,0,0,0];row.jobs[knight]=7;
 row.s[R.near]=128>>target;row.s[target*64+1]|=1;
 for(let i=0;i<4;i++){row.s.writeUInt16LE(i===target?10:1000,i*64+3);row.s.writeUInt16LE(2000,i*64+5);row.s[i*64+51]=0xa1;}
 return row;
}
export function coverCases(){const rows=[];
 for(let t=0;t<4;t++)for(let k=0;k<4;k++)for(const rear of [0,1])for(const cursor of [0,73,239]){const r=coverCase(t,k);r.s[k*64+51]=0xa0|rear;r.counters[1]=cursor;rows.push({...r,tag:'cover-slot-row'});}
 for(let st=0;st<256;st++)for(const byte of [1,2]){const r=coverCase();r.s[64+byte]=st;rows.push({...r,tag:'cover-candidate-status'});}
 for(let st=0;st<256;st++)for(const byte of [1,2]){const r=coverCase();r.s[byte]=st;rows.push({...r,tag:'cover-protected-status'});}
 for(const hp of [[100,100,100,100],[100,101,101,101],[255,256,65535,65534],[0,0,0,0],[0,0,1,0]])for(const jobs of [[7,7,7,7],[0,7,7,7],[0,0,0,0]]){const r=coverCase();r.jobs=jobs;for(let i=0;i<4;i++)r.s.writeUInt16LE(hp[i],i*64+3);rows.push({...r,tag:'cover-hp-tie'});}
 for(let cursor=0;cursor<256;cursor++){const r=coverCase();r.s[66]=1;r.counters[1]=cursor;rows.push({...r,tag:'cover-jump-retarget'});}
 for(const actor of [0,3,128,135])for(const target of [0,2,128,130]){const r=commandCase(fightSeed({actor,target}));r.jobs=[0,7,0,0];r.s[R.near]=255;rows.push({...r,tag:'cover-source-sides'});}
 return rows;
}
