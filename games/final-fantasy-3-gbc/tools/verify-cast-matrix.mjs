import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import {ROOT,check} from './source.mjs';

// Run serially so that VerifyDungeon builds never share an active obj directory.
// Each child creates its own native core, home, input trace and screenshot index.
const run=promisify(execFile),cases=[];
const summons=process.argv.includes('--summons'),family=process.argv.includes('--summon-family');
const lifecycle=process.argv.includes('--spell-lifecycle');
const args=process.argv.slice(2).filter(arg=>arg!=='--spell-lifecycle'&&arg!=='--summons'&&arg!=='--summon-family');
const groupArgs=args.filter(s=>s.startsWith('--group='));
check([summons,lifecycle,family].filter(Boolean).length<=1&&groupArgs.length<=(lifecycle||summons||family?0:1)&&args.every(arg=>arg==='--reuse'||/^--group=(35|45)$/.test(arg)),'Usage: verify-cast-matrix.mjs [--group=35|45|--spell-lifecycle|--summons|--summon-family] [--reuse]');
const group=Number(groupArgs[0]?.slice(8)??0);
let romSha256,coreSha256;
const scenarios=family?Array.from({length:24},(_,n)=>n).filter(n=>n<12||n>=15).map(n=>({
 n,name:'branch-'+n,actor:1,flags:['--family='+n,'--summon='+(n%3===2?19:15)]
})):summons?[15,19,20].map(job=>({job,actor:1,name:'job-'+job,flags:['--summon='+job]})):lifecycle?[
 {name:'loss',actor:1,flags:['--group=35','--reflect'],mask:254,remaining:6},
 {name:'ko',actor:1,flags:['--group=35','--reflect','--caster-ko'],mask:255,remaining:7},
 {name:'empty',actor:1,flags:['--group=35','--lost-single'],mask:0,remaining:7},
 {name:'combined',actor:1,flags:['--group=35','--reflect','--caster-ko','--lost-target'],mask:254,remaining:6}
]:Array.from({length:4},(_,actor)=>({actor,name:String(actor+1),flags:[]}));
for(const back of [false,true])for(const scenario of scenarios){
 if(family&&back!==(scenario.n%3===1))continue;
 if(summons&&(scenario.job===19&&!back||scenario.job===20&&back))continue;
 const {name,actor}=scenario,position=(back?'back':'front')+'-'+name;
 console.log('Checking '+position);
 const flags=['--cast','--caster='+(actor+1),...(back?['--back']:[]),...scenario.flags,...args];
 const {stdout}=await run(process.execPath,['tools/verify-stone-dense.mjs',...flags],{cwd:ROOT});
 const r=JSON.parse(stdout),c=r.runs[0];
 romSha256??=r.romSha256;
 coreSha256??=r.coreSha256;
 check(r.romSha256===romSha256&&r.coreSha256===coreSha256,'Same cartridge and native core');
 check(r.runs.length===1&&c.actor===actor&&c.back===back,'Distinct caster and side');
 if(family){
  check(c.family===scenario.n&&c.kind===scenario.n%3&&c.mp.join()==='3,2'&&c.peak<=10&&c.max<=40,'Actual branch, MP and OAM');
  c.summonRequests=c.sounds;c.spellSounds=c.sounds.length;
 }else if(summons){
  // The controlled encounters exercise different draws. The CPU
  // oracle checks the actual branch independently of this coverage gate.
  const kind=scenario.job===15?Number(back):2;
  check(c.job===scenario.job&&c.kind===kind&&c.mp.join()==='3,2','Summon branch and MP');
  check(c.peak<=10&&c.numbers===32&&c.digitCount&&c.sounds.length===2,'Complete summon presentation');
  check(kind===2?c.mask===255&&c.damage.every(d=>d!==65535)&&c.death===74:c.digitCount===4,'All targeted numbers');
  if(scenario.job===20)check(c.digitCount===32,'Eight simultaneous four-digit numbers');
  c.summonRequests=c.sounds;
  c.spellSounds=c.sounds.length;
 }else if(lifecycle){
  check(c.spell===35&&c.mask===scenario.mask&&c.remaining===scenario.remaining&&c.mp.join()==='3,2','Reserved spell cost and survivors');
  check(c.chargePeak<=10&&c.peak<=10&&c.numbers===(name==='empty'?0:64)&&c.death===(name==='empty'?0:74),'Complete presentation');
  if(name==='empty')check(!c.magic&&c.preparation===56&&!c.digitCount,'No target substitution');
  else check(c.reflect&&c.allyDigits&&c.digitCount&&c.partyKO===(name==='loss'?null:actor),'Both numeral pages and expected KO');
 }else check(c.mask===255&&c.spell===(group||37)&&(group?c.chargePeak<=10&&c.spellSounds===9&&c.numbers===32&&c.death===74&&c.remaining===7&&c.mp.join()==='3,2':c.spellSounds===8),'Complete eight-target body');
 cases.push({position,...c,screens:r.screens,audioTicks:r.audioTicks,sounds:r.sounds,apuWrites:r.bus[6],
  uninitialized:r.uninitialized,timerDriftRangeUs:r.timerDriftRangeUs,stackFree:r.stack.untouched});
}
if(family)cases.sort((a,b)=>a.family-b.family);
const sum=key=>cases.reduce((n,c)=>n+c[key],0);
const totals=Object.fromEntries(['screens',summons||family?'poses':'magic','numbers','death','audioTicks','sounds','spellSounds','apuWrites'].map(k=>[k,sum(k)]));
const report={romSha256,coreSha256,totals,cases};
await fs.writeFile(ROOT+'/evidence/cast-matrix'+(family?'-summon-family':summons?'-summons':lifecycle?'-lifecycle':group?'-'+group:'')+'.json',JSON.stringify(report,null,2)+'\n');
if(family){
 const names=['초코보','시바','라무','이프리트','타이탄','오딘','리바이어선','바하무트'];
 const cards=cases.map(c=>{
  const dir='summon-family-'+(c.family||'0-dash')+'/',sides=['환술사 백마법','환술사 흑마법','마계환사 합체'];
  const pages=[['summon','등장'],['effect','효과'],...(c.numbers?[['numbers','숫자']]:[]),...(c.death?[['death','사망']]:[]),['list','선택']];
  return '<article><h2>'+names[Math.floor(c.family/3)]+' <small>'+sides[c.kind]+'</small></h2>'+
   '<img width="160" height="144" src="'+dir+'summon.png" alt="'+names[Math.floor(c.family/3)]+' 전투 화면"><nav>'+
   pages.map(([p,label],i)=>'<button aria-pressed="'+(!i)+'" data-src="'+dir+p+'.png">'+label+'</button>').join('')+
   '</nav><p>'+(c.back?'백어택':'정면')+' · 최대 '+c.max+'개 · 한 줄 '+c.peak+'개 · '+(c.elapsedMs/1000).toFixed(2)+'초</p></article>';
 }).join('');
 const html=`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>GBC 소환 분기 비교</title>
<style>
*{box-sizing:border-box}body{margin:24px auto;padding:0 12px;max-width:1160px;background:#101620;color:#e8eef7;font:16px/1.5 system-ui}
main{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}article{padding:14px;background:#1b2738;border-radius:8px}
h1{font-size:24px}h2{font-size:18px;margin:0 0 12px}small{color:#a8ddff;font-size:14px}p{color:#b6c6de;font-size:14px}
img{display:block;width:100%;max-width:320px;height:auto;margin:auto;image-rendering:pixelated}
nav{display:flex;gap:4px;flex-wrap:wrap;margin-top:12px}button{cursor:pointer;border:0;border-radius:4px;padding:6px 9px;background:#313e53;color:#e8eef7}
button[aria-pressed=true]{background:#86caff;color:#091722}button:focus-visible{outline:2px solid white}
@media(max-width:780px){main{grid-template-columns:1fr}article{max-width:360px;margin:auto;width:100%}}
</style>
<h1>소환수 7종의 전투 화면</h1><p>적 8명 편성에서 마법을 선택해 촬영한 GBC 화면입니다. 시간은 전진부터 복귀 또는 이탈까지입니다. 숫자와 사망 시간은 제외했습니다.</p>
<main>${cards}</main>
<script>document.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;const a=b.closest("article");a.querySelector("img").src=b.dataset.src;for(const item of a.querySelectorAll("button"))item.setAttribute("aria-pressed",String(item===b))})</script></html>`;
 await fs.writeFile(ROOT+'/evidence/summon-family.html',html);
}
console.log(JSON.stringify(totals));
