import {projectFiles} from './project-files.mjs';
import {preferences} from './preferences.mjs';
import {quotaReader} from '../sidecars/panel/account-quota.mjs';
import {readFile,realpath} from 'node:fs/promises';
export const BINDING='__codexEnhancerCallV1';
function composerOrigin(url,fixtureOrigin){
 const page=new URL(url);
 if(page.protocol==='app:')return page.hostname==='-';
 return page.protocol==='http:'&&['127.0.0.1','localhost'].includes(page.hostname)&&page.origin===fixtureOrigin;
}
export function validTarget(target,port,fixtureOrigin=null){
 try{
   const ws=new URL(target.webSocketDebuggerUrl);
   return target.type==='page'&&ws.protocol==='ws:'&&['127.0.0.1','localhost'].includes(ws.hostname)
     &&Number(ws.port)===port&&composerOrigin(target.url,fixtureOrigin);
 }catch{return false;}
}
export class Connection{
 constructor(ws,onEvent){this.ws=ws;this.pending=new Map();this.id=0;ws.addEventListener('message',e=>{let m;try{m=JSON.parse(e.data);}catch{return;}if(m.id){const p=this.pending.get(m.id);if(p){clearTimeout(p.timer);this.pending.delete(m.id);m.error?p.reject(new Error(m.error.message)):p.resolve(m.result);}}else onEvent(m);});ws.addEventListener('close',()=>this.dispose());}
 call(method,params={}){return new Promise((resolve,reject)=>{const id=++this.id;const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error('CDP timeout: '+method));},5000);this.pending.set(id,{resolve,reject,timer});try{this.ws.send(JSON.stringify({id,method,params}));}catch(e){clearTimeout(timer);this.pending.delete(id);reject(e);}});}
 dispose(){for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error('CDP disconnected'));}this.pending.clear();}
}
export async function startRuntime(store,{port=9229,roots=[],grantDocument=null,hostOrigin=null,preferenceFile,files=projectFiles({roots}),loadQuota=quotaReader()}={}){
 const prefs=await preferences(preferenceFile);
 store.language=prefs.values["ce-locale"]||"zh";
 const clients=new Map();let stopped=false,busy=false,lastDiagnostic;
 const css=(await Promise.all(['../assets/agy/cards.css','./inline.css','../sidecars/panel/quota.css'].map(path=>readFile(new URL(path,import.meta.url),'utf8')))).join('\n');
 const app=(await Promise.all(['../assets/agy/quota-forecast.js','../sidecars/panel/quota-view.js','./inline-panel.js'].map(path=>readFile(new URL(path,import.meta.url),'utf8')))).join('\n');
 const composer=await readFile(new URL('./composer.js',import.meta.url),'utf8');
 const injected=await readFile(new URL('./injected.js',import.meta.url),'utf8');
 const stripOptions=await readFile(new URL('./strip-options.js',import.meta.url),'utf8');
 const links=await readFile(new URL('./pdf-links.js',import.meta.url),'utf8');
 const documents=(await Promise.all(['./composer-drag.js','./file-palette.js','./document-bridge.js'].map(path=>readFile(new URL(path,import.meta.url),'utf8')))).join('\n');
 const turns=await readFile(new URL('./turn-cards.js',import.meta.url),'utf8');
 const dashboardFiles=['../assets/agy/usage.js','../sidecars/panel/usage-view.js','../sidecars/panel/cost-view.js','../sidecars/panel/app.js','./dashboard-drawer.js'];
 const dashboardSources=await Promise.all(dashboardFiles.map(file=>readFile(new URL(file,import.meta.url),'utf8')));
 const dashboardCss=(await Promise.all(['styles.css','quota.css'].map(f=>readFile(new URL('../sidecars/panel/'+f,import.meta.url),'utf8')))).join('\n');
 const pageGuard=`window===window.top && (${composerOrigin.toString()})(location.href,${JSON.stringify(hostOrigin)})`;
 const makeSource=()=>`(()=>{if(!(${pageGuard}))return;
 const boot=async()=>{globalThis.__ceCleanup?.();const saved=await new Promise(resolve=>{
  const previous=globalThis.__ceResolve,key='boot-'+crypto.getRandomValues(new Uint32Array(2)).join('-');
  const defaults=${JSON.stringify(prefs.values)};
  const finish=value=>{clearTimeout(timer);if(globalThis.__ceResolve===receive)globalThis.__ceResolve=previous;resolve(value||defaults);};
  const receive=(id,data,error)=>id===key?finish(data):previous?.(id,data,error);
  const timer=setTimeout(()=>finish(defaults),2500);
  globalThis.__ceResolve=receive;
  try{globalThis.__codexEnhancerCallV1(JSON.stringify({id:key,method:'preferences'}));}catch{finish(defaults);}});const localStorage={getItem:key=>saved[key]??null,setItem:(key,value)=>{saved[key]=String(value);void globalThis.__ceTransport.call('preference',{key,value:String(value)}).catch(error=>console.warn(error.message));}}; globalThis.__ceSyncLanguage=value=>{if(saved['ce-locale']===value)return;saved['ce-locale']=value;window.dispatchEvent(new CustomEvent('ce-language',{detail:value}));};globalThis.__ceAssets=${JSON.stringify({css,dashboardCss})};\n${app}\n${stripOptions}\n${composer}\n${injected}\n${links}\n${dashboardSources.join("\n")}\n${documents}\n${turns}\n
 globalThis.__ceReconcile();
 };
 const start=()=>globalThis.__ceBoot??=boot().finally(()=>{delete globalThis.__ceBoot;});
 return document.readyState==='loading'
   ?new Promise((resolve,reject)=>document.addEventListener('DOMContentLoaded',()=>start().then(resolve,reject),{once:true}))
   :start();
 })();`;
 async function connect(t){
  const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ws.close();reject(new Error('Connect timeout'));},4000);ws.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});ws.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('WebSocket failed'));},{once:true});});
  if(stopped){ws.close();throw new Error('Runtime stopping');}
  const granted=new Set();let c; c=new Connection(ws,async e=>{if(e.method!=='Runtime.bindingCalled'||e.params.name!==BINDING)return;let q;try{const trusted=await c.call('Runtime.evaluate',{expression:pageGuard,returnByValue:true,contextId:e.params.executionContextId});if(!trusted.result?.value)return;q=JSON.parse(e.params.payload);if(typeof q.id!=='string'||q.id.length>100)return;let data;
    if(q.method==='preference'){await prefs.set(q.args?.key,q.args?.value);
      if(q.args.key==='ce-locale'&&['en','zh','tw'].includes(q.args.value)){
        store.language=q.args.value;
        for(const peer of clients.values())if(peer.c!==c)void peer.c.call('Runtime.evaluate',{expression:'globalThis.__ceSyncLanguage?.('+JSON.stringify(store.language)+')'}).catch(()=>{});
      }
      data=true;}
    else if(q.method==='preferences')data=prefs.values;
    else if(q.method==='ping')data=true;
    else if(q.method==='fileProjects')data=await files.projects(q.args?.thread?store.detail(q.args.thread)?.cwd:null,q.args?.workspace);
    else if(q.method==='projectFolder')data=await files.list(q.args);
    else if(q.method==='chooseProjectFolder')data=await files.choose();
    else if(q.method==='parentProjectFolder')data=files.parent(q.args);
    else if(q.method==='removeProjectFolder'){await files.remove(q.args?.root);data=true;}
    else if(q.method==='restoreProjectFolders'){await files.restore();data=true;}
    else if(q.method==='openLinkedPdf'){
      const path=q.args?.path;
      if(typeof path!=='string'||!path.toLowerCase().endsWith('.pdf')||!grantDocument)throw new Error('Not a PDF');
      const resolved=await realpath(path);
      if(!resolved.toLowerCase().endsWith('.pdf'))throw new Error('Not a PDF');
      data=await grantDocument(resolved,roots,granted);
    }
    else if(q.method==='snapshot')data=store.snapshot(q.args?.session);
    else if(q.method==='session')data=store.detail(q.args?.id);
    else if(q.method==='filePaths'){
      const count=q.args?.count;if(!Number.isInteger(count)||count<1||count>100)throw new Error('Invalid file count');data=[];
      for(let index=0;index<count;index++){
        const object=await c.call('Runtime.evaluate',{expression:`globalThis.__ceDroppedFiles?.[${index}]`,contextId:e.params.executionContextId});
        if(!object.result?.objectId)throw new Error('File object unavailable');
        try{const file=await c.call('DOM.getFileInfo',{objectId:object.result.objectId});if(!file.path)throw new Error('Native file path unavailable');const path=await realpath(file.path);granted.add(path);data.push(path);}finally{await c.call('Runtime.releaseObject',{objectId:object.result.objectId}).catch(()=>{});}
      }
    }
    else if(q.method==='openDocument'){if(!grantDocument)throw new Error('Document reader unavailable');data=await grantDocument(q.args?.path,roots,granted);}
    else if(q.method==='quota')data=await loadQuota({force:q.args?.force===true});
    else throw new Error('Unknown method');
    await c.call('Runtime.evaluate',{expression:`globalThis.__ceResolve?.(${JSON.stringify(q.id)},${JSON.stringify(data??null)},null)`,contextId:e.params.executionContextId});
   }catch(error){if(q?.id)await c.call('Runtime.evaluate',{expression:`globalThis.__ceResolve?.(${JSON.stringify(q.id)},null,${JSON.stringify(error.message)})`,contextId:e.params.executionContextId}).catch(()=>{});}});
  const client={c,ws};
  clients.set(t.id,client);
  ws.addEventListener('close',()=>{if(clients.get(t.id)===client)clients.delete(t.id);});
  try{const source=makeSource();await c.call('Runtime.enable');await c.call('Page.enable');await c.call('Runtime.addBinding',{name:BINDING});const registration=await c.call('Page.addScriptToEvaluateOnNewDocument',{source});client.registration=registration.identifier;const result=await c.call('Runtime.evaluate',{expression:source,awaitPromise:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);}catch(e){await disconnect(t.id,client);throw e;}
 }
 async function disconnect(id,client){
  if(clients.get(id)===client)clients.delete(id);
  const {c,ws,registration}=client;
  if(registration)await c.call('Page.removeScriptToEvaluateOnNewDocument',{identifier:registration}).catch(()=>{});
  await c.call('Runtime.removeBinding',{name:BINDING}).catch(()=>{});
  ws.close();c.dispose();
 }
 async function rendererState(client){
  const expression=`(async()=>await globalThis.__ceTransport?.call('ping',{},1500)
    ?globalThis.__ceMountState?.():null)()`;
  const response=await client.c.call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
  const state=response.result?.value;
  if(!Number.isInteger(state?.visible)||!Number.isInteger(state?.mounted))throw new Error('Renderer bridge did not acknowledge initialization');
  return state;
 }
 async function check(target){
  const client=clients.get(target.id);
  if(client){
   try{return await rendererState(client);}
   catch{await disconnect(target.id,client);}
  }
  if(stopped)return null;
  await connect(target);
  return rendererState(clients.get(target.id));
 }
 function report(status,detail){
   store.cdpStatus=status;
   const diagnostic=detail||status;
   if(diagnostic!==lastDiagnostic){
     lastDiagnostic=diagnostic;
     console.log('[CDP] '+diagnostic);
   }
 }
 async function tick(){
  if(stopped||busy)return;
  busy=true;
  try{
   const response=await fetch(`http://127.0.0.1:${port}/json/list`,{signal:AbortSignal.timeout(3000)});
   if(!response.ok)throw new Error('Debug target list returned '+response.status);
   const targets=(await response.json()).filter(t=>validTarget(t,port,hostOrigin));
   const results=await Promise.allSettled(targets.map(check));
   const states=results.flatMap(result=>result.status==='fulfilled'&&result.value?[result.value]:[]);
   const visible=states.reduce((count,state)=>count+state.visible,0);
   const mounted=states.reduce((count,state)=>count+state.mounted,0);
   store.mountStatus={targets:targets.length,ready:states.length,visible,mounted};
   const failure=results.find(result=>result.status==='rejected');
   const status=states.length?'connected':targets.length?'offline: bridge unavailable':'no eligible page';
   report(status,`${status}; pages ${states.length}/${targets.length}; composers ${mounted}/${visible}`+
     (failure?' · '+String(failure.reason?.message||failure.reason).split('\n')[0]:''));
  }catch(e){
   store.mountStatus=null;
   report('offline: debug endpoint unavailable','Debug endpoint unavailable: '+(e.cause?.code||e.message));
  }finally{busy=false;}
 }
 await tick();const timer=setInterval(tick,3000);
 return async()=>{
  stopped=true;clearInterval(timer);
  await Promise.all([...clients].map(async([id,client])=>{
   await client.c.call('Runtime.evaluate',{expression:'globalThis.__ceCleanup?.()'}).catch(()=>{});
   await disconnect(id,client);
  }));
 };
}
