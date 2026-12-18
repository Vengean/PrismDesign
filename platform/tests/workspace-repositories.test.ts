import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {prepareWorkspaceRepositoriesProgram} from '../src/services/workspace-repositories.js';

test('unpushed requirements start at their recorded baseline, survive restarts, and recover pushed commits',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'prism-local-branch-')),remote=path.join(root,'remote.git'),seed=path.join(root,'seed'),workspace=path.join(root,'workspace');
 const git=(cwd:string,...args:string[])=>execFileSync('git',['-c','user.name=Fixture','-c','user.email=fixture@example.test','-C',cwd,...args],{encoding:'utf8',stdio:'pipe'}).trim();
 const branch='prism/requirement-local-fixture',release='prism/release-fixture';fs.mkdirSync(seed);fs.mkdirSync(workspace);
 try{
  git(root,'init','--bare',remote);git(seed,'init','-b',release);fs.writeFileSync(path.join(seed,'base.txt'),'baseline');git(seed,'add','.');git(seed,'commit','-m','base');const baseSha=git(seed,'rev-parse','HEAD');git(seed,'remote','add','origin',remote);git(seed,'push','origin',release);
  fs.writeFileSync(path.join(seed,'later.txt'),'later release');git(seed,'add','.');git(seed,'commit','-m','later');git(seed,'push','origin',release);
  const prepare=(directory=workspace)=>execFileSync(process.execPath,['-e',prepareWorkspaceRepositoriesProgram],{env:{...process.env,PRISM_WORKSPACE_ROOT:directory,PRISM_BRANCH:branch,PRISM_REPOS:JSON.stringify([{name:'app',url:remote,branch:release,baseSha}])},stdio:'pipe'});
  prepare();const app=path.join(workspace,'app');assert.equal(git(app,'rev-parse','HEAD'),baseSha);assert.equal(fs.existsSync(path.join(app,'later.txt')),false);assert.equal(git(seed,'ls-remote','--heads','origin','refs/heads/'+branch),'');
  fs.writeFileSync(path.join(app,'feature.txt'),'local commit');git(app,'add','.');git(app,'commit','-m','feature');const local=git(app,'rev-parse','HEAD');fs.writeFileSync(path.join(app,'unsaved.txt'),'local uncommitted');prepare();assert.equal(git(app,'rev-parse','HEAD'),local);assert.equal(fs.readFileSync(path.join(app,'unsaved.txt'),'utf8'),'local uncommitted');
  git(app,'push','origin','HEAD:refs/heads/'+branch);const recovered=path.join(root,'recovered');fs.mkdirSync(recovered);prepare(recovered);assert.equal(git(path.join(recovered,'app'),'rev-parse','HEAD'),local);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
