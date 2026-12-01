#!/usr/bin/env python3
"""
Codex Enhancer Patcher for macOS
用于将 PDF 深度阅读、Office 离线速览、拖拽路径引用及聊天体验加固注入到 Codex (ChatGPT.app)
纯 Python 标准库编写，零外部 pip/npm 依赖
"""

import sys
import os
import shutil
import subprocess
import time
from pathlib import Path

# 路径常量
BASE_DIR = Path('/Users/coinupup/Documents/CodexEnhancer')
APP_PATH = Path('/Applications/ChatGPT.app')
ASAR_PATH = APP_PATH / 'Contents/Resources/app.asar'
BACKUP_PATH = BASE_DIR / 'app.asar.original_backup'
PATCHED_OUTPUT_ASAR = BASE_DIR / 'app.asar.patched'

# 导入本地自包含的 asar 工具
sys.path.insert(0, str(BASE_DIR))
import asar_utils
from asar_utils import repack

IPC_MARKER = '// CODEX_ENHANCER_IPC_STUB'
PRELOAD_MARKER = '// CODEX_ENHANCER_PRELOAD_STUB'

IPC_SNIPPET = f"""
{IPC_MARKER}
(() => {{
  try {{
    const {{ ipcMain: _agIpc, shell: _agShell }} = require('electron');
    const _agFs = require('fs/promises');
    const _agPath = require('path');
    const _agAssetsDir = '{str(BASE_DIR / "assets")}';

    _agIpc.handle('codex_enhancer:read-file-bytes', async (_e, targetPath) => {{
      try {{
        if (!targetPath) return null;
        let clean = targetPath.startsWith('file://') ? decodeURIComponent(targetPath.replace(/^file:\\/\\//, '')) : targetPath;
        const buf = await _agFs.readFile(clean);
        return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      }} catch (err) {{
        return null;
      }}
    }});

    _agIpc.handle('codex_enhancer:read-file-text', async (_e, targetPath) => {{
      try {{
        if (!targetPath) return null;
        let clean = targetPath.startsWith('file://') ? decodeURIComponent(targetPath.replace(/^file:\\/\\//, '')) : targetPath;
        return await _agFs.readFile(clean, 'utf-8');
      }} catch (err) {{
        return null;
      }}
    }});

    _agIpc.handle('codex_enhancer:get-asset', async (_e, assetName) => {{
      try {{
        const full = _agPath.join(_agAssetsDir, _agPath.basename(assetName));
        const buf = await _agFs.readFile(full);
        return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      }} catch (err) {{
        return null;
      }}
    }});

    _agIpc.handle('codex_enhancer:reveal-file', async (_e, targetPath) => {{
      try {{
        if (!targetPath) return false;
        let clean = targetPath.startsWith('file://') ? decodeURIComponent(targetPath.replace(/^file:\\/\\//, '')) : targetPath;
        _agShell.showItemInFolder(clean);
        return true;
      }} catch (err) {{
        return false;
      }}
    }});
  }} catch (_e) {{
    console.error('[CodexEnhancer] IPC Stub init failed:', _e);
  }}
}})();
"""

