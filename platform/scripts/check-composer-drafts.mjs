import assert from 'node:assert/strict';
import http from 'node:http';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const {chromium}=createRequire(new URL('../../packages/agent/package.json',import.meta.url))('playwright');
const {WebSocketServer}=createRequire(new URL('../package.json',import.meta.url))('ws');
let failSend=false;
const context=session=>({protocol:1,projectId:'draft-project',requirementId:session,sessionId:session,projectName:'Draft project',title:session,userId:'owner',role:'editor'});
const snapshot=session=>({session_id:session,restricted:false,messages:[],current_messages:[],active_run:null,runs:[],events:[],participants:[],next_message_cursor:0,next_event_cursor:0});
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://fixture'),session=new URL(req.headers.referer||'http://fixture/one').pathname.includes('two')?'two':'one';
 if(url.pathname.endsWith('/context')){res.setHeader('content-type','application/json');res.end(JSON.stringify(context(session)));}
 else if(url.pathname.endsWith('/conversation')){res.setHeader('content-type','application/json');res.end(JSON.stringify(snapshot(url.searchParams.get('sessionId')||session)));}
 else if(url.pathname.endsWith('/messages')){req.resume();res.setHeader('content-type','application/json');res.statusCode=failSend?409:202;res.end(JSON.stringify(failSend?{error:'Fixture send failure'}:{id:'accepted',messageId:'accepted'}));}
 else{res.setHeader('content-type','text/html');res.end('<!doctype html><meta name="prism-platform" content="1"><h1>Draft preview</h1>');}
});
const wss=new WebSocketServer({server});wss.on('connection',(ws,req)=>ws.send(JSON.stringify({type:'snapshot',value:snapshot(new URL(req.url,'http://fixture').searchParams.get('sessionId')||'one')})));
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;
let browser;
async function until(read,expected){const deadline=Date.now()+10000;while(await read()!==expected){assert.ok(Date.now()<deadline,'condition timed out');await new Promise(resolve=>setTimeout(resolve,25));}}
try{
 const dist=fileURLToPath(new URL('../../packages/chrome-ext/dist/',import.meta.url));
 browser=await chromium.launchPersistentContext('',{headless:true,channel:'chromium',args:[`--disable-extensions-except=${dist}`,`--load-extension=${dist}`],viewport:{width:500,height:900}});
 const worker=browser.serviceWorkers()[0]||await browser.waitForEvent('serviceworker'),extensionId=new URL(worker.url()).host;
 const one=await browser.newPage();await one.goto(base+'/one');const two=await browser.newPage();await two.goto(base+'/two');
 const ids=await worker.evaluate(async base=>Object.fromEntries((await chrome.tabs.query({})).filter(t=>t.url?.startsWith(base)).map(t=>[new URL(t.url).pathname.slice(1),t.id])),base);
 const panel=await browser.newPage(),errors=[];panel.on('pageerror',e=>errors.push(e.message));
 await panel.addInitScript(tabId=>{
  let target=tabId;globalThis.__setDraftTarget=id=>{target=id;};
  const query=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async options=>options.active?(await query({})).filter(t=>t.id===target):query(options);
  const send=chrome.runtime.sendMessage.bind(chrome.runtime);chrome.runtime.sendMessage=(message,...args)=>message.type==='PRISM_BROWSER_PREPARE'?Promise.resolve({success:true,bindingId:'fixture'}):send(message,...args);
 },ids.one);
 await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);await panel.getByRole('button',{name:'发送',exact:true}).waitFor();
 const input=panel.locator('textarea');await input.fill('页签一的草稿\n第二行');
 async function activate(id){await panel.evaluate(id=>globalThis.__setDraftTarget(id),id);await worker.evaluate(id=>chrome.tabs.update(id,{active:true}),id);}
 await activate(ids.two);await until(()=>panel.locator('body').innerText().then(t=>t.includes('two')),true);await until(()=>input.inputValue(),'');await input.fill('页签二的草稿');
 await activate(ids.one);await until(()=>input.inputValue(),'页签一的草稿\n第二行');
 await panel.reload();await until(()=>input.inputValue(),'页签一的草稿\n第二行');
 failSend=true;await panel.getByRole('button',{name:'发送',exact:true}).click();await panel.getByText(/Fixture send failure/).waitFor();assert.equal(await input.inputValue(),'页签一的草稿\n第二行');
 failSend=false;await panel.getByRole('button',{name:'发送',exact:true}).click();await until(()=>input.inputValue(),'');await panel.reload();await until(()=>input.count(),1);assert.equal(await input.inputValue(),'');
 await activate(ids.two);await until(()=>input.inputValue(),'页签二的草稿');assert.deepEqual(errors,[]);
 console.log('PASS: real Chrome tab switching restores isolated drafts; panel reload restores text; failed sends retain it; accepted sends clear only their own draft.');
}finally{await browser?.close();for(const ws of wss.clients)ws.terminate();await new Promise(resolve=>wss.close(resolve));server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
