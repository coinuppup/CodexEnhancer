import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,mkdir,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mountStage} from '../compat/launch-config.mjs';
import {matchesHelper,retireOldHelper} from '../compat/sidecar-upgrade.mjs';
import {requestWindowsHelperStop} from '../compat/windows-helper-control.mjs';

test('launcher recognizes only its Node sidecar entry including spaces',()=>{
  const entry='/tmp/My Files/panel/main.mjs';
  assert.ok(matchesHelper('/path to/node --max-old-space-size=256 '+entry,entry));
  for(const wrong of ['/path/Codex','/path/another-node'])assert.ok(!matchesHelper(wrong+' --max-old-space-size=256 '+entry,entry));
  assert.ok(!matchesHelper('node --max-old-space-size=256 '+entry+' other',entry));
  const win=String.raw`C:\My Files\panel\main.mjs`;
  assert.ok(matchesHelper('"C:\\Program Files\\node.exe" --max-old-space-size=256 "'+win+'"',win,true));
  assert.ok(!matchesHelper('"C:\\Apps\\Codex.exe" --max-old-space-size=256 "'+win+'"',win,true));
});

test('upgrade retires the exact previous helper and preserves an unrelated Node process',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ce launcher ')),entry=join(dir,'main.mjs');
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,'other'));await writeFile(entry,'setInterval(()=>{}, 1000);');
  const child=spawn(process.execPath,['--max-old-space-size=256',entry],{stdio:'ignore'});
  const exited=once(child,'exit');t.after(()=>{if(child.exitCode==null&&child.signalCode==null)child.kill();});
  await once(child,'spawn');
  const old={service:'codex-enhancer',release:'old',pid:child.pid};
  let current=old;void exited.then(()=>{current=null;});
  assert.equal(await retireOldHelper(old,'old',entry,async()=>current),old);
  await assert.rejects(retireOldHelper(old,'new',join(dir,'other','main.mjs'),async()=>current),/旧增强服务/);
  assert.equal(await retireOldHelper(old,'old',entry,async()=>current,'updated build',9229),null);
  await exited;
  const replacement={...old,pid:child.pid+1,release:'new'};
  assert.equal(await retireOldHelper(old,'new',entry,async()=>replacement),replacement);
});

test('a same-version helper can exit on request from its own installation',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'ce helper control '));
  const other=join(directory,'other');
  await mkdir(other);
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const source=`
    import {watchWindowsHelper} from ${JSON.stringify(new URL('../compat/windows-helper-control.mjs',import.meta.url).href)};
    const timer=setInterval(()=>{},1000);
    const cleanup=await watchWindowsHelper(process.argv[1],18923,async()=>{
      await cleanup();
      clearInterval(timer);
    });
    console.log('ready');
  `;
  const child=spawn(process.execPath,['--input-type=module','-e',source,directory],{stdio:['ignore','pipe','inherit']});
  const exited=once(child,'exit');
  t.after(()=>{if(child.exitCode==null&&child.signalCode==null)child.kill();});
  await once(child.stdout,'data');
  const state={service:'codex-enhancer',release:'same',pid:child.pid};
  let current=state;
  void exited.then(()=>{current=null;});
  assert.equal(await requestWindowsHelperStop(other,18923,child.pid),false);
  assert.equal(await requestWindowsHelperStop(directory,18924,child.pid),false);
  const stop=pid=>requestWindowsHelperStop(directory,18923,pid);
  assert.equal(await retireOldHelper(state,'same',join(directory,'unused.mjs'),async()=>current,undefined,undefined,{restart:true,requestStop:stop}),null);
  assert.deepEqual(await exited,[0,null]);
  assert.deepEqual(await readdir(directory),['other']);
});

test('launcher reports a mount only after the visible composers confirm it',()=>{
  const targets=[{id:'composer'}],health=(visible,mounted)=>({cdp:'connected',mount:{ready:1,visible,mounted}});
  assert.equal(mountStage(null,null),'endpoint');
  assert.equal(mountStage([],null),'page');
  assert.equal(mountStage(targets,{cdp:'connected'}),'bridge');
  assert.equal(mountStage(targets,health(0,0)),'waiting');
  assert.equal(mountStage(targets,health(2,1)),'composer');
  assert.equal(mountStage(targets,health(2,2)),'mounted');
});
