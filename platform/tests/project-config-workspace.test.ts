import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const testData=fs.mkdtempSync(path.join(os.tmpdir(),'prism-config-test-'));
process.env.PRISM_DATA_DIR=testData;process.env.ADMIN_USER='owner';process.env.ADMIN_PASSWORD='fixture';
const {initializeConfigWorkspaceProgram}=await import('../src/services/project-config-workspace.js');
after(()=>fs.rmSync(testData,{recursive:true,force:true}));
import {knowledgeFiles,writeKnowledgeProgram} from '../src/services/project-knowledge.js';

test('configuration workspace migrates existing settings once and later starts preserve direct edits and complete skills',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'prism-config-workspace-'));
 const run=(program:string,args:string[]=[])=>execFileSync(process.execPath,['-e',program.replace("root='/project-global'",'root='+JSON.stringify(root)),...args]);
 try{
  const files=knowledgeFiles('Existing guidance',{documents:[{path:'architecture.md',content:'Existing document'}],skills:[{name:'example',content:'Existing skill'}],mcpServers:{demo:{command:'node',args:['server.js']}}});
  run(writeKnowledgeProgram,[JSON.stringify(files)]);run(initializeConfigWorkspaceProgram);
  const generation=fs.readlinkSync(path.join(root,'current'));assert.match(generation,/^workspace-/);
  const current=path.join(root,'current');assert.equal(fs.readFileSync(path.join(current,'docs/architecture.md'),'utf8'),'Existing document');assert.equal(JSON.parse(fs.readFileSync(path.join(current,'mcp.json'),'utf8')).mcpServers.demo.command,'node');
  fs.writeFileSync(path.join(current,'README.md'),'Saved directly');
  fs.mkdirSync(path.join(current,'skills/example/scripts'));fs.writeFileSync(path.join(current,'skills/example/scripts/run.sh'),'#!/bin/sh\necho example\n',{mode:0o755});
  fs.writeFileSync(path.join(current,'docs/中文文档.pdf'),Buffer.from([0,1,2,255]));
  run(writeKnowledgeProgram,[JSON.stringify(knowledgeFiles('Stale form guidance'))]);run(initializeConfigWorkspaceProgram);
  assert.equal(fs.readlinkSync(path.join(root,'current')),generation);
  assert.equal(fs.readFileSync(path.join(current,'README.md'),'utf8'),'Saved directly');
  assert.ok(fs.statSync(path.join(current,'skills/example/scripts/run.sh')).mode&0o111);
  assert.deepEqual(fs.readFileSync(path.join(current,'docs/中文文档.pdf')),Buffer.from([0,1,2,255]));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('configuration editor starts in a real container for developers and preserves files on reopen',{skip:process.env.PRISM_TEST_CONFIG_WORKSPACE!=='1',timeout:90000},async()=>{
 process.env.PRISM_PREVIEW_BIND='127.0.0.1';
 const {getDb,createUser}=await import('../src/services/db.js');
 const {initProjectTables,createProject,emptyConfig}=await import('../src/services/projects.js');
 const {containerEngine}=await import('../src/services/container-engine.js');
 const {knowledgeVolume,prepareProjectKnowledge}=await import('../src/services/project-knowledge.js');
 const {openConfigWorkspace}=await import('../src/services/project-config-workspace.js');
 await initProjectTables();await createUser('developer','fixture');await createUser('viewer','fixture');
 const id=await createProject('Config workspace fixture','','owner',[{userId:'developer',role:'editor'},{userId:'viewer',role:'viewer'}],emptyConfig),docker=containerEngine(),volume=knowledgeVolume(id);
 try{
  await assert.rejects(openConfigWorkspace(id,'viewer','localhost','http://127.0.0.1:3000'),/管理员和开发者/);
  const first=await openConfigWorkspace(id,'developer','localhost','http://127.0.0.1:3000');
  const response=await fetch(first.url,{redirect:'manual'});assert.equal(response.status,302);const cookie=response.headers.get('set-cookie')!.split(';')[0];
  const page=await fetch(new URL('/',first.url),{headers:{Cookie:cookie}});assert.equal(page.status,200);assert.match(await page.text(),/code-server|workbench/);
  const editor=docker.getContainer(volume+'-editor');const info=await editor.inspect();assert.equal(info.HostConfig.Binds.length,1);assert.ok(info.HostConfig.Binds[0].startsWith(volume+':/project-global'));assert.equal(info.Config.Env?.some((e:string)=>e.startsWith('GIT_ACCESS_TOKEN=')||e.startsWith('ANTHROPIC_API_KEY=')),false);
  const edit=await editor.exec({Cmd:['node','-e',"require('fs').writeFileSync('/project-global/current/docs/upload.md','Uploaded from editor')"],AttachStdout:true,AttachStderr:true});const stream=await edit.start({Detach:false,Tty:false});stream.resume();await new Promise<void>((resolve,reject)=>{stream.once('end',resolve);stream.once('error',reject);});assert.equal((await edit.inspect()).ExitCode,0);
  await editor.stop({t:2});await openConfigWorkspace(id,'owner','localhost','http://127.0.0.1:3000');
  await prepareProjectKnowledge(docker,id,'Stale settings');
  const check=await editor.exec({Cmd:['node','-e',"if(require('fs').readFileSync('/project-global/current/docs/upload.md','utf8')!=='Uploaded from editor')process.exit(1)"],AttachStdout:true,AttachStderr:true});const checked=await check.start({Detach:false,Tty:false});checked.resume();await new Promise<void>(r=>checked.once('end',r));assert.equal((await check.inspect()).ExitCode,0);
 }finally{await docker.getContainer(volume+'-editor').remove({force:true}).catch(()=>{});await docker.getVolume(volume).remove().catch(()=>{});await getDb().close();}
});
