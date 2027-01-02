import test from 'node:test';import assert from 'node:assert/strict';
import {input} from '../tools/source.mjs';
import {commandCase,coverCase,commitCommandLoadout,sourceCommand,sourceEnd,sourceDeath,sourceEndAnimation,sourceFieldDamage} from '../tools/battle-command-source.mjs';
import {fightSeed} from '../tools/battle-fight-source.mjs';
import {R,sourceResult,resultSeed} from '../tools/battle-result-source.mjs';
test('actual 9DE4 fight dispatcher produces hit count, lethal message, and staged death before graphics removal',async()=>{
 const {data}=await input(),f=fightSeed();f.writeUInt16LE(1,67);f[24]=f[29]=100;const r=sourceCommand(data,commandCase(f));
 assert.equal(r.ok,1);assert.equal(r.call[0],4);assert.equal(r.s[R.script],0);assert.ok(r.call[6]);assert.equal(r.s.readUInt16LE(259),0);assert.equal(r.s[257]&128,0);assert.ok(r.s[R.targetStatus]&128);assert.ok(r.f.subarray(139,149).includes(27));
 const commit=sourceResult(data,r.s,0,r.counters).state;assert.ok(commit[257]&128);assert.equal(sourceResult(data,commit,4).state[R.result],0);
 const removal=sourceDeath(data,false,128,1,[0,255,255,255,255,255,255,255]);commit.set(removal.types,R.types);commit[R.remaining]=removal.remaining;
 assert.equal(sourceResult(data,commit,4).state[R.result],64);assert.deepEqual([...removal.counts],[1,0,0,0]);
});
test('defeat waits for A and skips rewards/party export/row undo; it never requests field restore',async()=>{
 const {data}=await input(),e=sourceEnd(data,3,128,8);
 assert.deepEqual(e.map(x=>x.request),[1,2,3,7,8,10]);assert.equal(e[1].message,28);assert.equal(e[2].song,19);assert.equal(e[2].waitA,1);
});
test('0179 loss is an event continuation, while low-byte-only 0079 still restarts',async()=>{
 const {data}=await input();for(const id of [0x79,0x179]){const e=sourceEnd(data,id,128,8);assert.equal(e[2].waitA,+(id===0x79));assert.equal(e.at(-1).request,id===0x179?9:10);assert.equal(e.at(-1).result,id===0x179?0:128);}
});
test('9DE4 dispatches row changes after status gates and 88A4 undoes only the temporary battle orientation',async()=>{
 const {data}=await input();
 for(let a=0;a<4;a++)for(const cmd of [2,3])for(const back of [0,1])for(const status of [0,64,128]){
  const row=commandCase(fightSeed({actor:a}),cmd),at=64*a,save=Buffer.alloc(1024);
  row.s[at+47]=row.s[at+48]=0;row.s[at+1]=status;
  row.s[at+51]=0xa0|(3-cmd);row.loadout=Buffer.alloc(128);row.loadout[79]=0xf0|(3-cmd);
  save[527+at]=row.loadout[79]^back;
  const {s,call,ok,loadout}=sourceCommand(data,row),change=Number(!status);
  assert.equal(ok,1);assert.equal(call[0],change?cmd:0);assert.equal(call[6],change?cmd+0x39:255);
  if(change)assert.deepEqual([...call.subarray(1,6)],[a,255,0,128>>a,128>>a]);
  assert.equal(s[at+51],row.s[at+51]^change);assert.equal(loadout[79],row.loadout[79]^change);
  const after=commitCommandLoadout(save,loadout,a,call[0]);
  assert.equal(after[527+at],save[527+at]^change);
  for(let i=0;i<4;i++)if(i!==a)assert.equal(after[527+i*64],save[527+i*64]);
 }
});
test('9F87 supplies the self target and action name for run and Thief escape',async()=>{
 const {data}=await input();
 for(const cmd of [6,7]){
  const row=commandCase(undefined,cmd);
  row.s[47]=row.s[48]=0;
  const {s,call,ok}=sourceCommand(data,row);
  assert.equal(ok,1);assert.equal(s[R.result],2);
  assert.deepEqual([...s.subarray(46,49)],[cmd,128,0]);
  assert.equal(call[6],0x39+cmd);
 }
});
test('escape bypasses end message/rewards; 0173 and 0178 victory also bypass them but their ordinary IDs do not',async()=>{
 const {data}=await input();assert.deepEqual(sourceEnd(data,3,2,8).map(x=>x.request),[1,5,6,7,8,9]);
 for(const id of [0x73,0x78,0x173,0x178])assert.equal(sourceEnd(data,id,64).some(x=>x.request===4),id<256);
});
test('death sweep executes 37 original pictures with two waits, opposite directions and no credit for escape',async()=>{
 const {data}=await input();for(const back of [false,true]){
  const r=sourceDeath(data,back,255,1),run=sourceDeath(data,back,255,0);assert.equal(r.trace.length,75);assert.equal(r.trace[0][65],back?6:25);assert.equal(r.trace.at(-1)[65],back?31:0);assert.equal(r.remaining,0);assert.deepEqual([...r.counts],[2,2,1,1]);assert.deepEqual([...run.counts],[0,0,0,0]);
 }
});
test('unsupported target and ammunition consumers fail before original arithmetic/RNG',async()=>{
 const {data}=await input();for(const change of [r=>r.s[47]=255,r=>{r.s[257]=128;r.s[5*64+44]=135;},r=>r.f[128]=65,r=>r.s[49]=4,r=>r.s[46]=20]){
  const row=commandCase();change(row);const r=sourceCommand(data,row);assert.equal(r.ok,0);assert.deepEqual(r.s,row.s);assert.deepEqual(r.f,row.f);assert.deepEqual([...r.counters],row.counters);
 }
});
test('actual defeat graphics waits for fresh A except 0179; field HP decrements preserve a living member at 1 HP',async()=>{
 const {data}=await input();assert.deepEqual(sourceEndAnimation(data,3,128),{song:19,inputCalls:2,waits:2});assert.deepEqual(sourceEndAnimation(data,0x179,128),{song:19,inputCalls:0,waits:1});
 for(const hp of [0,1,2,255,256,65535])assert.equal(sourceFieldDamage(data,hp),hp<2?hp:hp-1);
});
test('physical retarget keeps old staged status/hit mask but calculates and displays the newly chosen enemy',async()=>{
 const {data}=await input();for(const [status1,status2]of [[128,2],[64,32],[0,1]]){
  const row=commandCase();row.s[257]=status1;row.s[258]=status2;row.s.writeUInt16LE(0,259);
  const r=sourceCommand(data,row);assert.equal(r.ok,1);assert.equal(r.call[2],130);assert.equal(r.call[4],32);assert.equal(r.call[5],128);assert.equal(r.s[47],32);assert.equal(r.f[138],2);assert.equal(r.f[108],130);
  assert.deepEqual([...r.s.subarray(R.targetStatus,R.targetStatus+2)],[status1,status2]);assert.equal(r.s.readUInt16LE(6*64+3),0);assert.equal(r.s.readUInt16LE(259),0);assert.notDeepEqual([...r.counters],row.counters);
 }
});
test('four unavailable party targets cancel, while the eight-enemy caller preserves its original four-slot exhaustion quirk',async()=>{
 const {data}=await input();for(const enemy of [false,true]){
  const row=commandCase(fightSeed({actor:enemy?0:128,target:enemy?128:0}));for(let i=0;i<(enemy?8:4);i++)row.s[(i+(enemy?4:0))*64+1]=128;
  const r=sourceCommand(data,row);assert.equal(r.ok,1);assert.equal(r.s[R.script],0);
  if(enemy){assert.equal(r.call[0],4);assert.equal(r.call[2],128);assert.equal(r.call[4],128);assert.equal(r.f[138],3);assert.equal(r.f[108],131);assert.equal(r.s.readUInt16LE(7*64+3),0);}
  else{assert.equal(r.call[0],0);assert.equal(r.call[2],255);assert.equal(r.f[139],26);assert.deepEqual(r.s.subarray(0,768),row.s.subarray(0,768));}
 }
});
test('a stale near-fatal flag does not invoke cover for dead, stone, jumping or confused targets',async()=>{
 const {data}=await input();for(const [one,two]of [[128,0],[64,0],[0,1],[0,32]]){
  const row=commandCase(fightSeed({actor:128,target:0}));row.s[R.near]=128;row.s[1]=one;row.s[2]=two;
  const r=sourceCommand(data,row);assert.equal(r.ok,1);assert.equal(r.call[2],two===32?0:1);
 }
 const noKnight=commandCase(fightSeed({actor:128,target:0}));noKnight.s[R.near]=128;const r=sourceCommand(data,noKnight);assert.equal(r.ok,1);assert.equal(r.call[0],4);assert.deepEqual([...r.cover],[0,0]);
});
test('all death/stone combinations lose, escape precedes defeat, and HP zero alone is not committed death',async()=>{
 const {data}=await input();for(let mask=0;mask<16;mask++){
  const s=resultSeed();for(let i=0;i<4;i++)s[i*64+1]=mask&(1<<i)?128:64;
  s[R.remaining]=0;assert.equal(sourceResult(data,s,4).state[R.result],128);
  s[R.result]=2;assert.equal(sourceResult(data,s,4).state[R.result],2);
  s[R.result]=0;s[R.remaining]=1;s[(mask%4)*64+1]=0;assert.equal(sourceResult(data,s,4).state[R.result],0);
 }
 const s=resultSeed();for(let i=0;i<4;i++){s[i*64+1]=0;s.writeUInt16LE(0,i*64+3);}assert.equal(sourceResult(data,s,4).state[R.result],0);
});

