import test from 'node:test';
import assert from 'node:assert/strict';
import {checkItemRestoreCache,readItemRestoreCosts} from '../tools/item-restore-audit.mjs';

test('item backup evidence rejects a missing open, unmatched restore, skipped repeated close or changed pixel',()=>{
 assert.deepEqual(checkItemRestoreCache('item-restore-cache:5,5,3,0'),{opens:5,restores:5,repeated:3,faults:0,bytesPerOpen:1280});
 for(const row of ['','4,4,3,0','5,4,3,0','5,5,2,0','5,5,3,1'])assert.throws(()=>checkItemRestoreCache('item-restore-cache:'+row));
});

test('read-only cost parser retains banked ff3 names and deduplicates repeated debugger dumps',()=>{
 const names=['ff3_live_ui_restore','ff3_live_ui_menu','ff3_live_items_equipment','ff3_live_item_open','step','show'];
 const rows=names.map((n,i)=>`item-restore-cost:${n},1,${100+i},4000,4000000`).join('\n');
 const r=readItemRestoreCosts(rows+'\n'+rows);
 assert.deepEqual(Object.keys(r),names);assert.equal(r.ff3_live_ui_restore.calls,1);assert.deepEqual(r.ff3_live_ui_restore.ms,[1]);
 assert.throws(()=>readItemRestoreCosts(rows.replace(/item-restore-cost:ff3_live_ui_restore[^\n]+/,'')));
});
