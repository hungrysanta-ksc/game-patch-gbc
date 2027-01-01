import test from 'node:test';
import assert from 'node:assert/strict';
import {conversion,counter,instrument,report} from '../tools/audio-budget.mjs';

test('count repeated pitch/level only, never commands with retrigger side effects',()=>{
 const c=counter();
 c.afterTick({writes:[[0x4003,0],[0x4011,0x7f],[0x4011,0]]});
 for(const r of [3,8,12,13,4,19])c.onWrite(r,128);
 c.next();
 for(const r of [3,8,12,13,4,19])c.onWrite(r,128);
 c.next();
 c.onWrite(3,128);c.next();c.next();
 assert.deepEqual(c.stats,{events:4,empty:1,writes:13,maxWrites:6,repeat:5,triggers:4,
  dacOff:0,dacOn:0,source:3,direct:2,nonzero:1,volumeTriggers:2,sparseEvents:2});
});

test('DAC changes need a previous value, invalid registers and packet overflow fail',()=>{
 const c=counter();
 for(const v of [0,0,8,7,1])c.onWrite(2,v);
 assert.equal(c.stats.dacOff,1);
 assert.equal(c.stats.dacOn,1);
 assert.throws(()=>c.onWrite(5,0),/register/);
 assert.throws(()=>c.onWrite(2,256),/register/);
 for(let i=0;i<19;i++)c.onWrite(2,0);
 assert.throws(()=>c.next(),/overflow/);
});

const dump=['spell','wipe'].map(name=>
 'apu-cost:'+name+',8388608;1,2,3,4,5,6,7,8,9,1,1,1,0,0,0,1,1;1,0,0,0,0,0,0,1,1,0,0,0,0,0,0,0,0\n'+
 'pace-producer:'+name+',8388608,1,45,1,1,3,0,1,3,1,4,0,1\n').join('');
test('take last complete dump, reconcile each clock and write with independent cadence',()=>{
 const r=report(dump.slice(30)+dump);
 assert.equal(r.spell.vm.packets,1);
 assert.equal(r.wipe.sweepOrRestore.empty,1);
 assert.equal(r.wipe.vm.peakPartsMs.scripts,r.wipe.vm.partsMs.scripts);
 assert.throws(()=>report(dump.replace('45,1','44,1')),/Cadence/);
 assert.throws(()=>report(dump.replace('45,1','45,2')),/Cadence/);
 assert.throws(()=>report(dump.replace('2,3,4','2,0,4')),/markers/);
 assert.throws(()=>report(dump.replace('8388608','1234')),/Clock/);
});

test('reject stale linked sites and ignore coincidental byte patterns outside CALLs',()=>{
 const names={engine_tick:0x84100,music_update:0x84200,audio_tick:0x84300,backend_flush:32,
  output:40,script_tick:0x84400,envelope_tick:0x84500,engine_advance:0x84600};
 const noi=Object.entries(names).map(([n,a])=>'DEF _ff3_'+n+' 0x'+a.toString(16)).join('\n');
 const rom=Buffer.alloc(9*16384);
 const put=(off,name)=>{
  const p=8*16384+off;
  rom[p]=205;rom.writeUInt16LE(names[name]&65535,p+1);
  return off.toString(16)+' call _ff3_'+name;
 };
 const control=['300 _ff3_audio_tick::',put(0x301,'engine_advance'),put(0x310,'script_tick'),
  put(0x320,'script_tick'),put(0x330,'envelope_tick')].join('\n');
 const music=['200 _ff3_music_update::',put(0x205,'script_tick'),put(0x215,'envelope_tick')].join('\n');
 put(0x500,'script_tick');
 const run=()=>instrument('local function profile(k,v,old,now)\nfor name,row in pairs(producer)',noi,rom,'SITES',control,music);
 assert.match(run(),/tracePacket/);
 rom[8*16384+0x206]=255;
 assert.throws(run,/Linked CALL/);
});

test('conversion validation checks both linked data and output range',()=>{
 const rom=Buffer.alloc(7*16384),table=Buffer.alloc(4128);
 table[0]=1;
 assert.throws(()=>conversion(table,rom),/Linked bank/);
 table.copy(rom,6*16384);
 assert.throws(()=>conversion(table,rom),/Pitch conversion/);
});
