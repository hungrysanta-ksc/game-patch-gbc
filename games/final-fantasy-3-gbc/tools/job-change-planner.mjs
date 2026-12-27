import {sourceSpellEligibility} from './battle-item-use-source.mjs';
import {selectionTables} from './battle-select-source.mjs';
import fs from 'node:fs/promises';
import {jobLabelKey,verifyJobNames} from './field-menu-source.mjs';
import {check} from './source.mjs';
import {sourceInitialState} from './state-source.mjs';
import {fieldJobAssets,sourceJobChange} from './field-jobs-source.mjs';

// Ask F38A for all crystal masks, including non-contiguous authoring
// states. Run AD85 with zeroed ranks for each origin to get the base CP
// matrix. The 23rd NES work byte is outside the selectable 22 jobs.
export function jobChangeRules(rom){
 const s=sourceInitialState(rom,0);
 const unlocked=Array.from({length:32},(_,bits)=>{
  s[33]=bits;
  return sourceJobChange(rom,s,0,0,false).count;
 });
 const n=unlocked[31],base=fieldJobAssets(rom).provenance.find(r=>r.consumer==='3D/ADFF,AE16');
 check(n===22&&base?.bytes===n*8,'Unexpected job table');
 const minimum=Array.from({length:n},(_,i)=>rom[base.offset+8*i+1]+1);
 const prices=minimum.map((_,i)=>{
  s[256]=i;
  const {costs}=sourceJobChange(rom,s,0,i,false);
  check(costs.length===n&&costs[i]===0,'AD85 cost matrix');
  return costs;
 });
 return {unlocked,minimum,prices};
}

// This factory is also embedded in the offline page. It never writes to
// a save, and only projects the fields needed to preview job changes.
export function jobPlanner({unlocked,minimum,prices}){
 function requireRange(n,lo,hi){
  if(!Number.isInteger(n)||n<lo||n>hi)throw Error('입력 범위를 확인하세요. '+lo+'~'+hi+' 사이의 정수를 입력하세요.');
 }
 function battery(bytes){
  const gbc=bytes.length===32768;
  if(!gbc&&bytes.length!==8192)throw Error('NES 8 KiB 또는 통합판 GBC 32 KiB 저장 파일을 선택하세요.');
  // 3D/AE97 validates a 1 KiB image. game-save.c packs the first GBC
  // slot at zero and keeps the previous generation in the upper 4 KiB.
  const valid=s=>s[25]===0x5a&&(s.reduce((sum,x)=>sum+x,0)&255)===255;
  const slots=[];
  for(let slot=1;slot<=3;slot++){
   const at=(gbc?slot-1:slot)*1024;
   let s=bytes.subarray(at,at+1024),backup=false;
   if(gbc&&!valid(s)){s=bytes.subarray(at+4096,at+5120);backup=true;}
   if(!valid(s))continue;
   const actors=Array.from({length:4},(_,i)=>{
    const c=256+i*64,e=c+256;
    const skills=minimum.map((_,j)=>[s[e+16+2*j]+1,s[e+17+2*j]]);
    // 3C/96BA snapshots the active skill even on a later cancel. A
    // recent battle may have changed this pair since the previous menu.
    const job=s[c];
    requireRange(job,0,minimum.length-1);
    skills[job]=[s[c+16]+1,s[c+17]];
    return {job,level:s[c+1]+1,cp:s[27],bits:s[33]&31,status:s[c+2]&192,
     gear:[0,1,2,3,5].map(p=>!!s[e+p]),skills};
   });
   slots.push({slot,backup,actors});
  }
  if(!slots.length)throw Error('검사를 통과한 저장 슬롯이 없습니다.');
  return slots;
 }
 function plan(p,target){
  const {job,level,cp,bits,status,gear,skills}=p;
  requireRange(level,1,99);requireRange(cp,0,255);requireRange(bits,0,31);
  requireRange(job,0,minimum.length-1);requireRange(target,0,minimum.length-1);
  function step(from,to,budget){
   const [rank,progress]=skills[to];
   requireRange(rank,1,99);requireRange(progress,0,99);
   const base=prices[from][to],cost=Math.max(0,base-(rank-1));
   // 3D/A61B, A631, 3C/96A5, then 3D/AE23. The equipment check
   // examines item IDs. Neither hand quantity can block a switch.
   const reason=!bits?'crystal':status&192?'status':to>=unlocked[bits]?'locked':
    to===from?'same':level<minimum[to]?'level':gear.some(Boolean)?'gear':budget<cost?'cp':'ok';
   return {from,to,rank,progress,base,cost,reason,remaining:budget-(reason==='ok'?cost:0)};
  }
  const out=step(job,target,cp);
  // Return immediately, with no extra battles, equipment or earned CP.
  const back=out.reason==='ok'?step(target,job,out.remaining):null;
  return {out,back};
 }
 return {battery,plan};
}

