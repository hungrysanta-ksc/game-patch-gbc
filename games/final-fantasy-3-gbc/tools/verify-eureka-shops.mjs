import {check} from './source.mjs';
import {stateCpu} from './state-source.mjs';

// The carried party always visits both pots, regardless of the number
// of casualties. Compare each effect separately with 3B, before trading.
export function auditShops({data,shot,party,atCell,lines,soundOrder,arrival='down-240'}){
 const start=party(arrival),objects=Buffer.from(shot(arrival).part1,'hex');
 const unlocked=(start[38]&7)===7;
 check(!!(start[191]&4)===unlocked&&!!(start[166]&2)!==unlocked&&
  objects[16]===248&&objects[32]===249&&objects[48]===(unlocked?250:0)&&
  objects[64]===(unlocked?0:49),'Eureka 9319 and B2FD, shop or hint');
 const c=stateCpu(data),m=c.m;
 c.banks=[58,59,62,63];m.set(start,0x6000);m[0x71]=63;
 c.call(0xb7b0);c.call(0xb5fc);
 atCell('eureka-revive',241,3,12);
 check(lines('eureka-revive')==='994'&&party('eureka-revive').equals(m.subarray(0x6000,0x6400)),'E8/DF pot');
 c.call(0xb881);c.call(0xb862);
 atCell('eureka-heal',241,15,12);
 check(lines('eureka-heal')==='995'&&party('eureka-heal').equals(m.subarray(0x6000,0x6400)),'D4/D5 pot');
 function stock(label,x,y,id){
  const list=label+'-list',p=0x50010+data.readUInt16LE(0x58410+2*id);
  const {count,type}=shot(list).flight;
  atCell(list,241,x,y);
  check(shot(label+'-desk').screen.oam.startsWith('4708e80f4710e90f4f08ea0f4f10eb0f'),'Four-part hand '+label);
  const shop=stateCpu(data);
  shop.m.set(data.subarray(p,p+9),0x7b00);shop.call(0xb220);
  check(type===data[p]&&count===shop.m.subarray(0x7b80,0x7b88).indexOf(0),'B220 '+label);
  return shop;
 }
 const shop=stock('eureka-magic',8,6,249),item=shop.m[0x7b80];
 shop.m[0x64]=0;shop.call(0xb281);
 const price=shop.m[0x7b90]+256*shop.m[0x7b98]+65536*shop.m[0x7ba0];
 const expected=party('eureka-magic-list'),after=party('eureka-magic-purchase');
 const bag=expected.subarray(192,224),slot=bag.indexOf(bag.includes(item)?item:0);
 check(slot>=0&&expected.equals(party('eureka-heal')),'Open slot and unchanged party before trading');
 expected[192+slot]=item;expected[224+slot]++;
 expected.writeUIntLE(expected.readUIntLE(28,3)-price,28,3);
 check(after.equals(expected),'B281 purchase preserves all other inventory and character bytes');
 if(unlocked)stock('eureka-summons',10,6,250);
 else{
  atCell('eureka-tip',241,10,6);
  check(lines('eureka-tip')==='829','F0 hint before all three switches');
 }
 atCell('eureka-switch',241,9,2);
 stock('eureka-hidden',30,5,248);
 check(after.equals(party('eureka-done')),'Passage and cancelled transaction preserve purchase');
 const cues=[[7,80],[7,81],[7,80],[7,9],[7,23],[7,5],[7,5],[7,5]];
 if(unlocked)cues.push([7,23]);
 soundOrder([...cues,[7,88],[7,88],[7,3],[7,23]]);
}
