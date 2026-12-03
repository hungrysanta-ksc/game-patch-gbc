do
 local mem=emu.memType.gameboyDebug
 local rows={}
 local saved=nil
 local opens,restores,repeated,faults=0,0,0,0
 local function hex(kind,at,n)
  local out={} for i=0,n-1 do out[#out+1]=string.format('%02x',emu.read(at+i,kind)) end return table.concat(out)
 end
 for _,site in ipairs(itemCostSites) do
  local start,mode=nil,nil
  local before=nil
  emu.addMemoryCallback(function()
   if emu.read(itemCostBank,mem)~=site.bank then return end
   if start then error('Nested item cost site') end
   start=emu.getState().masterClock;mode=emu.read(sym.menu_enabled,mem)
   if itemRestoreCacheCheck and site.name=='ff3_live_item_open' then
    if saved then faults=faults+1 end
    saved=hex(43,0x700,1600)
   elseif itemRestoreCacheCheck and site.name=='ff3_live_ui_restore' then before=hex(43,0x700,1600) end
  end,emu.callbackType.exec,site.at,site.at,emu.cpuType.gameboy)
  emu.addMemoryCallback(function()
   if emu.read(itemCostBank,mem)~=site.bank then return end
   if not start then error('Missing item cost entry') end
   local t=emu.getState()
   rows[#rows+1]=string.format('item-restore-cost:%s,%d,%d,%d,%d',site.name,mode,start,t.masterClock-start,t.clockRate)
   if itemRestoreCacheCheck and site.name=='ff3_live_item_open' then
    opens=opens+1
    if not saved or hex(39,0x5000+1600,1280)~=string.sub(saved,641) then faults=faults+1 end
   elseif itemRestoreCacheCheck and site.name=='ff3_live_ui_restore' then
    local after=hex(43,0x700,1600)
    if saved then restores=restores+1;if after~=saved then faults=faults+1 end;saved=nil
    else repeated=repeated+1;if before~=after then faults=faults+1 end end
   end
   start=nil
  end,emu.callbackType.exec,site.finish,site.finish,emu.cpuType.gameboy)
 end
 emu.addEventCallback(function()
  if emu.read(sym.scene_cycles,mem)>=3 and emu.read(sym.scene_phase,mem)==1 then
   emu.log(table.concat(rows,'\n'))
   if itemRestoreCacheCheck then emu.log(string.format('item-restore-cache:%d,%d,%d,%d',opens,restores,repeated,faults+(saved and 1 or 0))) end
  end
 end,emu.eventType.codeBreak)
end
