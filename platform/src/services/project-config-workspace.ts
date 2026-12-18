import type Docker from 'dockerode';
import {containerEngine} from './container-engine.js';
import {projectConfig,projectRole} from './projects.js';
import {knowledgeVolume,prepareProjectKnowledge,withProjectKnowledgeGate} from './project-knowledge.js';
import {createGateway} from './preview-gateway.js';
import {editorReadyProgram} from './workspace-editor.js';

export const initializeConfigWorkspaceProgram=String.raw`
const fs=require('fs'),path=require('path'),crypto=require('crypto'),root='/project-global';
const current=path.join(root,'current');
if(fs.readlinkSync(current).startsWith('workspace-'))process.exit(0);
const generation='workspace-'+crypto.randomUUID(),directory=path.join(root,generation);
fs.cpSync(current,directory,{recursive:true,dereference:true});
fs.mkdirSync(path.join(directory,'docs'),{recursive:true});fs.mkdirSync(path.join(directory,'skills'),{recursive:true});
const next=path.join(root,'next-'+crypto.randomUUID());fs.symlinkSync(generation,next);fs.renameSync(next,current);
`;
const locks=new Map<string,Promise<unknown>>();
async function exclusive<T>(id:string,work:()=>Promise<T>):Promise<T>{
 const prior=locks.get(id)||Promise.resolve();const next=prior.catch(()=>{}).then(work);locks.set(id,next);
 try{return await next;}finally{if(locks.get(id)===next)locks.delete(id);}
}
const name=(id:string)=>knowledgeVolume(id)+'-editor';
async function execute(container:Docker.Container,command:string[]){
 const exec=await container.exec({Cmd:command,AttachStdout:true,AttachStderr:true,AttachStdin:false});
 const stream=await exec.start({hijack:true,stdin:false});
 const {PassThrough}=await import('node:stream');const out=new PassThrough(),err=new PassThrough();let stdout='',stderr='',size=0;
 const completed=new Promise<void>((resolve,reject)=>{
  const timer=setTimeout(()=>{stream.destroy();reject(Error('配置操作超时'));},60000);
  const collect=(target:'out'|'err')=>(chunk:Buffer)=>{size+=chunk.length;if(size>1024*1024){stream.destroy();reject(Error('配置内容过大'));return;}if(target==='out')stdout+=chunk;else stderr+=chunk;};
  out.on('data',collect('out'));err.on('data',collect('err'));
  stream.once('end',()=>{clearTimeout(timer);resolve();});stream.once('error',e=>{clearTimeout(timer);reject(e);});
 });
 container.modem.demuxStream(stream,out,err);
 await completed;if((await exec.inspect()).ExitCode!==0)throw Error(stderr.match(/Error: ([^\n]+)/)?.[1]||'配置操作失败');return stdout;
}
async function ensure(id:string){
 const docker=containerEngine();const config=await projectConfig(id);
 const shared=await prepareProjectKnowledge(docker,id,config.guidance,config.knowledge);
 // Migrate existing form settings once, then edit the shared files directly.
 // An atomic symlink switch makes the writable directory authoritative.
 await withProjectKnowledgeGate(id,async()=>{
 const helper=await docker.createContainer({Image:process.env.PRISM_WORKSPACE_IMAGE||'prism-workspace:latest',User:'prism',Entrypoint:['node','-e',initializeConfigWorkspaceProgram],HostConfig:{Binds:[`${shared}:/project-global`],NetworkMode:'none',Memory:128*1024*1024,PidsLimit:32,CapDrop:['ALL'],SecurityOpt:['no-new-privileges'],LogConfig:{Type:'none',Config:{}}}});
 try{await helper.start();if((await helper.wait()).StatusCode!==0)throw Error('配置目录初始化失败');}finally{await helper.remove({force:true});}
 });
 let container=docker.getContainer(name(id));
 try{const info=await container.inspect();if(!info.State.Running)await container.start();}
 catch(e){if((e as {statusCode?:number}).statusCode!==404)throw e;
 container=await docker.createContainer({name:name(id),Image:process.env.PRISM_WORKSPACE_IMAGE||'prism-workspace:latest',User:'prism',WorkingDir:'/project-global/current',Entrypoint:['code-server','--bind-addr','0.0.0.0:8080','--auth','none','--disable-telemetry','/project-global/current'],Labels:{'prism.project':id,'prism.purpose':'knowledge-editor'},ExposedPorts:{'8080/tcp':{}},HostConfig:{Binds:[`${shared}:/project-global`],PortBindings:{'8080/tcp':[{HostIp:'127.0.0.1',HostPort:''}]},Memory:1024*1024*1024,NanoCpus:1e9,PidsLimit:256,CapDrop:['ALL'],SecurityOpt:['no-new-privileges'],LogConfig:{Type:'json-file',Config:{'max-size':'5m','max-file':'2'}}}});
 await container.start();}
 const deadline=Date.now()+30000;
 while(Date.now()<deadline){try{await execute(container,['node','-e',editorReadyProgram]);return container;}catch{await new Promise(r=>setTimeout(r,300));}}
 throw Error('配置工作区启动超时，请重试');
}
async function port(id:string){const info=await containerEngine().getContainer(name(id)).inspect();if(!info.State.Running)throw Error('配置工作区已停止，请重新打开');const value=Number(info.NetworkSettings.Ports['8080/tcp']?.[0]?.HostPort);if(!value)throw Error('配置工作区端口不可用');return value;}
const gateways=new Map<string,ReturnType<typeof createGateway>>();
export async function openConfigWorkspace(id:string,userId:string,hostname:string,platformOrigin:string){
 if(!['admin','editor'].includes(await projectRole(id,userId)||''))throw Error('仅项目管理员和开发者可以维护共享配置');
 await exclusive(id,()=>ensure(id));
 let gateway=gateways.get(id);
 if(!gateway){gateway=createGateway('project-config-'+id,'ide',undefined,platformOrigin,()=>port(id),{canOpen:async user=>['admin','editor'].includes(await projectRole(id,user)||''),loginUrl:()=>new URL('/projects/'+encodeURIComponent(id),process.env.PRISM_PLATFORM_URL||platformOrigin).toString()});gateways.set(id,gateway);gateway.catch(()=>gateways.delete(id));}
 const value=await gateway,host=process.env.PRISM_PREVIEW_HOST||new URL(platformOrigin).hostname||hostname;
 const url=new URL('/__prism_open',value.origin||`http://${host.includes(':')&&!host.startsWith('[')?'['+host+']':host}:${value.port}`);url.searchParams.set('ticket',value.issue(userId));return {url:url.toString()};
}
