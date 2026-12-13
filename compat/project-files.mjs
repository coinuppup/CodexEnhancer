import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {homedir} from 'node:os';
import path, {basename, dirname, isAbsolute, join, relative, sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {constants} from 'node:fs';
import {chooseWindowsFolder} from './windows-folder-picker.mjs';
import {access, lstat, mkdir, opendir, readFile, realpath, rename, rm, stat, writeFile} from 'node:fs/promises';

const run=promisify(execFile);
async function within(root,target){
  if(target===root||target.startsWith(root.endsWith(sep)?root:root+sep))return true;
  // Different spellings can refer to the same directory on a case-insensitive
  // volume. Check its filesystem identity before accepting that spelling.
  const rest=relative(root.toLowerCase(),target.toLowerCase());
  if(isAbsolute(rest)||rest==='..'||rest.startsWith('..'+sep))return false;
  let ancestor=target;
  for(let depth=rest?rest.split(sep).length:0;depth>0;depth--)ancestor=dirname(ancestor);
  try{
    const [a,b]=await Promise.all([stat(root,{bigint:true}),stat(ancestor,{bigint:true})]);
    return a.ino!==0n&&a.ino===b.ino&&a.dev===b.dev;
  }catch{return false;}
}

async function chooseFolder(){
  if(process.platform==='darwin'){
    const {stdout}=await run('/usr/bin/osascript',['-e','try','-e','return POSIX path of (choose folder with prompt "CodexEnhancer")','-e','on error number -128','-e','return ""','-e','end try']);
    return stdout.replace(/[\r\n]+$/,'');
  }
  if(process.platform==='win32')return chooseWindowsFolder();
  throw Error('Folder picker unavailable');
}

const compareNames=new Intl.Collator(undefined,{numeric:true}).compare;
const PAGE_SIZE=100;
const MAX_SNAPSHOTS=32;
const MAX_CACHE_BYTES=8*1024*1024;
const SNAPSHOT_TTL=5*60*1000;

// win32.isAbsolute also accepts current-drive-relative roots such as /work.
export function normalizeProjectRoot(value,paths=path){
  if(typeof value!=='string'||value.includes('\0')||!paths.isAbsolute(value))return null;
  if(paths.sep==='\\'){
    const native=value.replaceAll('/','\\');
    if(native.startsWith('\\\\?\\')){
      if(!/^\\\\\?\\(?:[a-z]:\\|UNC\\[^\\]+\\[^\\]+)/i.test(native))return null;
    }else if(!/^[a-z]:\\/i.test(native)&&!/^\\\\(?![?.]\\)[^\\]+\\[^\\]+/.test(native))return null;
  }
  return paths.resolve(value);
}

async function physicalPath(root){
  // Saved projects on disconnected volumes must remain selectable.
  return realpath(root).catch(()=>root);
}

async function directoryKey(root){
  // Preserve the volume's own case rules, including case-sensitive volumes
  // on macOS and Windows. Offline Windows paths use the usual folded spelling.
  try{
    const info=await stat(root,{bigint:true});
    if(info.ino!==0n)return 'id:'+info.dev+':'+info.ino;
  }catch{/* Offline or unreadable root. */}
  return 'path:'+(process.platform==='win32'?root.toLowerCase():root);
}

export function projectFiles({home=process.env.CODEX_HOME||join(homedir(),'.codex'),roots=[],pick=chooseFolder,maxSnapshotBytes=MAX_CACHE_BYTES,settingsFile=join(home,'enhancer-project-folders.json')}={}){
  if(!Number.isSafeInteger(maxSnapshotBytes)||maxSnapshotBytes<1||maxSnapshotBytes>MAX_CACHE_BYTES)throw Error('Invalid snapshot budget');
  let known=new Map(),picking,refresh=0,applied=0;
  const snapshots=new Map(),browsed=new Set();
  let savedPromise,mutation=Promise.resolve(),registered=new Map();
  function settings(){
    return savedPromise??=readFile(settingsFile,'utf8').then(text=>{
      const value=JSON.parse(text);
      if(!value||!Array.isArray(value.added)||!Array.isArray(value.hidden))throw Error('Invalid saved folders');
      const clean=items=>[...new Set(items.map(value=>normalizeProjectRoot(value)).filter(Boolean))];
      return {added:clean(value.added),hidden:clean(value.hidden)};
    }).catch(error=>{if(error.code==='ENOENT')return {added:[],hidden:[]};throw Error('Cannot load saved folders');});
  }
  function update(change){
    const task=mutation.catch(()=>{}).then(async()=>{
      const current=await settings();
      const next={added:[...current.added],hidden:[...current.hidden]};
      await change(next);
      await mkdir(dirname(settingsFile),{recursive:true,mode:0o700});
      const temporary=settingsFile+'.'+process.pid+'.tmp';
      try{await writeFile(temporary,JSON.stringify(next),{mode:0o600});await rename(temporary,settingsFile);}
      finally{await rm(temporary,{force:true});}
      savedPromise=Promise.resolve(next);
    });
    mutation=task;return task;
  }

  async function projects(cwd,workspace){
    const revision=++refresh;
    let state={},stateError=null;
    try{
      state=JSON.parse(await readFile(join(home,'.codex-global-state.json'),'utf8'));
      if(!state||typeof state!=='object'||Array.isArray(state))throw Error();
    }catch(error){
      state={};
      if(error.code!=='ENOENT')stateError='Cannot load local projects';
    }

    const candidates=new Map();
    function add(value,name){
      const root=normalizeProjectRoot(value);
      if(root&&!candidates.has(root))candidates.set(root,typeof name==='string'&&name||basename(root)||root);
    }
    function addSavedRoots(values,name){
      for(const value of values){
        if(typeof value!=='string'||!value){stateError='Invalid saved project path';continue;}
        add(value,name);
      }
    }
    const local=state['local-projects'];
    if(local&&typeof local==='object'){
      for(const project of Object.values(local)){
        if(project?.hostId&&project.hostId!=='local')continue;
        if(!Array.isArray(project?.rootPaths)){stateError='Invalid local project data';continue;}
        addSavedRoots(project.rootPaths,project.name);
      }
    }else if(local!==undefined)stateError='Invalid local project data';
    const saved=state['electron-saved-workspace-roots'];
    if(Array.isArray(saved))addSavedRoots(saved);
    else if(saved!==undefined)stateError='Invalid saved workspace roots';
    if(Array.isArray(roots)){for(const root of roots)add(root);}
    const original=new Set(candidates.keys());
    let preferences={added:[],hidden:[]};
    try{preferences=await settings();}catch(error){stateError=error.message;}
    for(const root of preferences.added)add(root);

    const resolved=await Promise.all(Array.from(candidates,async([root,name])=>{
      const actual=await physicalPath(root);
      return {root,name,actual,key:await directoryKey(actual)};
    }));
    const unique=new Map();
    for(const project of resolved)if(!unique.has(project.key))unique.set(project.key,project);
    const hiddenKeys=new Set(await Promise.all(preferences.hidden.map(directoryKey)));
    const catalog=Array.from(unique.values()).filter(project=>!hiddenKeys.has(project.key));
    if(revision>applied){
      applied=revision;
      // Hidden projects may still be in browsing history. Hiding a menu option
      // never revokes a location the user has already explicitly browsed.
      known=new Map(Array.from(unique.values(),p=>[p.root,p]));
      registered=new Map(resolved.filter(p=>original.has(p.root)).map(p=>[p.root,p]));
    }
    const workspaceRoot=normalizeProjectRoot(workspace);
    const cwdRoot=normalizeProjectRoot(cwd);
    async function readable(root){
      if(!root)return false;
      try{
        await access(root,constants.R_OK|constants.X_OK);
        return (await stat(root)).isDirectory();
      }catch{return false;}
    }
    const confirmedWorkspace=await readable(workspaceRoot)?workspaceRoot:null;
    const start=confirmedWorkspace||cwdRoot;
    let active=null,hiddenMatch=false;
    if(start&&unique.size){
      const byPath=new Map(catalog.map(p=>[p.actual,p]));
      let dir=await physicalPath(start);
      for(;;){
        const key=await directoryKey(dir);
        active=byPath.get(dir)||(!hiddenKeys.has(key)?unique.get(key):null);
        if(hiddenKeys.has(key)){hiddenMatch=true;break;}
        const parent=dirname(dir);
        if(active||confirmedWorkspace||parent===dir)break;
        dir=parent;
      }
    }
    let current=active?.root||null;
    if(!current&&!hiddenMatch&&start&&(confirmedWorkspace||await readable(start))){
      current=start;browsed.add(start);
    }
    // A concurrent catalog refresh may finish before this workspace lookup.
    if(current&&!known.has(current))browsed.add(current);
    return {projects:catalog.map(({root,name})=>({root,name})),current,stateError,hiddenCount:preferences.hidden.length};
  }

  async function choose(){
    if(!picking)picking=pick().then(async value=>{
      const root=normalizeProjectRoot(value);
      if(!root)return null;
      const key=await directoryKey(root);
      const existing=Array.from(known.values()).find(project=>project.key===key)?.root||root;
      await update(async next=>{
        const hidden=await Promise.all(next.hidden.map(async path=>({path,key:await directoryKey(path)})));
        next.hidden=hidden.filter(item=>item.key!==key).map(item=>item.path);
        if(!next.added.includes(existing))next.added.push(existing);
      });
      browsed.add(existing);return existing;
    }).finally(()=>{picking=null;});
    return picking;
  }

  async function remove(root){
    if(!known.has(root))throw Error('Unknown project folder');
    const key=known.get(root).key;
    await update(async next=>{
      const added=await Promise.all(next.added.map(async path=>({path,key:await directoryKey(path)})));
      next.added=added.filter(item=>item.key!==key).map(item=>item.path);
      if(Array.from(registered.values()).some(project=>project.key===key)&&!next.hidden.includes(root))next.hidden.push(root);
    });
    browsed.add(root);
  }
  async function restore(){await update(next=>{next.hidden=[];});}
  function parent({root}={}){
    if(!known.has(root)&&!browsed.has(root))throw Error('Unknown project folder');
    const target=dirname(root);
    if(target===root)return null;
    browsed.add(target);return target;
  }

  function pruneSnapshots(){
    const now=Date.now();
    for(const [id,snapshot] of snapshots)if(snapshot.expires<=now)snapshots.delete(id);
  }

  function saveSnapshot(key,base,dir,names,bytes){
    pruneSnapshots();
    let total=bytes;
    for(const snapshot of snapshots.values())total+=snapshot.bytes;
    // Map order is access order, including when multiple reads share a clock tick.
    for(const [id,snapshot] of snapshots){
      if(snapshots.size<MAX_SNAPSHOTS&&total<=maxSnapshotBytes)break;
      total-=snapshot.bytes;
      snapshots.delete(id);
    }
    const id=randomUUID();
    snapshots.set(id,{key,base,dir,names,bytes,expires:Date.now()+SNAPSHOT_TTL});
    return id;
  }

  // null starts a stable listing, a returned ID continues it, and omission
  // preserves the original live offset API. Tokens belong to one listing.
  async function list({root,parts=[],query='',offset=0,snapshotId}={}){
    if(!known.has(root)&&!browsed.has(root)||!Array.isArray(parts)||parts.some(p=>typeof p!=='string'||!p||p==='.'||p==='..'||p.includes(sep)||p.includes('\0')||process.platform==='win32'&&/[\\/:]/.test(p)))throw Error('Unknown project folder');
    if(typeof query!=='string'||!Number.isSafeInteger(offset)||offset<0)throw Error('Invalid listing');
    if(snapshotId===null&&offset!==0||snapshotId!=null&&typeof snapshotId!=='string')throw Error('Invalid listing');
    const folder=join(root,...parts),parent=dirname(folder)===folder?null:dirname(folder);
    const key=JSON.stringify([root,parts,query]);
    pruneSnapshots();
    const snapshot=typeof snapshotId==='string'?snapshots.get(snapshotId):null;
    if(typeof snapshotId==='string'&&(!snapshot||snapshot.key!==key))throw Error('Listing snapshot expired');
    if(snapshot){
      snapshot.expires=Date.now()+SNAPSHOT_TTL;
      snapshots.delete(snapshotId);
      snapshots.set(snapshotId,snapshot);
    }
    const [base,dir]=await Promise.all([realpath(root),realpath(folder)]);
    if(!await within(base,dir))throw Error('Folder is outside project');
    let names,bytes=0;
    if(snapshot){
      if(snapshot.base!==base||snapshot.dir!==dir)throw Error('Listing snapshot expired');
      names=snapshot.names;
    }else{
      const needle=query.toLowerCase(),folders=[],others=[];
      bytes=2*(key.length+dir.length+base.length);
      // Stop an oversized snapshot before sorting or allocating the full directory.
      // Returning from the async iterator closes its directory handle.
      for await(const entry of await opendir(dir,{bufferSize:256})){
        if(!entry.name.toLowerCase().includes(needle))continue;
        (entry.isDirectory()?folders:others).push(entry.name);
        bytes+=64+2*entry.name.length;
        if(snapshotId===null&&bytes>maxSnapshotBytes&&folders.length+others.length>PAGE_SIZE){
          return {filterRequired:true,rows:[],more:false,folder,parent,snapshotId:null,nextOffset:null};
        }
      }
      names=folders.sort(compareNames).concat(others.sort(compareNames));
    }
    // Freeze membership and order, but verify the current type and link target
    // when displaying a page. A removed or inaccessible name becomes disabled.
    const rows=await Promise.all(names.slice(offset,offset+PAGE_SIZE).map(async name=>{
      const entry=join(dir,name);
      let type='other';
      try{
        let info=await lstat(entry);
        if(info.isSymbolicLink()){
          const target=await realpath(entry);
          info=await within(base,target)?await stat(target):null;
        }
        if(info?.isDirectory())type='folder';
        else if(info?.isFile())type='file';
      }catch{/* Entry disappeared or is inaccessible. */}
      return {name,type,path:join(folder,name)};
    }));
    const end=offset+rows.length,more=end<names.length;
    if(more&&snapshotId===null)snapshotId=saveSnapshot(key,base,dir,names,bytes);
    if(!more&&snapshot)snapshots.delete(snapshotId);
    return {rows,more,folder,parent,snapshotId:more?snapshotId??null:null,nextOffset:more?end:null};
  }
  return {projects,choose,list,parent,remove,restore};
}
