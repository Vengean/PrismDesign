import {useState} from 'react';
import {api} from '@/lib/api';
import {Button} from '@/components/ui/button';
import {Code2} from 'lucide-react';

export default function ProjectConfigWorkspace({projectId}:{projectId?:string}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function open(){
  // Reserve the tab during the click so popup blocking does not discard the IDE.
  const tab=window.open('about:blank','_blank');if(tab)tab.opener=null;
  setBusy(true);setError('');
  try{const result=await api.openProjectConfigWorkspace(projectId!);if(tab)tab.location.href=result.url;else window.location.assign(result.url);}
  catch(e){tab?.close();setError((e as Error).message);}finally{setBusy(false);}
 }
 return <section className="form-section space-y-4"><h3 className="font-medium">项目知识与能力</h3>
  <p className="text-sm leading-6 text-muted-foreground">在 VS Code 中上传和编辑知识库、Skill 与 MCP 配置。README.md 保存项目说明，docs/ 存放文档，skills/ 存放完整技能目录，mcp.json 配置 MCP 服务。</p>
  {projectId?<><Button type="button" variant="outline" disabled={busy} onClick={()=>void open()}><Code2 size={14}/>{busy?'正在打开…':'打开配置工作区'}</Button><p className="text-xs leading-6 text-muted-foreground">管理员和开发者可共同维护此目录，保存后直接供项目需求环境读取。MCP 配置变更需重启需求环境后加载。</p></>:<p className="text-sm text-muted-foreground">创建项目后，可在“项目知识与能力”中打开配置工作区并上传文件。</p>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </section>;
}
