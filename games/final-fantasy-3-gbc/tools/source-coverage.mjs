// All source IDs survive import. Static presence, a recorded call and a
// normal-play verdict are different facts. No game assets go in this index.
import {check,hash} from './source.mjs';
import {stateCpu,segment} from './state-source.mjs';
import {makeMapAssets} from './map-assets.mjs';
import {placement} from './object-assets.mjs';
import {treasureCatalog} from './treasure-source.mjs';
import {surfaceShopKey} from './ur-town.mjs';
import {engineScenarios} from './engine-fixtures.mjs';
import {extractText} from './text-source.mjs';

export function array(header,name,width=0,short=false){
 const suffix=width?'['+width+']':'';
 const raw=header.split(name+'[]'+suffix+'={');
 check(raw.length===2,'Missing or duplicate '+name);
 const body=raw[1].split('};')[0];
 check(/^[\d,{}\s]+$/.test(body),'Invalid initializer '+name);
 const rows=JSON.parse('['+body.replaceAll('{','[').replaceAll('}',']')+']');
 check(rows.every(r=>width?Array.isArray(r)&&(r.length===width||short&&r.length<=width)&&r.every(Number.isInteger):Number.isInteger(r)),name+' width');
 return rows;
}
const prop=(world,map)=>(world?256:0)+map;
const roomKey=(world,map)=>(world===4?512:world?256:0)+map;
const uniq=a=>[...new Set(a)];
const eventKey=(event,index)=>'F7:'+event+':'+index;
const groupKey=(page,id)=>'group:'+page+':'+id;
const paired=(actual,expected)=>JSON.stringify(actual)===JSON.stringify(expected);

export function matchSites(calls,sites,table){
 check(sites.length===table.length,'Event directory length');
 const keys=new Set();
 for(const [i,t] of sites.entries()){
  const c=calls.find(c=>c.event===t.event&&c.index===t.index);
  const key=eventKey(t.event,t.index);
  // Events 102 and 106 have multiple calls. An operand or formation
  // alone cannot identify the suspension PC. D219 resumes after F7 xx.
  check(c&&!keys.has(key)&&c.candidates[t.world]===t.formation,'F7 identity '+key);
  const pc=c.offset+2-0x58010;
  check(paired(table[i],[t.event,t.index,t.world,t.formation&255,pc&255,pc>>8,t.map,t.npc,t.background]),'F7 directory '+key);
  keys.add(key);
 }
 return calls.map(c=>({...c,site:sites.find(t=>t.event===c.event&&t.index===c.index)}));
}

// Test harness records are observations of that exact cartridge only.
// Never upgrade a second cartridge, a menu capture or a scripted defeat
// to a verified victory. Previous runs require their own cartridge bytes.
export function observation(boot,q,bytes,current){
 const digest=hash(bytes);
 check(boot.romSha256===digest&&q.romSha256===digest&&q.home===boot.home&&q.done&&q.boots===1,'Run identity/completion');
 const returns=q.shots.filter(s=>s.label==='return');
 check(returns.length<=q.entries.length&&returns.every((s,i)=>s.formation===q.entries[i].formation&&s.frames>q.entries[i].frames&&
  (!q.entries[i+1]||s.frames<q.entries[i+1].frames)),'Run battle order');
 const proof=[];
 const at=name=>q.storyShots.find(s=>s.label===name);
 const boss=q.entries.findIndex(t=>t.formation===381);
 if(boss>=0&&at('odin-before')&&at('odin')){
  const before=at('odin-before'),first=at('odin-text-0'),reward=at('odin-end-text-0'),after=at('odin');
  const count=(s,id)=>{
   const a=Buffer.from(s.state,'hex');check(a.length===1024,'Campaign state size');
   return a.subarray(192,224).reduce((n,v,i)=>n+(v===id?a[224+i]:0),0);
  };
  check(before.frames<first.frames&&first.frames<q.entries[boss].frames&&returns[boss]?.result===64&&
   reward.frames<after.frames&&first.text===62&&reward.text===145&&
   count(first,165)===count(before,165)+1&&count(after,165)===count(before,165)&&
   count(after,220)===count(before,220)+1&&!(Buffer.from(before.state,'hex')[38]&1)&&
   (Buffer.from(after.state,'hex')[38]&1),'Odin event 87 inventory and switch');
  proof.push('route:odin');
 }
 return {proof,sha256:digest,current:digest===current,first:q.storyShots[0].label,last:q.storyShots.at(-1).label,
  inputOnly:q.inputOnly===true,frames:q.frames,stack:q.stack?.untouched,
  battles:q.entries.map((t,i)=>({id:t.formation,frame:t.frames,result:returns[i]?.result??null}))};
}

