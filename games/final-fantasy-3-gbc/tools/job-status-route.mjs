import {check} from './source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {motionRngTable} from './battle-motion-sprites.mjs';
import {sourceResult} from './battle-result-source.mjs';
import {sourceTurn,turnSeed,TURN} from './battle-turn-source.mjs';

export const statusCases=[
 ['poison-hit','8',2,152],['poison-sleep','8',2,152],
 ['dead-row','row',128,0],['stone-steal','14',66,0],['sleep-charge','15',0,144],
 ['paralysis-terrain','11',0,80],['confused-terrain','11',0,32],
 ['toad-jump','8',32,0]
].map(([id,token,first,second])=>({id,token,first,second}));

const bytes=v=>Buffer.from(v,'hex');
// Drive 34/9DE4 directly on the actual post-hit WRAM snapshot. These
// paths dispatch 0, 1, or the rejected A9D8 before any targeting helper.
function dispatch(rom,shot){
 const s=bytes(shot.records),rng=bytes(shot.rng),c=battleCpu(rom,0x1a),m=c.m;
 c.call(0x8213);
 m.set(s.subarray(0,768),0x7575);
 m.set([0,0x61,0,0x62,0x75,0x75,0x75,0x76],0x57);
 m.fill(255,0x78da,0x78ee);
 m.set(s.subarray(808,816),0x7da7);m.set(s.subarray(800,808),0x7ec4);
 m[0x78d5]=s[824];m[0x78d3]=s[816];m[0x78ba]=s[818];m[0x7cec]=s[823];m[0x7ed8]=s[819];
 m[0x7acb]=0;m.set(motionRngTable(rom,rng[0]*2),0x7be3);m.set(rng.subarray(1),0x15);
 c.call(0x9de4);
 return {records:Buffer.from(m.subarray(0x7575,0x7875)),script:m[0x78d5],
  call:Buffer.from([m[0x7ec2],m[0x78d6],m[0x78d8],m[0x7e9a],m[0x7e99],m[0x7e9b],m[0x78d7],m[0x78d9],m[0x7e1f],m[0x7e20],m[0x7ceb]]),
  counters:Buffer.from(m.subarray(0x15,0x18)),messages:Buffer.from(m.subarray(0x78da,0x78ee))};
}

function compare(rom,start,action){
 const src=dispatch(rom,start),r=bytes(action.records);
 check(r[820]===0&&r.subarray(0,768).equals(src.records),'9DE4 action records');
 check(bytes(action.call).equals(src.call)&&r[824]===src.script,'9DE4 effect, mask, labels or script');
 check(bytes(action.messages).equals(src.messages)&&bytes(action.rng).subarray(1).equals(src.counters),'9DE4 messages or recovery RNG');
}

// BA41 and 9777 both affect the next 9DE4, especially when the first
// member is asleep and the current script is still the poison caller.
function followPoison(rom,get,next,q,sleeperFirst){
 const again=get('requeued'),first=get('follow-'+(q.serial+1)),back=get('return');
 const s=turnSeed(1),rng=bytes(again.rng),table=motionRngTable(rom,rng[0]*2);
 s.set(bytes(again.records));
 for(let i=0;i<4;i++)s[TURN+13+i]=bytes(again.canonical)[280+i*64];
 const order=sourceTurn(rom,s,rng.subarray(1),table);
 check(s[824]===5&&bytes(next.records)[824]===5&&
  bytes(first.order).subarray(0,9).equals(order.state.subarray(TURN,TURN+9)),'BA41/9777 second queue');
 const trace={secondSerial:first.serial,secondScript:bytes(first.records)[824],secondEffect:bytes(first.call)[0],returnSerial:back.serial};
 check(back.serial>first.serial&&back.turn===1&&back.mode===1,'Missing third menu');
 if(!sleeperFirst){
  // A229 shortens sleep by one step on hit. This command previously
  // blocked the action owner while publishing the changed party pose.
  const hit=get('follow-'+(q.serial+2)),after=get('follow-'+(q.serial+3));
  const old=bytes(first.records),r=bytes(hit.records),call=bytes(hit.call);
  check(trace.secondEffect===4&&trace.secondScript===0&&old[820]===4&&r[820]===5&&call[0]===4&&call[2]===0&&call[6]>0&&
   old[2]===0x90&&r[2]===0x88&&r.readUInt16LE(3)<old.readUInt16LE(3),'Expected A229 hit before sleep action');
  const committed=sourceResult(rom,r,0);
  check(committed.ok&&after.serial<back.serial,'Hit or status did not advance');
  compare(rom,{records:committed.state.toString('hex'),rng:hit.rng},after);
  return {...trace,hitSerial:hit.serial,hitTarget:call[2],hitHP:r.readUInt16LE(3)};
 }
 check(bytes(first.order)[0]===0,'Sleep must lead next queue');
 const start={records:again.records,rng:Buffer.concat([rng.subarray(0,1),order.counters]).toString('hex')};
 compare(rom,start,first);
 check(first.phase===2&&trace.secondEffect===1&&trace.secondScript===5,'Sleep caller stuck after poison');
 return trace;
}

