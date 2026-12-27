// Offline maker report. Read only the supported local input and both verified
// regional links. No generated scene payload or translation is embedded.
import {mixedProof} from './mixed-magic.mjs';
import {jobBanks,jobProof,jobStatusProof,jobGrowthProof,jobChangeProof,jobEntryProof,ordinaryProof} from './battle-job-proof.mjs';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {ROOT,check,input,hash} from './source.mjs';
import {battleCpu} from './battle-placement-source.mjs';
import {segment} from './state-source.mjs';
import {cartridgeDirectory} from './cartridge-directory.mjs';
import {cartridgeInventory} from './cartridge-inventory.mjs';
import {cartridgeBudget,readRegion} from './cartridge-budget.mjs';

async function usageIndex(rom,inventory,budget){
 const {formations,groups,events,chests,multiTerrain}=inventory;
 const cpu=battleCpu(rom);
 const usage=formations.map(f=>{
  cpu.m[0x7ced]=f.id;cpu.m[0x7cee]=f.id>>8;
  segment(cpu,0xa02a,0xa0b7);
  return {
   palettes:Array.from(cpu.m.subarray(0x7d69,0x7d6b)),
   groups:groups.flatMap((g,i)=>g.ids.includes(f.id)?[i]:[]),
   events:events.filter(e=>e.candidates.includes(f.id)).map(e=>e.event),
   chests:chests.filter(c=>c.formation===f.id).map(c=>({map:c.index,cell:c.cell})),
   backgrounds:multiTerrain.find(t=>t.id===f.id)?.backgrounds??[],
   linked:[]
  };
 });
 for(const [area,region] of Object.entries(budget.regions)){
  const manifest=JSON.parse(await fs.readFile(ROOT+'/build/scene-'+area+'/encounter-resources.json','utf8'));
  let total=0;
  for(const {key,bytes,profile,bank} of manifest.profiles){
   const id=key[0];
   const background=manifest.terrainByFormation[id]??manifest.events.find(e=>e.formation===id)?.background??null;
   check(Number.isInteger(bytes)&&bytes>0&&profile>=4&&profile<256,'Invalid linked profile');
   usage[id].linked.push({area,background,profile,bank,bytes,counts:key.slice(1,5),direction:key[5]});
   total+=bytes;
  }
  check(manifest.profiles.length===region.profiles&&total===region.profileBytes,'Regional totals changed');
 }
 check(usage.filter(u=>u.linked.length).length===budget.combined.formations,'Linked formation count');
 return usage;
}

