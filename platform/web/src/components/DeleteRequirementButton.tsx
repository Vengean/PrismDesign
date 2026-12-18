import {toast} from '@/components/ui/toast';
import {useEffect,useRef,useState} from 'react';
import {Trash2} from 'lucide-react';
import {api,type RequirementSummary} from '@/lib/api';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {useDeletionCountdown} from './useDeletionCountdown';

export default function DeleteRequirementButton({projectId,item,disabled,onDeleted,open:controlledOpen,onOpenChange,hideTrigger=false}:{projectId:string;item:RequirementSummary;disabled?:boolean;onDeleted:()=>void;open?:boolean;onOpenChange?:(open:boolean)=>void;hideTrigger?:boolean}){
 const [deleteRemoteBranches,setDeleteRemoteBranches]=useState(false);
 const [internalOpen,setInternalOpen]=useState(false),[busy,setBusy]=useState(false);
 const open=controlledOpen??internalOpen,setOpen=onOpenChange??setInternalOpen;
 const pending=useRef(false),preparing=item.branch_status==='preparing';
 const remaining=useDeletionCountdown(open);
 useEffect(()=>{if(!open)setDeleteRemoteBranches(false);},[open]);
 async function remove(){
  if(pending.current||preparing||remaining>0)return;
  pending.current=true;setBusy(true);
  try{await api.deleteRequirement(projectId,item.id,deleteRemoteBranches);setOpen(false);onDeleted();}
  catch(e){toast.error((e as Error).message);}
  finally{pending.current=false;setBusy(false);}
 }
 return <>{!hideTrigger&&<Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" disabled={disabled||busy} onClick={()=>{setOpen(true);}}><Trash2 size={14}/>删除需求</Button>}
 <Dialog open={open} onOpenChange={value=>{if(!busy)setOpen(value);}}><DialogContent><DialogHeader><DialogTitle>删除需求“{item.title}”</DialogTitle><DialogDescription>将永久删除需求、聊天记录、合入申请及其工作区，未推送的代码和附件也会丢失。默认保留已推送的远端分支；已合入的代码始终保留。请先结束 Agent 任务及 Git 操作，此操作无法撤销。</DialogDescription></DialogHeader>
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={deleteRemoteBranches} disabled={busy} onChange={event=>setDeleteRemoteBranches(event.target.checked)}/><span>同时删除已推送的远端需求分支<span className="mt-1 block text-xs text-muted-foreground">未推送的需求无需清理远端；勾选后也会删除分支上尚未合入的提交引用。</span></span></label>
 {preparing&&<p role="status" className="text-sm text-muted-foreground">需求分支正在准备中，请完成后再删除。</p>}
 <div className="flex justify-end gap-2"><Button variant="ghost" disabled={busy} onClick={()=>setOpen(false)}>取消</Button><Button variant="destructive" disabled={busy||preparing||remaining>0} onClick={()=>{void remove();}}>{busy?'正在删除…':remaining>0?`确认删除需求（${remaining}s）`:'确认删除需求'}</Button></div></DialogContent></Dialog></>;
}
