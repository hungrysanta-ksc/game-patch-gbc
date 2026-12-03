-- Read-only exclusive cost accounting while the original selection movement
-- owns mode 4. Records every ready/DMA boundary, not host wall-clock time.
do
 local mem=emu.memType.gameboyDebug
 local function read(a)return emu.read(a,mem)end
 local active=false
 local last=0
 local flags={audio=0,irq=0,pending=0}
 local totals,rows={},{}
 local owner=nil
 local begin,ready,frames=0,0,0
 local waits={}
 local function kind()
  if flags.irq~=0 then return 'irq' end
  if flags.audio~=0 then return 'audio' end
  if flags.pending~=0 then return 'wait' end
  return owner or 'other'
 end
 local function charge(t)
  if active then local k=kind();totals[k]=(totals[k] or 0)+t-last end
  last=t
 end
 for name,address in pairs({audio=sym.native_busy,irq=sym.native_irq_busy,pending=sym.party_pending}) do
  emu.addMemoryCallback(function(_,v)
   if not active then flags[name]=v;return end
   local t=emu.getState().masterClock;charge(t)
   if name=='pending' and active then
    if v~=0 then ready=t
    elseif flags.pending~=0 then frames=frames+1;waits[#waits+1]=t-ready end
   end
   flags[name]=v
  end,emu.callbackType.write,address,address,emu.cpuType.gameboy)
 end
 for _,site in ipairs(menuCostSites) do
  emu.addMemoryCallback(function()
   if not active or read(menuCostBank)~=site.bank then return end
   charge(emu.getState().masterClock);if owner then error('Nested motion cost site') end;owner=site.name
  end,emu.callbackType.exec,site.at,site.at,emu.cpuType.gameboy)
  emu.addMemoryCallback(function()
   if not active or read(menuCostBank)~=site.bank then return end
   charge(emu.getState().masterClock);if owner~=site.name then error('Unmatched motion cost site') end;owner=nil
  end,emu.callbackType.exec,site.finish,site.finish,emu.cpuType.gameboy)
 end
 emu.addMemoryCallback(function(_,v)
  local t=emu.getState();charge(t.masterClock)
  if v==4 then
   if active then error('Nested selection motion') end
   totals={};waits={};frames=0;begin=t.masterClock;active=true
  elseif active then
   if owner then error('Motion ended during a call') end
   local fields={} for k,n in pairs(totals) do fields[#fields+1]=k..'='..n end
   rows[#rows+1]=string.format('menu-motion-cost:%d,%d,%d,%d:%s:%s',begin,t.masterClock-begin,t.clockRate,frames,table.concat(fields,','),table.concat(waits,','));active=false
  end
 end,emu.callbackType.write,sym.menu_enabled,sym.menu_enabled,emu.cpuType.gameboy)
 emu.addEventCallback(function()
  if read(sym.scene_cycles)>=3 and read(sym.scene_phase)==1 then emu.log(table.concat(rows,'\n')) end
 end,emu.eventType.codeBreak)
end
