<#
  Mở MongoDB Compass xem database của atalier.click ở chế độ CHỈ ĐỌC, qua đường hầm SSH.

  Cách dùng:
    - Nhấp đúp lối tắt "Database Atalier (Compass)" ngoài Desktop.
    - Giữ cửa sổ PowerShell này mở trong lúc xem. Đóng cửa sổ (hoặc bấm Ctrl+C) là ngắt kết nối.
    - Tạo lại lối tắt ngoài Desktop (ví dụ sau khi chuyển thư mục dự án):
        powershell -NoProfile -ExecutionPolicy Bypass -File tools\db-compass\start-compass.ps1 -CreateShortcut

  Cách hoạt động: MongoDB của web không mở cổng ra Internet. Script hỏi VPS địa chỉ nội bộ của
  container mongo và mật khẩu user chỉ đọc compass_readonly (tạo bằng deploy/compass-user.sh),
  mở đường hầm SSH 127.0.0.1:27018 -> container mongo:27017, rồi mở Compass với --readOnly.
  Mật khẩu chỉ đi qua SSH và dòng lệnh của Compass: không in ra màn hình, không ghi ra file.
#>
param(
  [switch]$CreateShortcut, # tạo hoặc cập nhật lối tắt ngoài Desktop rồi thoát
  [switch]$NoCompass       # chỉ mở đường hầm, không mở Compass (dùng khi kiểm tra)
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$LocalPort = 27018
$DbName = 'nft_marketplace'
$DbUser = 'compass_readonly'
$PasswordFile = '/etc/nft-marketplace/compass-readonly-password'
$ScriptPath = $MyInvocation.MyCommand.Path
$ToolDir = Split-Path -Parent $ScriptPath
$ShortcutName = 'Database Atalier (Compass).lnk'

function Find-Compass {
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA 'MongoDBCompass\MongoDBCompass.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\MongoDB Compass\MongoDBCompass.exe'),
    (Join-Path $env:ProgramFiles 'MongoDB Compass\MongoDBCompass.exe')
  )
  foreach ($c in $candidates) {
    if (Test-Path -LiteralPath $c) { return $c }
  }
  # Bản cài .msi: tìm qua lối tắt trong Start Menu.
  $menus = @(
    (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs'),
    (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs')
  )
  $shell = New-Object -ComObject WScript.Shell
  foreach ($menu in $menus) {
    $links = Get-ChildItem -LiteralPath $menu -Recurse -Filter 'MongoDB Compass*.lnk' -ErrorAction SilentlyContinue
    foreach ($link in $links) {
      $target = $shell.CreateShortcut($link.FullName).TargetPath
      if ($target -and $target -like '*MongoDBCompass.exe' -and (Test-Path -LiteralPath $target)) { return $target }
    }
  }
  return $null
}

if ($CreateShortcut) {
  $compassExe = Find-Compass
  if (-not $compassExe) {
    Write-Host 'Chưa thấy MongoDB Compass trên máy. Cài bằng lệnh: winget install --id MongoDB.Compass.Full -e' -ForegroundColor Red
    exit 1
  }
  # WScript.Shell đổi ký tự tiếng Việt trong đường dẫn thành "?", nên dùng thẳng IShellLinkW (Unicode) của Windows.
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
namespace AtalierCompass {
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
    public static void Save(string lnk, string target, string args, string dir, string description, string icon, int iconIndex) {
      var link = (IShellLinkW)new ShellLink();
      link.SetPath(target);
      link.SetArguments(args);
      link.SetWorkingDirectory(dir);
      link.SetDescription(description);
      link.SetIconLocation(icon, iconIndex);
      link.SetShowCmd(1);
      ((IPersistFile)link).Save(lnk, true);
    }
  }
}
'@
  $lnkPath = Join-Path ([Environment]::GetFolderPath('Desktop')) $ShortcutName
  [AtalierCompass.Shortcut]::Save(
    $lnkPath,
    "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe",
    "-NoProfile -ExecutionPolicy Bypass -File `"$ScriptPath`"",
    $ToolDir,
    'Mở MongoDB Compass xem database atalier.click (chỉ đọc)',
    $compassExe,
    0) # biểu tượng của Compass
  Write-Host "Đã tạo lối tắt: $lnkPath"
  exit 0
}

try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
try { $Host.UI.RawUI.WindowTitle = 'Database Atalier (Compass) - giữ cửa sổ này mở khi xem' } catch {}

function Wait-Close([string]$message) {
  Write-Host $message -ForegroundColor Red
  Read-Host 'Bấm Enter để đóng cửa sổ'
}

function Test-Tunnel {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $async = $client.BeginConnect('127.0.0.1', $LocalPort, $null, $null)
    return ($async.AsyncWaitHandle.WaitOne(300) -and $client.Connected)
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

$compass = $null
if (-not $NoCompass) {
  $compass = Find-Compass
  if (-not $compass) {
    Wait-Close 'Chưa thấy MongoDB Compass trên máy. Cài bằng lệnh: winget install --id MongoDB.Compass.Full -e'
    exit 1
  }
}

$ssh = Get-Command ssh.exe -ErrorAction SilentlyContinue
if (-not $ssh) {
  Wait-Close 'Không tìm thấy ssh.exe (OpenSSH Client của Windows).'
  exit 1
}

try {
  $Vps = & (Join-Path $ToolDir '..\..\deploy\vps-host.ps1')
} catch {
  Wait-Close $_.Exception.Message
  exit 1
}

Write-Host 'Đang lấy thông tin kết nối từ VPS...'
# Một lần SSH, nhận 2 dòng: IP nội bộ của container mongo (có thể đổi khi container được tạo lại)
# và mật khẩu user chỉ đọc. Lệnh không có dấu ngoặc kép để Windows PowerShell 5.1 truyền nguyên văn.
$remote = 'cd /opt/nft-marketplace/deploy && docker inspect -f ''{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}'' $(docker compose ps -q mongo) && cat ' + $PasswordFile
$lines = @(& $ssh.Source -o BatchMode=yes -o ConnectTimeout=15 $Vps $remote)
$sshExit = $LASTEXITCODE
$ip = if ($lines.Count -ge 1) { ([string]$lines[0]).Trim().Split(' ')[0] } else { '' }
$password = if ($lines.Count -ge 2) { ([string]$lines[1]).Trim() } else { '' }
if ($sshExit -ne 0 -or $ip -notmatch '^\d{1,3}(\.\d{1,3}){3}$' -or $password -notmatch '^[0-9a-f]{32,}$') {
  Wait-Close 'Không lấy được thông tin kết nối từ VPS. Kiểm tra mạng và khóa SSH; nếu chưa tạo user chỉ đọc thì chạy deploy/compass-user.sh (xem tools/db-compass/README.md).'
  exit 1
}

$tunnel = $null
$listener = Get-NetTCPConnection -LocalPort $LocalPort -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
  $owner = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
  if (-not $owner -or $owner.ProcessName -ne 'ssh') {
    Wait-Close "Cổng $LocalPort đang bị một chương trình khác dùng. Tắt chương trình đó rồi thử lại."
    exit 1
  }
  Write-Host 'Đường hầm tới database đang mở ở cửa sổ khác, dùng lại.'
} else {
  Write-Host "Đang mở đường hầm SSH: 127.0.0.1:$LocalPort -> container mongo trên VPS..."
  $sshArgs = '-N', '-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3', '-L', "127.0.0.1:${LocalPort}:${ip}:27017", $Vps
  $tunnel = Start-Process -FilePath $ssh.Source -ArgumentList $sshArgs -NoNewWindow -PassThru
  $null = $tunnel.Handle
  $ready = $false
  for ($i = 0; $i -lt 50 -and -not $tunnel.HasExited; $i++) {
    if (Test-Tunnel) { $ready = $true; break }
    Start-Sleep -Milliseconds 300
  }
  if (-not $ready) {
    if (-not $tunnel.HasExited) { Stop-Process -Id $tunnel.Id -Force }
    Wait-Close 'Không mở được đường hầm SSH, xem thông báo lỗi phía trên.'
    exit 1
  }
}

if (-not $NoCompass) {
  # Tên đăng nhập và mật khẩu nằm trong chuỗi kết nối: Compass 1.53 tự tắt ngay khi nhận --username/--password.
  # --protectConnectionStrings che mật khẩu trên giao diện. Mật khẩu chỉ gồm chữ số hex nên không cần mã hóa URL.
  $uri = "mongodb://${DbUser}:${password}@127.0.0.1:$LocalPort/${DbName}?directConnection=true&authSource=$DbName&appName=Atalier"
  $compassArgs = $uri, '--trustedConnectionString', '--readOnly', '--protectConnectionStrings', '--no-trackUsageStatistics', '--no-enableFeedbackPanel', '--no-autoUpdates'
  $alreadyOpen = @(Get-Process -Name MongoDBCompass -ErrorAction SilentlyContinue).Count -gt 0
  Write-Host 'Đang mở MongoDB Compass...'
  $app = Start-Process -FilePath $compass -ArgumentList $compassArgs -PassThru
  $null = $app.Handle
  if (-not $alreadyOpen -and $app.WaitForExit(5000)) {
    if ($tunnel -and -not $tunnel.HasExited) { Stop-Process -Id $tunnel.Id -Force }
    Wait-Close "MongoDB Compass tắt ngay sau khi mở (mã thoát $($app.ExitCode)). Mở Compass từ menu Start để xem lỗi, rồi bấm lại lối tắt."
    exit 1
  }
  Write-Host ''
  Write-Host "Đã mở MongoDB Compass ở chế độ chỉ đọc, database $DbName." -ForegroundColor Green
  if ($alreadyOpen) {
    Write-Host 'Compass đang mở sẵn từ trước. Nếu không thấy kết nối Atalier, tắt hết cửa sổ Compass rồi bấm lại lối tắt.'
  }
}

if ($tunnel) {
  Write-Host 'Giữ cửa sổ này mở trong lúc xem database. Đóng cửa sổ (hoặc bấm Ctrl+C) để ngắt kết nối.'
  $tunnel.WaitForExit()
  Wait-Close 'Đường hầm SSH đã đóng (mất mạng hoặc VPS khởi động lại). Bấm lại lối tắt để kết nối lại.'
} else {
  Start-Sleep -Seconds 3
}
