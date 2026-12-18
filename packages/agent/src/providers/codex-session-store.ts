import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** IDs only. Transcript and CLI credentials remain in Codex's own storage. */
export class CodexSessionStore {
 private readonly directory:string;
 constructor(root:string){this.directory=path.join(root,'.codex','prism-conversations');}
 private filename(scope:string){return path.join(this.directory,crypto.createHash('sha256').update(scope).digest('hex')+'.json');}
 load(scope:string):string|undefined{
  try{
   for(const directory of [path.dirname(this.directory),this.directory])if(fs.lstatSync(directory).isSymbolicLink())throw Error('Codex 会话目录不能是符号链接');
   const filename=this.filename(scope);if(fs.lstatSync(filename).isSymbolicLink())throw Error('Codex 会话索引不能是符号链接');
   const value=JSON.parse(fs.readFileSync(filename,'utf8'));
   if(value.version!==1||typeof value.threadId!=='string'||!/^[a-zA-Z0-9_-]{1,200}$/.test(value.threadId))throw Error('Codex 会话索引无效');
   return value.threadId;
  }catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return;throw error;}
 }
 save(scope:string,threadId:string){
  if(!/^[a-zA-Z0-9_-]{1,200}$/.test(threadId))throw Error('Codex thread ID 无效');
  // The source volume persists across container replacement; never follow a
  // repository-provided link outside that volume when saving metadata.
  const parent=path.dirname(this.directory);fs.mkdirSync(parent,{recursive:true});
  if(fs.lstatSync(parent).isSymbolicLink())throw Error('Codex 配置目录不能是符号链接');
  fs.mkdirSync(this.directory,{recursive:true,mode:0o700});
  if(fs.lstatSync(this.directory).isSymbolicLink())throw Error('Codex 会话目录不能是符号链接');
  const temporary=path.join(this.directory,'.'+crypto.randomUUID()+'.tmp');
  try{fs.writeFileSync(temporary,JSON.stringify({version:1,threadId})+'\n',{mode:0o600,flag:'wx'});fs.renameSync(temporary,this.filename(scope));}
  finally{try{fs.unlinkSync(temporary);}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}}
 }
 remove(scope:string){try{fs.unlinkSync(this.filename(scope));}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}}
}
