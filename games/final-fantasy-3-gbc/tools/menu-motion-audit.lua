-- Read-only publication observer: each frame is captured after OAM DMA.
local motionRows={}
local motionVramWrites=0
local motionMem=emu.memType.gameboyDebug
local function motionRead(a)return emu.read(a,motionMem)end
local function motionHex(a,n)local b={} for i=0,n-1 do b[#b+1]=string.format('%02x',motionRead(a+i)) end return table.concat(b) end
emu.addMemoryCallback(function(_,v)
 if v==4 then motionRows[#motionRows+1]='menu-motion:S:'..motionHex(sym.party_motion,39)..':'..motionHex(sym.status_tail+39,4)..':'..motionHex(sym.party_state,26)..':'..motionHex(sym.status_state,35)..':'..motionHex(sym.status_source,64)
 elseif motionRead(sym.menu_enabled)==4 then motionRows[#motionRows+1]='menu-motion:E:0' end
end,emu.callbackType.write,sym.menu_enabled,sym.menu_enabled,emu.cpuType.gameboy)
emu.addMemoryCallback(function(_,v)
 if v==0 and motionRead(sym.party_pending)~=0 and motionRead(sym.menu_enabled)==4 then
  local clock=motionRead(sym.native_clock)+motionRead(sym.native_clock+1)*256
  motionRows[#motionRows+1]='menu-motion:F:'..motionHex(sym.party_motion,39)..':'..motionHex(0xfe00,160)..':'..clock..':'..motionHex(sym.status_state,35)..':'..motionHex(sym.status_source,64)..':'..motionHex(0x8d40,32)
 end
end,emu.callbackType.write,sym.party_pending,sym.party_pending,emu.cpuType.gameboy)
emu.addMemoryCallback(function() if motionRead(sym.menu_enabled)==4 then motionVramWrites=motionVramWrites+1 end end,emu.callbackType.write,0x8000,0x9fff,emu.cpuType.gameboy)
-- Re-emit retained observations at the final paused boundary. Later log
-- traffic can evict an earlier dump; this does not advance emulated time.
emu.addEventCallback(function()
 if motionRead(sym.scene_cycles)>=3 and motionRead(sym.scene_phase)==1 then emu.log('menu-motion-count:'..#motionRows..'\nmenu-motion-vram:'..motionVramWrites..'\n'..table.concat(motionRows,'\n')) end
end,emu.eventType.codeBreak)