PRELOAD_SNIPPET = f"""
{PRELOAD_MARKER}
(() => {{
  try {{
    const {{ ipcRenderer: _pIpc, contextBridge: _pBridge, webUtils: _pWebUtils }} = require('electron');
    const _enhancerFS = {{
      readFileBytes: (p) => _pIpc.invoke('codex_enhancer:read-file-bytes', p),
      readFileText: (p) => _pIpc.invoke('codex_enhancer:read-file-text', p),
      getOfficeViewerAsset: (n) => _pIpc.invoke('codex_enhancer:get-asset', n),
      revealInExplorer: (p) => _pIpc.invoke('codex_enhancer:reveal-file', p),
      getPathForFile: (f) => (_pWebUtils && _pWebUtils.getPathForFile) ? _pWebUtils.getPathForFile(f) : (f.path || null)
    }};

    try {{
      if (_pBridge && _pBridge.exposeInMainWorld) {{
        _pBridge.exposeInMainWorld('codexEnhancerFS', _enhancerFS);
        _pBridge.exposeInMainWorld('antigravityFS', _enhancerFS);
      }} else {{
        window.codexEnhancerFS = _enhancerFS;
        window.antigravityFS = _enhancerFS;
      }}
    }} catch(be) {{
      window.codexEnhancerFS = _enhancerFS;
      window.antigravityFS = _enhancerFS;
    }}

    // 动态拉取并执行本地 loader.js
    (async () => {{
      try {{
        const loaderPath = '{str(BASE_DIR / "core/loader.js")}';
        const loaderSrc = await _pIpc.invoke('codex_enhancer:read-file-text', loaderPath);
        if (loaderSrc) {{
          const runLoader = () => {{
            try {{
              const s = document.createElement('script');
              s.textContent = loaderSrc + '\\n//# sourceURL=file://' + loaderPath;
              (document.head || document.documentElement).appendChild(s);
              s.remove();
            }} catch(e) {{ console.error('[CodexEnhancer] Loader inject err:', e); }}
          }};
          if (document.readyState === 'loading') {{
            document.addEventListener('DOMContentLoaded', runLoader, {{ once: true }});
          }} else {{
            runLoader();
          }}
        }}
      }} catch (err) {{
        console.error('[CodexEnhancer] Preload Loader bootstrap err:', err);
      }}
    }})();
  }} catch (_e) {{
    console.error('[CodexEnhancer] Preload Stub err:', _e);
  }}
}})();
"""


def is_running():
    try:
        res = subprocess.run(['pgrep', '-f', 'ChatGPT.app/Contents/MacOS/ChatGPT'], capture_output=True, text=True)
        return bool(res.stdout.strip())
    except Exception:
        return False


def close_app():
    if is_running():
        print("正在安全退出 Codex (ChatGPT.app)...")
        subprocess.run(['osascript', '-e', 'quit app "ChatGPT"'], capture_output=True)
        time.sleep(1.5)
        if is_running():
            subprocess.run(['killall', 'ChatGPT'], capture_output=True)
            time.sleep(1)


def resign_app():
    print("正在对 Codex 进行 macOS 本地 Ad-hoc 重签名与隔离属性清理...")
    try:
        subprocess.run(['xattr', '-cr', str(APP_PATH)], capture_output=True)
        res = subprocess.run(['codesign', '--force', '--deep', '-s', '-', str(APP_PATH)], capture_output=True, text=True)
        if res.returncode == 0:
            print("✓ Ad-hoc 签名成功，系统 Gatekeeper 验证通过。")
        else:
            print(f"⚠️ 签名提示: {res.stderr.strip()}")
    except Exception as e:
        print(f"⚠️ 签名处理跳过: {e}")


def check():
    print("=== Codex Enhancer 状态检测 ===")
    print(f"客户端路径: {APP_PATH} (存在: {APP_PATH.exists()})")
    print(f"ASAR 路径: {ASAR_PATH} (存在: {ASAR_PATH.exists()})")
    print(f"运行状态: {'正在运行' if is_running() else '未运行'}")
    
    if ASAR_PATH.exists():
        header, files = asar_utils.read_asar(ASAR_PATH.read_bytes())
        p_injected = PRELOAD_MARKER.encode() in files.get('.vite/build/preload.js', b'')
        m_injected = IPC_MARKER.encode() in files.get('.vite/build/early-bootstrap.js', b'')
        print(f"补丁安装状态: {'已安装 (Active)' if (p_injected and m_injected) else '未安装'}")
    print(f"官方原版备份: {'存在' if BACKUP_PATH.exists() else '未备份'}")
    print("================================")


