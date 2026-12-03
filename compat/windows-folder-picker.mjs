import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const run=promisify(execFile);
const script=`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class CodexEnhancerFolderPicker
{
    // Declarations follow the Windows SDK vtable order through GetResult.
    [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IFileDialog
    {
        [PreserveSig] int Show(IntPtr owner);
        void SetFileTypes(uint count, IntPtr filters);
        void SetFileTypeIndex(uint index);
        void GetFileTypeIndex(out uint index);
        void Advise(IntPtr events, out uint cookie);
        void Unadvise(uint cookie);
        void SetOptions(uint options);
        void GetOptions(out uint options);
        void SetDefaultFolder(IShellItem folder);
        void SetFolder(IShellItem folder);
        void GetFolder(out IShellItem folder);
        void GetCurrentSelection(out IShellItem item);
        void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string name);
        void GetFileName(out IntPtr name);
        void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
        void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string label);
        void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string label);
        void GetResult(out IShellItem item);
    }

    [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellItem
    {
        void BindToHandler(IntPtr context, ref Guid handler, ref Guid iid, out IntPtr result);
        void GetParent(out IShellItem parent);
        void GetDisplayName(uint kind, out IntPtr name);
    }

    [ComImport, Guid("dc1c5a9c-e88a-4dde-a5a1-60f82a20aef7")]
    private class FileOpenDialog {}

    [DllImport("shell32.dll")]
    private static extern int SHGetKnownFolderItem(ref Guid id, uint flags, IntPtr token,
        ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IShellItem item);

    private const uint PickFolders = 0x20;
    private const uint ForceFileSystem = 0x40;
    private const uint PathMustExist = 0x800;
    private const uint DontAddToRecent = 0x02000000;
    private const uint FileSystemPath = 0x80058000;
    private const int Cancelled = unchecked((int)0x800704C7);

    public static string Choose(IntPtr owner)
    {
        var dialog = (IFileDialog)new FileOpenDialog();
        IShellItem computerFolder = null;
        IShellItem selected = null;
        IntPtr path = IntPtr.Zero;
        try
        {
            uint options;
            dialog.GetOptions(out options);
            dialog.SetOptions(options | PickFolders | ForceFileSystem | PathMustExist | DontAddToRecent);
            dialog.SetTitle("CodexEnhancer");
            var computer = new Guid("0ac0837c-bbf8-452a-850d-79d08e667ca7");
            var shellItem = typeof(IShellItem).GUID;
            if (SHGetKnownFolderItem(ref computer, 0, IntPtr.Zero, ref shellItem, out computerFolder) >= 0)
                dialog.SetFolder(computerFolder);

            int status = dialog.Show(owner);
            if (status == Cancelled) return null;
            Marshal.ThrowExceptionForHR(status);
            dialog.GetResult(out selected);
            selected.GetDisplayName(FileSystemPath, out path);
            return Marshal.PtrToStringUni(path);
        }
        finally
        {
            if (path != IntPtr.Zero) Marshal.FreeCoTaskMem(path);
            if (selected != null) Marshal.ReleaseComObject(selected);
            if (computerFolder != null) Marshal.ReleaseComObject(computerFolder);
            Marshal.ReleaseComObject(dialog);
        }
    }
}
'@

# The sidecar has no visible window. Keep the dialog above Codex.
$owner = New-Object Windows.Forms.Form
try {
    $owner.StartPosition = 'CenterScreen'
    $owner.ShowInTaskbar = $false
    $owner.Opacity = 0
    $owner.TopMost = $true
    $owner.Show()
    $owner.Activate()
    $path = [CodexEnhancerFolderPicker]::Choose($owner.Handle)
    if ($null -ne $path) { [Console]::Write($path) }
} finally {
    $owner.Dispose()
}
`;

export async function chooseWindowsFolder(){
  const command=Buffer.from(script,'utf16le').toString('base64');
  const {stdout}=await run('powershell.exe',['-NoProfile','-NonInteractive','-STA','-EncodedCommand',command],{
    windowsHide:true,
    timeout:590000
  }).catch(error=>{throw new Error('Cannot open Windows folder picker',{cause:error});});
  return stdout;
}