// Verify optional dungeons independently of the paired allowlist. Reuse
// 3A/918A's transient map workspace then execute E2AF for each door.
export function optionalRoutes(rom,registry,rooms,doors,sites,bindings){
 const {groups:g}=makeMapAssets(rom,{verify:false}),cpu=stateCpu(rom),m=cpu.m;
 const specs=[
  ['bahamut','바하무트 동굴',0,17,[156,165,166],74,86,206],
  ['bahamut-east','바하무트 동굴 반대편',0,3,[167],74,86,206],
  ['leviathan','도르의 호수 · 리바이어선',0,2,[151,153,154,155],88,84,213],
  ['odin','사로니아 지하 · 오딘',4,25,[224,225,227,228,34],87,381,220]
 ];
 const condition=(kind,id,event)=>registry.conditions.some(t=>t.family===kind&&t.id===id&&t.clauses?.some(v=>v.result===event));
 const hasRoom=(w,n)=>rooms.some(([world,id])=>w===world&&n===id);
 return specs.map(([key,name,world,gate,path,event,formation,award])=>{
  const entry=rom[(world?0x850:0x810)+gate],steps=[];
  check(entry===path[0],'Entrance '+key);
  for(const [j,map] of path.entries()){
   const index=prop(world,map),p=g.properties[index],layout=g.layout[g.selection[index][0]];
   cpu.banks=[58,59,62,63];m.set(layout,0x7400);m.set(p,0x780);m.fill(255,0x6040,0x6080);
   m[0x78]=world;m[0x48]=map;cpu.call(0x918a);
   const next=path[j+1];
   if(next===undefined){
    if(event===74){
     check(layout.some((_,i)=>{const b=m[0x500+m[0x7400+i]];return (b&240)===240&&m[0x720+(b&15)]===45;})&&condition('trigger',45,event),'Bahamut floor');
    }else{
     const npc=event===88?69:205;
     check(placement(rom,p[4]).data.some((v,i)=>i%4===0&&v===npc)&&condition('npc',prop(world,npc),event),'Boss NPC '+key);
    }
    break;
   }
   const candidates=[];
   for(let i=0;i<1024;i++)if(layout[i]>=112&&layout[i]<=119){
    m[0x45]=m[0x500+m[0x7400+i]];segment(cpu,0xe2af,0xe2b9);
    if(m[0x48]===next)candidates.push([i%32,i>>5]);
   }
   check(candidates.length,'Door '+map+' to '+next);
   steps.push({map,next,candidates,registered:candidates.some(([x,y])=>doors.some(d=>paired(d,[world,map,x,y,next])))});
  }
  // C911 trigger 9 supplies FB 02 before entering the lake.
  if(event===88)check(condition('trigger',9,26)&&registry.events[26].commands.some(c=>c.op===251&&c.operand===gate),'Lake gate');
  const ops=registry.events[event].commands,i=ops.findIndex(t=>t.op===247);
  const give=ops.findIndex(t=>t.op===246&&t.operand===award);
  check(i>=0&&ops[i].operand+(world?256:0)===formation&&give>=0,'Boss command '+event);
  if(event!==74)check(ops.slice(0,i).some(t=>t.op===246&&t.operand===165)&&
   ops.slice(i+1,give).some(t=>t.op===231&&t.operand===165),'Reserved reward slot '+key);
  const texts=ops.filter(t=>t.op===241&&t.operand).map(t=>t.operand);
  const missing=path.filter(n=>!hasRoom(world,n)),site=sites.find(t=>t.event===event&&t.index===i);
  const missingText=texts.filter(n=>!bindings.has(n));
  return {key,name,world,gate,path,steps,missing,event,index:i,formation,award,beforeBattle:give<i,
   texts,missingText,registered:!missing.length&&steps.every(t=>t.registered)&&!!site?.site&&site.site.map===path.at(-1)&&!missingText.length};
 });
}

