import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import {ROOT,input,check,hash} from './source.mjs';

// Do not set a spell, target, RNG result, damage value or animation in
// these fixtures. A732 acts on an incoming clock and script index.
const args=process.argv.slice(2),reuse=args.includes('--reuse');
check(args.every(x=>x==='--reuse'||/^--workers=[1-8]$/.test(x)),'Use [--workers=1..8] [--reuse]');
const workers=Number(args.find(x=>x.startsWith('--workers='))?.slice(10)??3);
const run=promisify(execFile),opts={cwd:ROOT,timeout:1500000,maxBuffer:8e6};
const {local}=await input(),rom=ROOT+'/build/scene-dungeon/ff3-scene-layout.gbc';
const romSha256=hash(await fs.readFile(rom));
if(!reuse)await run(local.dotnet,['build',ROOT+'/tools/VerifyDungeon/VerifyDungeon.csproj','-c','Release','--output',ROOT+'/build/outcome-runner','--configfile',ROOT+'/tools/Capture/NuGet.Config'],
 {...opts,env:{...process.env,APPDATA:ROOT+'/.local/config',DOTNET_CLI_HOME:ROOT+'/.local/dotnet',DOTNET_CLI_TELEMETRY_OPTOUT:'1'}});
const cases=[
 ['아몬 · 불꽃',0,'amon'],['아몬 · 불꽃',1,'amon'],
 ['하인 · 1번 주문',0,'hein'],['하인 · 2번 주문',1,'hein-2'],['하인 · 3번 주문',0,'hein-3'],
 ['하인 · 배리어 체인지',0,'hein-shift'],['아몬 · 배리어 체인지',1,'amon-shift'],
 ['하인 · 오딘 반사',0,null,6,'summon-pos',15,83],['아몬 · 오딘 반사',1,null,6,'summon-pos',15,365],
 ['하인 · 참철검',0,null,6,'summon-pos',17,83],['아몬 · 참철검',1,null,6,'summon-pos',17,365],
 ['하인 · 바하무트',0,null,8,'summon-pos',23,83],['아몬 · 리바이어선',1,null,7,'summon-pos',20,365],
 ['초코보 · 필드 복귀',0,null,1,'escape',0],
 ['이프리트 · 회복',0,null,4,'filtered',9],['오딘 · 반사',0,null,6,'filtered',15],
 ['바하무트 · 가속',0,null,8,'filtered',21],
 ['시바 · 물결',0,null,2,'summon-raster',3],['오딘 · 참철검',1,null,6,'summon-pos',17]
];
// Start the long raster/escape paths early, keeping display order stable.
const queue=cases.slice().reverse(),results=[],errors=[];
async function worker(){
 while(queue.length){
  const row=queue.shift(),[title,back,foe,tier=1,prefix,family,site]=row;
  const cut=family===17,reflect=family===15,high=!!site&&!reflect||cut,job=high?19:15,caster=high?1:2,seed=high?2:22;
  const formation=site??(foe?(foe.startsWith('hein')?83:365):3);
  const name=[foe?'ai-'+foe:prefix,formation,seed,tier,job,caster,back?'back':'front'].join('-');
  const flags=['--cast','--outcome-batch','--position='+formation+','+seed+','+tier,'--summon='+job,'--caster='+caster];
  if(foe)flags.push('--foe='+foe);
  if(prefix==='filtered')flags.push('--filtered');
  if(prefix==='escape')flags.push('--escape-return');
  if(prefix==='summon-raster')flags.push('--raster');
  if(back)flags.push('--back');
  if(reuse)flags.push('--reuse');
  try{
   const {stdout}=await run(process.execPath,['tools/verify-stone-dense.mjs',...flags],opts);
   const r=JSON.parse(stdout),c=r.runs[0];
   check(r.romSha256===romSha256&&r.formation===formation&&r.seed===seed&&c.back===!!back,'Exact build, formation, orientation');
   check(foe?c.foe===foe:c.family===family&&c.mp.join()==='3,2'&&!!c.failed===(!!site&&cut),'Expected action and cost');
   if(site||foe)check(c.formation===formation&&c.dots>0,'Verified F7 screen');
   check(!r.timerIfLost&&!r.uninitialized&&!r.memory.faults&&!r.oam[1]&&c.peak<=10&&c.max<=40,'Runtime and audio');
   if(site){
    check(c.boss&&c.mask===(reflect?240:128),'F7 target mask and formation flags');
    check((cut||reflect)?c.numbers===0&&c.scans===0:c.numbers===32&&c.digitCount===4,'Denied cut or full summon numerals');
    check(c.dead===(family===23?128:0)&&c.death===(family===23?74:0),'Removal only for lethal Bahamut');
   }
   if(prefix==='filtered')check(c.mask===224&&c.sounds.length===4,'Three surviving allies');
   if(family===3||(cut&&!site))check(c.scans===(cut?96:128),'Raster effect');
   results.push({...c,name,title,index:cases.indexOf(row),core:r.coreSha256,stack:r.stack.untouched,
    ticks:r.audioTicks,writes:r.bus[6],requests:r.sounds,screens:r.screens,drift:r.timerDriftRangeUs});
   console.log('Passed '+name);
  }catch(e){errors.push(name+' '+(e.stderr||e.message));}
 }
}
await Promise.all(Array.from({length:workers},worker));
check(!errors.length,errors.join('\n'));
check(results.length===cases.length&&new Set(results.map(x=>x.core)).size===1&&romSha256===hash(await fs.readFile(rom)),'Single core and build');
results.sort((a,b)=>a.index-b.index);
const sum=k=>results.reduce((n,r)=>n+(r[k]??0),0);
const totals={cases:cases.length,...Object.fromEntries(['ticks','writes','requests','screens','digitCount','numbers','death','scans'].map(k=>[k,sum(k)])),
 peak:Math.max(...results.map(r=>Math.max(r.peak,r.follow?.peak??0))),
 slots:Math.max(...results.map(r=>Math.max(r.max,r.follow?.max??0))),
 stack:Math.min(...results.map(r=>r.stack)),driftUs:Math.max(...results.map(r=>r.drift))};
