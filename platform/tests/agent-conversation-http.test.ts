import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {startServer} from '../../packages/agent/src/server.js';
import type {AgentProvider} from '../../packages/agent/src/core/types.js';

test('Agent HTTP preserves model conversation IDs while isolating run routing, serializing turns and resetting only explicitly',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'prism-agent-conversation-')),oldUrl=process.env.PRISM_AGENT_URL;
 const sigint=new Set(process.listeners('SIGINT')),sigterm=new Set(process.listeners('SIGTERM'));
 const calls:{clientId:string;conversationId?:string;readOnly?:boolean}[]=[],clears:string[]=[];
 let release=()=>{},entered=()=>{};const ready=new Promise<void>(resolve=>entered=resolve);
 const provider:AgentProvider={name:'codex',model:'fixture',capabilities:{streaming:true,sessions:true,cancel:true,rollback:false},async run(clientId,runId,message,_emit,_signal,options){calls.push({clientId,...options});if(message.startsWith('hold'))await new Promise<void>(resolve=>{release=resolve;entered();});return {success:true,runId,message:'done',filesModified:[]};},clearSession(id){clears.push(id);},close(){}};
 const {server}=await startServer(root,0,{accessTokenRequired:false,provider});
 const base=`http://127.0.0.1:${(server.address() as {port:number}).port}`;
 const send=(clientId:string,conversationId:string,message:string)=>fetch(base+'/api/chat',{method:'POST',headers:{'content-type':'application/json','x-client-id':clientId},body:JSON.stringify({runId:clientId,conversationId,message})});
 const reset=()=>fetch(base+'/api/session',{method:'DELETE',headers:{'content-type':'application/json','x-client-id':'platform-route-reset'},body:JSON.stringify({conversationId:'platform-session'})});
 try{
  const first=send('platform-route-1','platform-session','hold first');await ready;
  assert.equal((await send('platform-route-2','platform-session','concurrent')).status,409);assert.equal((await reset()).status,409);
  assert.equal((await send('platform-route-other','platform-other','independent')).status,200);
  release();assert.equal((await first).status,200);assert.deepEqual(clears,[]);
  assert.equal((await send('platform-route-3','platform-session','continue')).status,200);
  assert.deepEqual(calls.map(c=>c.conversationId),['platform-session','platform-other','platform-session']);assert.notEqual(calls[0].clientId,calls[2].clientId);
  assert.equal((await send('ordinary-client','platform-session','invalid scope')).status,400);
  assert.equal((await reset()).status,200);assert.deepEqual(clears,['platform-session']);
 }finally{
  release();server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
  for(const handler of process.listeners('SIGINT'))if(!sigint.has(handler))process.off('SIGINT',handler);
  for(const handler of process.listeners('SIGTERM'))if(!sigterm.has(handler))process.off('SIGTERM',handler);
  if(oldUrl===undefined)delete process.env.PRISM_AGENT_URL;else process.env.PRISM_AGENT_URL=oldUrl;
  fs.rmSync(root,{recursive:true,force:true});
 }
});
