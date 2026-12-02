import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,symlink,rename,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,posix,win32} from 'node:path';
import {normalizeProjectRoot,projectFiles} from '../compat/project-files.mjs';

test('project roots, directory pages, filtering and explicit folder choice',async t=>{
  const base=await mkdtemp(join(tmpdir(),'ce-projects-'));
  t.after(()=>rm(base,{recursive:true,force:true}));
  const a=join(base,'工程'),b=join(base,'second'),other=join(base,'other');
  await Promise.all([a,b,other].map(path=>mkdir(path)));
  await mkdir(join(a,'docs'));
  await Promise.all(Array.from({length:103},(_,i)=>writeFile(join(a,'文件 '+i+'.md'),'x')));
  await writeFile(join(base,'.codex-global-state.json'),JSON.stringify({'local-projects':{
    one:{name:'Project A',rootPaths:[a,b]},remote:{hostId:'ssh',rootPaths:[other]}}}));
  const catalog=projectFiles({home:base,pick:async()=>other});
  assert.deepEqual((await catalog.projects(join(a,'docs'))).current,a);
  assert.deepEqual((await catalog.projects(b)).projects.map(p=>p.root),[a,b]);
  const first=await catalog.list({root:a});assert.equal(first.rows[0].type,'folder');assert.equal(first.rows.length,100);assert.ok(first.more);
  assert.equal((await catalog.list({root:a,offset:100})).rows.length,4);
  assert.equal((await catalog.list({root:a,query:'件 42'})).rows[0].path,join(a,'文件 42.md'));
  await assert.rejects(catalog.list({root:a,parts:['..']}));
  await assert.rejects(catalog.list({root:other}));
  if(process.platform!=='win32'){
    await symlink(other,join(a,'outside'));await assert.rejects(catalog.list({root:a,parts:['outside']}));
    assert.equal((await catalog.list({root:a,query:'outside'})).rows[0].type,'other');
  }
  assert.equal(await catalog.choose(),other);
  await catalog.projects();assert.deepEqual((await catalog.list({root:other})).rows,[]);
});

async function temporaryHome(t){
  const home=await mkdtemp(join(tmpdir(),'ce-projects-'));
  t.after(()=>rm(home,{recursive:true,force:true}));
  return home;
}

test('accepts host-native absolute roots, including Windows UNC, without guessing a drive',()=>{
  for(const input of ['/home/user','\\work','D:work','\\\\server','\\\\.\\pipe\\example']){
    assert.equal(normalizeProjectRoot(input,win32),null,input);
  }
  assert.equal(normalizeProjectRoot('c:/project/docs/..',win32),'c:\\project');
  assert.equal(normalizeProjectRoot('//nas/share/project',win32),'\\\\nas\\share\\project');
  assert.equal(normalizeProjectRoot('\\\\?\\C:\\long',win32),'\\\\?\\C:\\long');
  assert.equal(normalizeProjectRoot('\\\\?\\UNC\\nas\\share\\long',win32),'\\\\?\\UNC\\nas\\share\\long');
  assert.equal(normalizeProjectRoot('docs',posix),null);
  assert.equal(normalizeProjectRoot('/data/工程/../a\\b',posix),'/data/a\\b');
});

test('missing or damaged project sources preserve independent roots',async t=>{
  const home=await temporaryHome(t),file=join(home,'.codex-global-state.json');
  const configured=join(home,'configured'),picked=join(home,'picked'),saved=join(home,'saved');
  await Promise.all([configured,picked,saved].map(root=>mkdir(root)));
  const catalog=projectFiles({home,roots:[configured],pick:async()=>picked});
  assert.equal((await catalog.projects()).stateError,null);
  await writeFile(file,'{');
  assert.equal(await catalog.choose(),picked);
  for(const invalid of ['{','null','[]']){
    await writeFile(file,invalid);
    const result=await catalog.projects(picked);
    assert.ok(result.stateError);
    assert.equal(result.current,picked);
    assert.deepEqual(result.projects.map(p=>p.root),[configured,picked]);
    assert.deepEqual((await catalog.list({root:picked})).rows,[]);
  }
  for(const state of [
    {'local-projects':42,'electron-saved-workspace-roots':[saved]},
    {'local-projects':{bad:null,ok:{rootPaths:[saved]}},'electron-saved-workspace-roots':{}},
  ]){
    await writeFile(file,JSON.stringify(state));
    const result=await catalog.projects(saved);
    assert.ok(result.stateError);
    assert.deepEqual(result.projects.map(p=>p.root),[saved,configured,picked]);
  }
});

test('aliases share a project and current uses the deepest physical root',async t=>{
  const home=await temporaryHome(t),outer=join(home,'outer'),inner=join(outer,'inner');
  const alias=join(home,'alias'),nested=join(inner,'docs');
  await mkdir(nested,{recursive:true});
  await symlink(inner,alias,process.platform==='win32'?'junction':'dir');
  const catalog=projectFiles({home,roots:[outer,alias,inner],pick:async()=>inner});
  const result=await catalog.projects(nested);
  assert.deepEqual(result.projects.map(p=>p.root),[outer,alias]);
  assert.equal(result.current,alias);
  assert.equal((await catalog.projects(join(alias,'docs'))).current,alias);
  assert.equal(await catalog.choose(),alias);
  assert.equal((await catalog.list({root:alias})).rows[0].type,'folder');
});

