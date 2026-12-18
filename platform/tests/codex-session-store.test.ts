import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {CodexSessionStore} from '../../packages/agent/src/providers/codex-session-store.js';
test('session IDs are scoped to workspace and conversation, persist across store instances and reset explicitly',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'prism-session-store-')),other=fs.mkdtempSync(path.join(os.tmpdir(),'prism-session-other-'));
 try{
  const store=new CodexSessionStore(root);assert.equal(store.load('platform-s'),undefined);store.save('platform-s','thread-1');
  assert.equal(new CodexSessionStore(root).load('platform-s'),'thread-1');assert.equal(store.load('platform-other'),undefined);assert.equal(new CodexSessionStore(other).load('platform-s'),undefined);
  const files=fs.readdirSync(path.join(root,'.codex/prism-conversations'));assert.equal(files.length,1);const record=path.join(root,'.codex/prism-conversations',files[0]);assert.equal(fs.statSync(record).mode&0o777,0o600);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(record,'utf8'))),['version','threadId']);assert.throws(()=>store.save('platform-s','../thread'),/无效/);
  store.remove('platform-s');assert.equal(store.load('platform-s'),undefined);
  fs.rmSync(path.join(root,'.codex/prism-conversations'),{recursive:true});fs.symlinkSync(other,path.join(root,'.codex/prism-conversations'));
  assert.throws(()=>store.save('platform-s','thread-2'),/符号链接/);assert.throws(()=>store.load('platform-s'),/符号链接/);
 }finally{fs.rmSync(root,{recursive:true,force:true});fs.rmSync(other,{recursive:true,force:true});}
});
