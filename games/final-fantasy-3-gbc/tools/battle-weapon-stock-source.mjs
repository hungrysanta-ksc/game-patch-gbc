import {battleCpu} from './battle-placement-source.mjs';
import {sourceInitialState} from './state-source.mjs';
import {sourceEquipmentStats} from './battle-equipment-source.mjs';
import {commandCase} from './battle-command-source.mjs';
import {fightSeed} from './battle-fight-source.mjs';
import {check} from './source.mjs';
export function sourceWeaponStock(rom,state){
 check(state.length===192,'Weapon stock ABI');const c=battleCpu(rom,0x1a);
 c.m.set(state.subarray(0,64),0x6100);c.m.set(state.subarray(64,128),0x6200);c.m.set(state.subarray(128),0x7575);
 c.m.set([0,0x61,0,0x62,0x75,0x75],0x57);c.m.set([0x75,0x75],0x6e);c.a=0;c.call(0xa2bc);
 return Buffer.concat([Buffer.from(c.m.subarray(0x6100,0x6140)),Buffer.from(c.m.subarray(0x6200,0x6240)),Buffer.from(c.m.subarray(0x7575,0x75b5))]);
}
export function weaponStockSeed(rom,right=74,left=79,quantity=1){
 const g=sourceInitialState(rom),s=Buffer.concat([g.subarray(256,320),g.subarray(512,576),Buffer.alloc(64)]);
 s[0]=21;s[1]=30;s[16]=50;s.set([right,quantity,left,quantity],67);
 s[128+44]=0;s[128+3]=0xe8;s[128+4]=3;s[128+5]=0xe8;s[128+6]=3;
 return sourceEquipmentStats(rom,s);
}
export function weaponStockCases(rom){const rows=[];
 for(const pair of [[74,79],[79,74],[65,0],[0,65],[65,65]])for(let q=0;q<256;q++){
  rows.push({state:weaponStockSeed(rom,...pair,q),tag:'quantity-boundary'});
 }
 // Source order matters for malformed arrow+shuriken flags, and quantity 0
 // wraps to 255. These are function boundaries, not normal-play claims.
 for(const flags of [[4,4],[4,0],[0,4]])for(const q of [0,1,2,3]){
  const s=weaponStockSeed(rom,65,65,q);s[177]=flags[0];s[178]=flags[1];rows.push({state:s,tag:'ordered-debits'});
 }
 const s=weaponStockSeed(rom);s[172]=128;rows.push({state:s,tag:'enemy-does-not-consume'});
 return rows;
}
export function weaponCommandCases(rom){const rows=[];
 for(const actor of [0,3])for(const pair of [[74,79],[79,74],[65,0],[0,65],[65,65]])for(const q of [0,1,2,20])for(const status of [[0,0],[32,0],[8,0],[40,0],[0,32],[128,0],[64,0],[0,128]]){
  const seed=weaponStockSeed(rom,...pair,q),row=commandCase(fightSeed({actor,target:status[1]===32?1:128}));
  const p=actor*64,r=seed.subarray(128);r[44]=actor;r[1]=status[0];r[2]=status[1];r[43]=100;
  r.set(row.s.subarray(p+46,p+49),46);row.s.set(r,p);row.loadout=Buffer.from(seed.subarray(0,128));row.f[128]=pair[0];row.f[129]=pair[1];row.jobs=[0,0,0,0];row.jobs[actor]=21;
  rows.push({...row,tag:'physical-stock-command'});
 }
 return rows;
}
