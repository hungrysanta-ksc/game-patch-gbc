-- Read-only bus observer. Symbols are supplied by the exact linked ROM.
local mem=emu.memType.gameboyDebug
local writes,bad,dma,badDma,off,badOff,apu,apuHash,foreignApu=0,0,0,0,0,0,0,0,0
local prologueOff,prologueBlank=0,0
local started=auditStartHash~=nil
apuHash=auditStartHash or 0
local function read(a)return emu.read(a,mem)end
-- Ur's closing crowd borrows the valley's raster owner. The ordinary
-- DMA has already installed the top pair. Check each CPU store that
-- replaces it against the active shadow, including the last HBlank.
if finaleAudit then
 local count,wrong,first,last=0,0,144,0
 emu.addMemoryCallback(function(a,v)
  local ly=read(0xff44)
  if ly>=144 or read(sym.scene_phase)~=1 or read(sym.field+23)~=0
   or read(sym.field+24)~=253 or read(sym.npc_event)~=101 then return end
  local k=a-0xfe80
  local edge=140-read(0xff42)
  if k~=count%32 or edge<28 or edge>44 or ly<edge or ly>=edge+32 or (read(0xff41)&3)~=0 or
   read(0xcf63)~=128 or read(0xcf64)~=3 or
   v~=read(0xcf00+read(0xcf62)+k) then
   if wrong<16 then emu.log('home-fault:'..table.concat({count,k,ly,edge,read(0xff41)&3,read(0xcf64),v,read(0xcf00+read(0xcf62)+k)},',')) end
   wrong=wrong+1
  end
  first=math.min(first,ly);last=math.max(last,ly);count=count+1
 end,emu.callbackType.write,0xfe80,0xfe9f,emu.cpuType.gameboy)
 emu.addEventCallback(function()
  emu.log('home-split:'..table.concat({count,wrong,first,last},','))
 end,emu.eventType.codeBreak)
