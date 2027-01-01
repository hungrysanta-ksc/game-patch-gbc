-- Append only for the sewer continuation. A debugger Frame() can span
-- more than one display interrupt. Index the real LCD publications.
do
 local frame,last,at,steps,pictures=0,'',0,{},{}
 local seed,dead
 local ahead,shadows={},{}
 local spells,actions,waits={},{},{}
 local function sewer()
  return read(sym.scene_phase)==3 and read(sym.scene_formation)==145 and read(sym.scene_formation+1)==1
 end
 -- D94B is the frame byte of the private BB94 copy. Watch the
 -- copy only, not the subsequent advance to the next frame.
 -- Record the page and pending repeat before the new mask is built.
 emu.addMemoryCallback(function(_,v)
  if v==read(0xd84f) and sewer() and read(sym.action_enabled)==1 and
     read(sym.animation_video_owner)==10 and read(sym.animation_state+102)==10 and
     read(0xd850)==1 and read(0xd7a5)~=0 then
   ahead[#ahead+1]=table.concat({frame,read(0xd84f),read(sym.death_video_picture),
    read(sym.resident_page),read(sym.party_pending),#pictures},',')
  end
 end,emu.callbackType.write,0xd94b,0xd94b,emu.cpuType.gameboy)
 -- A long producer tick can span an LCD boundary, followed by two
 -- deadlines before the next endFrame. Count actual 0A consumptions.
 emu.addMemoryCallback(function(_,v)
  local a=sym.action_script
  if sewer() and read(sym.turn_phase)==2 and read(sym.action_enabled)==1 and
     read(a+23)==2 and read(a+24)==10 then
   waits[#waits+1]=table.concat({frame,read(sym.command_serial),read(sym.action_serial),read(a+22),v},',')
  end
 end,emu.callbackType.write,sym.action_wait_frames,sym.action_wait_frames,emu.cpuType.gameboy)
 -- Exclusive master-clock intervals. Attribute overlap to the producer
 -- first, then the pending transfer, OAM publication, or foreground work.
 -- Compare using the same end-of-LCD owner as pace-step. No ROM counters.
 local cost,watch,flags={},nil,{}
 local phases={}
 local flips,dma={}
 local pending=sym.text_transfer_max_frames+2
 -- party_pending covers both useful work and waiting. Split only the
 -- non-audio/non-DMA portion at entry to the actual effect wait loop.
 local posted,preparing,waiting=0,0,0
 local clock,rate,bin
 local function empty() return {0,0,0,0,0,0,0,0} end
 local function charge()
  local t=emu.getState()
  local n=t.masterClock-clock
  clock=t.masterClock
  local k=flags[1]~=0 and 2 or flags[2]~=0 and 3 or flags[3]~=0 and 4 or 1
  bin[k]=bin[k]+n
  if k==4 then
   if posted==1 then preparing=preparing+n elseif posted==2 then waiting=waiting+n end
  end
  if k==2 and (flags[2]~=0 or flags[3]~=0) then bin[5]=bin[5]+n end
 end
 emu.addMemoryCallback(function()
  if watch and posted==1 then charge();posted=2 end
 end,emu.callbackType.exec,selectionSites.wait,selectionSites.wait,emu.cpuType.gameboy)
 -- Attribute complete service calls at entry, independent of LCD
 -- boundaries. A packet ends when the timer can see the new tail.
 -- Separate sweep/restore-only packets, VM ticks and no-work polls.
 local producer,call={},nil
 local function profile(k,v,old,now)
  if k==1 and v~=0 then
   local owner=read(sym.animation_video_owner)
   local name=owner==10 and read(sym.animation_state+102)==10 and 'wipe' or
    owner==29 and 'spell'
   if name and read(sym.turn_phase)==2 and read(sym.action_enabled)==1 then
    local p=producer[name] or {0,0,0,0,0,0,0,0,0,0,0,0}
    producer[name]=p
    call={p=p,at=now,tick=read(sym.native_ticks),serial=read(sym.native_external_serial),n=0}
   end
  elseif call then
   local p=call.p
   if k==4 and v~=old then
    local tick=read(sym.native_ticks)
    local j=tick~=call.tick and 1 or 4
    p[j]=p[j]+1;p[j+1]=p[j+1]+now-call.at
    local slot=sym.native_queue+64*old
    local count=read(slot+2)
    if sym.audio_pad then
     for i=0,count-1 do
      if read(slot+18+2*i)==sym.audio_pad-0xff00 then count=count-1 end
     end
    end
    p[j+2]=p[j+2]+count
    call.at=now;call.n=call.n+1;call.tick=tick
   elseif k==1 and v==0 then
    local j=call.n==0 and 7 or 9
    p[j]=p[j]+1;p[j+1]=p[j+1]+now-call.at
    if read(sym.native_external_serial)~=call.serial then p[11]=p[11]+1 end
    if call.n>p[12] then p[12]=call.n end
    call=nil
   end
  end
 end
 local function sample()
  if not watch then
   if not sewer() then return end
   watch={sym.native_busy,pending,sym.party_pending,sym.native_tail}
   local t=emu.getState()
   clock=t.masterClock;rate=t.clockRate;bin=empty()
   for k,p in ipairs(watch) do
    flags[k]=read(p)
    watch[k]={p,emu.addMemoryCallback(function(_,v)
     charge()
     if k==1 or k==4 then profile(k,v,flags[k],clock) end
     if k==1 and v~=0 then bin[6]=bin[6]+1 end
     if k==4 and v~=flags[k] then bin[7]=bin[7]+1 end
     if k==2 and v~=0 and flags[k]==0 then bin[8]=bin[8]+1 end
     if k==2 and v==0 and flags[k]~=0 and read(sym.animation_video_owner)==10 and
        read(sym.animation_state+102)==10 then dma={frame,read(0xff44)} end
     if k==3 then
      posted=v~=0 and read(sym.turn_phase)==2 and read(sym.action_enabled)==1 and
       read(sym.animation_video_owner)==10 and read(sym.animation_state+102)==10 and 1 or 0
     end
     flags[k]=v
    end,emu.callbackType.write,p,p,emu.cpuType.gameboy)}
   end
   return
  end
  charge()
  if not sewer() then
   for _,w in ipairs(watch) do emu.removeMemoryCallback(w[2],emu.callbackType.write,w[1],w[1],emu.cpuType.gameboy) end
   watch=nil;posted=0
   return
  end
  -- Use the same endFrame owner and exclusive bins as pace-step.
  -- The first (entry) frame has no preceding clock sample.
  local turn,op=read(sym.turn_phase),read(sym.action_script+24)
  local key=turn==7 and (read(sym.action_enabled)==0 and 'reward' or 'notice') or
   turn==2 and ((read(sym.action_enabled)==0 or op==255) and 'transition' or
    op<10 and 'messages' or op==10 and 'hold' or op<13 and 'animation' or 'status') or
   turn==1 and (read(sym.menu_enabled)==3 and 'transition' or 'commands')
  if key then
   local r=phases[key] or {0,0,0,0,0,0,0,0,0}
   for i=1,8 do r[i]=r[i]+bin[i] end
   r[9]=r[9]+1;phases[key]=r
  end
  if read(sym.action_enabled)==1 and read(sym.turn_phase)==2 then
   local a=sym.action_script
   local name=read(a+24)==11 and 'magic' or read(a+24)==12 and 'numbers' or
    (read(sym.animation_video_owner)==10 and read(sym.animation_state+102)==10) and 'wipe'
   if name then
    name=name..','..read(sym.command_serial)
    local row=cost[name] or {0,0,0,0,0,0,0,0,0}
    for i=1,8 do row[i]=row[i]+bin[i] end
    row[9]=row[9]+1;cost[name]=row
   end
  end
  bin=empty()
 end
 local function hex(a,n,region)
  local s=''
  for i=0,n-1 do s=s..string.format('%02x',region and emu.read(a+i,region) or read(a+i)) end
  return s
 end
 -- The controller may stop for IRQ/bank safety between calls. Use
 -- actual LCD ends from scene acquisition to field readiness instead.
 local acquired,battle,leaving,restored,previous
 local panels,inputs={},{}
 -- FA5B publishes its timer only after all four palettes are ready.
 local fade,firstRead,lastRead,prepared
 -- D840..D8BF belongs to the palette snapshot only under END_FADE.
 local function paletteWatch(address,set)
  emu.addMemoryCallback(function()
   if sewer() and read(sym.turn_phase)==7 and read(0xd804)==8 then set(frame) end
  end,emu.callbackType.write,address,address,emu.cpuType.gameboy)
 end
 paletteWatch(0xd840,function(f) firstRead=f end)
 paletteWatch(0xd8bf,function(f) lastRead=f end)
 emu.addMemoryCallback(function(_,v)
  if v==4 and sewer() and read(sym.turn_phase)==7 then
   -- Mesen GameboySpritePaletteRam, GameboyBgPaletteRam (OBJ first).
   prepared=frame
   fade=hex(0xd840,128)..','..hex(0xd600,512)..','..hex(0,64,46)..hex(0,64,45)
  end
 end,emu.callbackType.write,sym.defeat_phase,sym.defeat_phase,emu.cpuType.gameboy)
 emu.addMemoryCallback(function(_,v)
  if v~=0 or read(sym.live_ui_transfer)==0 or not sewer() then return end
  local h=0
  for i=0x700,0xd3f do h=(h*33+emu.read(i,43))&0xffffffff end
  panels[#panels+1]=frame..','..h
 end,emu.callbackType.write,sym.live_ui_transfer,sym.live_ui_transfer,emu.cpuType.gameboy)
 -- B352/B38E alternate forward and return. The final B58F pose
 -- is a publication too. Observe *all* OAM bytes after the DMA.
 local selection,orders={},{}
 if selectionSites and not meleeAudit then
  local start,ready,mode,slot,dispatch,sort,finish,order
  local function hook(bank,pc,f)
   emu.addMemoryCallback(function()
    if read(sym._current_bank)==bank and sewer() and read(sym.turn_phase)==1 then f(emu.getState().masterClock) end
   end,emu.callbackType.exec,pc,pc,emu.cpuType.gameboy)
  end
  local services
  emu.addMemoryCallback(function()
   if ready then services=services+1 end
  end,emu.callbackType.exec,selectionSites.service,selectionSites.service,emu.cpuType.gameboy)
  hook(selectionSites.drawBank,selectionSites.draw,function(t)
   start=t;mode=read(sym.menu_enabled);slot=read(sym.dense_state)
  end)
  emu.addMemoryCallback(function(_,v)
   if not start then return end
   if v==1 then services=0;ready=emu.getState().masterClock;return end
   if not ready then return end
   local h,actors=0,0
   local hands,digits={},{}
   for i=0,95 do actors=(actors*33+read(sym.party_source+i))&0xffffffff end
   for i=0,159 do h=(h*33+emu.read(i,44))&0xffffffff end
   for i=0,156,4 do
    local y,x,id,a=emu.read(i,44),emu.read(i+1,44),emu.read(i+2,44),emu.read(i+3,44)
    if y~=0 and (a&223)==3 then
     if id>=89 and id<=93 then hands[#hands+1]=string.format('%02x%02x%02x%02x',y,x,id,a)
     elseif id>=58 and id<=61 then digits[#digits+1]=string.format('%02x%02x%02x%02x',y,x,id,a) end
    end
   end
   table.sort(hands);table.sort(digits)
   local t=emu.getState()
   selection[#selection+1]=table.concat({frame,mode,slot,read(sym.party_motion+34),read(sym.status_state+34),h,
    ready-start,t.masterClock-ready,t.clockRate,hex(sym.party_motion+13,16),table.concat(hands),actors,table.concat(digits),hex(sym.status_state+12,4),services},',')
   start=nil;ready=nil
  end,emu.callbackType.write,sym.party_pending,sym.party_pending,emu.cpuType.gameboy)
  hook(selectionSites.bank,selectionSites.order,function(t)sort=t end)
  hook(selectionSites.bank,selectionSites.order+3,function(t)
   finish=t;order=hex(0xd200+445,17)..hex(0xd300,3)
  end)
  emu.addMemoryCallback(function(_,v)
   if not sewer() then return end
   if v==2 then dispatch=emu.getState().masterClock end
   if v==0 and dispatch and sort and finish then
    local t=emu.getState()
    orders[#orders+1]=table.concat({frame,sort-dispatch,finish-sort,t.masterClock-finish,t.clockRate,order},',')
    dispatch=nil;sort=nil;finish=nil
   end
  end,emu.callbackType.write,sym.turn_request,sym.turn_request,emu.cpuType.gameboy)
 end
 local function finish()
  if last~='' then steps[#steps+1]=at..','..(frame-at)..','..last end
 end
 emu.addEventCallback(function()
  frame=frame+1;sample()
  local phase=read(sym.scene_phase)
  if phase~=previous then
   if phase==2 and not battle then acquired=frame end
   if phase==3 and sewer() then battle=frame end
   if phase==4 and battle and not leaving then leaving=frame end
   if phase==1 and leaving and not restored then restored=frame end
   previous=phase
  end
  local s=''
  if sewer() then
   local a=sym.action_script
   local id=read(sym.command_serial)
   if not meleeAudit and read(sym.action_enabled)==1 and read(sym.turn_phase)==2 and
      read(a+24)==11 and not inputs[id] then
    inputs[id]=table.concat({id,hex(a,19),hex(sym.animation_state,103)},',')
   end
   if read(sym.action_enabled)==1 and read(a+1)==20 and read(sym.animation_state+3)==50 then
    seed=hex(a,19)
   end
   s=table.concat({read(sym.turn_phase),read(sym.menu_enabled),read(sym.command_serial),
    read(sym.action_enabled),read(sym.action_serial),read(a+23),read(a+24),
    read(sym.animation_video_owner),read(sym.animation_state+102)},',')
  end
  if s~=last then finish();at=frame;last=s end
 end,emu.eventType.endFrame)
 local function publication(direct)
  local baseCursor=direct and 0xd93d or 0xd841
  local picture=read(sym.death_video_picture)
  local display=(read(0xff40)>>3)&1
  if (not meleeAudit) and #pictures%2==0 and dma then
   flips[#flips+1]=table.concat({frame,picture,dma[1],dma[2],read(0xff44),direct and 1 or 0,display,read(sym.resident_page)},',')
   dma=nil
  end
  -- Actual BG tile bitplanes, excluding the unrelated terrain and UI.
  dead=hex(sym.animation_state+32,8)
  local oam=0
  for i=0,159 do oam=(oam*33+emu.read(i,44))&0xffffffff end
  shadows[#shadows+1]=table.concat({frame,read(sym.party_page),oam},',')
  local base=0x1840+display*1024
  local h=0
  for y=0,10 do for x=0,19 do
   local p=base+y*32+x
   local tile=emu.read(p,43)
   local attr=emu.read(p+0x2000,43)
   h=(h*33+attr)&0xffffffff
   for j=0,15 do h=(h*33+emu.read(0x2000+tile*16+j,43))&0xffffffff end
  end end
  local function word(p) return read(p)+256*read(p+1) end
  pictures[#pictures+1]=table.concat({frame,read(sym.death_video_picture),hex(baseCursor,13),h,
   word(sym.death_preparations),word(sym.text_transfer_bytes),word(sym.cell_pool_written)},',')
 end
 -- A completed map latch can retain the settled hardware OAM. Its
 -- BB94 cursor still lives in the preview until the caller resumes.
 emu.addMemoryCallback(function(_,v)
  if v==3 and read(0xd7a5)==2 and sewer() and read(sym.action_enabled)==1 and
     read(sym.animation_video_owner)==10 and read(sym.animation_state+102)==10 then
   publication(true)
  end
 end,emu.callbackType.write,0xd7a5,0xd7a5,emu.cpuType.gameboy)
 emu.addMemoryCallback(function(_,v)
  if v~=0 or read(sym.party_pending)==0 or not sewer() or read(sym.action_enabled)~=1 then return end
  -- Include weapon swings, contact and damage numbers as well as spells.
  -- Hash each published 40-slot hardware image, never a host screenshot.
  local a=sym.action_script
  if read(sym.turn_phase)==2 and (read(a+24)==11 or read(a+24)==12) then
   local h=0
   for i=0,159 do h=(h*33+emu.read(i,44))&0xffffffff end
   actions[#actions+1]=table.concat({frame,read(sym.command_serial),read(a),read(a+1),
    read(a+24),read(sym.animation_video_owner),hex(sym.animation_state+48,16),h},',')
  end
  if read(sym.animation_video_owner)==29 and read(sym.action_script+24)==11 then
   -- The LCD handler clears pending after OAM DMA. Include all 40
   -- hardware slots and the original 160-byte B765 source shadow.
   local h=0
   for i=0,159 do h=(h*33+emu.read(i,44))&0xffffffff end
   for i=0,159 do h=(h*33+read(0xd600+i))&0xffffffff end
   spells[#spells+1]=table.concat({frame,read(sym.command_serial),h},',')
  end
  if read(sym.animation_video_owner)~=10 or read(sym.animation_state+102)~=10 then return end
  publication(false)
 end,emu.callbackType.write,sym.party_pending,sym.party_pending,emu.cpuType.gameboy)
 emu.addEventCallback(function()
  if #actions==0 or sewer() or (not meleeAudit and #pictures~=74) then return end
  if acquired and restored then
   if fade then
    emu.log('pace-fade:'..fade)
    emu.log('pace-palette:'..table.concat({firstRead,lastRead,prepared},','))
   end
   for _,v in pairs(inputs) do emu.log('pace-seed:'..v) end
   emu.log('pace-scope:'..table.concat({acquired,battle,leaving,restored},','))
   for i=1,#panels,24 do emu.log('pace-panel:'..table.concat(panels,';',i,math.min(i+23,#panels))) end
  end
  if #orders>0 then emu.log('pace-order:'..table.concat(orders,';')) end
  for i=1,#selection,3 do emu.log('pace-select:'..table.concat(selection,';',i,math.min(i+2,#selection))) end
  for i=1,#flips,15 do emu.log('pace-flip:'..table.concat(flips,';',i,math.min(i+14,#flips))) end
  for i=1,#shadows,24 do emu.log('pace-shadow:'..table.concat(shadows,';',i,math.min(i+23,#shadows))) end
  for i=1,#ahead,12 do emu.log('pace-ahead:'..table.concat(ahead,';',i,math.min(i+11,#ahead))) end
  for i=1,#waits,20 do emu.log('pace-wait:'..table.concat(waits,';',i,math.min(i+19,#waits))) end
  -- Long melee runs also need the song, SFX and timer records to
  -- survive Mesen's 500-message ring. Batch every recorded OAM hash.
  local group=meleeAudit and 14 or 6
  for i=1,#actions,group do emu.log('pace-action:'..table.concat(actions,';',i,math.min(i+group-1,#actions))) end
  for i=1,#spells,15 do emu.log('pace-spell:'..table.concat(spells,';',i,math.min(i+14,#spells))) end
  for name,row in pairs(producer) do emu.log('pace-producer:'..name..','..rate..','..table.concat(row,',')) end
  for name,row in pairs(phases) do emu.log('pace-phase:'..name..','..rate..','..table.concat(row,',')) end
  if rate then emu.log('pace-posted:'..rate..','..preparing..','..waiting) end
  for name,row in pairs(cost) do emu.log('pace-cost:'..name..','..rate..','..table.concat(row,',')) end
  if not meleeAudit then emu.log('pace-input:'..seed..','..dead) end
  for i=1,#steps,32 do emu.log('pace-step:'..table.concat(steps,';',i,math.min(i+31,#steps))) end
  for i=1,#pictures,14 do emu.log('pace-page:'..table.concat(pictures,';',i,math.min(i+13,#pictures))) end
 end,emu.eventType.codeBreak)
end

-- Read the canonical WRAM5 records only at completed transfers.
do
 local function active()
  return read(sym.scene_phase)==3 and read(sym.scene_formation)==30 and read(sym.scene_formation+1)==1
 end
 local function get(i)return emu.read(0x5000+i,39)end
 local function bytes(i,n)
  local s={}
  for j=i,i+n-1 do s[#s+1]=string.format('%02x',get(j)) end
  return table.concat(s)
 end
 local function counters()
  local s=''
  for j=0,3 do s=s..string.format('%02x',read(sym.battle_rng_cursor+j)) end
  return s
 end
 local function snap(kind,a)
  local p=sym.ff3_game_state+512+(a%4)*64
  local gear=string.format('%02x%02x',read(p+3),read(p+5))
  return table.concat({kind,read(sym.scene_cycles),read(sym.command_serial),a,counters(),bytes(0,828),gear,bytes(962,5),get(992)},',')
 end
 local rows={}
 local auto,actor
 emu.addMemoryCallback(function(_,v)
  if not active() then return end
  if v==4 and get(1496)==7 then actor=get(1440);auto=snap('auto',actor)
  elseif v==0 and auto then
   rows[#rows+1]=auto..','..counters()..','..bytes(actor*64+44,5);auto=nil
  end
 end,emu.callbackType.write,sym.turn_request,sym.turn_request,emu.cpuType.gameboy)
 local entry
 emu.addMemoryCallback(function(_,v)
  if not active() then return end
  if v>0 then
   local cmd=get((v-1)*64+46)
   if cmd==4 or cmd==6 or cmd==7 then entry=snap('act',v-1) end
  elseif entry then
   rows[#rows+1]=entry..','..counters()..','..bytes(816,12)..','..bytes(1008,11)..','..bytes(768,32)..','..bytes(1001,4)
   entry=nil
  end
 end,emu.callbackType.write,sym.command_request,sym.command_request,emu.cpuType.gameboy)
 emu.addEventCallback(function()
  for i=1,#rows,3 do emu.log('pace-gaze:'..table.concat(rows,';',i,math.min(i+2,#rows))) end
 end,emu.eventType.codeBreak)
end
