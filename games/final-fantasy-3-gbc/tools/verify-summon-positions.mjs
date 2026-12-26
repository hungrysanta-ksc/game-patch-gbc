import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import {ROOT,input,check} from './source.mjs';

// The encounter and party are diagnostic inputs. Never inject the selected
// summon effect. Bank 34 draws it at command execution and the NES CPU
// oracle checks the choice on the same counters.
const cases=[];
for(let actor=1;actor<=4;actor++)for(const back of [0,1])for(let tier=6;tier<=8;tier++){
 const formation=actor===3?tier-6:3;
 const seed=actor===1||actor===4?2:22;
 cases.push([formation,seed,tier,actor===2?15:19,actor,back]);
}
cases.push([3,2,1,19,1,0],[3,4,2,19,2,1],[0,22,3,19,2,1],[1,22,4,19,3,0],
 [1,22,5,19,1,1],[3,2,5,15,4,0],[2,22,2,19,4,0],[3,4,7,19,3,1]);
const args=process.argv.slice(2),reuse=args.includes('--reuse');
const raster=args.includes('--raster'),report=raster?'summon-raster':'summon-positions';
if(raster){
 // Last column enables the real $7ED8 high bit before enemy selection.
 // Neither the job branch nor the success, mask or RNG is injected.
 cases.length=0;
 cases.push([3,22,2,15,2,0],[3,22,2,15,2,1],[3,2,6,19,1,0],[3,2,6,19,1,1],
  [3,22,6,15,2,1],[3,2,6,19,1,0,1],[3,22,3,15,2,1],[3,22,3,19,2,0],
  [3,22,2,15,2,0,1],[3,22,7,15,2,0],[3,22,8,15,2,1,1],[3,22,1,15,2,0,1],
  [3,2,2,15,1,1],[3,22,7,15,2,0,1],[3,22,2,15,2,1,1],[0,22,6,19,3,1],
  [3,4,2,15,2,1],[3,2,6,15,1,1]);
}
const workers=Number(args.find(s=>s.startsWith('--workers='))?.slice(10)??2);
check(args.every(s=>s==='--reuse'||s==='--raster'||/^--workers=[1-8]$/.test(s)),'Use [--raster] [--reuse] [--workers=1..8]');
const run=promisify(execFile),cwd=ROOT,opts={cwd,timeout:1500000,maxBuffer:8000000};
const {local}=await input();
if(!reuse)await run(process.execPath,['tools/audit-summon-positions.mjs'],opts);
const capacity=JSON.parse(await fs.readFile(ROOT+'/evidence/summon-capacity.json'));
if(!reuse){
 await run(local.dotnet,['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','--output',ROOT+'/build/position-runner','--configfile',ROOT+'/tools/Capture/NuGet.Config'],{...opts,env:{...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'}});
}
const queue=cases.slice(),results=[],errors=[];
async function worker(){
 while(queue.length){
  const [formation,seed,tier,job,caster,b,boss]=queue.shift(),back=!!b;
  const name=[boss?'summon-boss':raster?'summon-raster':'summon-pos',formation,seed,tier,job,caster,back?'back':'front'].join('-');
  const flags=['--cast','--position-batch',...(boss?['--boss']:raster?['--raster']:[]),'--position='+[formation,seed,tier].join(','),'--summon='+job,'--caster='+caster,...(back?['--back']:[]),...(reuse?['--reuse']:[])];
  try{
   const {stdout}=await run(process.execPath,['tools/verify-stone-dense.mjs',...flags],opts);
   const r=JSON.parse(stdout),c=r.runs[0];
   check(r.romSha256===capacity.romSha256&&r.formation===formation&&r.seed===seed,'Exact build, formation, seed');
   check(c.job===job&&c.actor===caster-1&&c.back===back&&Math.floor(c.family/3)===tier-1,'Selected actor and summon');
   if(raster)check(c.boss===!!boss,'Original boss flag');
   check(c.peak<=10&&c.max<=40&&c.mp.join()==='3,2'&&!r.uninitialized&&!r.timerIfLost&&!r.oam[1],'Native safety checks');
   results.push({...c,name,profile:r.profile,formation,seed,population:[...Buffer.from(r.counts,'hex')].reduce((a,b)=>a+b),
    apuWrites:r.bus[6],audioTicks:r.audioTicks,requests:r.sounds,screens:r.screens,stack:r.stack.untouched,
    drift:r.timerDriftRangeUs,uninitialized:r.uninitialized,core:r.coreSha256});
   console.log('Passed '+name+' branch '+c.family);
  }catch(e){errors.push(name+' '+(e.stderr||e.message));}
 }
}
await Promise.all(Array.from({length:workers},worker));
check(!errors.length,errors.join('\n'));
results.sort((a,b)=>a.family-b.family||a.actor-b.actor||a.back-b.back);
check(results.length===cases.length&&new Set(results.map(r=>r.core)).size===1,'Complete single-core sweep');
if(raster){
 for(const n of [0,17,22])check(results.some(x=>x.boss&&x.family===n&&x.failed&&!x.scans&&!x.death&&x.sounds.length===1),'Boss refusal '+n);
 check(results.some(x=>x.boss&&x.family===3&&!x.hit&&x.scans===128),'Resisted status still renders Shiva');
 check(results.some(x=>x.boss&&x.family===4&&x.hit&&x.numbers),'Boss receives ordinary elemental damage');
 check(results.some(x=>x.boss&&x.family===18&&!x.hit&&!x.flashes),'Demon Eye no-hit return');
 for(const back of [true,false]){
  check(results.some(x=>x.back===back&&x.family===17&&x.scans===96),'Four bands, both orientations');
  check(results.some(x=>x.back===back&&x.family===3&&x.scans===128&&!x.boss),'Wave, both orientations');
 }
 for(const n of [4,7,8,16,18])check(results.some(x=>x.family===n&&x.flashes),'Source target colors '+n);
}else{
for(let level=5;level<8;level++){
 const set=results.filter(r=>Math.floor(r.family/3)===level);
 check(new Set(set.map(r=>2*r.actor+Number(r.back))).size===8&&new Set(set.map(r=>r.kind)).size===3,'Both directions, all four casters and three source branches '+level);
}
check(results.some(r=>r.family===17&&r.failed)&&results.some(r=>r.family===17&&!r.failed),'Successful and resisted Zantetsuken');
check(results.some(r=>r.quakeWithReuse)&&results.some(r=>r.logical===47),'Quake plus spill, and all seven extra Titan slots');
}
const sum=k=>results.reduce((a,c)=>a+c[k],0),max=k=>Math.max(...results.map(r=>r[k]));
const totals={...(raster?{scans:sum('scans'),flashes:sum('flashes')}:{}),cases:results.length,profiles:new Set(results.map(r=>r.profile)).size,branches:new Set(results.map(r=>r.family)).size,
 followPeak:Math.max(...results.map(r=>r.follow.peak)),followPhysical:Math.max(...results.map(r=>r.follow.max)),digits:sum('digitCount'),
 peak:max('peak'),physical:max('max'),logical:max('logical'),minStack:Math.min(...results.map(r=>r.stack)),driftUs:max('drift'),
 summonSfx:results.reduce((n,r)=>n+r.sounds.length,0),...Object.fromEntries(['reused','quakeWithReuse','poses','numbers','death','screens','audioTicks','requests','apuWrites','uninitialized'].map(k=>[k,sum(k)]))};
await fs.writeFile(ROOT+'/evidence/'+report+'.json',JSON.stringify({romSha256:capacity.romSha256,capacity:capacity.totals,totals,results},null,2)+'\n');
console.log(JSON.stringify(totals));
// Only local screenshot references go into the private report.
const names=['초코보','시바','라무','이프리트','타이탄','오딘','리바이어선','바하무트'];
const kinds=['환술사 백마법','환술사 흑마법','마계환사 합체'];
const stages={list:'목록',charge:'준비',summon:'등장',effect:'효과',raster:'주사선',flash:'섬광',numbers:'숫자',death:'사망',home:'복귀'};
const buttons=(keys,start='summon')=>keys.map(k=>'<button data-stage="'+k+'" aria-pressed="'+(k===start)+'">'+stages[k]+'</button>').join('');
const cards=[];
for(const c of results.sort((a,b)=>Math.floor(a.family/3)-Math.floor(b.family/3)||a.back-b.back||a.actor-b.actor)){
 const keys=Object.keys(stages).filter(k=>(k!=='raster'||c.scans)&&(k!=='flash'||c.flashes)&&(k!=='effect'||!c.failed)&&(k!=='numbers'||c.numbers)&&(k!=='death'||c.death));
 const title=(c.boss?'보스 조건 · ':'')+names[Math.floor(c.family/3)]+' · '+(c.actor+1)+'번 '+(c.back?'백어택':'정면');
 const count=raster?(c.scans||c.flashes||0):0;
 const start=count?(c.scans?'raster':'flash'):'summon';
 const first=c.scans?36:3;
 const slider=count?'<label>표시 순서 <output>'+first+'</output> / '+count+'<input aria-label="'+title+' 표시 순서" type="range" min="1" max="'+count+'" value="'+first+'"></label>':'';
 for(let i=1;i<=count;i++)await fs.access(ROOT+'/evidence/'+c.name+'/line-'+i+'.png');
 for(const k of keys)await fs.access(ROOT+'/evidence/'+c.name+'/'+k+'.png');
 cards.push('<article data-tier="'+Math.floor(c.family/3)+'" data-side="'+Number(c.back)+'" data-dir="'+c.name+'"><h2>'+title+'</h2><p>'+kinds[c.kind]+(c.failed?' · 실패':'')+' · 적 '+c.population+'명 · 편성 '+c.formation+'</p>'+
 '<img width="160" height="144" alt="'+title+'" src="'+c.name+'/'+start+'.png"><nav>'+buttons(keys,start)+'</nav>'+slider+
 '<p>슬롯 최대 '+c.max+'/40 · 한 줄 '+c.peak+'/10 · '+(c.elapsedMs/1000).toFixed(2)+'초</p>'+
 '<small>효과음 '+c.sounds.length+'회 · 숫자 '+c.numbers+'장'+(c.logical>40?' · 동시 객체 '+c.logical+'개':'')+'</small></article>');
}
const filters=(raster?[-1,1,5,2,6,0,7]:[5,6,7,0,1,2,3,4,-1]).map(i=>'<button data-filter="'+i+'" aria-pressed="'+(i===(raster?-1:5))+'">'+(names[i]??'전체')+'</button>');
const html=`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>소환수와 시전자 위치 비교</title><style>
*{box-sizing:border-box}body{margin:32px auto;max-width:1480px;padding:0 16px 64px;background:#0e1521;color:#edf3ff;font:15px/1.6 system-ui}
h1{font-size:24px;margin:0}h2{font-size:17px;margin:0}p{margin:6px 0;color:#becfe3}small{color:#93ccdc}
nav{display:flex;gap:4px;flex-wrap:wrap}header{position:sticky;z-index:1;top:0;padding:12px 0 16px;background:#0e1521}header nav+nav{margin-top:8px}
main{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
article{border-radius:10px;background:#1b293b;padding:14px}img{display:block;width:100%;height:auto;max-width:320px;margin:8px auto 14px;image-rendering:pixelated}
button{font:inherit;cursor:pointer;padding:4px 12px;background:#304661;border:0;border-radius:5px;color:#edf3ff}
label{display:block;margin-top:10px;font:14px system-ui}input[type=range]{width:100%;accent-color:#91d9ec}article button{font-size:13px;padding:3px 5px}button[aria-pressed=true]{background:#91d9ec;color:#101924}
button:focus-visible{outline:2px solid white}button:hover{box-shadow:inset 0 0 0 1px #fff}
@media(max-width:1199px){main{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:590px){main{grid-template-columns:1fr}header{position:static}}
</style><h1>소환 연출과 시전자 위치</h1><p>실제 GBC 에뮬레이터에서 촬영한 ${totals.cases}개 전투입니다. 편성과 시전 조건을 지정하고 마법 목록에서 선택했습니다. 시간은 전진부터 복귀까지입니다. 실패한 참철검은 공격 효과 없이 복귀합니다. ${raster?'슬라이더로 주사선과 섬광을 한 장씩 비교할 수 있습니다. 보스 조건은 일반 적 편성에 보스 판정 비트를 설정해 검사했습니다.':''}</p>
<header><nav>${filters.join('')}</nav><nav><button data-side-filter="-1" aria-pressed="true">양쪽</button><button data-side-filter="0" aria-pressed="false">정면</button><button data-side-filter="1" aria-pressed="false">백어택</button></nav><nav>같이 보기 ${buttons(raster?['list','charge','summon','raster','flash','effect','home']:['list','charge','summon','effect','home'],raster?'':'summon')}</nav></header>
<main>${cards.join('')}</main>
<script>
const cards=[...document.querySelectorAll('article')];
function mark(b){for(const q of b.parentNode.querySelectorAll('button'))q.setAttribute('aria-pressed',q===b)}
function stage(a,k){const b=a.querySelector('[data-stage="'+k+'"]');if(!b){if(k==='effect')stage(a,'home');return}mark(b);const t=a.querySelector('input');if(t&&(k==='raster'||k==='flash')){t.value=k==='raster'?36:3;a.querySelector('output').textContent=t.value}a.querySelector('img').src=a.dataset.dir+'/'+k+'.png'}
function filter(b){
 mark(b);
 const tier=document.querySelector('button[data-filter][aria-pressed=true]').dataset.filter;
 const side=document.querySelector('button[data-side-filter][aria-pressed=true]').dataset.sideFilter;
 for(const a of cards)a.hidden=(tier!=='-1'&&a.dataset.tier!==tier)||(side!=='-1'&&a.dataset.side!==side);
}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-filter')||b.hasAttribute('data-side-filter'))return filter(b);
const a=b.closest('article');if(a){stage(a,b.dataset.stage);for(const t of document.querySelectorAll('header [data-stage]'))t.setAttribute('aria-pressed','false')}
else{mark(b);for(const card of cards)stage(card,b.dataset.stage)}});
document.addEventListener('input',e=>{
 const t=e.target,a=t.closest('article');if(!a||t.type!=='range')return;
 a.querySelector('output').textContent=t.value;
 a.querySelector('img').src=a.dataset.dir+'/line-'+t.value+'.png';
 for(const b of document.querySelectorAll('header [data-stage]'))b.setAttribute('aria-pressed','false');
 for(const b of a.querySelectorAll('button'))b.setAttribute('aria-pressed','false');
});
filter(document.querySelector('header [data-filter]'));
</script></html>`;
await fs.writeFile(ROOT+'/evidence/'+report+'.html',html);
