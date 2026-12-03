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
    "if (!$p) { exit 0 }",
    "$manifest=Get-AppxPackageManifest $p",
    "$apps=$manifest.Package.Applications.Application",
    "$app=$apps | Where-Object { $_.Id -eq 'App' -and $_.Executable } | Select-Object -First 1",
    "if (!$app) { $app=$apps | Where-Object { [IO.Path]::GetFileName($_.Executable) -eq 'Codex.exe' } | Select-Object -First 1 }",
    "if ($app) { Join-Path $p.InstallLocation $app.Executable }"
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

export async function closeWindowsDesktop(executable, { force = false } = {}) {
  const command = `
    $ErrorActionPreference = 'Stop'
    $exe = $env:CE_RESTART_EXE
    $name = [IO.Path]::GetFileNameWithoutExtension($exe)
    $session = (Get-Process -Id $PID).SessionId

    function Get-DesktopProcess {
      Get-Process -Name $name -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -eq $exe -and $_.SessionId -eq $session }
    }

    function Assert-SingleDesktop($processes) {
      $ids = @($processes.Id)
      $roots = @(Get-CimInstance Win32_Process -Filter "SessionId = $session" |
        Where-Object { $_.ProcessId -in $ids -and $_.ParentProcessId -notin $ids })
      if ($roots.Count -gt 1) { exit 3 }
    }

    $running = @(Get-DesktopProcess)
    if (!$running.Count) { exit 0 }
    Assert-SingleDesktop $running
    $running | Where-Object MainWindowHandle -ne 0 |
      ForEach-Object { [void]$_.CloseMainWindow() }

    $deadline = [DateTime]::UtcNow.AddSeconds(15)
    do {
      $remaining = @(Get-DesktopProcess)
      if (!$remaining.Count) { exit 0 }
      Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)

    if ($env:CE_FORCE_RESTART -ne '1') { exit 2 }
    $remaining = @(Get-DesktopProcess)
    if (!$remaining.Count) { exit 0 }
    Assert-SingleDesktop $remaining
    $remaining | Stop-Process -ErrorAction SilentlyContinue

    $deadline = [DateTime]::UtcNow.AddSeconds(5)
    do {
      if (!@(Get-DesktopProcess).Count) { exit 0 }
      Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)
    exit 4
  `;
  try {
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
      env: { ...process.env, CE_RESTART_EXE: executable, CE_FORCE_RESTART: force ? '1' : '0' },
      windowsHide: true,
      timeout: 25000
    });
  } catch (error) {
    if (error.code === 2) {
      const stillRunning = new Error('Codex 在关闭窗口后仍在后台运行。');
      stillRunning.code = 'CE_DESKTOP_STILL_RUNNING';
      throw stillRunning;
    }
    if (error.code === 3) throw new Error('检测到多个独立的 Codex 实例。请退出需要重启的实例后再运行启动器。');
    if (error.code === 4) throw new Error('Codex 后台进程未退出。请从系统托盘退出后再运行启动器。');
    throw error;
  }
}
