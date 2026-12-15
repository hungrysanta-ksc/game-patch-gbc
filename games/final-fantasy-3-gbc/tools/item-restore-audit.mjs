import fs from 'node:fs/promises';
import {ROOT,check} from './source.mjs';

// Read-only whole CALL/return intervals, including bank trampolines. Exact
// linked opcodes anchor the hooks; neither the ROM nor emulated time changes.
export async function itemRestoreAudit(dir,symbols,rom,{cache=true}={}){
 const sites=[];
 for(const [file,anchor,names]of [
  ['battle-live-menu','ff3_live_menu_objects',['ff3_live_ui_restore','ff3_live_ui_menu','ff3_live_items_equipment','step','show']],
  ['battle-live-items','ff3_live_items_open',['ff3_live_item_open']],
 ]){
  const listing=await fs.readFile(dir+'/'+file+'.lst','utf8');
  const m=listing.match(new RegExp('^\\s+([0-9A-F]{8})\\s+\\d+ _'+anchor+'::','m'));
  check(m&&Number.isInteger(symbols[anchor]),'Item cost anchor '+anchor);
  const bank=symbols[anchor]>>>16,base=(symbols[anchor]&65535)-parseInt(m[1],16);
  for(const name of names){
   const banked=name.startsWith('ff3_');
   const re=banked?new RegExp('^\\s+([0-9A-F]{8}) .*\\bld\\s+hl, #_'+name+'\\r?\\n\\s+([0-9A-F]{8}) .*\\bcall\\s+___sdcc_bcall_ehl$','gm'):new RegExp('^\\s+([0-9A-F]{8}) .*\\bcall\\s+_'+name+'$','gm');
   let count=0;for(const call of listing.matchAll(re)){
    const at=base+parseInt(call[banked?2:1],16),offset=bank*16384+(at&16383);
    check(rom[offset]===0xcd,'Exact item cost CALL '+name);
    if(banked){const ld=bank*16384+((base+parseInt(call[1],16))&16383);check(rom.readUInt16LE(offset+1)===symbols.__sdcc_bcall_ehl&&rom[ld]===0x21&&rom.readUInt16LE(ld+1)===(symbols[name]&65535),'Exact item cost target '+name);}
    else{const target=listing.match(new RegExp('^\\s+([0-9A-F]{8})\\s+\\d+ _'+name+':','m'));check(target&&rom.readUInt16LE(offset+1)===base+parseInt(target[1],16),'Exact local item cost target '+name);}
    sites.push({name,at,finish:at+3,bank});count++;
   }check(count>0,'Item cost sites '+name);
  }
 }
 return '\nlocal itemRestoreCacheCheck='+cache+'\nlocal itemCostBank='+symbols._current_bank+'\nlocal itemCostSites={'+sites.map(s=>'{name="'+s.name+'",at='+s.at+',finish='+s.finish+',bank='+s.bank+'}').join(',')+'}\n'+await fs.readFile(ROOT+'/tools/item-restore-audit.lua','utf8');
}

export function readItemRestoreCosts(log){
 const rows=[...log.matchAll(/item-restore-cost:([a-z0-9_]+),(\d+),(\d+),(\d+),(\d+)/g)].map(m=>({name:m[1],mode:+m[2],begin:+m[3],cycles:+m[4],rate:+m[5]}));
 const unique=[...new Map(rows.map(r=>[r.name+':'+r.begin,r])).values()];
 for(const r of unique)check(r.cycles>0&&r.rate>0,'Invalid item cost clock');
 for(const name of ['ff3_live_ui_restore','ff3_live_ui_menu','ff3_live_items_equipment','ff3_live_item_open','step','show'])check(unique.some(r=>r.name===name),'Missing item restore costs '+name);
 return Object.fromEntries([...new Set(unique.map(r=>r.name))].map(name=>{const calls=unique.filter(r=>r.name===name);return [name,{calls:calls.length,ms:calls.map(r=>r.cycles*1000/r.rate),modes:calls.map(r=>r.mode)}];}));
}

export function checkItemRestoreCache(log,showHp=true){
 const m=[...log.matchAll(/item-restore-cache:(\d+),(\d+),(\d+),(\d+)/g)].at(-1);
 check(m,'Missing live item UI backup observations');
 const [opens,restores,repeated,faults]=m.slice(1).map(Number);
 // B4F7 asks for an early HP restore only for 166..168. The three
 // subsequent exits repeat it for medicine, never for other targets.
 check(opens===5&&restores===opens&&repeated===(showHp?3:0)&&!faults,'Exact live UI snapshot/restore and duplicate close '+m[0]);
 return {opens,restores,repeated,faults,bytesPerOpen:1280};
}
