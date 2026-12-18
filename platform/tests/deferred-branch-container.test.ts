import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

test('real container opens and runs an unpushed requirement from its pinned baseline',{skip:process.env.PRISM_TEST_CONTAINERS!=='1',timeout:60000},async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'prism-deferred-container-'));process.env.PRISM_DATA_DIR=root;process.env.ADMIN_USER='owner';process.env.ADMIN_PASSWORD='fixture';process.env.PRISM_WORKSPACE_IMAGE='prism-runtime-fixture:latest';
 const {getDb}=await import('../src/services/db.js');
 const {initProjectTables,createProject,emptyConfig}=await import('../src/services/projects.js');
 const {containerEngine,initRuntimeTables,startRuntime,stopRuntime,runtimeStatus,execRuntime,removeWorkspaceResources}=await import('../src/services/requirement-runtime.js');
 const {operateRequirementGit}=await import('../src/services/requirement-git.js');
 const {knowledgeVolume}=await import('../src/services/project-knowledge.js');
 await initProjectTables();await initRuntimeTables();const docker=containerEngine();
 const helper=await docker.createContainer({Image:process.env.PRISM_WORKSPACE_IMAGE,Entrypoint:['git','--git-dir=/fixture.git','rev-parse','refs/heads/main']});
 let baseSha='';
 try{await helper.start();assert.equal((await helper.wait()).StatusCode,0);const logs=Buffer.from(await helper.logs({stdout:true,stderr:false}) as Buffer);for(let offset=0;offset+8<=logs.length;){const size=logs.readUInt32BE(offset+4);if(logs[offset]===1)baseSha+=logs.subarray(offset+8,offset+8+size).toString();offset+=8+size;}baseSha=baseSha.trim();}finally{await helper.remove({force:true});}
 assert.match(baseSha,/^[a-f0-9]{40}$/);
 const project=await createProject('Deferred fixture','','owner',[],{...emptyConfig,repos:[{name:'app',url:'https://fixture.invalid/repo',branch:'main'}],gitAuth:{mode:'token',sshPort:22,token:'fixture'},model:{provider:'claude',baseUrl:'https://fixture.invalid',model:'fixture',apiKey:'fixture'},startupScript:'cd app\nnode server.cjs'});
 const release=crypto.randomUUID(),id=crypto.randomUUID(),branch='prism/requirement-'+id;
 await getDb().prepare("INSERT INTO releases(id,project_id,name,description,created_by,branch_name,branch_status) VALUES(?,?,?,'','owner','main','ready')").run(release,project,'Fixture release');
 await getDb().prepare("INSERT INTO requirements(id,project_id,release_id,title,description,acceptance,created_by,branch_name,branch_status) VALUES(?,?,?,?,'','','owner',?,'ready')").run(id,project,release,'Unpushed fixture',branch);
 await getDb().prepare("INSERT INTO requirement_repositories(requirement_id,repo_name,url,base_sha,head_sha,branch_status) VALUES(?,'app','https://fixture.invalid/repo',?,?,'ready')").run(id,baseSha,baseSha);
 try{
  assert.equal((await operateRequirementGit(id,'app','status')).commit,baseSha);
  assert.equal((await execRuntime(id,['git','-C','/workspace/app','branch','--show-current'])).text.trim(),branch);
  assert.equal((await execRuntime(id,['git','-C','/workspace/app','ls-remote','--heads','origin','refs/heads/'+branch])).text.trim(),'');
  await execRuntime(id,['node','-e',"require('fs').writeFileSync('/workspace/app/local.txt','keep me')"]);
  await startRuntime(id);
  let status;const deadline=Date.now()+25000;
  do{status=await runtimeStatus(id);if(status.status==='failed')throw Error(status.error);if(status.status==='running')break;await new Promise(resolve=>setTimeout(resolve,300));}while(Date.now()<deadline);
  assert.equal(status.status,'running');assert.equal((await execRuntime(id,['cat','/workspace/app/local.txt'])).text.trim(),'keep me');
  assert.equal((await execRuntime(id,['git','-C','/workspace/app','rev-parse','HEAD'])).text.trim(),baseSha);
  assert.equal((await execRuntime(id,['git','-C','/workspace/app','ls-remote','--heads','origin','refs/heads/'+branch])).text.trim(),'');
 }finally{await stopRuntime(id).catch(()=>{});await removeWorkspaceResources(id);await docker.getVolume(knowledgeVolume(project)).remove().catch(()=>{});await getDb().close();fs.rmSync(root,{recursive:true,force:true});}
});
