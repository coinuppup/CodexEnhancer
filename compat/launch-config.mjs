import manifest from '../package.json' with {type:'json'};
import {spawn, execFileSync} from 'node:child_process';
import {mkdir, open} from 'node:fs/promises';
import net from 'node:net';
import {localDirectory} from './preferences.mjs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildId} from './build-id.mjs';
import {retireOldHelper} from './sidecar-upgrade.mjs';
import {requestWindowsHelperStop} from './windows-helper-control.mjs';
import {validTarget} from './runtime-ui.mjs';
import {closeWindowsDesktop, windowsDesktop} from './windows.mjs';
const bundleId='com.openai.codex';
const LOOPBACK_NO_PROXY=['127.0.0.1','localhost','::1'];
const CA_BUNDLE_VARS=['SSL_CERT_FILE','NODE_EXTRA_CA_CERTS','CURL_CA_BUNDLE','REQUESTS_CA_BUNDLE','GRPC_DEFAULT_SSL_ROOTS_FILE_PATH','PIP_CERT','AWS_CA_BUNDLE','GIT_SSL_CAINFO','npm_config_cafile'];
const PROXY_VARS=['HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy'];
const FALLBACK_PROXY_CANDIDATES=['http://127.0.0.1:15236','http://127.0.0.1:7897'];
export function mergeNoProxy(existing=''){
  const entries=[], seen=new Set();
  for(const raw of String(existing||'').split(',').concat(LOOPBACK_NO_PROXY)){
    const token=raw.trim();
    if(token&&!seen.has(token)){seen.add(token);entries.push(token);}
  }
  return entries.join(',');
}
export function sanitizeLauncherEnv(sourceEnv=process.env){
  const env={...sourceEnv};
  const hasTransientSandbox=Boolean(env.ANTIGRAVITY_CONVERSATION_ID||env.ANTIGRAVITY_SOURCE_METADATA)||CA_BUNDLE_VARS.some(k=>/proxy_cert_\d+\.pem$/.test(env[k]||''));
  for(const k of Object.keys(env)){
    if(k.startsWith('ANTIGRAVITY_'))delete env[k];
  }
  for(const k of CA_BUNDLE_VARS){
    if(/proxy_cert_\d+\.pem$/.test(env[k]||''))delete env[k];
  }
  if(hasTransientSandbox){
    for(const k of PROXY_VARS)delete env[k];
  }
  return env;
}
export function hasMacSystemProxy(scutilOutput=''){
  let depth=0;
  for(const line of String(scutilOutput).split(/\r?\n/)){
    if(depth===1&&/^\s*(HTTPEnable|HTTPSEnable|SOCKSEnable|ProxyAutoConfigEnable|ProxyAutoDiscoveryEnable)\s*:\s*1\s*$/.test(line))return true;
    for(const ch of line){if(ch==='{')depth++;else if(ch==='}')depth--;}
  }
  return false;
}
export function hasMacTunInterface(ifconfigOutput=''){
  return /^\s*inet\s+198\.18\./m.test(String(ifconfigOutput));
}
function probeHttpConnect(proxyUrl,targetHost='chatgpt.com',timeoutMs=1500){
  const {hostname,port}=new URL(proxyUrl);
  return new Promise(resolve=>{
    const socket=net.createConnection({host:hostname,port:Number(port)});
    let settled=false, buf='';
    const done=ok=>{if(!settled){settled=true;socket.destroy();resolve(ok);}};
    socket.setTimeout(timeoutMs,()=>done(false));
    socket.on('error',()=>done(false));
    socket.on('connect',()=>{
      socket.write(`CONNECT ${targetHost}:443 HTTP/1.1\r\nHost: ${targetHost}:443\r\n\r\n`);
    });
    socket.on('data',chunk=>{
      buf+=chunk.toString('latin1');
      if(buf.includes('\n'))done(/^HTTP\/1\.[01]\s+200(?:\s|$)/i.test(buf));
    });
  });
}
export async function resolveProxyEnv(cleanEnv,{platform=process.platform,scutilRead,ifconfigRead,probe=probeHttpConnect}={}){
  const noProxy=mergeNoProxy(cleanEnv.NO_PROXY||cleanEnv.no_proxy);
  const env={NO_PROXY:noProxy,no_proxy:noProxy};
  const hasExplicitProxy=Boolean(cleanEnv.HTTPS_PROXY||cleanEnv.https_proxy||cleanEnv.HTTP_PROXY||cleanEnv.http_proxy||cleanEnv.ALL_PROXY||cleanEnv.all_proxy);
  if(platform!=='darwin'||hasExplicitProxy)return env;
  try{
    const scutilOut=scutilRead?scutilRead():execFileSync('/usr/sbin/scutil',['--proxy'],{encoding:'utf8',timeout:3000});
    if(hasMacSystemProxy(scutilOut))return env;
    const ifconfigOut=ifconfigRead?ifconfigRead():execFileSync('/sbin/ifconfig',{encoding:'utf8',timeout:3000});
    if(hasMacTunInterface(ifconfigOut))return env;
  }catch{}
  for(const candidate of FALLBACK_PROXY_CANDIDATES){
    if(await probe(candidate)){
      for(const k of PROXY_VARS)env[k]=candidate;
      return env;
    }
  }
  return env;
}
export function chromiumProxyArgs(cleanEnv={},proxyEnv={}){
  const effective={...cleanEnv,...proxyEnv};
  const rawProxy=effective.HTTPS_PROXY||effective.https_proxy||effective.HTTP_PROXY||effective.http_proxy||effective.ALL_PROXY||effective.all_proxy;
  if(!rawProxy)return [];
  const proxyServer=String(rawProxy).trim().replace(/^socks5h:\/\//i,'socks5://');
  const bypassTokens=[];
  for(const token of [...mergeNoProxy(effective.NO_PROXY||effective.no_proxy).split(','),'<-loopback>']){
    const clean=token.trim();
    if(clean&&!bypassTokens.includes(clean))bypassTokens.push(clean);
  }
  return [`--proxy-server=${proxyServer}`,`--proxy-bypass-list=${bypassTokens.join(';')}`];
}
function macClientRunning(){
  return execFileSync('/usr/bin/osascript',['-e',`application id "${bundleId}" is running`],{encoding:'utf8'}).trim()==='true';
}
export async function health(port=18923) {
  try {const response=await fetch(`http://127.0.0.1:${port}/api/health`,{signal:AbortSignal.timeout(1000)});return await response.json();} catch {return null;}
}
async function desktopTargets(port){
  try{
    const response=await fetch(`http://127.0.0.1:${port}/json/list`,{signal:AbortSignal.timeout(1000)});
    if(!response.ok)return null;
    const targets=await response.json();
    return Array.isArray(targets)?targets.filter(target=>validTarget(target,port)):null;
  }catch{return null;}
}
export function mountStage(targets,helper){
  if(targets===null)return 'endpoint';
  if(!targets.length)return 'page';
  if(helper?.cdp!=='connected'||!helper.mount?.ready)return 'bridge';
  const {visible,mounted}=helper.mount;
  if(!visible)return 'waiting';
  return mounted===visible?'mounted':'composer';
}
export async function launch() {
  const port=Number(process.env.CE_PORT||18923), cdpPort=Number(process.env.CE_CDP_PORT||9229);
  const build=await buildId();
  const matches=helper=>helper?.service==='codex-enhancer'&&helper.release===manifest.version&&helper.build===build&&helper.cdpPort===cdpPort;
  let state=await health(port);
  if(state && state.service!=='codex-enhancer')throw new Error(`Port ${port} is occupied by a different service`);
  const entry=fileURLToPath(new URL('../sidecars/panel/main.mjs',import.meta.url));
  const restartOptions = process.platform==='win32' && !process.argv.includes('--force-restart')
    ? {restart:true, requestStop:pid=>requestWindowsHelperStop(localDirectory,port,pid)}
    : undefined;
  state=await retireOldHelper(state,manifest.version,entry,()=>health(port),build,cdpPort,restartOptions);
  if(state&&!matches(state))throw Error('辅助服务端口已被其他进程占用。');
  const cleanEnv=sanitizeLauncherEnv(process.env);
  const noProxy=mergeNoProxy([cleanEnv.NO_PROXY,cleanEnv.no_proxy].filter(Boolean).join(','));
  cleanEnv.NO_PROXY=cleanEnv.no_proxy=noProxy;
  if(!state) {
    const dir=join(localDirectory,'logs');await mkdir(dir,{recursive:true});
    const log=await open(join(dir,'sidecar.log'),'a',0o600);
    const child=spawn(process.execPath,['--max-old-space-size=256',entry],{detached:true,stdio:['ignore',log.fd,log.fd],env:cleanEnv});
    child.on('error',error=>console.error(error.message));child.unref();await log.close();
    for(let attempt=0;attempt<30;attempt++) {await new Promise(r=>setTimeout(r,200));state=await health(port);if(matches(state))break;}
    if(!matches(state))throw new Error(`辅助服务未就绪，请查看 ${dir}/sidecar.log`);
  }
  if(process.platform==='darwin'&&process.argv.includes('--interactive')){
    const debugging=(await desktopTargets(cdpPort))!==null;
    let running=macClientRunning();
    if(running&&!debugging){
      const result=execFileSync('/usr/bin/osascript',['-e','button returned of (display dialog "ChatGPT 当前没有开启调试连接，聊天输入框的指标尚未挂载。\\n\\n可正常退出后重新连接；请先结束正在运行的任务。确认后将正常退出并重新打开 App。" buttons {"取消", "退出并重新连接"} default button "取消" with title "CodexEnhancer")'],{encoding:'utf8'}).trim();
      if(result==='取消')return;
      execFileSync('/usr/bin/osascript',['-e','tell application id "com.openai.codex" to quit']);
      for(let attempt=0;attempt<100&&macClientRunning();attempt++)await new Promise(r=>setTimeout(r,200));
      running=macClientRunning();
      if(running){throw new Error('ChatGPT has not exited. Close it normally and reopen the Debug launcher.');}
    }
  }
  const proxyEnv=await resolveProxyEnv(cleanEnv);
  const envArgs=Object.entries(proxyEnv).flatMap(([k,v])=>['--env',`${k}=${v}`]);
  const args=['--remote-debugging-address=127.0.0.1',`--remote-debugging-port=${cdpPort}`,`--remote-allow-origins=http://127.0.0.1:${cdpPort}`,...chromiumProxyArgs(cleanEnv,proxyEnv)];
  if(process.platform==='darwin')execFileSync('/usr/bin/open',['-b',bundleId,...envArgs,'--args',...args],{env:cleanEnv});
  if(process.platform==='win32'){
    const executable = await windowsDesktop();
    if (process.argv.includes('--interactive') && (await desktopTargets(cdpPort))===null) {
      await closeWindowsDesktop(executable, { force: process.argv.includes('--force-restart') });
    }
    const child=spawn(executable,args,{detached:true,stdio:'ignore',windowsHide:false,env:{...cleanEnv,...proxyEnv}});
    await new Promise((ok,no)=>{child.once('spawn',ok);child.once('error',no);});child.unref();
  }
  let stage='endpoint';
  const deadline=Date.now()+(process.platform==='win32'?60000:30000);
  let waitingSince=0;
  while(Date.now()<deadline){
    const targets=await desktopTargets(cdpPort),helper=await health(port);
    stage=mountStage(targets,matches(helper)?helper:null);
    if(stage==='mounted'){
      console.log(`Codex 增强已挂载（${helper.mount.mounted} 个输入框）。`);return;
    }
    if(stage==='waiting'){
      waitingSince ||= Date.now();
      if(Date.now()-waitingSince>=2500){console.log('Codex 增强已连接，等待打开对话。');return;}
    }else waitingSince=0;
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  const failure={
    endpoint:'客户端调试端口未开启。请正常退出 Codex，再通过增强启动器打开。',
    page:'调试端口已开启，尚未检测到可挂载的 Codex 页面。',
    bridge:'已发现 Codex 页面，增强桥接未完成初始化。',
    composer:'增强桥接已连接，部分对话输入框的控件未挂载。',
    waiting:'增强桥接已连接，等待打开对话。'
  }[stage];
  console.error(failure+' 查看 .local/logs/sidecar.log。');
  if(process.platform==='darwin'&&process.argv.includes('--interactive')){
    execFileSync('/usr/bin/osascript',['-e','display alert "CodexEnhancer" message '+JSON.stringify(failure)]);
  }
  process.exitCode=stage==='waiting'?0:1;
}
if(process.argv[1]===fileURLToPath(import.meta.url))launch().catch(error=>{console.error(error.message);process.exitCode=error.code==='CE_DESKTOP_STILL_RUNNING'?2:1;});
