-- Read-only calls from the real foreground scheduler, no emulator gates.
local tcRows={}
local tcMem=emu.memType.gameboyDebug
local function tcRead(a)return emu.read(a,tcMem)end
local function tcHex(a,n,t)local b={} for i=0,n-1 do b[#b+1]=string.format('%02x',emu.read(a+i,t or tcMem)) end return table.concat(b) end
local function tcSnap(tag)
 tcRows[#tcRows+1]='turn-cycle:'..tag..':'..tcRead(sym.command_request)..':'..tcRead(sym.turn_phase)..':'..tcHex(0x5000,828,39)..':'..tcHex(0x5000+832,175,39)..':'..tcHex(sym.battle_rng_cursor,4)..':'..tcHex(0x5000+1408,18,39)..':'..tcHex(0x5000+1440,55,39)..':'..tcHex(sym.ff3_game_state+192,64)..':'..tcHex(sym.animation_state,109)..':'..tcHex(sym.action_script,29)..':'..tcHex(0x5000+1008,11,39)..':'..tcHex(0x5000+1020,4,39)..':'..tcHex(sym.hit_cover,2)..':'..tcHex(sym.ff3_game_state,1024)
end
local function tcHook(address,callback)
 emu.addMemoryCallback(function()if tcRead(sym._current_bank)==address>>16 and (tcCover or tcRead(sym.scene_cycles)==0) then callback() end end,emu.callbackType.exec,address&65535,address&65535,emu.cpuType.gameboy)
end
tcHook(tcCommand,function()
 if tcRead(sym.command_request)~=0 then tcSnap('A')
 elseif tcRead(sym.command_phase)==2 and tcRead(sym.action_request)==0 and tcRead(sym.action_enabled)==0 then
  tcSnap('C')
  if tcFamily and tcFamily>=0 and emu.read(0x5000+1009,39)==tcFamily then
   emu.log('turn-cycle-count:'..#tcRows..'\n'..table.concat(tcRows,'\n'))
  end
 end
end)
tcHook(tcTurn,function()
 local op=tcRead(sym.turn_request)
 if op==1 then tcSnap('B') elseif op==2 then tcSnap('O') elseif op==5 and tcRead(sym.turn_phase)==4 then tcSnap('T') end
end)
tcHook(tcScript,function()if tcRead(sym.action_request)~=0 and tcRead(sym.action_script)==5 then tcSnap('P') end end)
local tcNumberActive=false
local tcNumberRows={}
local tcAttackRows={}
local tcCurrent=tcNumberRows
local tcLabel='turn-number:'
tcHook(tcNumberStart,function()
 if tcRead(sym.turn_phase)==5 or (tcAllNumbers and (tcRead(sym.turn_phase)==2 or tcCover and tcRead(sym.command_phase)==1)) then tcCurrent=tcRead(sym.turn_phase)==5 and tcNumberRows or tcAttackRows;tcLabel=tcRead(sym.turn_phase)==5 and 'turn-number:' or 'turn-attack-number:';tcNumberActive=true;tcCurrent[#tcCurrent+1]=tcLabel..'N:'..tcRead(sym.party_profile)..':'..tcHex(sym.animation_state,109)..':'..tcHex(sym.party_state,26)..':'..tcHex(sym.animation_base,160) end
end)
tcHook(tcNumberAck,function()
 if tcNumberActive and tcRead(sym.animation_state+102)==28 then tcCurrent[#tcCurrent+1]=tcLabel..'X:0';tcNumberActive=false end
end)
emu.addMemoryCallback(function(_,v)
 if v==0 and tcRead(sym.party_pending)~=0 and tcNumberActive then tcCurrent[#tcCurrent+1]=tcLabel..'F:'..tcHex(sym.animation_source,160)..':'..tcHex(0xfe00,160)..':'..tcHex(0x8df0,528) end
end,emu.callbackType.write,sym.party_pending,sym.party_pending,emu.cpuType.gameboy)
-- Re-emit retained observations at the final paused boundary. Later log
-- traffic can evict an earlier dump; this does not advance emulated time.
emu.addEventCallback(function()
 if ((tcRead(sym.scene_cycles)>=3 or (tcFamily and tcFamily>=0 and tcRead(sym.scene_cycles)==1)) and tcRead(sym.scene_phase)==1) or tcRead(sym.scene_phase)==5 then emu.log('turn-cycle-count:'..#tcRows..'\n'..table.concat(tcRows,'\n'));emu.log('turn-number-count:'..#tcNumberRows..'\n'..table.concat(tcNumberRows,'\n'));if tcAllNumbers then emu.log('turn-attack-number-count:'..#tcAttackRows..'\n'..table.concat(tcAttackRows,'\n')) end end
end,emu.eventType.codeBreak)