export function checkStatus(rom,probe,{get,executed,q,next,cmd,requested,screens}){
 const {first,second}=probe;
 const hit=executed[executed.indexOf(q)-1],staged=get('staged'),committed=get('committed');
 check(hit&&q.serial===next.serial,'Expected the controlled action to close its queue');
 const initial=bytes(hit.records),stage=bytes(staged.records),prev=bytes(committed.records),r=bytes(q.records),end=bytes(next.records);
 check(hit.serial===staged.serial&&staged.serial===committed.serial&&committed.serial+1===q.serial&&
  initial[820]>=4&&bytes(hit.call)[2]===0&&hit.phase===1&&committed.phase===2,'Enemy hit and 9369 commit order');
 const applied=sourceResult(rom,stage,0);
 check(applied.ok&&prev.equals(applied.state)&&hit.rng===staged.rng&&staged.rng===committed.rng,'9369 full commit or RNG');
 check(bytes(hit.order)[hit.serial]===0&&stage[784]===first&&stage[785]===second&&prev[1]===first&&prev[2]===second,'Staged or committed condition');
 check(initial[46]===cmd&&prev[46]===(second&32?0:cmd)&&initial[47]===prev[47]&&initial[48]===prev[48],'Reservation or BC62 mask');
 if(cmd===11)check(prev[47]===255&&prev[48]===192,'Missing group target before 9DE4');
 if(second&32)check(!(prev[44]&24)&&r[47]===255&&r[48]===192&&end[46]===4&&[16,32,64,128].includes(end[47])&&!end[48],'Confusion target persistence or next auto command');
 compare(rom,committed,q);
 const poison=turnSeed(4);poison.set(r);
 const after=sourceTurn(rom,poison);
 check(end.subarray(1,7).equals(after.state.subarray(1,7))&&!!after.ok===probe.id.startsWith('poison-'),'BA41 HP, status or poison suppression');
 check((first&128)?!end.readUInt16LE(3):end.readUInt16LE(3)>0,'Death HP');
 check(bytes(next.ui)[0]===(first===32?0:1)&&!bytes(next.hidden)[0],'Missing next selectable member');
 const game=bytes(hit.canonical);
 for(const v of [q,next]){
  const rec=bytes(v.records),party=bytes(v.canonical);
  check(party.subarray(192,256).equals(game.subarray(192,256))&&rec.subarray(7,15).equals(initial.subarray(7,15)),'Cancelled command changed bag or MP');
  check(rec[39]===initial[39]&&rec[51]===initial[51]&&party[527]===game[527]&&!(rec[2]&1),'Charge, row change or takeoff despite status');
 }
 check(!screens.some(v=>['job-takeoff','job-landing','job-pose-'+q.serial].includes(v.label)),'Unexpected job pose');
 const call=bytes(q.call);
 const result={actor:0,status:probe.id,job:requested.job,command:cmd,effect:call[0],serial:q.serial,
  name:call[6],subName:call[7],target:call[2],mask:call[4],script:r[824],inventoryUnchanged:true,mpUnchanged:true,
  condition:[first,second],after:[end[1],end[2]],hp:prev.readUInt16LE(3),nextHP:end.readUInt16LE(3),nextActor:bytes(next.ui)[0]};
 if(probe.id.startsWith('poison-'))Object.assign(result,followPoison(rom,get,next,q,probe.id==='poison-sleep'));
 return result;
}
