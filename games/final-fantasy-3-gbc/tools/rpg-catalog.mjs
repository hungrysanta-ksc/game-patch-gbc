import {check,hash} from './source.mjs';
import {itemUseTables,compiledItemUseTables} from './battle-item-use-source.mjs';
import {statusCastTables} from './battle-status-cast-source.mjs';
import {offset} from './render-budget-source.mjs';
import {sourceMagicTargetMode} from './battle-select-source.mjs';

// Capability of the current party-item renderer, NOT all source-legal actions.
// Guard each path by the expected spell, effect and body. A shared effect
// alone cannot authorize another item, an enemy target or an animation.
const integrated = [
  [166,63,24], [167,63,24], [168,64,20], [169,25,5,5],
  [170,18,6], [174,40,6], [175,53,6]
];
export function liveItemIds(rom) {
  const {itemSpells,properties}=statusCastTables(rom);
  return integrated.map(([id,spell,effect,body=0])=>{
    const p=properties.subarray(spell*8,spell*8+8);
    check(itemSpells[id-152]===spell && p[4]===effect && p[6]===body &&
      (id!==169 || (p[3]===128 && p[5]===0xb4)), 'Unverified live item linkage '+id);
    return id;
  });
}
// Additional original callers. Keep these out of the episode preset list:
// weapon identity changes A65E's hit count and the bag return semantics.
export function sharedCalls(rom) {
  const {tables:t}=itemUseTables(rom);
  return [[4,32],[18,28],[184,32],[193,30],[194,33],[195,51],[20,52],
    [22,37],[26,37],[43,49],[177,35],[178,36],[179,37],[180,14],[181,29],[182,21],[183,7],[187,22]].map(([id,spell])=>{
    const actual=id<87?t.weapons[id*8+4]&127:t.itemSpells[id-152];
    const p=t.spells.subarray(spell*8,spell*8+8),heal=spell===52;
    const automatic=spell===7||spell===22,mode=sourceMagicTargetMode(rom,spell);
    const damage=[7,14,21,28,29,35,36,37,49].includes(spell);
    check(actual===spell&&p[4]===(heal?1:damage?0:4)&&(!damage||p[3]===(spell===28?5:0))&&p[6]===(spell===7?2:spell===22?1:0)&&(spell!==22||p[3]===128)&&
      (automatic?mode.kind==='automatic-enemies':mode.flags===(heal?3:spell===28?0:1)),'Shared item caller '+id);
    return {id,spell,side:automatic?'enemy':'both'};
  });
}
export function liveItemMacro(rom) {
  const calls=sharedCalls(rom),ids=calls.filter(c=>c.side!=='enemy').map(c=>c.id);
  const macro=(name,list)=>'#define '+name+'(id) ('+list.map(id=>'(id)=='+id).join('||')+')\n';
  return macro('LIVE_PARTY_ITEM',liveItemIds(rom))+macro('LIVE_SHARED_ITEM',ids)+
    macro('LIVE_ENEMY_ITEM',calls.filter(c=>c.side!=='party').map(c=>c.id).concat([166,167]));
}

export function itemTarget(property) {
  if(!(property&24))return {input:'no-cursor'};
  if(property&64)return {input:'automatic-enemies'};
  return {input:'cursor',initial:property&128?'party':'enemy',selectorFlags:
    ((property&32)?0:1)|((property&128)?2:0)};
}
function ref(rom,bank,cpu,length) {
  const start=offset(bank,cpu);
  return {bank,cpu,offset:start,length,sha256:hash(rom.subarray(start,start+length))};
}