async function pagedDirectory(t,count,maxSnapshotBytes){
  const home=await temporaryHome(t),root=join(home,'project');
  await mkdir(root);
  const names=Array.from({length:count},(_,i)=>'item-'+String(i).padStart(3,'0'));
  await Promise.all(names.map(name=>writeFile(join(root,name),'')));
  const catalog=projectFiles({home,roots:[root],maxSnapshotBytes});
  await catalog.projects();
  return {catalog,root,names};
}

test('independent snapshots keep order across additions, renames and refreshes',async t=>{
  const {catalog,root,names}=await pagedDirectory(t,205);
  const first=await catalog.list({root,snapshotId:null});
  assert.equal(first.nextOffset,100);
  assert.equal(typeof first.snapshotId,'string');
  await writeFile(join(root,'added'),'');
  await rename(join(root,names[100]),join(root,'renamed'));
  const second=await catalog.list({root,snapshotId:null});
  assert.notEqual(first.snapshotId,second.snapshotId);
  assert.equal(second.rows[0].name,'added');
  await catalog.projects();
  const next={root,offset:first.nextOffset,snapshotId:first.snapshotId};
  await assert.rejects(catalog.list({...next,query:'item'}),/Listing snapshot expired/);
  const middle=await catalog.list(next);
  assert.equal(middle.rows[0].type,'other');
  assert.equal(middle.snapshotId,first.snapshotId);
  assert.deepEqual(await catalog.list(next),middle);
  const last=await catalog.list({...next,offset:middle.nextOffset});
  assert.deepEqual([...first.rows,...middle.rows,...last.rows].map(row=>row.name),names);
  assert.equal(last.more,false);
  assert.equal(last.nextOffset,null);
  assert.equal(last.snapshotId,null);
  assert.equal((await catalog.list({root,snapshotId:second.snapshotId,offset:100})).rows[0].name,names[99]);
});

test('the 33rd listing evicts the least recently used snapshot and idle snapshots expire',async t=>{
  const {root,catalog}=await pagedDirectory(t,205);
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const request={root,snapshotId:null};
  const windows=[];
  for(let i=0;i<32;i++)windows.push(await catalog.list(request));
  const next=page=>catalog.list({root,snapshotId:page.snapshotId,offset:page.nextOffset});
  const recent=await next(windows[0]);
  const newest=await catalog.list(request);
  await assert.rejects(next(windows[1]),/Listing snapshot expired/);
  assert.equal((await next(recent)).rows.length,5);
  assert.equal((await next(windows[2])).more,true);
  assert.equal((await next(newest)).more,true);
  now+=5*60*1000;
  await assert.rejects(next(newest),/Listing snapshot expired/);
  assert.ok((await catalog.list(request)).snapshotId);
});

test('byte pressure evicts in access order and oversized results can be narrowed',async t=>{
  const {root,catalog}=await pagedDirectory(t,205,45_000);
  const request={root,query:'item',snapshotId:null};
  const next=page=>catalog.list({...request,snapshotId:page.snapshotId,offset:page.nextOffset});
  const first=await catalog.list(request),second=await catalog.list(request);
  const recent=await next(first);
  const third=await catalog.list(request);
  await assert.rejects(next(second),/Listing snapshot expired/);

  const large=join(root,'large');
  await mkdir(large);
  await Promise.all(Array.from({length:240},(_,i)=>writeFile(join(large,'sample-'+i+'-'+ 'x'.repeat(100)),'')));
  await writeFile(join(large,'report.md'),'');
  const [wide,ordinary]=await Promise.all([
    catalog.list({root,parts:['large'],snapshotId:null}),
    catalog.list({root,query:'item-000',snapshotId:null}),
  ]);
  assert.deepEqual(wide,{filterRequired:true,rows:[],more:false,folder:large,parent:root,snapshotId:null,nextOffset:null});
  assert.deepEqual(ordinary.rows.map(row=>row.name),['item-000']);
  assert.equal((await next(recent)).rows.length,5);
  assert.equal((await next(third)).more,true);
  const filtered=await catalog.list({root,parts:['large'],query:'report',snapshotId:null});
  assert.deepEqual(filtered.rows,[{name:'report.md',type:'file',path:join(large,'report.md')}]);
});

test('project identity follows the actual volume case rules',async t=>{
  const home=await temporaryHome(t),upper=join(home,'Project'),lower=join(home,'project');
  await mkdir(upper);
  let distinct=true;
  try{await mkdir(lower);}catch(error){
    if(error.code!=='EEXIST')throw error;
    distinct=false;
  }
  await mkdir(join(lower,'docs'));
  const catalog=projectFiles({home,roots:[upper,lower]});
  const result=await catalog.projects(join(lower,'docs'));
  assert.deepEqual(result.projects.map(p=>p.root),distinct?[upper,lower]:[upper]);
  assert.equal(result.current,distinct?lower:upper);
});

test('literal characters and Unicode names survive filtering and JSON transport',async t=>{
  const home=await temporaryHome(t),catalog=projectFiles({home,roots:[home]});
  const names=['工程 #50%20 📁.md',"[draft] O'Brien + 1.txt",'cafe\u0301.md'];
  if(process.platform!=='win32')names.push('反斜\\杠.md','一行\n二行.txt');
  for(const name of names)await writeFile(join(home,name),'');
  await catalog.projects(home);
  for(const name of names){
    const listing=await catalog.list({root:home,query:name,snapshotId:null});
    assert.deepEqual(JSON.parse(JSON.stringify(listing.rows)),[{name,type:'file',path:join(home,name)}]);
  }
});
