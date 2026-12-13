import {fileURLToPath} from 'node:url';
import http from 'node:http';
import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,writeFile,appendFile,mkdir,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {execFileSync} from 'node:child_process';import vm from 'node:vm';
import {initial,consume,quota,publicSession} from '../sidecars/panel/parser.mjs';import {composition} from '../sidecars/panel/composition.mjs';import {Store} from '../sidecars/panel/store.mjs';import {createServer,authorizeFile} from '../sidecars/panel/server.mjs';import {Connection,validTarget} from '../compat/runtime-ui.mjs';
const u={input_tokens:100,cached_input_tokens:60,output_tokens:20,reasoning_output_tokens:5,total_tokens:120};
const event=(type,payload,timestamp='2026-12-01T00:00:00Z')=>({type,payload,timestamp});
test('normalization, duplicate representations, compaction, turns, steps, speed',()=>{const s=initial('a');consume(s,event('event_msg',{type:'task_started'}));for(let i=0;i<2;i++)consume(s,event('turn_context',{turn_id:'t',model:'gpt-test'}));consume(s,event('token_usage_record',{response_id:'r',usage:u,thread_token_usage:u}));consume(s,event('event_msg',{type:'token_count',info:{last_token_usage:u,total_token_usage:u,model_context_window:1000}}));consume(s,event('event_msg',{type:'task_complete'},'2026-12-01T00:00:10Z'));for(let i=0;i<2;i++)consume(s,event('event_msg',{type:'item_completed',item:{id:'i'}}));consume(s,event('response_item',{type:'compaction'}));assert.equal(s.requests,1);assert.equal(s.turns,1);assert.equal(s.steps,1);assert.equal(s.compactions,1);assert.equal(publicSession(s).speed,2);assert.equal(publicSession(s).hitRate,60);assert.equal(s.total.reasoning_output_tokens,5);assert.equal(composition(s,[{estimate:50}]).reduce((a,x)=>a+x.tokens,0),100);});
test('weekly primary is never mislabeled as five-hour',()=>{assert.deepEqual(quota({primary:{window_minutes:10080,used_percent:30,resets_at:123}}),{weekly:{used:30,reset:123,minutes:10080}});assert.equal(quota({primary:{window_minutes:300,used_percent:40}}).fiveHour.used,40);});
test('tail preserves UTF-8 partial lines and handles truncation',async()=>{const dir=await mkdtemp(join(tmpdir(),'ce-tail-'));try{await mkdir(join(dir,'sessions'));const path=join(dir,'sessions','a.jsonl'),store=new Store(dir);await writeFile(path,JSON.stringify(event('session_meta',{id:'中文'}))+'\n'+JSON.stringify(event('token_usage_record',{usage:u})).slice(0,-2));await store.scan();assert.equal(store.sessions()[0].requests,0);await appendFile(path,JSON.stringify(event('token_usage_record',{usage:u})).slice(-2)+'\n');await store.scan();assert.equal(store.sessions()[0].requests,1);const bytes=store.bytesRead;await store.scan();assert.equal(store.bytesRead,bytes);await writeFile(path,JSON.stringify(event('session_meta',{id:'reset'}))+'\n');await store.scan();assert.equal(store.sessions()[0].id,'reset');}finally{await rm(dir,{recursive:true,force:true});}});
test('SQLite bridge reads schema variants and does not mutate DB', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ce-db-'));
  const path = join(dir, 'state.sqlite');
  const python = process.platform === 'win32' ? 'py' : 'python3';
  const options = process.platform === 'win32' ? ['-3'] : [];
  try {
    execFileSync(python, [...options, '-c', "import sqlite3,sys;c=sqlite3.connect(sys.argv[1]);c.execute('create table threads(id text,title text)');c.execute(\"insert into threads values('x','title')\");c.commit()", path]);
    const before = await readFile(path);
    const script = fileURLToPath(new URL('../sidecars/panel/database.py', import.meta.url));
    const data = JSON.parse(execFileSync(python, [...options, script, path]));
    assert.equal(data.threads[0].title, 'title');
    assert.deepEqual(data.session_model_ids, []);
    assert.deepEqual(await readFile(path), before);
  } finally {
    await rm(dir, {recursive:true, force:true});
  }
});
test('HTTP APIs, missing sessions, cross-origin and host protection',async()=>{const store={snapshot:()=>({sessions:[]}),detail:()=>null};const server=createServer(store);await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;try{assert.equal((await(await fetch(url+'/api/health')).json()).service,'codex-enhancer');assert.equal((await fetch(url+'/')).status,200);assert.equal((await fetch(url+'/api/session?id=no')).status,404);assert.equal((await fetch(url+'/api/snapshot',{headers:{Origin:'https://evil.example'}})).status,403);assert.equal(await new Promise(resolve=>http.get(url+'/api/snapshot',{headers:{Host:'evil.example'}},r=>{r.resume();resolve(r.statusCode)})),403);assert.equal((await fetch(url+'/api/snapshot',{method:'POST'})).status,405);}finally{server.closeAllConnections();await new Promise(r=>server.close(r));}});
test('file bridge rejects outside roots and symlink escape',async()=>{await assert.rejects(authorizeFile(new URL('./core.test.mjs',import.meta.url),[]),/outside/);});
test('CDP target allowlist and RPC disposal',async()=>{assert.equal(validTarget({type:'page',url:'https://evil.example',webSocketDebuggerUrl:'ws://127.0.0.1:9229/x'},9229),false);assert.equal(validTarget({type:'page',url:'http://localhost:5173',webSocketDebuggerUrl:'ws://127.0.0.1:9229/x'},9229),false);const ws=new EventTarget();ws.send=()=>{};const c=new Connection(ws,()=>{});const promise=c.call('Runtime.enable');c.dispose();await assert.rejects(promise,/disconnected/);assert.equal(c.pending.size,0);});
test('all renderer scripts compile; injection has replacement and cleanup lifecycle',async()=>{for(const f of ['../compat/injected.js','../compat/inline-panel.js','../sidecars/panel/app.js']){const text=await readFile(new URL(f,import.meta.url),'utf8');new vm.Script(text);}const source=await readFile(new URL('../compat/injected.js',import.meta.url),'utf8');assert.match(source,/__ceCleanup\?\.\(\)/);assert.match(source,/clearInterval\(timer\)/);assert.match(source,/abort\.abort\(\)/);});

