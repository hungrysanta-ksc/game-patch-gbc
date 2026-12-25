import {sourceTurn,turnSeed} from './battle-turn-source.mjs';
import {check} from './source.mjs';
import {selectionTables,sourceTarget,sourceCommandCursor} from './battle-select-source.mjs';
import {sourceCollection,COLLECTION as K} from './battle-collection-source.mjs';
import {originalSelectionView} from './battle-select-view-source.mjs';
import {liveUiAssets} from './battle-live-ui.mjs';
import {compactOriginalBox} from './battle-action-ui.mjs';
import {hpGlyphs,hpGlyphIndex} from './battle-hp-font.mjs';
import {sourceMessage} from './battle-message-source.mjs';
import {screen} from './battle-screen.mjs';
import {contextReference} from './battle-context-source.mjs';
import {motionRngTable} from './battle-motion-sprites.mjs';

// Expected state comes from the original 6502 consumers, not the live C menu.
export async function auditLiveMenu(rom,local,actual){
 const shots=actual.menuShots,e=actual.entries[0],{tables}=selectionTables(rom);
 check(shots.length===(actual.menuStoneHead?7:actual.menuGuard?12:actual.menuAuto?11:15),'Actual menu button trace');
 const view=originalSelectionView(rom,{formation:e.formation,counts:[...Buffer.from(e.counts,'hex')],back:e.type===136}),ui=await liveUiAssets(rom,local.text),party=Buffer.from(e.party,'hex');
 const env=Buffer.from(view.env);for(let i=0;i<4;i++)env[20+i]=Buffer.from(shots[0].records,'hex')[i*64+2]&1;
 let state=Buffer.alloc(K.bytes),target=Buffer.alloc(11),row=0,mode=1;
 state.set(Buffer.from(actual.turnRun.enemies,'hex'));state.set(Buffer.from(actual.turnRun.fightBefore,'hex'),K.fight);state.set(Buffer.from(shots[0].bag,'hex'),K.bag);state[K.ui+1]=255;
 let counters=Buffer.from(actual.turnRun.rngEnemies,'hex');
 const collect=(op,args=[0,0,0])=>{state[K.op]=op;state.set(args,K.args);const r=sourceCollection(rom,state);check(r.ok,'Source menu collector '+op);state=r.state;
  while(op!==3&&state[K.ui+1]===2){const b=turnSeed(2);b.set(state.subarray(0,828));b[820]=state[K.ui];const r=sourceTurn(rom,b,[...counters.subarray(1)],motionRngTable(rom,counters[0]*2));check(r.ok,'Original automatic selection');r.state.copy(state,0,0,820);r.state.copy(state,821,821,828);counters.set(r.counters,1);state[K.ui]++;state[K.ui+1]=0;state[K.op]=1;const next=sourceCollection(rom,state);check(next.ok,'Automatic selection rejoins 986F');state=next.state;}
 };
 collect(6);
 const finish=()=>{if(state[K.ui+1]===1){collect(5);mode=3;}};
 let maxLine=0,maxObjects=0,displayQueued;const patternDeltas=[];
 for(const [n,s]of shots.entries()){
  let key={AB:3,A:1,B:2,U:16,D:32,L:64,R:128}[s.label]??0;
  if(n){if(mode===1){key&=-key;const commands=tables.ff3_job_commands.subarray(party[256+state[K.ui]*64]*4);row=sourceCommandCursor(rom,row,+(commands[2]===255),key);
    if(key===2){collect(2);row=0;}
    else if(key===1){const cmd=commands[row];collect(3,[row,cmd,0]);if(cmd===4){target=sourceTarget(rom,env,Buffer.alloc(11),0,{begin:true});mode=2;}else {check(cmd===5,'Declared menu command');collect(4,[cmd,0,0]);row=0;finish();}}
   }else {target=sourceTarget(rom,env,target,key);if(!target[0]&&!target[1]){state[K.ui+22+state[K.ui]]=target[9];mode=1;if(target[7]){collect(4,[4,target[7],target[8]]);row=0;finish();}else collect(1);}}
  }
  if(mode!==2)displayQueued=Buffer.from(state.subarray(K.ui+2,K.ui+6));
  if(n){const delta=(s.uiBytes-shots[n-1].uiBytes)&65535;patternDeltas.push(delta);check(delta===(n===shots.length-1?1600:(actual.menuStoneHead?[4]:actual.menuGuard?[5,7,9]:[5,6,8,10,12]).includes(n)?256:0),'Only changed menu tiles transmitted '+n);}
  const m=Buffer.from(s.menu,'hex'),o=Buffer.from(s.screen.oam,'hex'),v=Buffer.from(s.screen.vram,'hex'),motion=Buffer.from(s.motion,'hex');
  for(let i=0;i<4;i++){
   const normalized=contextReference(rom)(2,Buffer.from([state[i*64+1],state[i*64+2],0,0,0,0,0,0])).state[2],base=normalized&8?176:208+(motion[1+i]&1)*16;
   const x=mode!==3&&i===state[K.ui]?192:base;
   check(motion[5+i]===normalized&&motion[13+i]===x&&motion[21+i]===x,'Canonical selected/automatic party position '+n+'/'+i);
  }
  check(s.mode===mode&&m[11]===row&&m.subarray(0,11).equals(target),'Source target/command navigation '+n);
  for(const [name,begin,end]of [['records',0,828],['fight',K.fight,K.ui],['ui',K.ui,K.bag],['bag',K.bag,K.op]])check(s[name]===state.subarray(begin,end).toString('hex'),'Source menu '+name+' '+n);
  check(s.rng===counters.toString('hex'),'Original menu RNG draws '+n);
  let objects=0;for(let i=0;i<40;i++)if(o[i*4])objects++;maxObjects=Math.max(maxObjects,objects);
  for(let y=0;y<144;y++){let line=0;for(let i=0;i<40;i++)if(o[i*4]&&y>=o[i*4]-16&&y<o[i*4]-8)line++;maxLine=Math.max(maxLine,line);check(line<=10,'No dropped menu sprites '+n+'/'+y);}
  const hands=[];for(let i=0;i<40;i++)if(o[i*4]&&o[i*4+2]>=89&&o[i*4+2]<=92)hands.push([...o.subarray(i*4,i*4+4)]);
  if(mode===3)check(hands.length===0,'Cursor relinquished before actions');else{
   let xy=[4,104+row*8];if(mode===2){let id=0,mask=target[0]||target[1];while(!(mask&(128>>id)))id++;if(!target[0])id+=8;const p=view.cursors[id];xy=[Math.min(...p.map(p=>p.x)),Math.min(...p.map(p=>p.y))];if(id>=8){const slot=id-8,delta=motion[13+slot]-(208+(motion[1+slot]&1)*16);xy[0]+=e.type===136?-delta:delta;}}
   const flip=mode===2&&e.type===136;check(hands.length===4,'All original hand tiles '+n);for(let i=0;i<4;i++){const p=hands[i];check(p.join()===[xy[1]+16+(i>>1)*8,xy[0]+8+((i^Number(flip))&1)*8,89+i,flip?35:3].join(),'Original hand anchor '+n+'/'+i);check(p[0]>=16&&p[0]<=152&&p[1]>=8&&p[1]<=160,'Unclipped cursor dots');check(v.subarray((89+i)*16,(90+i)*16).equals(view.menuTiles.subarray((89+i)*16,(90+i)*16)),'Original cursor pixels');}
  }
  const baseline=actual.menuBase??e.screen,entryVram=Buffer.from(baseline.vram,'hex');check(v.subarray(8192,8192+6144).equals(entryVram.subarray(8192,8192+6144)),'Resident enemy/stone patterns preserved '+n);
  if(actual.menuBase){const bg=screen({...s.screen,oam:'00'.repeat(160)}),prior=screen({...baseline,oam:'00'.repeat(160)});check(bg.subarray(0,160*104*3).equals(prior.subarray(0,160*104*3)),'Menu retains current stone/background pixels '+n);}
  const expected=new Uint8Array(160*40),box=(x,w)=>{const p=compactOriginalBox(view.menuTiles,w,38);for(let y=0;y<38;y++)expected.set(p.subarray(y*w,(y+1)*w),(y+2)*160+x);};
  const draw=(ids,x,y,glyphs,advance)=>{for(const id of ids){for(let yy=0;yy<8;yy++)for(let xx=0;xx<advance;xx++)if((glyphs[id*16+yy*2]&(128>>xx))&&(glyphs[id*16+yy*2+1]&(128>>xx)))expected[(y+yy)*160+x+xx]=3;x+=advance;}};
  box(48,112);const records=Buffer.from(s.records,'hex');
  for(let i=0;i<4;i++){
   draw([...ui.seed.subarray(i*15,i*15+3)],mode===3?53:57,5+i*8,ui.glyphs,8);
   const at=i*64,raw=sourceMessage(rom,[15,i,0,255,1,...records.subarray(at+3,at+7)]).raw,queued=displayQueued[i];
   if(mode!==3&&queued!==255){draw([...raw.subarray(0,5)].map(hpGlyphIndex),96,5+i*8,hpGlyphs,6);const label=ui.menuLabels.subarray(queued*5,queued*5+5);draw([...label.subarray(1,1+label[0])],126,5+i*8,ui.glyphs,8);}
   else draw([...raw].map(hpGlyphIndex),103,5+i*8,hpGlyphs,6);
  }
  if(mode!==3){box(0,48);box(16,40);const commands=tables.ff3_job_commands.subarray(party[256+state[K.ui]*64]*4);for(let i=0;i<4;i++){const label=ui.menuLabels.subarray(commands[i]*5,commands[i]*5+5);draw([...label.subarray(1,1+label[0])],20,5+i*8,ui.glyphs,8);}}
  const bg=screen({...s.screen,oam:'00'.repeat(160)}),palette=ui.palette;
  for(let y=2;y<40;y++)for(let x=0;x<160;x++){const c=palette.readUInt16LE(expected[y*160+x]*2),r=c&31,g=c>>5&31,b=c>>10;const rgb=Buffer.from([Math.min(240,(r*26+g*4+b*2)>>2),Math.min(240,(g*24+b*8)>>2),Math.min(240,(r*6+g*4+b*22)>>2)]),at=((104+y)*160+x)*3;check(bg.subarray(at,at+3).equals(rgb),'Source frame/HP/menu pixels '+n+'/'+x+','+(104+y));}
 }
 check(actual.turnRun.selected===shots.at(-1).records,'Button collection drives original action order');
 return {states:shots.length,maxObjects,maxLine,patternDeltas,source:'34/81A0,986F,99D0,9A42;35/A66C,A853,A877;31/BF17;32/9B8C;original PPU hand/frame;native 5x7 HP',scope:'Attack target/cancel, guard reservation/cancel, automatic selection and canonical movement; execution is checked by the separate command/action audit; normal automatic turn advancement remains pending.'};
}
