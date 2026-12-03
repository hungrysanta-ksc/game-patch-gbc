import fs from 'node:fs/promises';
import {ROOT,check} from './source.mjs';
export async function menuMotionCost(dir,symbols,rom){
 const text=await fs.readFile(dir+'/battle-party-video.lst','utf8'),anchor='ff3_party_refresh_present',m=text.match(/^\s+([0-9A-F]{8})\s+\d+ _ff3_party_refresh_present::/m);
 check(m,'Motion cost listing');const bank=symbols[anchor]>>>16,base=(symbols[anchor]&65535)-parseInt(m[1],16),sites=[];
 for(const name of ['ff3_party_oam','ff3_party_oam_v6','ff3_status_video_objects','ff3_live_stone_objects','ff3_party_actor_oam','ff3_party_actor_oam_v6','ff3_status_video_move_objects']){
  const re=new RegExp('^\\s+([0-9A-F]{8}) .*\\bld\\s+hl, #_'+name+'\\r?\\n\\s+([0-9A-F]{8}) .*\\bcall\\s+___sdcc_bcall_ehl$','gm');let n=0;
  for(const c of text.matchAll(re)){const at=base+parseInt(c[2],16),off=bank*16384+(at&16383),ld=bank*16384+((base+parseInt(c[1],16))&16383);check(rom[off]===0xcd&&rom.readUInt16LE(off+1)===symbols.__sdcc_bcall_ehl&&rom[ld]===0x21&&rom.readUInt16LE(ld+1)===(symbols[name]&65535),'Exact motion cost call '+name);sites.push({name:name.replace('party_actor_oam','party_oam').replace('status_video_move_objects','status_video_objects'),at,finish:at+3,bank});n++;}if(!/actor_oam|move_objects/.test(name))check(n,'Motion cost callee '+name);
 }
 return '\nlocal menuCostBank='+symbols._current_bank+'\nlocal menuCostSites={'+sites.map(s=>'{name="'+s.name+'",at='+s.at+',finish='+s.finish+',bank='+s.bank+'}').join(',')+'}\n'+await fs.readFile(ROOT+'/tools/menu-motion-cost.lua','utf8');
}
export function readMenuMotionCosts(log){
 const rows=[...log.matchAll(/menu-motion-cost:(\d+),(\d+),(\d+),(\d+):([a-z0-9_=,]+):([\d,]+)/g)].map(m=>({begin:+m[1],cycles:+m[2],rate:+m[3],frames:+m[4],costs:Object.fromEntries(m[5].split(',').map(p=>{const [k,v]=p.split('=');return[k,+v];})),waits:m[6].split(',').map(Number)}));
 const unique=[...new Map(rows.map(r=>[r.begin,r])).values()];check(unique.length,'Missing motion cost records');
 for(const r of unique)check(r.cycles===Object.values(r.costs).reduce((a,b)=>a+b,0)&&r.frames===r.waits.length&&r.rate>0,'Complete exclusive motion costs');
 return unique.map(r=>({frames:r.frames,ms:r.cycles*1000/r.rate,costs:Object.fromEntries(Object.entries(r.costs).map(([k,n])=>[k,n*1000/r.rate])),waitMs:r.waits.map(n=>n*1000/r.rate)}));
}