// Same calculation boundaries as validStatusCast for a party item, before
// dynamic target eligibility, bag, ailment, undead and caller-specific checks.
function kernel(id,bytes) {
  const effect=bytes[4];
  if(effect===0)return bytes[3]?'elemental-status':'elemental';
  if(effect===24 && id===63)return 'healing';
  if(effect===1 && id===52)return 'healing';
  if(effect===20 && id===64)return 'party-restore';
  if(effect>=4 && effect<=7 && (effect!==5||bytes[3]===128))return 'status';
  return null;
}
export function itemCatalog(rom,bindings,entries) {
  const {tables:t}=itemUseTables(rom),{properties,itemHits}=statusCastTables(rom);
  const {usable,flags,checks,provenance}=compiledItemUseTables(rom);
  const live=new Set(liveItemIds(rom));
  const shared=new Map(sharedCalls(rom).map(c=>[c.id,c.side]));
  const spells=Array.from({length:properties.length/8},(_,id)=>{
    const bytes=properties.subarray(id*8,id*8+8);
    const original=sourceMagicTargetMode(rom,id),target=itemTarget(bytes[5]);
    const mode={'no-cursor':'no-selector',cursor:'manual','automatic-enemies':'automatic-enemies'};
    check(original.kind===mode[target.input] && original.flags===(target.selectorFlags??null),
      'Original target selector mismatch '+id);
    return {id,source:ref(rom,0x30,0x98c0+id*8,8),effect:bytes[4],property:bytes[5],target,
      body:bytes[6],itemKernel:kernel(id,bytes),users:[]};
  });
  const items=[],effects=new Map();
  for(let id=1;id<200;id++){
    const weapon=id<87;
    if(!weapon&&id<152)continue;
    const key=(weapon?'weapon:':'item:')+id;
    // 35/B4F7 reads FF as a menu index. 31/A65E masks weapon bit 7
    // before comparing with 7F. Never turn FF into an executable spell.
    const raw=weapon?t.weapons[id*8+4]:t.itemSpells[id-152];
    const index=weapon?raw&127:raw;
    const spell=index===127?null:spells[index];
    check(spell!==undefined,'Dangling spell for '+key);
    const jobs=Array.from({length:22},(_,j)=>j).filter(j=>usable[j*256+id]);
    const name=bindings?.entries?.[id],sourceName=entries?.[0x400+id];
    const reviewed=!!(name?.reviewed && name.id===id && typeof name.ko==='string' &&
      sourceName?.sha256 && sourceName.sha256===name.sourceSha256);
    const source=weapon?ref(rom,0x30,0x9400+id*8,8):ref(rom,0x2e,0x91a0+id-152,1);
    const hits=weapon?1:id<166?0:itemHits[id-166];
    const item={key,id,source,reviewed,name:reviewed?name.ko:null,raw,spell:spell?.id??null,
      jobs,hits,menuProperty:flags[id],target:itemTarget(flags[id]),partyRenderer:live.has(id),
      normalPlay:'unverified'};
    if(id>=166)item.hitsSource=ref(rom,1,0xa35e+id-166,1);
    if(spell){
      spell.users.push(key);
      if(!effects.has(spell.effect))effects.set(spell.effect,{id:spell.effect,spells:new Set(),users:[]});
      const group=effects.get(spell.effect);
      group.spells.add(spell.id);
      group.users.push(key);
    }
    item.blockers=[];
    if(!reviewed)item.blockers.push('name');
    if(!spell)item.blockers.push('no-spell');
    else if(!spell.itemKernel)item.blockers.push('kernel');
    item.sharedTarget=shared.get(id)??null;
    if(!item.partyRenderer&&!item.sharedTarget)item.blockers.push('presentation');
    item.revision=hash(JSON.stringify([item.source.sha256,spell?.source.sha256,jobs,hits,flags[id],item.name]));
    items.push(item);
  }
  const groups=[...effects.values()].sort((a,b)=>a.id-b.id).map(g=>({...g,spells:[...g.spells]}));
  const summary={slots:items.length,weapons:items.filter(i=>i.id<87).length,
    itemSlots:items.filter(i=>i.id>=152).length,checks,references:items.filter(i=>i.spell!==null).length,
    linkedSpells:spells.filter(s=>s.users.length).length,effects:groups.length,targetChecks:spells.length,
    reviewed:items.filter(i=>i.reviewed).length,partyRenderers:live.size};
  return {schema:1,scope:'Item-use links only. Flags, kernels and live display are separate from normal play.',
    romSha256:hash(rom),provenance,summary,items,spells,effects:groups};
}