function renderPlanner(){
 const el=id=>document.getElementById(id);
 const {rules,names,spells}=JSON.parse(el('data').textContent);
 const api=jobPlanner(rules),party=['루네스','아르크','레피아','잉구스'];
 const reasons={crystal:'크리스털이 필요합니다',status:'사망·석화 상태입니다',locked:'미해금',same:'현재 직업',
  level:'레벨 부족',gear:'장비 해제 필요',cp:'CP 부족',ok:'변경 가능'};
 let slots=[],p,target;
 const jobs=id=>names.forEach((name,j)=>el(id).add(new Option(name,j)));
 jobs('job');jobs('target');
 const inputs=['level','cp','status','job','rank','progress','target','other','otherProgress'];
 const group=id=>[...el(id).querySelectorAll('input')];
 const checked=id=>group(id).map(b=>b.checked);
 const fill=(id,items)=>group(id).forEach((b,k)=>b.checked=items[k]);
 const num=id=>el(id).value===''?NaN:Number(el(id).value);
 function showTarget(){
  el('target').value=target;
  const same=p.job===target;
  for(const [i,key] of ['other','otherProgress'].entries()){
   el(key).value=p.skills[target][i];el(key).disabled=same;
  }
 }
 function select(j){target=j;showTarget();draw();}
 function load(){
  p=slots.length?structuredClone(slots[num('slot')].actors[num('actor')]):
   {level:30,job:0,cp:50,bits:31,status:0,gear:Array(5).fill(false),skills:names.map(()=>[1,0])};
  for(const key of ['level','cp','job','status'])el(key).value=p[key];
  fill('gear',p.gear);fill('bits',group('bits').map((_,k)=>!!(p.bits&(1<<k))));
  [el('rank').value,el('progress').value]=p.skills[p.job];
  select(p.job===0?1:0);
 }
 function update(event){
  if(event.target===el('job')){
   p.job=num('job');
   [el('rank').value,el('progress').value]=p.skills[p.job];
   if(p.job===target)target=p.job===0?1:0;
   showTarget();
  }
  if(event.target===el('target'))return select(num('target'));
  p.level=num('level');p.cp=num('cp');p.status=num('status');p.gear=checked('gear');
  p.bits=checked('bits').reduce((b,on,k)=>b|(on<<k),0);
  p.skills[p.job]=[num('rank'),num('progress')];
  if(p.job!==target)p.skills[target]=[num('other'),num('otherProgress')];else showTarget();
  draw();
 }
 function line(id,s){
  const card=el(id);
  card.querySelector('h3').textContent=s?names[s.from]+' → '+names[s.to]:'복귀';
  card.querySelector('b').textContent=s?s.cost+' CP':'—';
  card.querySelector('span').textContent=s?'기본 '+s.base+' − 숙련도 할인 '+(s.rank-1)+' · 최저 0':'첫 변경 후 계산합니다.';
  const result=card.querySelector('strong');
  result.className=s?.reason==='ok'?'ok':'';
  result.textContent=s?reasons[s.reason]+' · '+(s.reason==='ok'?'잔여 '+s.remaining+' CP':'차감 없음'):'';
 }
 function draw(){
  el('error').textContent='';el('results').hidden=true;
  const rows=el('rows');rows.replaceChildren();
  try{
   const all=names.map((_,j)=>api.plan(p,j));
   const {out,back}=all[target];
   line('out',out);line('back',back);
   const list=el('spells');list.replaceChildren();
   const before=spells[p.job],after=spells[target];
   el('magic-title').textContent='일반 마법 허용 범위 · '+names[p.job]+' → '+names[target];
   for(let level=1;level<=8;level++){
    const row=list.insertRow();
    row.insertCell().textContent=level;
    for(const side of [before,after]){
     const cell=row.insertCell(),labels=side[level-1];
     cell.textContent=labels.length?labels.join(' · '):'—';
    }
   }
   el('note').textContent=out.reason==='ok'?'변경 후 숙련도 '+out.rank+' · 누적점 '+out.progress+
    (back.reason==='ok'?' / 복귀 후 숙련도 '+back.rank+' · 누적점 '+back.progress+' / 총 '+(out.cost+back.cost)+' CP':''):
    '조건을 충족하면 확인 후 CP가 차감됩니다.';
   for(const {out:s} of all){
    const tr=rows.insertRow(),button=document.createElement('button');
    button.textContent=names[s.to];button.onclick=()=>select(s.to);
    if(s.to===target)tr.className='selected';
    tr.insertCell().append(button);
    for(const value of [rules.minimum[s.to],s.rank,s.progress,s.cost,reasons[s.reason]])tr.insertCell().textContent=value;
   }
   el('results').hidden=false;
  }catch(e){el('error').textContent=e.message;}
 }
 function reset(){
  slots=[];el('save').value='';el('slot').replaceChildren();el('actor').value=0;
  el('origin').textContent='직접 입력 예시';el('source').hidden=true;load();
 }
 party.forEach((label,i)=>el('actor').add(new Option(label,i)));
 el('save').onchange=async()=>{
  const file=el('save').files[0];if(!file)return;
  try{
   if(![8192,32768].includes(file.size))throw Error('NES 8 KiB 또는 통합판 GBC 32 KiB 저장 파일을 선택하세요.');
   const data=await file.arrayBuffer();
   if(el('save').files[0]!==file)return;
   slots=api.battery(new Uint8Array(data));el('slot').replaceChildren();
   slots.forEach(({slot,backup},i)=>el('slot').add(new Option(slot+'번 슬롯'+(backup?' · 백업':''),i)));
   el('origin').textContent=file.size===8192?'NES 저장 사본':'GBC 저장 사본';
   el('actor').value=0;el('source').hidden=false;load();
  }catch(e){reset();el('origin').textContent='직접 입력 예시 · '+e.message;}
 };
 el('slot').onchange=el('actor').onchange=el('restore').onclick=load;
 el('reset').onclick=reset;
 inputs.forEach(id=>el(id).oninput=update);
 [...group('bits'),...group('gear')].forEach(b=>b.oninput=update);
 reset();
}

