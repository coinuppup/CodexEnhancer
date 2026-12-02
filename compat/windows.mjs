import {execFile} from 'node:child_process';
import {access} from 'node:fs/promises';
import {win32} from 'node:path';
import {promisify} from 'node:util';

const run=promisify(execFile);
async function storeExecutable(){
  const command=[
    "$ErrorActionPreference='Stop'",
    "[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)",
    "$p=Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1",
    "if ($p) { $m=Get-AppxPackageManifest $p; $a=$m.Package.Applications.Application | Where-Object { $_.Executable -match '(?i)(^|[\\\\/])codex\\.exe$' } | Select-Object -First 1; if ($a) { Join-Path $p.InstallLocation $a.Executable } }"
  ].join('; ');
  const {stdout}=await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{windowsHide:true,timeout:8000});
  return stdout.trim();
}
export async function windowsDesktop(env=process.env,probe=access,store=storeExecutable){
  const check=async path=>{if(!path||!win32.isAbsolute(path))return false;try{await probe(path);return true;}catch{return false;}};
  if(env.CE_CODEX_EXE){
    if(await check(env.CE_CODEX_EXE))return env.CE_CODEX_EXE;
    throw Error('CE_CODEX_EXE must point to the installed Codex desktop executable');
  }
  if(env.LOCALAPPDATA){
    const path=win32.join(env.LOCALAPPDATA,'Programs','Codex','Codex.exe');
    if(await check(path))return path;
  }
  const path=await store().catch(()=>null);
  if(await check(path))return path;
  throw Error('Codex.exe 未找到。请设置 CE_CODEX_EXE 为 Codex 桌面程序的完整路径。');
}
