<#
  Mở bảng điều khiển demo tấn công (http://127.0.0.1:7070) bằng một cú nhấp.

  Cách dùng:
    - Nhấp đúp lối tắt "Demo tấn công Atalier" ngoài Desktop, hoặc bấm Ctrl+Alt+T.
    - Đóng cửa sổ PowerShell của tool (hoặc bấm Ctrl+C trong đó) là tắt tool.
    - Bấm lại lối tắt khi tool đang chạy: chỉ mở lại trang trong trình duyệt.
    - Tạo lại lối tắt ngoài Desktop (ví dụ sau khi chuyển thư mục dự án):
        powershell -NoProfile -ExecutionPolicy Bypass -File tools\attack-demo\start-demo.ps1 -CreateShortcut
#>
param(
  [switch]$CreateShortcut, # tạo hoặc cập nhật lối tắt ngoài Desktop rồi thoát
  [switch]$NoBrowser       # không mở trình duyệt (dùng khi kiểm tra)
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Port = 7070
$Url = "http://127.0.0.1:$Port"
$ScriptPath = $MyInvocation.MyCommand.Path
$ToolDir = Split-Path -Parent $ScriptPath
$ShortcutName = 'Demo tấn công Atalier.lnk'
$HotkeyCode = [int16]0x0654 # Ctrl+Alt+T: (HOTKEYF_CONTROL | HOTKEYF_ALT) << 8 | 'T'

if ($CreateShortcut) {
  # WScript.Shell đổi ký tự tiếng Việt thành "?", nên dùng thẳng IShellLinkW (Unicode) của Windows.
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
namespace AtalierDemo {
  [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
  interface IShellLinkW {
    void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int max, IntPtr findData, uint flags);
    void GetIDList(out IntPtr pidl);
    void SetIDList(IntPtr pidl);
    void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder name, int max);
    void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string name);
    void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder dir, int max);
    void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string dir);
    void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder args, int max);
    void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string args);
    void GetHotkey(out short hotkey);
    void SetHotkey(short hotkey);
    void GetShowCmd(out int showCmd);
    void SetShowCmd(int showCmd);
    void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int max, out int index);
    void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
    void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, uint reserved);
    void Resolve(IntPtr hwnd, uint flags);
    void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
  }
  [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
  class ShellLink {}
  public static class Shortcut {
    public static void Save(string lnk, string target, string args, string dir, string description, short hotkey, string icon, int iconIndex) {
      var link = (IShellLinkW)new ShellLink();
      link.SetPath(target);
      link.SetArguments(args);
      link.SetWorkingDirectory(dir);
      link.SetDescription(description);
      link.SetHotkey(hotkey);
      link.SetIconLocation(icon, iconIndex);
      link.SetShowCmd(1);
      ((IPersistFile)link).Save(lnk, true);
    }
  }
}
'@
  $lnkPath = Join-Path ([Environment]::GetFolderPath('Desktop')) $ShortcutName
  [AtalierDemo.Shortcut]::Save(
    $lnkPath,
    "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe",
    "-NoProfile -ExecutionPolicy Bypass -File `"$ScriptPath`"",
    $ToolDir,
    "Mở bảng điều khiển demo tấn công ($Url)",
    $HotkeyCode,
    "$env:SystemRoot\System32\imageres.dll",
    100) # khiên đỏ có dấu X
  Write-Host "Đã tạo lối tắt: $lnkPath (phím tắt Ctrl+Alt+T)"
  exit 0
}

try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
try { $Host.UI.RawUI.WindowTitle = 'Demo tấn công Atalier - đóng cửa sổ này để tắt tool' } catch {}

function Test-DemoRunning {
  # Chỉ tính là đang chạy khi đúng tool này trả lời, không phải chương trình khác chiếm cổng 7070.
  try {
    $r = Invoke-WebRequest -Uri "$Url/api/targets" -UseBasicParsing -TimeoutSec 2
    return ($r.StatusCode -eq 200 -and $r.Content -match 'atalier\.click')
  } catch {
    return $false
  }
}

function Wait-Close([string]$message) {
  Write-Host $message -ForegroundColor Red
  Read-Host 'Bấm Enter để đóng cửa sổ'
}

if (Test-DemoRunning) {
  Write-Host 'Tool demo tấn công đang chạy ở cửa sổ khác, chỉ mở lại trang.'
  if (-not $NoBrowser) { Start-Process $Url }
  Start-Sleep -Seconds 2
  exit 0
}

$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $node) {
  Wait-Close 'Không tìm thấy Node.js. Cài Node.js 20 trở lên (https://nodejs.org) rồi thử lại.'
  exit 1
}

if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) {
  Wait-Close "Cổng $Port đang bị một chương trình khác dùng. Tắt chương trình đó rồi thử lại."
  exit 1
}

Write-Host 'Đang khởi động tool demo tấn công...'
$proc = Start-Process -FilePath $node.Source -ArgumentList 'server.js' -WorkingDirectory $ToolDir -NoNewWindow -PassThru
$null = $proc.Handle

$ready = $false
for ($i = 0; $i -lt 50 -and -not $proc.HasExited; $i++) {
  if (Test-DemoRunning) { $ready = $true; break }
  Start-Sleep -Milliseconds 300
}

if ($ready) {
  if (-not $NoBrowser) { Start-Process $Url }
  Write-Host ''
  Write-Host "Tool đang chạy tại $Url" -ForegroundColor Green
  Write-Host 'Đóng cửa sổ này (hoặc bấm Ctrl+C) để tắt tool.'
} elseif (-not $proc.HasExited) {
  Write-Host "Tool khởi động chậm. Khi thấy dòng 'Bảng điều khiển demo tấn công', mở $Url trong trình duyệt." -ForegroundColor Yellow
}

$proc.WaitForExit()
if (-not $ready) {
  Wait-Close 'Tool không khởi động được, xem thông báo lỗi phía trên.'
}