export function coverage({rom,registry:r,inventory:inv,manifest:a,headers:h,maker,runs,build}){
 const sha=hash(rom);
 check([r.sourceSha256,inv.romSha256,maker.romSha256].every(v=>v===sha)&&
  !r.failures.length&&r.summary.coveredPrgBytes===rom.length-16,'Registry input');
 const rooms=array(h.story,'story_maps',4),doors=array(h.story,'story_doors',5);
 const encounterMaps=new Set(array(h.battle,'encounter_maps'));
 const sites=matchSites(inv.events,a.events,array(h.battle,'event_battles',9));
 const bindings=new Set([...array(h.text,'text_source_ids'),...array(h.messages,'event_return_index',3).map(t=>t[0])]);
 const forms=new Map(),rows=[],seen=new Set(),calls=new Map(),groups=new Set(),direct=new Set();
 for(const {profile,key} of a.profiles){
  if(!forms.has(key[0]))forms.set(key[0],[]);
  forms.get(key[0]).push(profile);
 }
 const rowsById=new Map();
 function add(kind,id,state,detail={},refs=[]){
  check(!rowsById.has(id),'Duplicate coverage key '+id);
  const row={kind,id,state,detail,refs:uniq(refs)};
  rows.push(row);rowsById.set(id,row);return row;
 }
 for(const t of r.regions)add('region',t.id,t.kind?'source':'unknown',{...span(t),label:t.label,domain:t.domain});
 for(const t of r.tables)for(const e of t.entries)add(t.id,e.id,'source',span(e));
 for(const t of r.pointerTables)for(const s of t.slots)
  add('pointer','pointer:'+t.region+':'+s.id,'source',{begin:t.begin+s.id*2,end:t.begin+s.id*2+2,contract:t.status});
 for(const t of [...r.layouts,...r.worlds])add(t.id.split(':')[0],t.id,'source',span(t));
 for(const t of r.ai)rowsById.get('monsters:'+t.id).detail.ai=t.index;
 for(const t of r.conditions)add('condition',t.family+':'+t.id,t.clauses?'source':'unknown',
  {begin:t.begin,end:t.end,clauses:t.clauses?.length,comparisons:t.comparisonCases});
 for(const t of r.triggerSelectors)add('selector','selector:'+t.id,'source',{slot:t.slot},['trigger:'+t.slot]);
 for(const t of r.inns)add('inn','inn:'+t.world+':'+t.id,'source',{event:t.event});
 for(const t of r.events){
  const refs=[];
  for(const [i,c] of (t.commands??[]).entries()){
   if(c.op===247)refs.push(eventKey(t.id,i));
   if(c.op===241&&c.operand){
    const key='F1:'+t.id+':'+i;
    direct.add(c.operand);
    add('F1',key,bindings.has(c.operand)?'indexed':'review',{begin:c.offset,text:c.operand},['text:'+c.operand]);
    refs.push(key);
   }
  }
  add('event','event:'+t.id,t.commands?'source':'unknown',{begin:t.begin,end:t.end,commands:t.commands?.length},refs);
 }
 for(const t of r.unresolved)add('issue','issue:'+t.id,'unknown',{reason:t.kind});
 for(const t of extractText(rom,{verify:false}).entries)add('text','text:'+t.id,
  t.status?'unknown':bindings.has(t.id)?'indexed':direct.has(t.id)?'review':'source',
  {begin:t.start,end:t.end,sha256:t.sha256,direct:direct.has(t.id)});
 for(const t of maker.items)add('maker',t.key,'editor',{revision:t.revision},t.spell===null?[]:['spell:'+t.spell]);
 for(const t of maker.spells)add('spell','spell:'+t.id,'editor',{effect:t.effect},t.users);
 // Use the driver's existing command domain, not the number of VGZ files.
 for(const {label} of engineScenarios()){
  const match=/^(song|effect)-(\d+)$/.exec(label);
  if(match)add(match[1],match[1]+':'+match[2],'source',{consumer:'tools/engine-fixtures.mjs'});
 }
 add('song','song:127','source',{label:'음악 제어 요청 127'});
 for(const {from,to} of r.edges){
  const row=rowsById.get(from);
  check(row,'Missing source edge '+from);
  if(!row.refs.includes(to))row.refs.push(to);
 }
 for(const [world,map,...attributes] of rooms){
  const index=prop(world,map),id='room:'+world+':'+map,rate=rom[0x73e10+index];
  check(!rate||encounterMaps.has(roomKey(world,map)),'Missing encounter gate '+id);
  const previous=rowsById.get(id);
  if(previous){
   check(paired(attributes,previous.detail.attributes),'Conflicting room '+id);
   previous.detail.copies++;continue;
  }
  const base=rowsById.get('normalMapProperties:'+index);
  base.state='indexed';base.refs.push(id);
  add('room',id,'indexed',{world,map,rate,attributes,copies:1},[base.id]);
 }
 const shops=array(h.town,'shops',12,true);
 for(const t of r.maps){
  const row=rowsById.get('normalMapProperties:'+t.id),rate=rom[0x73e10+t.id];
  Object.assign(row.detail,{layout:t.layout,rate});
  if(rate){
   row.refs.push(groupKey(t.id&256,rom[0x5d300+t.id]));
   if(row.state!=='indexed')row.state='review';
  }
  const placementId=rom[0x4010+t.id*16+4],p=placement(rom,placementId);
  const key='placement:'+placementId;
  if(!rowsById.has(key)){
   const ids=Array.from(p.data).filter((id,k)=>!(k%4)&&id);
   add('placement',key,'source',{begin:p.begin,end:p.end,objects:ids.length});
  }
  row.refs.push(key);
  for(let i=0;i<p.data.length-1;i+=4){
   const npc=p.data[i],slot='object:'+t.id+':'+i/4;
   add('object',slot,'source',{npc,x:p.data[i+1],y:p.data[i+2]},[key,row.id,...(npc<224?['npc:'+((t.id&256)+npc)]:[])]);
   row.refs.push(slot);
   if(npc>=227&&npc<252){
    // B220 reads up to eight entries. The paired header stores the
    // stock length before the variable-size initializer padding.
    const begin=0x50010+rom.readUInt16LE((t.id>=256?0x58410:0x58210)+npc*2),stock=[];
    for(let k=1;k<=8&&rom[begin+k];k++)stock.push(rom[begin+k]);
    let key=t.id;
    if(key>=256){
     try{key=surfaceShopKey(t.id-256);}catch(err){
      if(!err.message.startsWith('Unknown shop room'))throw err;
      key=null;
     }
    }
    const ok=shops.some(v=>paired(v,[key,npc,rom[begin],stock.length,...stock]));
    const store='shop:'+t.id+':'+i/4;
    add('shop',store,ok&&row.state==='indexed'?'indexed':'review',{begin,npc,type:rom[begin],count:stock.length},
     [slot,...stock.map(n=>'goods:'+n)]);
    rowsById.get(slot).refs.push(store);
   }
  }
 }
 for(const t of a.groups){
  const key=groupKey(t.page,t.id);
  check(!groups.has(key)&&inv.groups.some(g=>g.page===t.page&&g.group===t.id&&paired(g.ids,t.slots)),'BD4D group '+key);
  groups.add(key);for(const f of t.slots)seen.add(f);
 }
 for(const t of inv.groups){
  const key=groupKey(t.page,t.group);
  add('group',key,groups.has(key)?'indexed':'review',{page:t.page,group:t.group,sources:t.refs.length},t.ids.map(n=>'formations:'+n));
 }
 for(const t of inv.formations){
  const base=rowsById.get('formations:'+t.id);
  const ids=forms.get(t.id)??[];
  base.state=ids.length?'indexed':'source';
  Object.assign(base.detail,{profiles:ids,group:t.group,chest:t.chest,eventCandidate:t.event});
  base.refs.push(...ids.map(id=>'profile:'+id));
 }
 for(const t of a.profiles)add('profile','profile:'+t.profile,'indexed',{bank:t.bank,key:t.key},['formations:'+t.key[0]]);
 for(const t of sites){
  const key=eventKey(t.event,t.index),f=t.site?.formation;
  if(t.site)check(forms.has(f),'Missing F7 graphics '+key);
  add('F7',key,t.site?'indexed':'missing',{begin:t.offset,event:t.event,index:t.index,formation:f,
   candidates:t.candidates,map:t.site?.map,npc:t.site?.npc},['event:'+t.event,...(t.site?[f]:t.candidates).map(n=>'formations:'+n)]);
 }
 const chest=treasureCatalog(rom);
 for(const [n,price] of chest.prices.entries()){
  const item=maker.items.find(t=>t.id===n);
  add('goods','goods:'+n,'source',{begin:0x21e10+n*2,price},item?[item.key]:[]);
 }
 for(let i=0;i<512;i++)for(let j=chest.offsets[i];j<chest.offsets[i+1];j++){
  const cell=chest.cells[j],id=chest.ids[j],battle=inv.chests.find(t=>t.index===i&&t.cell===cell);
  const f=battle?.formation,linked=battle&&a.chests.some(t=>t.index===i&&t.cell===cell&&t.formation===f)&&forms.has(f);
  const key='chest:'+i+':'+cell;
  add(battle?'trap':'treasure',key,battle?(linked?'indexed':'review'):'source',
   {index:i,cell,id,formation:f},['normalMapProperties:'+i,...(battle?['formations:'+f]:[])]);
  rowsById.get('normalMapProperties:'+i).refs.push(key);
 }
 const routes=optionalRoutes(rom,r,rooms,doors,sites,bindings);
 for(const t of routes)add('route','route:'+t.key,t.registered?'indexed':'missing',t,
  [...t.path.map(n=>'normalMapProperties:'+prop(t.world,n)),eventKey(t.event,t.index),...t.texts.map(n=>'text:'+n)]);
 // A battle entry proves only the observed formation. Do not infer a
 // particular F7, victory, item reward or operating NPC from it.
 for(const [i,run] of runs.entries())for(const b of run.battles){
  if(!calls.has(b.id))calls.set(b.id,new Set());
  calls.get(b.id).add(i);
  if(run.current)check(forms.has(b.id),'Unregistered observed formation '+b.id);
 }
 for(const [id,set] of calls){
  const row=rowsById.get('formations:'+id);
  row.runs=[...set];
 }
 // Manual findings are scoped to the reviewed implementation. They
 // must not silently carry forward to a different cartridge.
 {
  const reviewed='5a47761e5e1dae0904358baf4ac11bf39bd17c54ca036a55e4ba54c07eb8cfb2';
  for(const [key,name,state,source] of [
   ['status','필드 상태 상세 화면','missing','src/field-menu.c • MAIN'],
   ['formation','필드 대열 변경','missing','src/field-menu.c • MAIN'],
   ['discard','가방 아이템 버리기','missing','src/field-menu.c • bag_input'],
   ['campaign','새 게임부터 엔딩까지 같은 빌드로 완주','review','docs/campaign-continuity.md'],
   ['episode','소스 수정 없이 두 분기 에피소드 작성','missing','docs/episode-item.md'],
   ['hardware','실기 저장 및 음질','review','docs/implementation-roadmap.md']
  ])add('feature','feature:'+key,build.sha256===reviewed?state:'review',{name,source,manual:true,reviewed});
 }
 for(const t of rows)for(const ref of t.refs)check(rowsById.has(ref),'Dangling reference '+t.id+' -> '+ref);
 const summary={};
 for(const t of rows){
  const stats=summary[t.kind]??={total:0};
  stats.total++;stats[t.state]=(stats[t.state]??0)+1;
  if(t.runs?.some(i=>runs[i].current))stats.observed=(stats.observed??0)+1;
 }
 return {schema:1,sourceSha256:sha,build,summary,counts:{roomRows:rooms.length,groups:inv.groups.length,groupIds:inv.summary.groupFormationIds,
  registeredGroupIds:seen.size,direct:direct.size,directMatched:[...direct].filter(t=>bindings.has(t)).length,
  translatedIndex:bindings.size,encounterRooms:rows.filter(t=>t.kind==='room'&&t.detail.rate).length},
  runs,routes,rows};
}
function span({begin,end,sha256}){return {begin,end,sha256};}
