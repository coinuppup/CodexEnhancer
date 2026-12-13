import {execFile} from 'node:child_process';
import {basename,win32} from 'node:path';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';

const run=promisify(execFile);

// Accept only the Node command used by our launcher, with this installation's entry point.
export function matchesHelper(command,entry,windows=false){
  const split=String(command).trim().split(' --max-old-space-size=256 ');
  if(split.length!==2)return false;
  const [exe,script]=split.map(arg=>arg.replace(/^"(.*)"$/,'$1'));
  if(windows)return win32.basename(exe).toLowerCase()==='node.exe'&&script.toLowerCase()===entry.toLowerCase();
  return basename(exe)==='node'&&script===entry;
}

async function ownsHelper(pid,entry){
  if(!Number.isSafeInteger(pid)||pid<=1||pid===process.pid)return false;
  try{
    if(process.platform==='win32'){
      const query=`[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); (Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`;
      const {stdout}=await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',query],{windowsHide:true,timeout:6000});
      return matchesHelper(stdout,entry,true);
    }
    const {stdout}=await run('/bin/ps',['-ww','-p',String(pid),'-o','uid=','-o','command='],{timeout:3000});
    const match=stdout.trim().match(/^(\d+)\s+(.+)$/);
    return !!match&&Number(match[1])===process.getuid()&&matchesHelper(match[2],entry);
  }catch{return false;}
}

export async function retireOldHelper(state,release,entry,probe,build,cdpPort,{restart=false,requestStop}={}) {
  const current=value=>value.release===release&&(!build||value.build===build&&value.cdpPort===cdpPort);
  if(!state||(!restart&&current(state)))return state;
  const pid=state.pid;
  const sameHelper=latest=>latest?.service==='codex-enhancer'&&latest.pid===pid&&(restart||!current(latest));
  const latest=await probe();
  if(!sameHelper(latest))return latest;
  if(!await requestStop?.(pid)){
    const owned=await ownsHelper(pid,entry);
    const verified=await probe();
    if(!sameHelper(verified))return verified;
    if(!owned)throw Error('无法确认旧增强服务来自当前目录。请关闭该服务后再次启动。');
    try{process.kill(pid,'SIGTERM');}catch(error){if(error.code!=='ESRCH')throw error;}
  }
  for(let attempt=0;attempt<100;attempt++){
    await delay(100);const next=await probe();if(!next||next.pid!==pid)return next;
  }
  throw Error('旧增强服务仍在退出，请稍后再次启动。');
}
