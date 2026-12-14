// Shared by Node and the standalone offline editor. No filesystem dependencies.
// A draft references two base records by stable key: its shell and an entire
// supported cast preset. Neither a free byte ID nor runtime support is implied.
export function makerProject(db) {
  const byKey=new Map(db.items.map(i=>[i.key,i]));
  const presets=db.items.filter(i=>i.partyRenderer && i.reviewed && i.spell!==null);
  function requireValue(test,reason){if(!test)throw Error(reason);}
  function edit(key,base,preset,name) {
    requireValue(typeof key==='string' && /^draft:[a-z0-9_-]{1,48}$/.test(key),'새 ID 형식 오류');
    requireValue(typeof name==='string' && name.trim() && name.length<=64 && !/[\x00-\x1f]/.test(name),'이름 오류');
    const shell=byKey.get(base),action=byKey.get(preset);
    requireValue(shell && shell.id>=152,'원본 아이템 참조 오류 '+base);
    requireValue(presets.includes(action),'미지원 효과 참조 '+preset);
    return {key,base,preset,name:name.trim(),baseRevision:shell.revision,presetRevision:action.revision};
  }
  function restore(project) {
    requireValue(project?.schema===1 && project.kind==='ff3-item-drafts' &&
      Array.isArray(project.edits),'프로젝트 형식 오류');
    const ids=new Set();
    return project.edits.map(e=>{
      const row=edit(e.key,e.base,e.preset,e.name);
      requireValue(!ids.has(row.key),'중복 ID '+row.key);
      ids.add(row.key);
      requireValue(row.baseRevision===e.baseRevision && row.presetRevision===e.presetRevision,
        '원본 또는 효과 변경 충돌 '+row.key);
      return row;
    });
  }
  function save(edits) {
    const data={schema:1,kind:'ff3-item-drafts',romSha256:db.romSha256,edits};
    return {...data,edits:restore(data)};
  }
  function preview(row) {
    const action=byKey.get(row.preset),spell=db.spells[action.spell];
    return {key:row.key,name:row.name,base:row.base,preset:row.preset,
      spell:spell.id,effect:spell.effect,body:spell.body,hits:action.hits,
      target:action.target,slot:null,normalPlay:'draft-only'};
  }
  return {presets,edit,save,restore,preview};
}
