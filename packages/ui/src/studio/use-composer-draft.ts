import {useCallback,useLayoutEffect,useMemo,useRef,useState,type SetStateAction} from 'react';
import {composerDraftStore,type ComposerDraft} from './composer-draft.js';

export function useComposerDraft(scope?:string){
 const store=useMemo(()=>scope?composerDraftStore(scope):undefined,[scope]);
 const [draft,setDraft]=useState<ComposerDraft>(()=>store?.read()||{text:'',revision:''});
 const current=useRef(draft);
 useLayoutEffect(()=>{
  const restore=()=>{current.current=store?.read()||{text:'',revision:''};setDraft(current.current);};
  restore();return store?.subscribe(restore);
 },[store]);
 const setInput=useCallback((next:SetStateAction<string>)=>{
  const text=typeof next==='function'?next(current.current.text):next;
  current.current=store?.write(text)||{text,revision:crypto.randomUUID()};setDraft(current.current);
 },[store]);
 const capture=()=>current.current;
 const acknowledge=(sent:ComposerDraft)=>{
  if(store)store.acknowledge(sent);
  if(current.current.revision===sent.revision){current.current={text:'',revision:''};setDraft(current.current);}
 };
 return {input:draft.text,setInput,capture,acknowledge};
}