export async function jobPlannerPage(rom,translationDir){
 const rules=jobChangeRules(rom);
 const table=translationDir?new Map((await fs.readFile(translationDir+'/system_ko.txt','utf8'))
  .replace(/^\uFEFF/,'').split(/\r?\n/).map(l=>l.split('\t'))):null;
 if(translationDir)await verifyJobNames(rom,translationDir);
 const names=rules.minimum.map((_,i)=>table?.get(jobLabelKey(i))?.replaceAll(' ','')||'직업 '+i);
 // 9A69 and B8FD describe permission, independent of the currently
 // learned bits, MP cap, status or battle restrictions. No save is embedded.
 const commands=selectionTables(rom).tables.ff3_job_commands;
 const spells=names.map((_,job)=>Array.from({length:8},(_,level)=>{
  if(!commands.subarray(4*job,4*job+4).includes(21))return [];
  const list=[];
  for(let col=0;col<6;col++){
   const id=7*(7-level)+col,key=1+level*3+(col<3?24:0)+col%3;
   if(!sourceSpellEligibility(rom,id,job))continue;
   list.push(table?.get('MSG_MAGIC_NAME_'+String(key).padStart(2,'0'))?.replace(/^<[^>]+>/,'')||'주문 '+id);
  }
  return list;
 }));
 const payload=JSON.stringify({rules,names,spells}).replaceAll('<','\\u003c');
 return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>직업 변경 계산기 · GBC RPG Studio</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f1f4f8;color:#182e45;font:14px/1.5 "Malgun Gothic",sans-serif}
header{background:#12243b;color:white;font-size:19px;padding:16px 4%}header a{color:#9cd8ca;font-size:14px;margin-left:24px}
main{max-width:1160px;margin:auto;padding:22px}h1{font-size:24px;margin:0}h2{font-size:17px;margin:0 0 12px}h3{font-size:16px;margin:0}
p{color:#53667b;margin:6px 0 14px}button,select,input{border:1px solid #bfccdb;background:white;color:inherit;font:inherit;border-radius:6px;padding:7px}
button{cursor:pointer;font-weight:bold}button:hover{color:#006e60;border-color:#006e60}input[type=checkbox]{accent-color:#006e60}
input:disabled{color:#516474;background:#e7ecf1}
.bar,.bar>span{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.bar{margin-bottom:14px}
.bar input{max-width:100%}#origin{font-weight:bold;color:#006958}
.layout,.pair,.triple{display:grid;gap:12px}.layout{grid-template-columns:350px minmax(0,1fr);align-items:start}
.pair{grid-template-columns:1fr 1fr}.triple{grid-template-columns:1.1fr 1fr 1fr}
.pair input,.triple input,.pair select,.triple select{width:100%;margin-top:4px}
.box,aside{background:white;border:1px solid #dbe3ed;border-radius:10px;padding:16px}
fieldset{border:0;padding:0;margin:10px 0}fieldset label{display:inline-flex;align-items:center;margin-right:6px}
hr{border:0;border-top:1px solid #dbe3ed;margin:14px 0}
.box>*{display:block}.box b{font-size:27px;letter-spacing:-1px;margin:7px 0}.box span{color:#53667b;font-size:13px}
.box strong{margin-top:8px;color:#91410d}.box strong.ok{color:#006958}
#error{color:#8c3613}#note{margin:12px 1px;color:#173e56}
.scroll{max-height:470px;overflow:auto;padding:0;border-radius:8px}table{width:100%;white-space:nowrap;border-collapse:collapse;text-align:right;background:white}
th{background:#e3eaf4;position:sticky;top:0}th,td{padding:9px 13px;border-bottom:1px solid #dbe3ed;font-variant-numeric:tabular-nums}
td:first-child,th:first-child{text-align:left}td button{background:transparent;border:0;padding:0;color:#006958}
tr.selected{box-shadow:inset 3px 0 #05856c;background:#e7f6f3}
[hidden]{display:none!important}@media(max-width:900px){.layout{grid-template-columns:1fr}main{padding:14px}aside{min-width:0}.detail{min-width:0}}
@media(max-width:500px){.pair{grid-template-columns:1fr}.triple{gap:6px}header a{margin:0 8px}main{padding:10px}}
</style></head>
<body><header><b>GBC RPG Studio</b><a href="index.html">전투 데이터</a></header>
<main><h1>직업 변경 계산기</h1>
<p>저장 파일에서 파티를 읽거나 아래 값을 직접 바꾸세요. 계산은 이 창에서만 이루어지며 원본 파일은 변경되지 않습니다.</p>
<div class="bar"><input id="save" aria-label="NES 또는 GBC 저장 파일" type="file" accept=".sav,.srm">
<span id="source" hidden><select id="slot" aria-label="저장 슬롯"></select><select id="actor" aria-label="파티원"></select>
<button id="restore">다시 읽기</button></span><button id="reset">초기화</button><span id="origin" role="status"></span></div>
<div class="layout">
<aside><h2>파티원 조건</h2>
<div class="pair"><label>캐릭터 레벨<input id="level" type="number" min="1" max="99"></label>
<label>보유 CP<input id="cp" type="number" min="0" max="255"></label></div>
<fieldset id="bits"><legend>크리스털 해금 비트</legend>
<label><input type="checkbox">1</label><label><input type="checkbox">2</label><label><input type="checkbox">3</label>
<label><input type="checkbox">4</label><label><input type="checkbox">5</label></fieldset>
<label>상태 <select id="status"><option value="0">변경 가능</option><option value="64">석화</option><option value="128">사망</option><option value="192">사망·석화</option></select></label>
<fieldset id="gear"><legend>착용한 장비</legend>
<label><input type="checkbox">머리</label><label><input type="checkbox">몸</label><label><input type="checkbox">팔</label>
<label><input type="checkbox">오른손</label><label><input type="checkbox">왼손</label></fieldset><hr>
<div class="triple"><label>현재 직업<select id="job"></select></label><label>숙련도<input id="rank" type="number" min="1" max="99"></label><label>누적점<input id="progress" type="number" min="0" max="99"></label>
<label>변경 직업<select id="target"></select></label><label>숙련도<input id="other" type="number" min="1" max="99"></label><label>누적점<input id="otherProgress" type="number" min="0" max="99"></label></div>
<p>기본 비용에서 변경할 직업의 숙련도 − 1을 뺍니다. 누적점은 그대로 보관되고 비용 계산에는 쓰이지 않습니다.</p>
<p>복귀 비용은 변경 직후 장비나 CP에 변동 없이 원래 직업으로 돌아갈 때의 값입니다.</p>
</aside>
<div class="detail"><div id="error" role="alert"></div>
<div id="results"><div class="pair">
<div id="out" class="box"><h3></h3><b></b><span></span><strong></strong></div>
<div id="back" class="box"><h3></h3><b></b><span></span><strong></strong></div>
</div><p id="note" role="status"></p>
<div class="scroll"><table aria-label="직업별 변경 조건"><thead><tr><th>직업 선택</th><th>최소 레벨</th><th>숙련도</th><th>누적점</th><th>필요 CP</th><th>판정</th></tr></thead><tbody id="rows"></tbody></table></div>
<h2 id="magic-title"></h2>
<p>직업에 따라 허용되는 주문입니다. 실제 시전에는 주문 습득과 해당 레벨의 MP가 필요하며 전투 조건과 상태이상의 영향도 받습니다.</p>
<div class="scroll"><table aria-labelledby="magic-title"><thead><tr><th>레벨</th><th>현재 직업</th><th>변경 직업</th></tr></thead><tbody id="spells"></tbody></table></div>
</div></div></div></main>
<script id="data" type="application/json">${payload}</script>
<script>${jobPlanner.toString()}
(${renderPlanner.toString()})();</script></body></html>`;
}