// Embedded as a standalone function in the local file. All variable content
// goes through textContent, including any paths and diagnostic messages.
function browser(){
 const el=id=>document.getElementById(id);
 const {inventory,budget,usage,directory,paired}=JSON.parse(el('data').textContent);
 const {formations,groups,prg,summary}=inventory;
 const {regions,combined:c,projection:p}=budget;
 const fmt=x=>typeof x==='number'?x.toLocaleString('ko-KR'):x;
 const node=(tag,text,parent)=>{
  const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;
 };
 const line=(parent,label,text)=>{const n=node('p','',parent);node('b',label+'　',n);n.append(text);};
 const regionName=x=>x==='world'?'부유대륙':'지상';
 const table=(parent,head,rows)=>{
  const wrap=node('div','',parent);wrap.className='scroll';
  const t=node('table','',wrap);
  const h=node('tr','',node('thead','',t));
  for(const label of head)node('th',label,h);
  const b=node('tbody','',t);
  for(const row of rows){
   const tr=node('tr','',b);
   for(const text of row)node('td',fmt(text),tr);
  }
 };
 for(const [label,value] of [
  ['원본 배치 검사 통과',fmt(summary.validTuples)+' / '+fmt(summary.countTuples)],
  ['지역 ROM의 편성',c.formations+' / '+summary.formationSlots],
  ['배경이 여러 개인 편성',summary.multiTerrainIds+'개'],
  [paired?'통합판 상주 색인':'기존 8비트 색인',paired?c.residentSlots+'개 · 16비트':c.residentSlots+' / '+c.profileLimit]
 ]){
  const n=node('div','',el('stats'));node('span',label,n);node('strong',value,n);
 }
 const m=el('measured');
 table(m,['지역별 링크 결과','부유대륙','지상'],[
  ['ROM 전체 크기','romBytes'],['전투 화면 묶음 수','profiles'],['묶음 총 크기','profileBytes'],
  ['사망 셀·경계 총 크기','deathBytes'],['묶음 뱅크 수','profileBanks'],
  ['뱅크 내 최대 연속 여유','largestHole'],['가장 작은 묶음','minProfileBytes'],
  ['고정 ROM 여유','fixedRomFree'],['전투 고정 WRAM 끝 여유','fixedWramFree'],
  ['공통 WRAM과 전환 영역 간격','commonGap'],['복귀 WRAM 여유','suspensionFree'],
  ['글자 색인 잔여 수','glyphSlotsFree'],['메시지 색인 잔여 수','messageSlotsFree'],['메시지 뱅크 여유','uiBankFree']
 ].map(([label,k])=>[label,regions.world[k],regions.surface[k]]));
 for(const [area,r] of Object.entries(regions))if(r.staleSources.length)
  line(el('alerts'),regionName(area)+' 이전 링크 기준','소스 변경됨 · '+r.staleSources.join(', '));
 line(el('alerts'),'기존 색인의 한계',c.profiles+'개 묶음에 예약분을 더하면 '+c.profileSlots+'칸, 증원 화면까지 '+c.residentSlots+'칸이 필요하다. 통합판은 편성별 마릿수와 방향으로 16비트 번호를 찾는다.');
 line(el('alerts'),'PC 색인 실험',directory.pages.length+'개 논리 페이지 · '+fmt(directory.bytes)+' B · 페이지마다 4칸 예약. 주소표만 포함하며 그림과 실제 뱅크 배치는 제외한다.');
 if(paired){
  node('h3','한 ROM 두 시작 위치 · 검증 결과',m);
  line(m,'동일 이미지',paired.romSha256.slice(0,12)+' · '+paired.stats.profiles+'개 배치');
  const {pool,stats}=paired;
  table(m,['공유 대상','지역별 합계 (B)','통합판 (B)'],[['화면 배치','profileBytes'],['사망 셀과 경계','deathBytes'],['사망 연출 무늬','stampBytes']].map(([label,key])=>[label,pool.regionalPayload[key],stats[key]]));
  line(m,'공유 결과',fmt(pool.sharedBytes)+' B · 중복 '+fmt(pool.savedBytes)+' B 제거 · 비어 있는 뱅크 '+paired.emptyBanks+'개');
  line(m,'에뮬레이터 표시 검사',fmt(paired.sweep.profiles)+'개 배치 · '+fmt(paired.sweep.frames)+'프레임 · 메뉴 효과음 '+fmt(paired.sweep.effects)+'회');
  if(paired.replacements?.length)line(m,'340번 증원 교체 별도 시험',paired.replacements.map(q=>(q.slot?'아래':'위')+' '+fmt(q.dots)+'도트').join(' · ')+' (적 HP와 소환 확률 조정)');
  if(paired.jobs){
   const q=paired.jobs;
   line(m,'진열과 직업 명령',q.cases+'회 · '+fmt(q.frames)+'프레임 · 효과음 '+fmt(q.effects)+'회 · 직업과 장비를 설정한 사본 '+q.edited+'회 포함');
   line(m,'명령 검증 중 자원 사용','캡처 최대 OBJ '+q.sampledObjects+'/40 · 한 줄 '+q.sampledLine+'/10 · 최소 스택 여유 '+q.minStack+' B');
  }
  if(paired.jobStatus){
   const q=paired.jobStatus;
   line(m,'명령 확정 후 상태 변화',q.cases+'회 · 피격 결과를 지정한 실험 · '+fmt(q.frames)+'프레임 · 효과음 '+fmt(q.effects)+'회');
   line(m,'상태 변화 중 자원 사용','캡처 최대 OBJ '+q.sampledObjects+'/40 · 한 줄 '+q.sampledLine+'/10 · 최소 스택 여유 '+q.minStack+' B');
  }
  if(paired.jobChange){
   const q=paired.jobChange;
   line(m,'전직 후 원래 직업 복원',q.cases+'회 · 부팅 '+q.boots+'회 · '+fmt(q.frames)+'프레임 · 메뉴 '+q.screens+'장 · 필드 '+q.fields+'장');
   line(m,'전직 중 오디오와 스택','효과음 '+q.effects+'회 · APU 쓰기 '+fmt(q.apuWrites)+'회 · 스택 최소 '+q.minStack+' B');
   table(m,['파티원','직업 번호','숙련도 (누적점)','보유 CP'],q.details.map(d=>[
    ['루네스','아르크','레피아','잉구스'][d.actor],[d.old,d.target,d.old].join(' → '),
    d.skills.map(([lv,x])=>lv+' ('+x+')').join(' → '),d.cp.join(' → ')
   ]));
  }
  if(paired.mixed){
   const q=paired.mixed;
   line(m,'양 진영 마법 복합 조건 실험',q.cases+'개 전투 · 아군 '+q.allies+'회 · 적 '+q.enemies+'회 · 시전 취소 '+q.cancelled+'회 · 반사 '+q.reflected+'명');
   line(m,'실험 방법','327번 편성에서 아군 입력 후 적 주문과 속성을 설정했습니다. 난수와 판정 결과는 수정하지 않았습니다.');
   line(m,'복합 조건 중 음악과 효과음',fmt(q.frames)+'프레임 · APU 쓰기 '+fmt(q.apuWrites)+'회 · 효과음 요청 '+fmt(q.effects)+'회 · 타이머 편차 폭 최대 '+q.maxSpreadMs.toFixed(3)+'ms');
   line(m,'실험 중 여유','스택 최소 '+q.stackMargin+' B · 기록한 화면의 주사선당 최대 스프라이트 '+q.sampledLine+'개');
  }
  if(paired.ordinary){
   const q=paired.ordinary;
   line(m,'일반 마법 실전 검증',q.count+'종 · '+q.jobs.length+'개 직업 · 자동 전체 대상 '+q.groups+'종 · '+fmt(q.frames)+'프레임');
   if(q.opponents)line(m,'적 AI가 선택한 일반 주문',q.opponents+'회 · 명령, 난수 진행, 피해 숫자와 상태 확정 대조');
   line(m,'마법 목록과 예약 표시',fmt(q.pixels)+'픽셀 대조 · 다음 명령 '+(q.count-q.returns)+'회 · 필드 복귀 '+q.returns+'회');
   line(m,'시전 중 음악과 효과음','APU 쓰기 '+fmt(q.apuWrites)+'회 · 효과음 요청 '+fmt(q.effects)+'회 · 타이머 편차 폭 최대 '+q.maxSpreadMs.toFixed(3)+'ms');
   line(m,'마법 처리 뱅크 여유',[43,44,55,65,119,120,197].map(i=>i+'번 '+fmt(paired.remaining[i])+' B').join(' · '));
  }
  if(paired.jobEntry){
   const q=paired.jobEntry,names=['루네스','아르크','레피아','잉구스'];
   const name={red:'적마도사',white:'백마도사',steal:'훔치기',terrain:'지형',jump:'점프',sing:'노래'};
   const cmd={4:'싸우기',5:'막기',8:'점프',11:'지형',12:'HP 조사',13:'약점 조사',14:'훔치기',15:'모으기',16:'노래 (하프 없음)',17:'위협',18:'응원'};
   line(m,'전직 후 첫 전투',q.cases+'회 · 명령창 '+q.windows+'장 · '+fmt(q.pixels)+'픽셀 · '+fmt(q.frames)+'프레임');
   line(m,'첫 전투의 오디오와 자원','효과음 '+fmt(q.effects)+'회 · APU 쓰기 '+fmt(q.apuWrites)+'회 · 스택 최소 '+q.minStack+' B · OBJ '+q.sampledObjects+'/40 · 한 줄 '+q.sampledLine+'/10');
   table(m,['시험 · 편성','파티원','직업 번호','소모 CP','숙련도 (누적점)','양손 장비 번호','양손 공격력','방어력','실행 명령'],q.details.flatMap(d=>d.actors.map((p,i)=>{
    const a=d.actions[i],changes=d.changes.filter(c=>c.actor===i);
    const path=[...changes.map(c=>c.from),p.job].join(' → ');
    const action=a.command===21?'마법 '+a.spell+' · MP '+a.mp.join(' → '):(cmd[a.command]||a.command);
    const reason=a.refused==='job'?'직업 제한 → ':a.refused==='mp'?'MP 부족 → ':'';
    return [name[d.id]+' · '+d.formation+(d.type===136?' 백어택':d.type===128?' 기습':''),names[i],path,changes.length?changes.reduce((s,c)=>s+c.cost,0):'—',
     p.rank+' ('+p.progress+')',p.gear.slice(3).join(' / '),p.attack.join(' / '),p.defense,reason+action+(a.terrainSpell?' · 마법 '+a.terrainSpell:'')];
   })));
  }
  if(paired.jobStatus||paired.jobGrowth||paired.jobChange||paired.jobEntry)line(m,'명령 처리 뱅크 여유',paired.jobBanks.map(i=>i+'번 '+fmt(paired.remaining[i])+' B').join(' · '));
  if(paired.jobGrowth){
   const q=paired.jobGrowth,names={terrain:'지형과 상한','row-charge':'진열 변경과 모으기',jump:'점프와 착지',steal:'훔치기 실패',bag:'훔치기 성공'};
   line(m,'숙련도 정산과 저장 후 재부팅',q.cases+'회 · 성장 직전으로 설정한 사본 · '+fmt(q.frames)+'프레임 · 효과음 '+fmt(q.effects)+'회 · 최소 스택 여유 '+q.minStack+' B');
   line(m,'표 읽는 법','숙련도 (누적점) 변경 전 → 변경 후 · 도주 '+q.escapes+'회는 별도 경로에서 성장 없음 확인');
   table(m,['시험 전투','턴','1번','2번','3번','4번'],q.details.map(d=>[
    names[d.id],d.turns,...d.before.map(([lv,p],i)=>lv+' ('+p+') → '+d.after[i][0]+' ('+d.after[i][1]+')')
   ]));
  }
  line(m,'복원 대조',fmt(pool.targets)+'개 표적 · '+fmt(pool.flashSlots)+'개 피격 위치 · '+fmt(pool.deathCells)+'개 사망 셀');
  line(m,'잔여 공간','고정 ROM '+fmt(paired.stats.fixedRomFree)+' B · 전투 WRAM 끝 '+paired.stats.fixedWramFree+' B · 필드 복귀 '+paired.stats.suspensionFree+' B');
  table(m,['시작 위치','던전','조우 편성','프레임','APU 쓰기'],paired.runs.map(r=>[
   r.world?'지상':'부유대륙',r.dungeon,r.encounters.join(' · '),r.frames,r.apuWrites]));
  if(paired.crossings?.length){
   node('h3','같은 파티의 월드 왕복과 저장 검증',m);
   table(m,['부유대륙 왕복','탈것','경계 통과','대조 화면','APU 쓰기','최대 타이머 편차'],paired.crossings.map(q=>[
    q.world===2?'수몰 세계':'지상',q.world===2?'엔터프라이즈':'노틸러스',q.passes.flatMap(p=>p.transfers).length,q.screens,
    fmt(q.passes.reduce((n,p)=>n+p.apuWrites,0)),Math.max(...q.passes.map(p=>p.timerSpreadMs)).toFixed(3)+' ms']));
   node('p','각 항로는 독립된 실세이브를 사용한다. 양쪽 저장·재개 후 마지막 부팅에서는 재시작 없이 연속 왕복했다.',m);
  }
  node('p','던전 경로 집계에서 손상 복구 부팅과 월드 왕복은 제외했다.',m);
 }
 const trial=el('trial');
 line(trial,'원본 PRG',fmt(prg.totalBytes)+' B · 미분류 '+fmt(prg.unclassifiedBytes)+' B 포함');
 line(trial,'두 지역 실측',fmt(c.profileBytes)+' B · '+c.profiles+'개 묶음 합계');
 line(trial,'PC 복원 실험',fmt(c.sharing.trialBytes)+' B · 타일 공유와 피격 지도 차이 저장');
 node('p','아래 추산은 공유 전 지역별 링크와 초기 PC 실험을 사용한다. 통합판의 실측값과 구분한다.',trial);
 node('h3','현재 묶음 평균으로 추산',trial);
 for(const [label,item] of [['참조 후보',p.candidate],['전체 배치 통과분',p.allPlaced]])
  line(trial,label,fmt(item.profiles)+'개 × 평균 크기 ≈ '+fmt(item.meanRateBytes)+' B');
 node('p','정면·백어택을 모두 가정했다. 사망 셀, 추가 지형, 미해결 조합, 필드, 엔진, 한글, 오디오는 제외했다. 이 수치로 최종 ROM 크기나 수용 여부를 확정할 수 없다.',trial);
 node('h3','참조 후보를 모두 넣는 경우의 가정',trial);
 line(trial,'기본 사용량',fmt(p.stress.fixedScenario)+' B · 큰 쪽의 기존 코드·기타 자원과 고정 1개, 월드 10개 뱅크');
 line(trial,'공유 적용',fmt(p.stress.bodies)+' B · 새 고유 타일은 없다고 가정');
 line(trial,'사망 데이터',fmt(p.stress.deaths)+' B · 현재 셀과 경계의 평균');
 line(trial,'합계 추산',fmt(p.stress.total)+' B / '+fmt(p.romBytes)+' B');
 node('p','타일 사전을 유지하면 배치 한 건당 사망 셀 포함 약 '+fmt(p.stress.budgetPerView)+' B를 쓸 수 있다. 추가 기능과 뱅크에 흩어진 빈 공간을 고려하면 실제 여유는 더 작아질 수 있다.',trial);
 const ref=f=>f.event||f.group||f.chest;
 const unresolved=f=>f.combinations.some(q=>q.issue);
 const issues={'empty-monster-group':'빈 적 묶음','positive-count-for-sentinel':'없는 적에 수량 지정',
  'occupied-slot-outside-layout':'배치 범위 밖','slot-assignment-overlap':'슬롯 겹침'};
 const shared=(f,field)=>formations.filter(g=>g.id!==f.id&&g[field]===f[field]).map(g=>g.id);
 const groupLabel=g=>'그룹 '+g.group+' · 페이지 '+g.page;
 const show=id=>{
  const f=formations[id],u=usage[id],d=el('detail');d.replaceChildren();
  node('h3','편성 #'+id,d);
  line(d,'몬스터 묶음 '+f.set+' · 수량 행 '+f.row,'원본 팔레트 번호 '+u.palettes.join(' / '));
  const address=directory.directory[id];
  if(address)line(d,'PC 색인 실험','페이지 '+address.page+' · 첫 번호 '+address.first);
  if(!ref(f))node('p','현 조사에 참조가 없다. 새 편성에 할당 가능한 빈 번호로 판단하지 않는다.',d);
  if(u.backgrounds.length)line(d,'배경 확인 필요',u.backgrounds.join(' · ')+'　사용처별로 배경과 플래그를 보존한다.');
  if(paired&&u.pooled){
   const views=u.pooled;
   node('h4','통합판의 실제 배치',d);
   table(d,['화면 번호','뱅크','수량','방향','개별 데이터 B','증원 교체'],views.map(v=>[
    v.profile,v.bank,v.counts.join('·'),v.back?'후면':'정면',v.bytes,v.swap===undefined?'—':v.swap+' / '+v.lower]));
   node('p','공통 타일·배치 행과 사망 마스크는 위 크기에서 제외했다. 교체 번호는 위쪽과 아래쪽 적 자리에 증원이 들어올 때의 순서다.',d);
  }
  if(u.linked.length){
   line(d,'지역 링크',fmt(u.linked.reduce((n,x)=>n+x.bytes,0))+' B · 사망 셀 제외');
   table(d,['지역','묶음','뱅크','배경','수량','방향','크기 B'],u.linked.map(x=>[
    regionName(x.area),x.profile,x.bank,x.background??'미확인',x.counts.join('·'),x.direction?'후면':'정면',x.bytes]));
  }else node('p','현재 두 지역의 링크 자료에 포함되지 않았다.',d);
  node('h4','원본 사용처',d);
  if(f.event)line(d,'이벤트 F7',u.events.join(' · ')+'　호출 월드 확인 전 양쪽 페이지 후보');
  if(f.chest)line(d,'상자',u.chests.map(x=>'맵 '+x.map+' 셀 '+x.cell).join(' · '));
  for(const i of u.groups){
   const g=groups[i],details=node('details','',d);
   details.open=g.refs.length<=8;
   node('summary',groupLabel(g)+' · 사용처 '+g.refs.length+'개',details);
   for(const r of g.refs)node('p',r.mapIndex!==undefined?
    '맵 '+r.mapIndex+' · 원시 배경 '+r.background+' · 조우 기준 '+r.rate:
    '월드 '+r.world+' · 탈것 '+r.vehicle+' · 구역 '+r.x+', '+r.y,details);
  }
  for(const [label,field] of [['몬스터 묶음 공유','set'],['수량 행 공유','row']]){
   const ids=shared(f,field);
   if(ids.length){
    const details=node('details','',d);node('summary',label+' · 다른 편성 '+ids.length+'개',details);
    for(const i of ids){
     const btn=node('button','#'+i,details);
     btn.onclick=()=>{el('filter').value='all';el('query').value=i;update();};
    }
   }
  }
  node('h4','원본 수량 조합',d);
  table(d,['수량 4칸','배치 번호','시드 수','판정'],f.combinations.map(q=>[
   q.counts.join(' · '),q.layout??'—',q.seeds,q.issue?(issues[q.issue]??q.issue):'배치 통과']));
 };
 function update(){
  const query=el('query').value.trim(),filter=el('filter').value,n=el('results');n.replaceChildren();
  const hits=formations.filter(f=>{
   const u=usage[f.id];
   if(query!==''&&String(f.id)!==query)return false;
   return {all:true,source:ref(f),group:f.group,event:f.event,chest:f.chest,linked:!!u.linked.length,
    missing:ref(f)&&!u.linked.length,terrain:!!u.backgrounds.length,issue:ref(f)&&unresolved(f),
    anyIssue:unresolved(f),unknown:!ref(f)}[filter];
  });
  el('count').textContent=hits.length+'개';
  for(const f of hits){
   const u=usage[f.id],b=node('button','#'+f.id,n);
   node('small',[f.group&&'일반',f.event&&'이벤트',f.chest&&'상자',u.backgrounds.length&&'배경',u.linked.length&&'링크',unresolved(f)&&'미해결'].filter(Boolean).join(' · ')||'참조 미확인',b);
   b.onclick=()=>{
    n.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
    b.setAttribute('aria-pressed','true');show(f.id);
   };
  }
  if(hits.length)n.firstElementChild.click();
  else el('detail').textContent='일치하는 편성이 없습니다. 필터와 원본 ID를 확인하세요.';
 }
 el('filter').onchange=el('query').oninput=update;
 el('reset').onclick=()=>{el('query').value='';el('filter').value='all';update();};
 update();
}

