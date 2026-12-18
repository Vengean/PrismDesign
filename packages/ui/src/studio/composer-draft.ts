export interface ComposerDraft {text:string;revision:string}
export interface DraftStorage {getItem(key:string):string|null;setItem(key:string,value:string):void;removeItem(key:string):void}
const memory=new Map<string,ComposerDraft|undefined>();
const listeners=new Map<string,Set<()=>void>>();
const prefix='prism-composer-draft-v1:';
function browserStorage(){try{return globalThis.localStorage;}catch{return undefined;}}
// Write at each edit, rather than on unmount: Chrome can destroy the panel
// without giving React a cleanup turn. Memory also covers unavailable storage.
export function composerDraftStore(scope:string,storage:DraftStorage|undefined=browserStorage()){
 const key=prefix+scope;
 const notify=()=>listeners.get(key)?.forEach(listener=>listener());
 const read=():ComposerDraft|undefined=>{
  if(memory.has(key))return memory.get(key);
  try{const raw=storage?.getItem(key);if(storage){if(!raw){memory.delete(key);return undefined;}const value=JSON.parse(raw);if(typeof value.text==='string'&&typeof value.revision==='string'){memory.set(key,value);return value;}}}catch{}
  return memory.get(key);
 };
 function write(text:string){
  const draft={text,revision:crypto.randomUUID()};memory.set(key,draft);
  try{if(text)storage?.setItem(key,JSON.stringify(draft));else storage?.removeItem(key);}catch{/* Keep the in-memory draft when browser storage is full or disabled. */}
  notify();return draft;
 }
 function acknowledge(sent:ComposerDraft){
  const latest=read();
  // A send can finish after switching tabs and mounting a new composer. Clear
  // only the exact revision sent, including when later edits use the same text.
  if(latest?.revision!==sent.revision)return false;
  memory.set(key,undefined);try{storage?.removeItem(key);}catch{}notify();return true;
 }
 function subscribe(listener:()=>void){
  const group=listeners.get(key)||new Set<()=>void>();group.add(listener);listeners.set(key,group);
  return()=>{group.delete(listener);if(!group.size)listeners.delete(key);};
 }
 return {read,write,acknowledge,subscribe};
}
export function composerDraftScope(tabId:number,context:{projectId:string;sessionId:string;userId:string}){
 return JSON.stringify(['extension',tabId,context.projectId,context.sessionId,context.userId]);
}
