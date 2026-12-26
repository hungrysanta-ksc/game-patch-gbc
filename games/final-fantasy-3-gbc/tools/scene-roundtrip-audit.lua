-- Read-only bus observer. Symbols are supplied by the exact linked ROM.
local mem=emu.memType.gameboyDebug
local writes,bad,dma,badDma,off,badOff,apu,apuHash,foreignApu=0,0,0,0,0,0,0,0,0
local started=auditStartHash~=nil
apuHash=auditStartHash or 0
local function read(a)return emu.read(a,mem)end
local seedCaptures={}
local calls,poses,reveals={},{},{}
local salvos={}
if journeyAudit then
 -- Count the actual VBlanks at OAM publication. Debugger steps can end
 -- on either side of an IRQ and cannot establish the B2CC cadence.
 emu.addMemoryCallback(function(_,v)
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
 if journeyAudit and (read(sym.scene_event_resume)~=0 or read(sym.scene_event_resume+1)~=0) then bossSeen=true end
 if bossSeen and read(sym.scene_phase)==1 then fieldPoll=fieldPoll+1 end
 if worldAudit or read(sym.native_done)~=0 or (bossSeen and read(sym.scene_phase)==1 and read(sym.npc_active)==0 and fieldPoll%8==0) or (dungeonAudit and read(sym.scene_cycles)>=3) then
  if journeyAudit then
   -- One line per request would evict the start of a long journey
   -- from the 500-message debugger ring. Preserve every numbered record.
   local batch={}
   for _,call in pairs(calls) do
    batch[#batch+1]=call
    if #batch==12 then emu.log(table.concat(batch,' '));batch={} end
   end
   if #batch>0 then emu.log(table.concat(batch,' ')) end
   for i,shot in ipairs(salvos) do
    emu.log('world-salvo:'..i..':'..shot.frames..':'..shot.digits..':'..shot.h..':'..(shot.invalid and 1 or 0))
   end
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
local function video(a,v)
 writes=writes+1
 if (read(0xff40)&128)~=0 and (read(0xff41)&3)~=1 then bad=bad+1 end
end
emu.addMemoryCallback(video,emu.callbackType.write,0x8000,0x9fff,emu.cpuType.gameboy)
emu.addMemoryCallback(video,emu.callbackType.write,0xff69,0xff69,emu.cpuType.gameboy)
emu.addMemoryCallback(video,emu.callbackType.write,0xff6b,0xff6b,emu.cpuType.gameboy)
emu.addMemoryCallback(function(_,v)
 dma=dma+1;local ly=read(0xff44)
 if (read(0xff40)&128)~=0 and (ly<144 or ly>150 or (read(0xff41)&3)~=1) then badDma=badDma+1 end
end,emu.callbackType.write,0xff55,0xff55,emu.cpuType.gameboy)
emu.addMemoryCallback(function(_,v)
 if (v&128)==0 then off=off+1;local phase=read(sym.scene_phase);local transition=phase==1 and sym.story_transition and read(sym.story_transition)~=0 and read(sym.scene_video_owner)==0
  if phase~=2 and phase~=4 and not transition then badOff=badOff+1 end end
end,emu.callbackType.write,0xff40,0xff40,emu.cpuType.gameboy)
emu.addMemoryCallback(function(a,v)
 if started then
  if read(sym.native_irq_busy)~=0 then apu=apu+1;apuHash=(((apuHash<<1)|(apuHash>>15))~(((a-0xff10)<<8)|v))&65535
  elseif read(sym.native_request)~=255 then foreignApu=foreignApu+1 end
 end
end,emu.callbackType.write,0xff10,0xff23,emu.cpuType.gameboy)
emu.addEventCallback(function()emu.log(string.format('roundtrip-bus:%d,%d,%d,%d,%d,%d,%d,%d,%d',writes,bad,dma,badDma,off,badOff,apu,apuHash,foreignApu))end,emu.eventType.codeBreak)

-- IME/DI does not stop hardware from setting IF. Read the actual IRQ state:
-- Mesen's debug memory view does not expose IF/TIMA register contents.
local timerIfLost=0
emu.addMemoryCallback(function(_,v)
 local s=emu.getState()
 assert(type(s['timer.timerEnabled'])=='boolean' and type(s['memoryManager.irqRequests'])=='number','Actual hardware timer/IF state required')
 if started and s['timer.timerEnabled'] and (s['memoryManager.irqRequests']&4)~=0 and (v&4)==0 then timerIfLost=timerIfLost+1 end
end,emu.callbackType.write,0xff0f,0xff0f,emu.cpuType.gameboy)
emu.addEventCallback(function()emu.log('roundtrip-timer-if:'..timerIfLost)end,emu.eventType.codeBreak)
