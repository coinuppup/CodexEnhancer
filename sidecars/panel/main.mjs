import {homedir} from 'node:os';
import {join,delimiter} from 'node:path';
import {Store} from './store.mjs';
import {createServer} from './server.mjs';
import {buildId} from '../../compat/build-id.mjs';
import {startRuntime} from '../../compat/runtime-ui.mjs';
import {localDirectory} from '../../compat/preferences.mjs';
import {watchWindowsHelper} from '../../compat/windows-helper-control.mjs';
const home=process.env.CODEX_HOME||join(homedir(),'.codex');
const store=new Store(home),port=Number(process.env.CE_PORT||18923);
store.build=await buildId();
store.cdpPort=Number(process.env.CE_CDP_PORT||9229);
const server=createServer(store);server.on('error',e=>{console.error(e.message);process.exitCode=1;});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
console.log(`Codex Enhancer: http://127.0.0.1:${port}`);
void store.scan();const timer=setInterval(()=>void store.scan(),2500);
const stop=process.env.CE_NO_CDP==='1'?async()=>{}:await startRuntime(store,{port:store.cdpPort,roots:(process.env.CE_FILE_ROOTS||'').split(delimiter).filter(Boolean),grantDocument:server.grantDocument});
let stopping=false, stopWatching;
async function close(){
  if(stopping)return;
  stopping=true;
  clearInterval(timer);
  try{
    await stop();
  }catch(error){
    console.error(error.message);
  }finally{
    try{await stopWatching?.();}catch(error){console.error(error.message);}
    server.close();
    server.closeAllConnections();
  }
}
process.on('SIGINT',close);
process.on('SIGTERM',close);
if(process.platform==='win32'){
  try{
    stopWatching=await watchWindowsHelper(localDirectory,server.address().port,close);
  }catch(error){
    console.error('Could not register Windows helper shutdown:',error.message);
  }
}
