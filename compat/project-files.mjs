import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {homedir} from 'node:os';
import {basename, isAbsolute, join, relative, resolve, sep} from 'node:path';
import {readFile, readdir, realpath, stat} from 'node:fs/promises';

const run=promisify(execFile);
const within=(root,path)=>{
  const rest=relative(root,path);
  return !isAbsolute(rest)&&rest!=='..'&&!rest.startsWith('..'+sep);
};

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

export function projectFiles({home=process.env.CODEX_HOME||join(homedir(),'.codex'),roots=[],pick=chooseFolder}={}){
  let known=new Map(),picking;
  const chosen=new Set();
  async function projects(cwd){
    let state={};
    try{state=JSON.parse(await readFile(join(home,'.codex-global-state.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw Error('Cannot load local projects');}
    const result=new Map();
    function add(path,name){
      if(typeof path!=='string'||!isAbsolute(path))return;
      path=resolve(path);
      if(!result.has(path))result.set(path,{root:path,name:name||basename(path)||path});
    }
    for(const p of Object.values(state['local-projects']||{})){
      if(!p||p.hostId&&p.hostId!=='local'||!Array.isArray(p.rootPaths))continue;
      for(const root of p.rootPaths)add(root,p.name);
    }
    for(const root of state['electron-saved-workspace-roots']||[])add(root);
    for(const root of [...roots,...chosen])add(root);
    known=result;
    const list=Array.from(result.values());
    const active=typeof cwd==='string'&&isAbsolute(cwd)?list.filter(p=>within(p.root,cwd)).sort((a,b)=>b.root.length-a.root.length)[0]:null;
    return {projects:list,current:active?.root||null};
  }
  async function choose(){
    if(!picking)picking=pick().then(path=>{
      if(!path||!isAbsolute(path))return null;
      const root=resolve(path);chosen.add(root);
      return root;
    }).finally(()=>{picking=null;});
    return picking;
  }
  async function list({root,parts=[],query='',offset=0}={}){
    if(!known.has(root)||!Array.isArray(parts)||parts.some(p=>typeof p!=='string'||!p||p==='.'||p==='..'||p.includes(sep)||p.includes('\0')||process.platform==='win32'&&/[\\/:]/.test(p)))throw Error('Unknown project folder');
    if(typeof query!=='string'||!Number.isSafeInteger(offset)||offset<0)throw Error('Invalid listing');
    const base=await realpath(root),dir=await realpath(join(root,...parts));
    if(!within(base,dir))throw Error('Folder is outside project');
    const needle=query.toLowerCase();
    const items=(await readdir(dir,{withFileTypes:true})).filter(e=>e.name.toLowerCase().includes(needle));
    items.sort((a,b)=>Number(b.isDirectory())-Number(a.isDirectory())||a.name.localeCompare(b.name,undefined,{numeric:true}));
    const rows=await Promise.all(items.slice(offset,offset+100).map(async e=>{
      const path=join(root,...parts,e.name);
      let type=e.isDirectory()?'folder':e.isFile()?'file':'other';
      if(e.isSymbolicLink()){
        try{const target=await realpath(path);if(within(base,target)){const info=await stat(target);type=info.isDirectory()?'folder':info.isFile()?'file':'other';}}catch{}
      }
      return {name:e.name,type,path};
    }));
    return {rows,more:offset+rows.length<items.length,folder:join(root,...parts),parent:parts.length?join(root,...parts.slice(0,-1)):null};
  }
  return {projects,choose,list};
}