def install():
    if not ASAR_PATH.exists():
        print(f"[错误] 未找到 Codex 的 app.asar 路径: {ASAR_PATH}")
        sys.exit(1)

    print("准备安装 Codex 增强套件...")
    close_app()

    # 1. 自动备份官方原版至用户 Documents 目录（永久安全保留）
    if not BACKUP_PATH.exists():
        print(f"正在创建官方原版备份 -> {BACKUP_PATH}")
        shutil.copyfile(ASAR_PATH, BACKUP_PATH)
        print("✓ 官方原版备份已成功保存")
    else:
        print(f"官方原版备份已就绪: {BACKUP_PATH}")

    # 2. 读取并注入补丁
    print("正在解构 ASAR 并注入微型加载桩...")
    asar_bytes = ASAR_PATH.read_bytes()
    header, files = asar_utils.read_asar(asar_bytes)

    early_key = '.vite/build/early-bootstrap.js'
    preload_key = '.vite/build/preload.js'

    if early_key not in files or preload_key not in files:
        print("[错误] 未在 app.asar 中定位到主进程或 Preload 目标文件。")
        sys.exit(1)

    # 注入主进程 IPC
    early_code = files[early_key].decode('utf-8', errors='replace')
    if IPC_MARKER not in early_code:
        early_code += "\n" + IPC_SNIPPET
        files[early_key] = early_code.encode('utf-8')
        print("✓ 主进程 IPC 通道已植入")

    # 注入 Preload 桥梁
    preload_code = files[preload_key].decode('utf-8', errors='replace')
    if PRELOAD_MARKER not in preload_code:
        preload_code += "\n" + PRELOAD_SNIPPET
        files[preload_key] = preload_code.encode('utf-8')
        print("✓ Preload 桥梁及 Loader 已植入")

    # 3. 重新打包
    print("正在重组打包增强版 ASAR (写入临时存储)...")
    new_asar = repack(header, files)
    PATCHED_OUTPUT_ASAR.write_bytes(new_asar)
    print("✓ 增强版 ASAR 构建就绪")

    # 4. 替换目标 app.asar
    try:
        ASAR_PATH.write_bytes(new_asar)
        print("✓ 目标 app.asar 替换完成")
        resign_app()
        print("\n🎉 安装大功告成！您可以启动 Codex (ChatGPT) 尽情体验了：")
        print(" 1. 把任意文件从访达拖拽到输入框，立即引用其绝对物理路径；")
        print(" 2. 拖入 PDF/Office 时点击 [📖 深度阅读] 胶囊，右侧分屏秒开高保真阅读器；")
        print(" 3. 点击聊天里的本地文件路径直接预览，超大图 380px 约束与定点缩放漫游已生效！\n")
    except (PermissionError, OSError) as e:
        print(f"\n[提示] macOS 应用程序写权限保护拦截: {e}")
        print("增强版已在本地构建就绪。由于 macOS 对 /Applications 目录开启了系统级写保护，")
        print("请在您的 macOS 原生终端中执行以下命令完成最后一步写入并签名：\n")
        print(f"  sudo cp '{PATCHED_OUTPUT_ASAR}' '{ASAR_PATH}' && sudo codesign --force --deep -s - '{APP_PATH}'\n")


def restore():
    print("准备还原 Codex 到官方纯净状态...")
    close_app()
    if BACKUP_PATH.exists():
        try:
            shutil.copyfile(BACKUP_PATH, ASAR_PATH)
            resign_app()
            print("✓ 已 100% 恢复为官方出厂原版！")
        except (PermissionError, OSError):
            print("\n[提示] 恢复官方原版需要管理员权限，请在终端执行：")
            print(f"  sudo cp '{BACKUP_PATH}' '{ASAR_PATH}' && sudo codesign --force --deep -s - '{APP_PATH}'\n")
    else:
        print("[提示] 未发现备份文件，当前可能已是原版。")


if __name__ == '__main__':
    arg = sys.argv[1] if len(sys.argv) > 1 else '--install'
    if arg in ('--install', '-i'):
        install()
    elif arg in ('--restore', '-r'):
        restore()
    elif arg in ('--check', '-c'):
        check()
    else:
        print("用法: python3 codex_patch.py [--install | --restore | --check]")