check(totals.peak<=10&&totals.slots<=40,'Physical OAM limits');
const output=ROOT+'/evidence/summon-outcomes';
await fs.writeFile(output+'.json',JSON.stringify({romSha256,totals,results},null,2)+'\n');
const cards=[];
for(const r of results){
 const files=await fs.readdir(ROOT+'/evidence/'+r.name);
 const views=[['entry','등장'],['summon','소환'],['effect','효과'],['numbers','숫자'],['death','퇴장'],['field','복귀']].filter(([key])=>files.includes(key+'.png'));
 check(views.length,'Verified screenshots for '+r.name);
 const pics=views.map(([key,label])=>'<figure><img alt="'+label+'" src="'+r.name+'/'+key+'.png"><figcaption>'+label+'</figcaption></figure>').join('');
 cards.push('<article><h2>'+r.title+' · '+(r.back?'백어택':'정면')+'</h2><p>화면 '+r.screens+'장 · 오디오 '+r.ticks+'틱 · 효과음 '+r.requests+'회</p><div>'+pics+'</div></article>');
}
await fs.writeFile(output+'.html',`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>소환 결과와 보스 행동</title>
<style>body{margin:auto;padding:24px;max-width:1100px;background:#101620;color:#edf4ff;font:16px/1.5 system-ui}h2{font-size:19px}article{border-top:1px solid #485365;padding:12px 0 24px}div{display:flex;gap:16px;flex-wrap:wrap}figure{margin:0}img{width:320px;max-width:100%;image-rendering:pixelated}p,figcaption{color:#b9cbe4}</style>
<h1>소환 결과와 보스 행동</h1><p>통합 ROM · ${totals.cases}개 경로 · ${totals.screens}장 검사</p>
<p>시험 던전에서 원작 이벤트 명령을 호출해 하인 83번과 아몬 365번 편성을 불러왔습니다. 백어택과 후속 턴의 행동 순서는 검증용으로 지정했습니다.</p>${cards.join('')}</html>`);
console.log(JSON.stringify(totals));
