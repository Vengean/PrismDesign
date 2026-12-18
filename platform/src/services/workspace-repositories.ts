// Shared by service and editor startup. No shell interpolation or remote writes.
export const prepareWorkspaceRepositoriesProgram=String.raw`
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=process.env.PRISM_WORKSPACE_ROOT||'/workspace',branch=process.env.PRISM_BRANCH;
function git(cwd,...args){return execFileSync('git',['-c','core.hooksPath=/dev/null','-C',cwd,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:120000,maxBuffer:1024*1024}).trim();}
function exists(cwd,ref){try{git(cwd,'show-ref','--verify',ref);return true;}catch{return false;}}
if(!branch||branch.startsWith('-')||/[\s\x00-\x1f]/.test(branch))throw Error('需求分支无效');
for(const repo of JSON.parse(process.env.PRISM_REPOS)){
 if(!/^[a-zA-Z0-9_-]+$/.test(repo.name)||!repo.url||!repo.branch||repo.branch.startsWith('-'))throw Error('仓库配置无效');
 if(repo.baseSha&&!/^[a-f0-9]{40,64}$/.test(repo.baseSha))throw Error('需求代码基线无效');
 const cwd=path.join(root,repo.name);
 if(!fs.existsSync(path.join(cwd,'.git'))){
  const temporary=fs.mkdtempSync(path.join(root,'.prism-clone-'));
  try{
   // Fetch refs without checking out the current release HEAD. The recorded
   // baseline, not a release that may have moved since creation, is used below.
   git(root,'clone','--no-checkout','--',repo.url,temporary);
   let start=repo.branch;
   const remote=git(temporary,'ls-remote','--heads','origin','refs/heads/'+branch).split(/\s/)[0];
   if(remote){git(temporary,'fetch','--no-tags','origin','refs/heads/'+branch);start='FETCH_HEAD';}
   else if(repo.baseSha){git(temporary,'fetch','--no-tags','origin',repo.baseSha);start=repo.baseSha;}
   else{git(temporary,'fetch','--no-tags','origin','refs/heads/'+repo.branch);start='FETCH_HEAD';}
   git(temporary,'switch','-c',branch,start);
   fs.renameSync(temporary,cwd);
  }catch(error){fs.rmSync(temporary,{recursive:true,force:true});throw error;}
 }else{
  git(cwd,'remote','set-url','origin',repo.url);
  if(exists(cwd,'refs/heads/'+branch))git(cwd,'switch',branch);
  else{
   const remote=git(cwd,'ls-remote','--heads','origin','refs/heads/'+branch).split(/\s/)[0];
   let start;
   if(remote){git(cwd,'fetch','--no-tags','origin','refs/heads/'+branch);start='FETCH_HEAD';}
   else if(repo.baseSha){git(cwd,'fetch','--no-tags','origin',repo.baseSha);start=repo.baseSha;}
   else start='HEAD';
   git(cwd,'switch','-c',branch,start);
  }
 }
}
`;
