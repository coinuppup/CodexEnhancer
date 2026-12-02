import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {homedir} from 'node:os';
import path, {basename, dirname, isAbsolute, join, relative, sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {lstat, opendir, readFile, realpath, stat} from 'node:fs/promises';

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
  if(process.platform==='win32'){
    const script=['Add-Type -AssemblyName System.Windows.Forms',
      '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)',
      '$d=New-Object System.Windows.Forms.FolderBrowserDialog',
      'try { if($d.ShowDialog() -eq [Windows.Forms.DialogResult]::OK) { [Console]::Write($d.SelectedPath) } } finally { $d.Dispose() }'].join('; ');
    return (await run('powershell.exe',['-NoProfile','-STA','-Command',script],{windowsHide:true})).stdout;
  }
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

export function projectFiles({home=process.env.CODEX_HOME||join(homedir(),'.codex'),roots=[],pick=chooseFolder,maxSnapshotBytes=MAX_CACHE_BYTES}={}){
  if(!Number.isSafeInteger(maxSnapshotBytes)||maxSnapshotBytes<1||maxSnapshotBytes>MAX_CACHE_BYTES)throw Error('Invalid snapshot budget');
  let known=new Map(),picking,refresh=0,applied=0;
  const chosen=new Set(),snapshots=new Map();

  async function projects(cwd){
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
    for(const root of chosen)add(root);

    const resolved=await Promise.all(Array.from(candidates,async([root,name])=>{
      const actual=await physicalPath(root);
      return {root,name,actual,key:await directoryKey(actual)};
    }));
    const unique=new Map();
    for(const project of resolved)if(!unique.has(project.key))unique.set(project.key,project);
    const catalog=Array.from(unique.values());
    if(revision>applied){
      applied=revision;
      known=new Map(catalog.map(p=>[p.root,p]));
    }
    const cwdRoot=normalizeProjectRoot(cwd);
    let active=null;
    if(cwdRoot&&catalog.length){
      const byPath=new Map(catalog.map(p=>[p.actual,p]));
      let dir=await physicalPath(cwdRoot);
      for(;;){
        active=byPath.get(dir)||unique.get(await directoryKey(dir));
        const parent=dirname(dir);
        if(active||parent===dir)break;
        dir=parent;
      }
    }
    return {projects:catalog.map(({root,name})=>({root,name})),current:active?.root||null,stateError};
  }

  async function choose(){
    if(!picking)picking=pick().then(async value=>{
      const root=normalizeProjectRoot(value);
      if(!root)return null;
      chosen.add(root);
      const key=await directoryKey(root);
      for(const project of known.values())if(project.key===key)return project.root;
      return root;
    }).finally(()=>{picking=null;});
    return picking;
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
    if(!known.has(root)||!Array.isArray(parts)||parts.some(p=>typeof p!=='string'||!p||p==='.'||p==='..'||p.includes(sep)||p.includes('\0')||process.platform==='win32'&&/[\\/:]/.test(p)))throw Error('Unknown project folder');
    if(typeof query!=='string'||!Number.isSafeInteger(offset)||offset<0)throw Error('Invalid listing');
    if(snapshotId===null&&offset!==0||snapshotId!=null&&typeof snapshotId!=='string')throw Error('Invalid listing');
    const folder=join(root,...parts),parent=parts.length?join(root,...parts.slice(0,-1)):null;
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
  return {projects,choose,list};
}
