import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import ts from 'typescript';
import {composerDraftStore,composerDraftScope,type DraftStorage} from '../../packages/ui/src/studio/composer-draft.js';
const context={projectId:'p',sessionId:'s',userId:'u'};
function storage():DraftStorage&{data:Map<string,string>}{const data=new Map<string,string>();return {data,getItem:key=>data.get(key)??null,setItem:(key,value)=>{data.set(key,value);},removeItem:key=>{data.delete(key);}};}
test('composer text survives remounts and a fresh extension document, isolated by tab/session/user',()=>{
 const disk=storage(),scope=composerDraftScope(1,context),first=composerDraftStore(scope,disk);
 first.write('未发送的内容\n第二行');assert.equal(composerDraftStore(scope,disk).read()?.text,'未发送的内容\n第二行');
 for(const key of [composerDraftScope(2,context),composerDraftScope(1,{...context,sessionId:'other'}),composerDraftScope(1,{...context,userId:'other'}),composerDraftScope(1,{...context,projectId:'other'})])assert.equal(composerDraftStore(key,disk).read(),undefined);
 // Fresh module realm has no shared in-memory state, like a reopened side panel.
 const exports:any={};const source=fs.readFileSync(new URL('../../packages/ui/src/studio/composer-draft.ts',import.meta.url),'utf8');
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,crypto:globalThis.crypto});
 assert.equal(exports.composerDraftStore(scope,disk).read().text,'未发送的内容\n第二行');
});
test('send acknowledgement clears exactly the accepted revision and updates a remounted composer',()=>{
 const disk=storage(),scope='ack-'+crypto.randomUUID(),old=composerDraftStore(scope,disk),sent=old.write('发送这段文字'),remounted=composerDraftStore(scope,disk);
 let updates=0;const unsubscribe=remounted.subscribe(()=>updates++);
 const newer=remounted.write('发送这段文字'); // Same text typed again is still a different draft.
 assert.equal(old.acknowledge(sent),false);assert.equal(remounted.read()?.revision,newer.revision);
 assert.equal(old.acknowledge(newer),true);assert.equal(remounted.read(),undefined);assert.equal(disk.data.size,0);assert.equal(updates,2);unsubscribe();
});
test('manual clearing removes persistence; failed sends retain text; storage failures keep an in-memory fallback',()=>{
 const disk=storage(),scope='failure-'+crypto.randomUUID(),store=composerDraftStore(scope,disk);
 store.write('发送失败仍保留');assert.equal(composerDraftStore(scope,disk).read()?.text,'发送失败仍保留');
 store.write('');assert.equal(disk.data.size,0);assert.equal(store.read()?.text,'');
 const blocked={getItem(){throw Error('blocked');},setItem(){throw Error('quota');},removeItem(){throw Error('blocked');}};
 const fallback=composerDraftStore('blocked-'+crypto.randomUUID(),blocked),sent=fallback.write('本地存储不可用');assert.equal(fallback.read()?.text,sent.text);assert.equal(fallback.acknowledge(sent),true);assert.equal(fallback.read(),undefined);
});