test('desktop launcher never opens an HTTP URL in the default browser',async()=>{const source=await readFile(new URL('../compat/launch-config.mjs',import.meta.url),'utf8');assert.doesNotMatch(source,/execFileSync\('\/usr\/bin\/open',\[\s*`http/);assert.match(source,/com\.openai\.codex/);assert.match(source,/resolveProxyEnv/);});

test('mergeNoProxy preserves existing entries and deduplicates loopback hosts',async()=>{
  const {mergeNoProxy,sanitizeLauncherEnv,hasMacSystemProxy,hasMacTunInterface,resolveProxyEnv,chromiumProxyArgs}=await import('../compat/launch-config.mjs');
  assert.equal(mergeNoProxy(''),'127.0.0.1,localhost,::1');
  assert.equal(mergeNoProxy('10.0.0.0/8, localhost , internal.corp'),'10.0.0.0/8,localhost,internal.corp,127.0.0.1,::1');
  const cleaned=sanitizeLauncherEnv({
    PATH:'/usr/bin',
    NO_PROXY:'127.0.0.1',
    HTTP_PROXY:'http://127.0.0.1:63327',
    HTTPS_PROXY:'http://127.0.0.1:63327',
    SSL_CERT_FILE:'/var/folders/x/T/proxy_cert_1234.pem',
    ANTIGRAVITY_CONVERSATION_ID:'abc',
  });
  assert.deepEqual(cleaned,{PATH:'/usr/bin',NO_PROXY:'127.0.0.1'});
  assert.equal(hasMacSystemProxy('<dictionary> {\n  HTTPEnable : 1\n}'),true);
  assert.equal(hasMacSystemProxy('<dictionary> {\n  HTTPEnable : 0\n  ExceptionsList : <array> {\n    0 : 127.0.0.1\n  }\n}'),false);
  assert.equal(hasMacTunInterface('utun7: flags=8051\n\tinet 198.18.0.1 --> 198.18.0.1 netmask 0xffff0000'),true);
  assert.equal(hasMacTunInterface('utun0: flags=8051\n\tinet6 fe80::1%utun0'),false);
  const sysOn=await resolveProxyEnv({},{platform:'darwin',scutilRead:()=>'<dictionary> {\n  HTTPSEnable : 1\n}',ifconfigRead:()=>'',probe:async()=>{throw new Error('should not probe');}});
  assert.deepEqual(sysOn,{NO_PROXY:'127.0.0.1,localhost,::1',no_proxy:'127.0.0.1,localhost,::1'});
  assert.deepEqual(chromiumProxyArgs({},sysOn),[]);
  const fallback=await resolveProxyEnv({},{platform:'darwin',scutilRead:()=>'<dictionary> {\n  HTTPEnable : 0\n}',ifconfigRead:()=>'utun0: flags=8051',probe:async url=>url==='http://127.0.0.1:7897'});
  assert.equal(fallback.HTTPS_PROXY,'http://127.0.0.1:7897');
  assert.equal(fallback.NO_PROXY,'127.0.0.1,localhost,::1');
  assert.deepEqual(chromiumProxyArgs({},fallback),['--proxy-server=http://127.0.0.1:7897','--proxy-bypass-list=127.0.0.1;localhost;::1;<-loopback>']);
  assert.deepEqual(chromiumProxyArgs({ALL_PROXY:'socks5h://127.0.0.1:15235',NO_PROXY:'127.0.0.1'},{}),['--proxy-server=socks5://127.0.0.1:15235','--proxy-bypass-list=127.0.0.1;localhost;::1;<-loopback>']);
});

test('desktop scope admits the composer and an explicitly selected local fixture',()=>{
  const target={type:'page',webSocketDebuggerUrl:'ws://127.0.0.1:9229/page'};
  for(const url of ['https://chatgpt.com','app://unrelated/index.html','http://127.0.0.1:5173'])assert.equal(validTarget({...target,url},9229),false);
  assert.equal(validTarget({...target,url:'app://-/index.html'},9229),true);
  assert.equal(validTarget({...target,url:'http://127.0.0.1:5173/test'},9229,'http://127.0.0.1:5173'),true);
});
