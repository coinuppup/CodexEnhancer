import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {projectFiles} from '../compat/project-files.mjs';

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