function html(report){
 const data=JSON.stringify(report).replaceAll('<','\\u003c');
 return `<!doctype html>
<html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>전투 자원과 용량 · RPG 제작 도구</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#101824;color:#e4edf7;font:15px/1.55 system-ui,sans-serif;font-variant-numeric:tabular-nums;word-break:keep-all;overflow-wrap:anywhere}
main{margin:auto;width:min(1200px,94%);padding:2rem 0}a,strong,h4{color:#88e5d2}a{text-decoration:none}
h1,h2,h3,h4,p{margin:.65rem 0}h1{font-size:clamp(24px,4vw,35px)}h2{font-size:21px}
p,small,span{color:#b7c7d9}b,th{color:#e4edf7}small{font-size:13px}
.grid,#stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:1rem 0}
#stats{grid-template-columns:repeat(4,1fr)}#stats div,article,aside{padding:16px;border-radius:12px;background:#1a283a;min-width:0}
strong{display:block;font-size:1.45rem}aside{border-left:4px solid #efb563;background:#322d28}aside p{color:#f4d6a9}
.scroll{overflow:auto;max-height:370px}table{border-collapse:collapse;width:100%;white-space:nowrap;font-size:14px}
th,td{text-align:right;padding:5px 8px;border-bottom:1px solid #334358}th:first-child,td:first-child{text-align:left}th{position:sticky;top:0;background:#23344b}
label,button,select,input{font:inherit;color:inherit}button,select,input{border:1px solid #485c73;background:#172537;padding:7px 12px;border-radius:7px;max-width:100%}
button,summary,select{cursor:pointer}input{width:118px}button:hover,button[aria-pressed=true]{background:#1d4951;border-color:#88e5d2}
#search,details{margin:8px 0}#search{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
#explore{grid-template-columns:minmax(240px,1fr) minmax(0,2fr)}
#results{max-height:620px;overflow:auto}#results button{display:flex;text-align:left;width:100%;align-items:center;justify-content:space-between;margin:3px 0}
details button{margin:3px}summary{color:#bad4ee}h4{margin-top:1.4rem}
@media(max-width:800px){.grid,#explore{grid-template-columns:1fr}#stats{grid-template-columns:1fr 1fr}#results{max-height:168px}article,#stats div{padding:11px}strong{font-size:1.15rem}}
</style>
<main>
<a href="index.html">← RPG 제작 도구</a>
<h1>전투 자원과 카트리지 용량</h1>
<p>원본 편성의 사용처와 두 지역의 빌드 결과를 비교합니다. 읽기 전용 · 로컬 보고서</p>
<div id="stats"></div><aside id="alerts"></aside>
<section class="grid"><article><h2>지역별 실측</h2><p>크기와 여유의 단위는 바이트입니다.</p><div id="measured"></div></article>
<article id="trial"><h2>원본과 PC 실험</h2></article></section>
<h2>편성 사용처 찾기</h2>
<p>일반 그룹에는 조우 기준이 0인 맵도 포함됩니다. 배경 차이는 기준이 양수인 일반맵에서만 집계했습니다. 시드 수는 시작값 256개 중 해당 수량이 나온 횟수입니다.</p>
<div id="search"><label>원본 ID <input type="search" id="query" inputmode="numeric" placeholder="0–511"></label>
<select id="filter" aria-label="사용처 필터">
<option value="all">모든 편성</option><option value="source">참조 후보</option><option value="group">일반 그룹</option>
<option value="event">이벤트 후보</option><option value="chest">보물상자</option><option value="linked">지역 ROM에 포함</option>
<option value="missing">참조 후보 중 지역 ROM에 없음</option><option value="terrain">배경이 여러 개인 편성</option>
<option value="issue">참조 후보 중 미해결</option><option value="anyIssue">전체 미해결</option><option value="unknown">참조 미확인</option>
</select><button id="reset">초기화</button><span id="count" aria-live="polite"></span></div>
<div class="grid" id="explore"><div id="results"></div><article id="detail"></article></div>
</main>
<script type="application/json" id="data">${data}</script><script>(${browser.toString()})();</script></html>`;
}

