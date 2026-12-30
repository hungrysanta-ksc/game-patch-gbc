import {check} from './source.mjs';

// Use complete LCD frames, including the menus, animations and rewards.
// CGB CPU double speed does not double the LCD frame rate.
export function battleDuration(frames){
 check(Number.isSafeInteger(frames)&&frames>0,'Expected elapsed LCD frames');
 const seconds=frames*70224/4194304;
 return {frames,seconds,verdict:seconds>=600?'fail':seconds>300?'review':'pass'};
}

export function campaignBossTiming(q,formation){
 const start=q.shots.filter(s=>s.label==='random'&&s.formation===formation);
 check(start.length===1,'Expected one entry for boss '+formation);
 const entry=start[0],end=q.shots.filter(s=>s.label==='return'&&s.cycles===entry.cycles+1);
 check(end.length===1&&end[0].formation===formation&&end[0].result===64,'Expected boss victory '+formation);
 // This is a route precondition for these two four-person strategies,
 // not a ban on intentional low-party or scripted defeat scenarios.
 const party=Buffer.from(entry.party,'hex');
 check(party.length===1024,'Missing entry party');
 for(let i=0;i<4;i++){
  const offset=256+i*64;
  check(party.readUInt16LE(offset+12)>0&&!(party[offset+2]&192),
   'KO or petrified before boss '+formation+' member '+i);
 }
 const result=battleDuration(end[0].frames-entry.frames);
 check(result.verdict!=='fail','Boss '+formation+' took '+result.frames+' frames (10 min or more). Check NES tactics and trace costs before retrying.');
 if(result.verdict==='review')console.warn('Review boss '+formation+' over five minutes: '+result.frames+' frames');
 // VerifyDungeon.Frame samples eight LCD frames at a time only while
 // an action is running. Single steps also include command transitions,
 // so they are an upper bound for menu time, not a CPU profile.
 let sampledActionFrames=0,singleFrames=0;
 for(let i=1;i<(q.audio?.length??0);i++){
  const frame=q.audio[i].frame;
  if(frame<=entry.frames||frame>end[0].frames)continue;
  const delta=frame-q.audio[i-1].frame;
  check(delta===1||delta===8,'Untracked LCD interval '+frame);
  if(delta===8)sampledActionFrames+=8;else singleFrames++;
 }
 if(q.audio)check(sampledActionFrames+singleFrames===result.frames,'Missing battle interval');
 return {formation,entry:entry.frames,returned:end[0].frames,...result,sampledActionFrames,singleFrames};
}