end
local seedCaptures={}
local calls,poses,reveals={},{},{}
local salvos,wipes={},{}
local escapes,manor={},{}
local rise,fall,fallPrefix={},{},0
local secondRise,secondFall,secondPrefix={},{},0
-- An LCD-frame debugger stop can straddle two different OAM DMAs.
-- Capture the actual 160 source bytes at FF46, including held pages.
local stars,desert={},{}
-- Record actual FF46 transfers through E0, EF 01, EF 04 and E1. The LCD
-- debugger can miss a publication between two consecutive frame stops.
local blast,prior={},nil
-- D710 owns render_busy continuously while field ticks are suspended.
-- Count complete transforms, independent of idle draws around the input.
local transforms={}
if enterpriseAudit then
 local first
 local function word(a) return read(a)+256*read(a+1) end
 emu.addMemoryCallback(function(_,v)
  if v==1 and read(sym.scene_phase)==1 and read(sym.field+24)==255 then
   first={word(sym.field+28),word(sym.field+34),read(sym.field+73)}
  elseif v==0 and first then
   local n=(word(sym.field+34)-first[2])&65535
   if n>1 then transforms[#transforms+1]=table.concat({first[1],first[3],n,read(sym.field+73)},':') end
   first=nil
  end
 end,emu.callbackType.write,sym.field+64,sym.field+64,emu.cpuType.gameboy)
end
local flights,leader,waterfall={},{},{}
if dragonAudit then
 -- E55B, 31: sample actual BG data writes for the four damaging
 -- steps, including the original-colour publication at speed zero.
 local stripe={}
 emu.addMemoryCallback(function(_,v)
  if read(sym.scene_phase)~=1 or read(sym.field+24)~=31 or read(sym.field+23)~=0
     or (read(sym.field+8)&8)==0 or read(sym.field+9)~=0 then return end
  stripe[#stripe+1]=string.format('%02x',v)
  if #stripe==32 then
   waterfall[#waterfall+1]=read(sym.field+5)..':'..read(sym.field+73)..':'..table.concat(stripe)
   stripe={}
  end
 end,emu.callbackType.write,0xff69,0xff69,emu.cpuType.gameboy)
end
-- 3B/A8A9: observe actual DMA, including repeated pages during a slow tick.
-- C9 hides the leader first. The first ten entries belong to the sand.
if worldAudit and sym.npc_event then
 emu.addMemoryCallback(function(_,page)
  if read(sym.scene_phase)~=1 or read(sym.field+24)~=255 then return end
  if dragonAudit and read(sym.npc_active)~=0 and read(sym.npc_execution+1)==239 then
   local id=read(sym.npc_event)
   if id==18 or id==19 then
    local h=0
    for i=0,159 do h=(h*33+read(page*256+i))&0xffffffff end
    if not leader[id] then
     local bytes={}
     for i=0,15 do bytes[i+1]=string.format('%02x',read(page*256+i)) end
     leader[id]=table.concat(bytes)
    end
    flights[#flights+1]=id..':'..page..':'..read(sym.field+64)..':'..h
   end
  end
  if (read(sym.npc_event)==17 or read(sym.npc_event)==37) and read(sym.npc_active)~=0 then
   local function contents(base)
    local row={}
    for i=0,159 do row[#row+1]=string.format('%02x',read(base+i)) end
    return table.concat(row)
   end
   local op=read(sym.npc_execution+1)
   if op==239 and not prior then prior=contents(0xfe00) end
   blast[#blast+1]=op..':'..read(sym.world_oam_clock)..':'..contents(page*256)
  end
  if read(sym.npc_event)~=40 then return end
  if read(page*256)~=80 or read(page*256+2)>3 then return end
  local h=0
  for i=0,159 do h=(h*33+read(page*256+i))&0xffffffff end
  desert[#desert+1]=h
 end,emu.callbackType.write,0xff46,0xff46,emu.cpuType.gameboy)
end
local lastStar,awaitStar=nil,false
local portalStars,portalLast=nil,nil
if worldAudit and sym.world_oam_clock then
 emu.addMemoryCallback(function(_,page)
  -- At the next FF46 write, physical OAM still holds the last transfer.
  -- A debugger step can span both the last star and the field handoff.
  if awaitStar then
   local bytes={}
   for i=0,159 do bytes[i+1]=string.format('%02x',read(0xfe00+i)) end
   lastStar=table.concat(bytes)
   awaitStar=false
  end
  if read(sym.scene_phase)~=1 or read(sym.npc_execution+1)~=239 then return end
  if creditsAudit and read(sym.npc_event)==101 then
   if not portalStars then portalStars,portalLast=stars,lastStar;stars={};lastStar=nil end
  elseif read(sym.npc_event)~=(warpEvent or 188) then return end
  local clock=read(sym.world_oam_clock)
  if clock<1 or clock>112 then return end
  local h=0
  for i=0,159 do h=(h*33+read(page*256+i))&0xffffffff end
  stars[#stars+1]=clock..':'..h
  if clock==112 then awaitStar=true end
 end,emu.callbackType.write,0xff46,0xff46,emu.cpuType.gameboy)
end
-- The resident planes were projected against B909 and BEA4 at import.
-- Hash both map bytes and their actual VBK1 patterns on each publication.
local function bossPage()
 local base=0x1840+read(sym.resident_page)*1024
 local h=0
 for k=0,351 do
  local tile=emu.read(base+k,43)
  local attr=emu.read(base+0x2000+k,43)
  h=((h*33+tile)*33+attr)&0xffffffff
  for j=0,15 do h=(h*33+emu.read(0x2000+tile*16+j,43))&0xffffffff end
 end
 return h
end
local function bossPublication()
 local t=sym.status_tail
 if read(sym.status_stage)==1 and read(t+67)==1 then
  local index=read(t+69)*8+8-read(t+70)
  rise[#rise+1]=index..':'..bossPage()
 elseif read(sym.action_enabled)==1 and read(sym.animation_video_owner)==10 then
  -- BB72 publishes the intact plane before BEA4's first shift. Ignore
  -- stale picture numbers until that initial wait, then record every page.
  local picture=read(sym.death_video_picture)
  if picture==254 then fallPrefix=fallPrefix+1
  elseif fallPrefix>0 and picture<160 then
   fall[#fall+1]=picture..':'..bossPage()
  end
 end
end
local function escaping()
 return worldAudit and read(sym.scene_phase)==3 and read(sym.action_enabled)==1
  and read(sym.command_phase)==2 and read(sym.action_script)==1
  and read(sym.action_script+24)==11 and read(sym.animation_video_owner)==33
end
local function escapePage()
 local function word(a)return read(a)+256*read(a+1) end
 local function hex(a,n)
  local t={}
  for i=0,n-1 do t[#t+1]=string.format('%02x',read(a+i)) end
  return table.concat(t)
 end
 local frame,clock=word(sym.animation_video_frames),word(sym.sys_time)
 if frame==0 then
  escapes[#escapes+1]={frames=0,h=0,first=clock,last=clock,gap=0,peak=0,sounds=0,
   formation=word(sym.scene_formation),effect=read(sym.action_script+1),
   motion=hex(sym.party_motion,39),party=hex(sym.party_state,26)}
 end
 local e=assert(escapes[#escapes],'Missing first escape wait')
 local gap=(clock-e.last)&65535
 if frame~=e.frames or (frame>0 and gap==0) or read(sym.action_script+3)~=2 then e.invalid=true end
 e.gap=math.max(e.gap,gap)
 e.frames=e.frames+1
 e.last=clock
 local page=0xfe00 -- physical OAM after DMA, not the queued shadow
 local lines={}
 for i=0,39 do
  local a=page+i*4
  local y=read(a)
  for line=math.max(0,y-16),math.min(143,y-9) do
   lines[line]=(lines[line] or 0)+1
   e.peak=math.max(e.peak,lines[line])
  end
  if i>=8 and i<32 then
   -- Stone may borrow only transparent party records. A borrowed visible
   -- glyph still differs from the source in this 24-object projection.
   local hidden=y==0 or read(a+2)==0 or (read(a+3)&16)~=0
   for j=0,3 do e.h=(e.h*33+(hidden and 0 or read(a+j)))&0xffffffff end
  end
 end
end
if journeyAudit then
 -- Count the actual VBlanks at OAM publication. Debugger steps can end
 -- on either side of an IRQ and cannot establish the B2CC cadence.
 emu.addMemoryCallback(function(_,v)
  if worldAudit and v==0 and read(sym.party_pending)~=0 and read(sym.scene_phase)==3 then
   local formation=read(sym.scene_formation)+256*read(sym.scene_formation+1)
   if bossFormation==360 and formation==291 and read(sym.magic_tall)~=0 and (read(0xff40)&4)~=0 then
    -- Count physical 8x16 objects, including transparent halves and
    -- the six enemy fragments that share this page with B765.
    local lines,peak,count={},0,0
    for i=0,39 do
     local y=read(0xfe00+4*i)
     if y>0 and y<160 then count=count+1 end
     for line=math.max(0,y-16),math.min(143,y-1) do
      lines[line]=(lines[line] or 0)+1
      peak=math.max(peak,lines[line])
     end
    end
    manor[#manor+1]=read(sym.effect_keep_head)..':'..count..':'..peak
   end
   if formation==(bossFormation or 82) then bossPublication()
   elseif formation==secondFormation then
    rise,fall,fallPrefix,secondRise,secondFall,secondPrefix=secondRise,secondFall,secondPrefix,rise,fall,fallPrefix
    bossPublication()
    rise,fall,fallPrefix,secondRise,secondFall,secondPrefix=secondRise,secondFall,secondPrefix,rise,fall,fallPrefix
   end
  end
  if replacementAudit and v==0 and read(sym.party_pending)~=0 and read(sym.scene_phase)==3
     and read(sym.action_enabled)==1 and read(sym.animation_video_owner)==10 then
   wipes[#wipes+1]=read(sym.death_video_picture)
  end
  if v==0 and read(sym.party_pending)~=0 and escaping() then escapePage() end
  if worldAudit and v==0 and read(sym.scene_phase)==3 and read(sym.action_enabled)==1
    and read(sym.action_script)==3 and read(sym.command_phase)==1 then
   local action=read(sym.action_script+24) -- op, after wait and kind
   local owner=read(sym.animation_video_owner)
   if owner==36 and action==11 then
    local frame=read(sym.animation_state+80)
    if frame==0 then salvos[#salvos+1]={h=0,frames=0,digits=0} end
    local shot=salvos[#salvos]
    if shot and frame<96 then
     local page=read(sym.party_page)==0 and sym.party_oam0 or sym.party_oam1
     if frame~=shot.frames then shot.invalid=true end
     for i=0,63 do shot.h=(shot.h*33+read(page+i))&0xffffffff end
     shot.frames=shot.frames+1
    end
   elseif owner==28 and action==12 and #salvos>0 then
    local shot=salvos[#salvos]
    shot.digits=shot.digits+1
   end
  end
  if worldAudit and v==0 and read(sym.scene_phase)==3 and read(sym.reserve_active)~=0 then
   reveals[#reveals+1]=read(sym.reserve_frame)
  end
  if v==0 and read(sym.scene_phase)==3 and read(sym.defeat_phase)==3
    and (read(sym.scene_event_resume)~=0 or read(sym.scene_event_resume+1)~=0) and #poses<5 then
   poses[#poses+1]=read(sym.sys_time)+256*read(sym.sys_time+1)
  end
 end,emu.callbackType.write,sym.party_pending,sym.party_pending,emu.cpuType.gameboy)
 emu.addMemoryCallback(function(_,v)
  if v==7 and escaping() and read(sym.native_argument)==0x33 then
   local e=assert(escapes[#escapes],'Escape sound before first wait')
   if e.frames~=32 then e.invalid=true end
   e.sounds=e.sounds+1
  end
  if v==0 then
   local function word(a)return read(a)+256*read(a+1) end
   local n=word(sym.native_external_serial)
   if n>0 and not calls[n] then calls[n]=string.format('journey-call:%d,%d,%d,%d',n,word(sym.native_ticks)+65536*word(sym.native_ticks+2),read(sym.native_external_op),read(sym.native_external_arg)) end
  end
 end,emu.callbackType.write,sym.native_request,sym.native_request,emu.cpuType.gameboy)
end
-- Capture the two immutable main-thread owners after the fold, before the
-- ready publication. No state changes, no extra SRAM/WRAM reservation.
if sym.scene_rng_ready then
 emu.addMemoryCallback(function(_,v)
  if v==1 and read(sym.scene_phase)==1 then
   local f,s={},{}
   for i=0,78 do f[#f+1]=string.format('%02x',read(sym.field+i)) end
   for i=0,191 do s[#s+1]=string.format('%02x',read(sym.ff3_state+i)) end
   seedCaptures[#seedCaptures+1]='encounter-entropy:'..read(sym.scene_rng_seed)..':'..table.concat(f)..':'..table.concat(s)
  end
 end,emu.callbackType.write,sym.scene_rng_ready,sym.scene_rng_ready,emu.cpuType.gameboy)
end
-- Mesen's script log is a bounded ring. Preserve early observations in Lua,
-- then re-emit the complete bounded set at the final audio boundary.
local bossSeen,fieldPoll=false,0
emu.addEventCallback(function()
 -- Keep observing every bus write and request, but serialize long
 -- tower journeys only at the summit or beyond the portal.
 if creditsAudit and not (read(sym.scene_phase)==5 or (read(sym.scene_phase)==1 and read(sym.npc_event)==101 and read(sym.npc_pc)==0x6b and read(sym.npc_pc+1)==0x31 and emu.read(0x17e1,39)==4)) then return end
 if towerAudit and not (sealedAudit and read(sym.scene_phase)==5) and (read(sym.scene_phase)~=1 or read(sym.field+24)~=(towerDestination or 204)) then return end
 -- Log the long four-way itinerary only after returning to the hub.
 -- Observation and serial capture continue throughout the entire route.
 if warriorAudit and ((read(sym.ff3_game_state+43)&120)~=120 or read(sym.field)~=9 or read(sym.field+1)~=5) then return end
 if journeyAudit and (read(sym.scene_event_resume)~=0 or read(sym.scene_event_resume+1)~=0) then bossSeen=true end
 if bossSeen and read(sym.scene_phase)==1 then fieldPoll=fieldPoll+1 end
 if worldAudit or read(sym.native_done)~=0 or (bossSeen and read(sym.scene_phase)==1 and read(sym.npc_active)==0 and fieldPoll%8==0) or (dungeonAudit and read(sym.scene_cycles)>=3) then
  if journeyAudit then
   -- One line per request would evict the start of a long journey
   -- from the 500-message debugger ring. Preserve every numbered record.
   local batch={}
   for _,call in pairs(calls) do
    batch[#batch+1]=call
    if #batch==(callBatch or 12) then emu.log(table.concat(batch,' '));batch={} end
   end
   if #batch>0 then emu.log(table.concat(batch,' ')) end
   for i,shot in ipairs(salvos) do
    emu.log('world-salvo:'..i..':'..shot.frames..':'..shot.digits..':'..shot.h..':'..(shot.invalid and 1 or 0))
   end
   if worldAudit and #escapes>0 then
    for i,e in ipairs(escapes) do
     emu.log('world-flee:'..table.concat({i,e.formation,e.effect,e.frames,((e.last-e.first)&65535)+1,e.gap,e.peak,e.sounds,e.h,e.invalid and 1 or 0,e.motion,e.party},':'))
    end
    emu.log('world-flee-count:'..#escapes)
   end
   for i=1,#manor do emu.log('manor-magic:'..manor[i]) end
   if #rise>0 then
    for i=1,#rise,20 do emu.log('world-rise:'..table.concat(rise,',',i,math.min(i+19,#rise))) end
   end
   if #fall>0 then
    local header='world-fall:'..fallPrefix..':'..#fall..':'
    for i=1,#fall,20 do emu.log(header..table.concat(fall,',',i,math.min(i+19,#fall))) end
   end
   if #secondRise>0 then
    for i=1,#secondRise,20 do emu.log('second-rise:'..table.concat(secondRise,',',i,math.min(i+19,#secondRise))) end
    local header='second-fall:'..secondPrefix..':'..#secondFall..':'
    for i=1,#secondFall,20 do emu.log(header..table.concat(secondFall,',',i,math.min(i+19,#secondFall))) end
   end
   for i=1,#waterfall,8 do emu.log('waterfall:'..i..':'..table.concat(waterfall,',',i,math.min(i+7,#waterfall))) end
   for _,row in ipairs(transforms) do emu.log('enterprise-frames:'..row) end
   if #flights>0 then
    for id=18,19 do if leader[id] then emu.log('dragon-leader:'..id..':'..leader[id]) end end
    for i=1,#flights,24 do emu.log('dragon-dma:'..#flights..':'..i..':'..table.concat(flights,',',i,math.min(i+23,#flights))) end
   end
   if prior then emu.log('boulder-prior:'..prior) end
   for i=1,#blast,4 do emu.log('boulder-dma:'..i..':'..table.concat(blast,',',i,math.min(i+3,#blast))) end
   for i=1,#desert,16 do emu.log('cid-dma:'..#desert..':'..i..':'..table.concat(desert,',',i,math.min(i+15,#desert))) end
   if portalStars then
    if portalLast then emu.log('portal-last-star:'..portalLast) end
    for i=1,#portalStars,20 do emu.log('portal-stars:'..#portalStars..':'..table.concat(portalStars,',',i,math.min(i+19,#portalStars))) end
   end
   if lastStar then emu.log('world-last-star:'..lastStar) end
   for i=1,#stars,20 do emu.log('world-stars:'..#stars..':'..table.concat(stars,',',i,math.min(i+19,#stars))) end
   if #wipes>0 then emu.log('world-wipes:'..table.concat(wipes,',')) end
   if #reveals>0 then emu.log('world-reveals:'..table.concat(reveals,',')) end
   emu.log('journey-poses:'..table.concat(poses,','))
  end
  for _,capture in ipairs(seedCaptures) do emu.log(capture) end
  emu.log('encounter-entropy-count:'..#seedCaptures)
 end
end,emu.eventType.codeBreak)
emu.addMemoryCallback(function(_,v)
 if not started and v==0 and read(sym.native_request)==255 and read(sym.native_irq_busy)==0 then started=true end
end,emu.callbackType.write,sym.native_clock,sym.native_clock,emu.cpuType.gameboy)
local dissolveWrites,flashWrites=0,0
local violations={}
local skyCopy={left=0,total=0,observed=0,invalid=0}
local rollCopy={left=0,total=0,observed=0,invalid=0}
local rollMaps,rollTiles,rollEdge,rollBlank=0,0,0,0
local function rolling()
 return finaleAudit and read(sym.scene_phase)==1 and read(sym.npc_event)==101
  and read(sym.npc_execution+1)==0xdd and read(sym.npc_pc)==0x6b and read(sym.npc_pc+1)==0x31
  and read(sym.scene_video_owner)==1
end
local function video(a,v)
 writes=writes+1
 local transfer=rollCopy.left>0 and rollCopy or skyCopy
 if transfer.left>0 and a>=0x8000 and a<0xa000 then
  -- Mesen reports every HDMA store through the same callback as
  -- direct CPU writes. Verify its address, bank and source value.
  if a~=transfer.dest or (read(0xff4f)&1)~=transfer.bank or (read(0xff70)&7)~=1 or v~=read(transfer.source) then
   bad=bad+1
   transfer.invalid=transfer.invalid+1
  end
  transfer.source=transfer.source+1;transfer.dest=transfer.dest+1
  transfer.left=transfer.left-1;transfer.observed=transfer.observed+1
  return
 end
 if (read(0xff40)&128)==0 then return end
 local mode=read(0xff41)&3
 if mode==1 then return end
 -- BF93 explicitly uses HBlank. Check the physical store, including
 -- any spill into OAM search. VRAM and palettes lock only in mode 3.
 if finaleAudit and mode~=3 and read(sym.scene_phase)==3
  and read(sym.scene_formation)==120 and read(sym.scene_formation+1)==1 then
  local p=read(sym.death_video_picture)
  if p==251 and a>=0x8000 and a<0x9000 and (read(0xff4f)&1)==1 then dissolveWrites=dissolveWrites+1;return end
  if (p==252 or p==250) and (a==0xff69 or a==0xff6b) then flashWrites=flashWrites+1;return end
 end
 if finaleAudit and #violations<64 then
  violations[#violations+1]=table.concat({a,mode,read(0xff44),read(sym.scene_phase),read(sym.death_video_picture),read(0xff4f)&1},',')
 end
 bad=bad+1
end
emu.addMemoryCallback(video,emu.callbackType.write,0x8000,0x9fff,emu.cpuType.gameboy)
emu.addMemoryCallback(video,emu.callbackType.write,0xff69,0xff69,emu.cpuType.gameboy)
emu.addMemoryCallback(video,emu.callbackType.write,0xff6b,0xff6b,emu.cpuType.gameboy)
-- Event 101's DC is the sole field cutscene here that arms HBlank DMA.
-- HDMA1..4 are write-only. Mirror the source and destination at each
-- arm, independently of the renderer and the requested number of blocks.
local hdma={}
local skyMaps,skyTiles,skyEdge,skyBlank=0,0,0,0
local function sky()
 return finaleAudit and read(sym.scene_phase)==1 and read(sym.npc_event)==101
  and read(sym.npc_execution+1)==0xdc and read(sym.npc_pc)==0x42 and read(sym.npc_pc+1)==0x2f
  and read(sym.field+24)==217 and read(sym.scene_video_owner)==1
end
if finaleAudit then
 -- BF93 must restore the blank field page on every downward sweep.
 -- Capture physical writes, not just the two correct VRAM maps.
 local enter,leave,wrong,latest=0,0,0,0
 emu.addMemoryCallback(function(_,v)
  if read(sym.scene_phase)~=3 or read(sym.final_drop)==0 then return end
  local y,page=read(0xff44),(v>>3)&1
  if page==read(sym.resident_page) then
   if enter~=leave+1 or y<105 or y>110 then wrong=wrong+1 end
   leave=leave+1
   latest=math.max(latest,y)
  else
   if enter~=leave or y<11 or y>16 then wrong=wrong+1 end
   enter=enter+1
  end
 end,emu.callbackType.write,0xff40,0xff40,emu.cpuType.gameboy)
 emu.addMemoryCallback(function(a,v)hdma[a-0xff50]=v end,emu.callbackType.write,0xff51,0xff54,emu.cpuType.gameboy)
 emu.addEventCallback(function()
  if #violations>0 then emu.log('ending-faults:'..table.concat(violations,'|')) end
  emu.log('staff-copy:'..table.concat({rollCopy.total,rollCopy.observed,rollCopy.left,rollCopy.invalid},','))
  emu.log('staff-dma:'..table.concat({rollMaps,rollTiles,rollEdge,rollBlank},','))
  emu.log('ending-copy:'..table.concat({skyCopy.total,skyCopy.observed,skyCopy.left,skyCopy.invalid},','))
  emu.log('ending-split:'..table.concat({enter,leave,wrong,latest},','))
  emu.log('ending-writes:'..dissolveWrites..','..flashWrites)
  emu.log('ending-dma:'..table.concat({skyMaps,skyTiles,skyEdge,skyBlank},','))
 end,emu.eventType.codeBreak)
end
emu.addMemoryCallback(function(_,v)
 dma=dma+1;local ly=read(0xff44)
 if (sky() or rolling()) and v>=128 then
  local staff=rolling()
  local transfer=staff and rollCopy or skyCopy
  local source=256*hdma[1]+(hdma[2]&240)
  local dest=0x8000+256*(hdma[3]&31)+(hdma[4]&240)
  local bank,blocks=read(0xff4f)&1,v-127
  local inactive=1-((read(0xff40)>>3)&1)
  if source==0xd000 and dest==0x9800+inactive*1024 and bank==0 and blocks==38 then
   if staff then rollMaps=rollMaps+1 else skyMaps=skyMaps+1 end
  elseif source==0xd260 and dest==0x8c00 and bank==inactive and blocks<=63 then
   if staff then rollTiles=rollTiles+1 else skyTiles=skyTiles+1 end
  else badDma=badDma+1 end
  if (read(0xff41)&3)==0 then
   if staff then rollEdge=rollEdge+1 else skyEdge=skyEdge+1 end
  end
  if (read(0xff40)&128)==0 or (read(0xff70)&7)~=1 or read(0xff55)~=255 or skyCopy.left~=0 or rollCopy.left~=0 then badDma=badDma+1 end
  transfer.source=source;transfer.dest=dest;transfer.bank=bank;transfer.left=blocks*16
  transfer.total=transfer.total+transfer.left
 elseif (read(0xff40)&128)~=0 and (ly<144 or ly>150 or (read(0xff41)&3)~=1) then badDma=badDma+1 end
end,emu.callbackType.write,0xff55,0xff55,emu.cpuType.gameboy)
emu.addMemoryCallback(function(_,v)
 if (v&128)==0 then off=off+1;local phase=read(sym.scene_phase);local transition=phase==1 and sym.story_transition and read(sym.story_transition)~=0 and read(sym.scene_video_owner)==0
  -- DB borrows the field VBlank owner only at the wind crystal.
  -- Count both actual blank edges separately from LCDC writes while off.
  if phase==1 and sym.npc_execution and sym.npc_event and read(sym.npc_event)==75
   and read(sym.npc_execution+1)==219 and read(sym.npc_active)==1
   and read(sym.field+24)==148 and read(sym.scene_video_owner)==1 then
   prologueOff=prologueOff+1
   if (read(0xff40)&128)~=0 then
    prologueBlank=prologueBlank+1
    if (read(0xff41)&3)~=1 or prologueBlank>2 then badOff=badOff+1 end
   end
  elseif rolling() then
   if (read(0xff40)&128)~=0 then
    rollBlank=rollBlank+1
    if (read(0xff41)&3)~=1 or rollBlank>3 then badOff=badOff+1 end
   end
  elseif sky() then
   if (read(0xff40)&128)~=0 then
    skyBlank=skyBlank+1
    if (read(0xff41)&3)~=1 or skyBlank>2 then badOff=badOff+1 end
   end
  elseif phase~=2 and phase~=4 and not transition then badOff=badOff+1 end end
end,emu.callbackType.write,0xff40,0xff40,emu.cpuType.gameboy)
emu.addMemoryCallback(function(a,v)
 if started then
  if read(sym.native_irq_busy)~=0 then apu=apu+1;apuHash=(((apuHash<<1)|(apuHash>>15))~(((a-0xff10)<<8)|v))&65535
  elseif read(sym.native_request)~=255 then foreignApu=foreignApu+1 end
 end
end,emu.callbackType.write,0xff10,0xff23,emu.cpuType.gameboy)
emu.addEventCallback(function()emu.log('wind-lcd:'..prologueOff..','..prologueBlank)end,emu.eventType.codeBreak)
emu.addEventCallback(function()if sym.audio_pad then emu.log('roundtrip-sparse:1') end emu.log(string.format('roundtrip-bus:%d,%d,%d,%d,%d,%d,%d,%d,%d',writes,bad,dma,badDma,off,badOff,apu,apuHash,foreignApu))end,emu.eventType.codeBreak)

-- IME/DI does not stop hardware from setting IF. Read the actual IRQ state:
-- Mesen's debug memory view does not expose IF/TIMA register contents.
local timerIfLost=0
emu.addMemoryCallback(function(_,v)
 local s=emu.getState()
 assert(type(s['timer.timerEnabled'])=='boolean' and type(s['memoryManager.irqRequests'])=='number','Actual hardware timer/IF state required')
 if started and s['timer.timerEnabled'] and (s['memoryManager.irqRequests']&4)~=0 and (v&4)==0 then timerIfLost=timerIfLost+1 end
end,emu.callbackType.write,0xff0f,0xff0f,emu.cpuType.gameboy)
emu.addEventCallback(function()emu.log('roundtrip-timer-if:'..timerIfLost)end,emu.eventType.codeBreak)