export async function auditCartridge(rom,{paired=false}={}){
 const inventory=cartridgeInventory(rom),budget=await cartridgeBudget(ROOT,inventory);
 const usage=await usageIndex(rom,inventory,budget);
 const {pages,directory,profiles,swaps,bytes}=cartridgeDirectory(inventory);
 const report={schema:1,inventory,budget,usage,directory:{pages,directory,profiles,swaps,bytes}};
 if(paired){
  const dir=ROOT+'/build/scene-paired';
  const proof=JSON.parse(await fs.readFile(dir+'/paired-verification.json','utf8'));
  const {stats,linked}=await readRegion(ROOT,'paired');
  for(const {profile,key,bytes,bank,replacement} of linked.profiles){
   const u=usage[key[0]];
   check(u.linked.some(r=>r.counts.join()===key.slice(1,5).join()&&r.direction===key[5]),'Unmatched paired view '+profile);
   (u.pooled??=[]).push({profile,bytes,bank,counts:key.slice(1,5),back:key[5],swap:replacement?.profile,lower:replacement?.lower});
  }
  check(!stats.staleSources.length&&stats.romSha256===proof.stats.romSha256&&
   proof.runs.map(r=>r.world).sort().join()==='0,3','Recheck both starting worlds');
  for(const {world} of proof.runs){
   const dirName=dir+'/route-'+world;
   const runs=JSON.parse(await fs.readFile(dirName+'/verified.json','utf8'));
   const bytes=await fs.readFile(dirName+'/ff3-pair-'+proof.romSha256.slice(0,12)+'.gbc');
   check(hash(bytes)===proof.romSha256&&runs.length===2&&runs.every(q=>q.romSha256===proof.romSha256&&q.world===world),'Stale paired route');
  }
  check(proof.pool?.profiles===stats.profiles&&proof.pool.sharedBytes===stats.profileBytes+stats.deathBytes+stats.stampBytes,'Recheck shared cartridge assets');
  check(proof.sweep?.profiles===stats.profiles&&proof.sweep.romSha256===proof.romSha256,'Recheck display sweep');
  for(const q of proof.crossings??[]){
   const checked=JSON.parse(await fs.readFile(dir+'/crossing-'+q.world+'/verified.json','utf8'));
   check(q.verified&&q.romSha256===proof.romSha256&&JSON.stringify(checked)===JSON.stringify(q),'Stale flight evidence');
  }
  if(proof.jobs){
   const jobs=jobProof(JSON.parse(await fs.readFile(dir+'/jobs-matrix.json','utf8')),proof.romSha256);
   check(JSON.stringify(jobs)===JSON.stringify(proof.jobs),'Stale job battle report');
  }
  if(proof.jobGrowth||proof.jobStatus||proof.jobChange||proof.jobEntry){
   for(const i of jobBanks)check(proof.remaining[i]>=0&&proof.remaining[i]<16384&&
    proof.remaining[i]===16384-linked.symbols['l__CODE_'+i],'Recheck job bank '+i);
  }
  if(proof.mixed){
   const current=mixedProof(JSON.parse(await fs.readFile(dir+'/mixed-magic.json','utf8')),proof.romSha256);
   check(JSON.stringify(current)===JSON.stringify(proof.mixed),'Stale mixed evidence');
  }
  if(proof.ordinary){
   const current=ordinaryProof(JSON.parse(await fs.readFile(dir+'/ordinary-spells.json','utf8')),proof.romSha256,rom);
   check(JSON.stringify(current)===JSON.stringify(proof.ordinary),'Stale spell report');
   for(const i of [43,44,55,65,119,120,197])check(proof.remaining[i]>=0&&proof.remaining[i]===16384-linked.symbols['l__CODE_'+i],'Spell bank '+i);
  }
  if(proof.jobEntry){
   const entry=jobEntryProof(JSON.parse(await fs.readFile(dir+'/jobs-entry.json','utf8')),proof.romSha256,rom);
   check(JSON.stringify(entry)===JSON.stringify(proof.jobEntry),'Stale first encounter report');
  }
  if(proof.jobChange){
   const read=async path=>JSON.parse(await fs.readFile(dir+'/'+path+'.json','utf8'));
   const change=jobChangeProof(await read('jobs-change'),proof.romSha256,rom,{
    terrain:await read('job-growth-terrain/verified'),'row-charge':await read('job-growth-row-charge/verified')
   });
   check(JSON.stringify(change)===JSON.stringify(proof.jobChange),'Stale job switch report');
  }
  if(proof.jobGrowth){
   const read=async path=>JSON.parse(await fs.readFile(dir+'/'+path+'.json','utf8'));
   const growth=jobGrowthProof(await read('jobs-growth'),proof.romSha256,rom,await read('flee-0-0/verified'));
   check(JSON.stringify(growth)===JSON.stringify(proof.jobGrowth),'Stale growth report');
  }
  if(proof.jobStatus){
   const statuses=jobStatusProof(JSON.parse(await fs.readFile(dir+'/jobs-status.json','utf8')),proof.romSha256);
   check(JSON.stringify(statuses)===JSON.stringify(proof.jobStatus),'Stale job status report');
  }
  report.paired={stats,mixed:proof.mixed,ordinary:proof.ordinary,jobBanks,remaining:proof.remaining,jobs:proof.jobs,jobStatus:proof.jobStatus,jobGrowth:proof.jobGrowth,jobChange:proof.jobChange,jobEntry:proof.jobEntry,crossings:proof.crossings,pool:proof.pool,sweep:proof.sweep,replacements:proof.replacements,emptyBanks:proof.freeBanks.length,runs:proof.runs,romSha256:proof.romSha256};
 }
 const dest=ROOT+'/build/maker';
 await fs.mkdir(dest,{recursive:true});
 await fs.writeFile(dest+'/capacity.json',JSON.stringify(report,null,2)+'\n');
 await fs.writeFile(dest+'/capacity.html',html(report));
 return report;
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const {data}=await input();
 const {inventory,budget,paired}=await auditCartridge(data,{paired:process.argv.includes('--paired')});
 console.log(JSON.stringify({slots:inventory.summary.formationSlots,candidates:inventory.summary.candidateIds,
  linkedProfiles:budget.combined.profiles,linkedProfileBytes:budget.combined.profileBytes,
  ...(paired?{sharedBytes:paired.pool.sharedBytes,displayed:paired.sweep.profiles,regionalBlockers:budget.blockers.map(x=>x.code)}:{blockers:budget.blockers.map(x=>x.code)}),warnings:budget.warnings,report:'build/maker/capacity.html'}));
}