test('original Knight cover chooses maximum current HP with stable ties and restores full row byte',async()=>{
 const {data}=await input(),row=coverCase();row.jobs=[0,7,7,7];row.s.writeUInt16LE(1200,131);row.s.writeUInt16LE(1200,195);
 const r=sourceCommand(data,row);assert.deepEqual([...r.cover],[32,128]);assert.equal(r.call[2],0);assert.equal(r.call[4],32);assert.equal(r.call[5],128);assert.equal(r.f[138],2);assert.equal(r.s[179],161);assert.equal(r.s.readUInt16LE(3),10);assert.ok(r.s.readUInt16LE(131)<1200);assert.equal(r.f[139],82);
});
test('original cover gates combine target and Knight ailments without suppressing poison/small/frog',async()=>{
 const {data}=await input();for(const [one,two,yes]of [[0,0,true],[2,0,true],[8,0,true],[32,0,true],[1,0,false],[64,0,false],[128,0,false],[0,32,false],[0,64,false],[0,128,false]]){const row=coverCase();row.s[65]=one;row.s[66]=two;assert.equal(!!sourceCommand(data,row).cover[0],yes);}
 for(const [one,two]of [[64,0],[128,0],[1,1],[1,32]]){const row=coverCase();row.s[1]=one;row.s[2]=two;assert.equal(sourceCommand(data,row).cover[0],0);}
});
test('jumping Knight is selected before retarget, while lethal damage overwrites the cover message',async()=>{
 const {data}=await input(),jump=coverCase();jump.s[66]=1;const a=sourceCommand(data,jump);assert.deepEqual([...a.cover],[64,128]);assert.equal(a.f[138],0);assert.equal(a.s[115],160);assert.equal(a.s[51],161);
 const lethal=coverCase();lethal.s.writeUInt16LE(1,67);const b=sourceCommand(data,lethal);assert.deepEqual([...b.cover],[64,128]);assert.equal(b.f[139],26);assert.ok(b.f[163]&128);
});

test('264 enemy flight without a reserved target uses the 9F87 self slot on either outcome',async()=>{
 const {data}=await input();
 for(let i=0;i<8;i++)for(const chance of [0,100]){
  const row=commandCase(undefined,6),a=i+4,k=a*64;
  row.s[R.actor]=a;
  row.s[k+1]=row.s[k+2]=0;
  row.s[k+34]=chance;
  row.s.set([128+i,0,6,0,0],k+44);
  const {s,call,ok}=sourceCommand(data,row);
  assert.equal(ok,1);
  assert.deepEqual([...s.subarray(k+46,k+49)],[6,128>>i,128]);
  assert.deepEqual([...call.subarray(0,7)],[6,128+i,255,192,128>>i,128>>i,63]);
  assert.equal(s[R.escape],chance?128>>i:0);
 }
});
