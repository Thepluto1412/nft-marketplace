<#
  Cài sao lưu lên Google Drive cho Atalier. Chạy MỘT lần trên máy Windows của bạn, ở thư mục gốc repo:
      .\deploy\setup-drive-backup.ps1
  Cần trước: rclone (winget install --id Rclone.Rclone -e) và ssh vào VPS bằng khóa như các script khác.

  Script làm 5 việc:
    1. hỏi Client ID và Client secret của OAuth client "Desktop app" bạn tạo trong Google Cloud
       (client dùng chung của rclone hay bị Google chặn với lỗi 403 rate_limit_exceeded);
    2. mở trình duyệt để bạn cho phép ứng dụng đó ghi vào Google Drive (chỉ các file do nó tạo);
    3. tạo mật khẩu giải mã ngẫu nhiên và hiện MỘT lần để bạn lưu lại;
    4. ghi mật khẩu và cấu hình Drive lên VPS qua ssh (không lưu lại trên máy này);
    5. thử kết nối Google Drive từ VPS.
  Không có bí mật nào nằm trong file này, và quyền Google nhận được không bao giờ in ra màn hình.
#>
param(
    [string]$Server = '', # để trống thì đọc địa chỉ VPS từ deploy\vps.local
    [string]$RcloneImage = 'rclone/rclone:1.76.1',
    [string]$StatusFile = '',
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)

function Write-Status([string]$Text) {
    # Chỉ ghi tiến độ (không bao giờ ghi mật khẩu hay token) để người hỗ trợ theo dõi.
    if ($StatusFile) { Add-Content -LiteralPath $StatusFile -Value ("{0:HH:mm:ss} {1}" -f (Get-Date), $Text) -Encoding UTF8 }
}

function Stop-Setup([string]$Message) {
    Write-Host ''
    Write-Host "LỖI: $Message" -ForegroundColor Red
    Write-Status "LOI: $Message"
    exit 1
}

Write-Status 'bat dau'

if (-not $Server) {
    try { $Server = & (Join-Path $PSScriptRoot 'vps-host.ps1') } catch { Stop-Setup $_.Exception.Message }
}

# 1. Tìm rclone. winget thêm thư mục của rclone vào PATH trong registry, nên cửa sổ mở trước khi cài
#    chưa thấy: đọc lại PATH từ registry, rồi tìm thêm trong thư mục cài của winget.
$rclone = $null
$env:Path = @([Environment]::GetEnvironmentVariable('Path', 'Machine'), [Environment]::GetEnvironmentVariable('Path', 'User'), $env:Path) -join ';'
$cmd = Get-Command rclone -ErrorAction SilentlyContinue
if ($cmd) { $rclone = $cmd.Source }
if (-not $rclone) {
    $candidates = @(
        (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\rclone.exe')
    )
    $packages = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
    if (Test-Path $packages) {
        $candidates += Get-ChildItem -Path $packages -Filter 'Rclone.Rclone_*' -Directory -ErrorAction SilentlyContinue |
            ForEach-Object { Get-ChildItem -Path $_.FullName -Filter 'rclone.exe' -Recurse -File -ErrorAction SilentlyContinue } |
            Sort-Object LastWriteTime -Descending | ForEach-Object { $_.FullName }
    }
    $rclone = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
}
if (-not $rclone) { Stop-Setup 'Chưa có rclone. Chạy: winget install --id Rclone.Rclone -e   rồi chạy lại script này.' }
Write-Status 'rclone: co'

# 2. Kiểm tra ssh và trạng thái cài đặt trên VPS.
$state = (& ssh -o BatchMode=yes -o ConnectTimeout=20 $Server 'test -d /opt/nft-marketplace/deploy || exit 3; if [ -f /etc/nft-marketplace/backup-passphrase ]; then echo DA_CAI; else echo CHUA_CAI; fi') 2>$null
if ($LASTEXITCODE -ne 0) { Stop-Setup "Không ssh được vào $Server (mã lỗi $LASTEXITCODE)." }
if (($state -join '') -match 'DA_CAI' -and -not $Force) {
    Stop-Setup 'VPS đã có mật khẩu sao lưu. Muốn cài lại (các bản cũ trên Drive vẫn cần mật khẩu cũ) thì chạy lại với -Force.'
}
Write-Status 'ssh: duoc'

# 3. OAuth client riêng (loại "Desktop app"). Client dùng chung của rclone bị Google giới hạn
#    (lỗi 403 rate_limit_exceeded), nên dùng client của chính dự án Google Cloud của bạn.
Write-Host ''
Write-Host 'Cần OAuth client loại "Desktop app" trong Google Cloud (xem mục Sao lưu lên Google Drive trong docs/DEPLOY.md).' -ForegroundColor Cyan
$clientId = (Read-Host 'Dán Client ID (kết thúc bằng .apps.googleusercontent.com)').Trim()
if ($clientId -notmatch '^[0-9]+-[0-9a-z]+\.apps\.googleusercontent\.com$') { Stop-Setup 'Client ID không đúng dạng. Chưa ghi gì lên VPS.' }
$secureSecret = Read-Host 'Dán Client secret (không hiện chữ)' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureSecret)
try { $clientSecret = ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
$secureSecret = $null
if ($clientSecret -notmatch '^[A-Za-z0-9_-]{20,100}$') { Stop-Setup 'Client secret không đúng dạng. Chưa ghi gì lên VPS.' }
Write-Status 'oauth client: da nhap (khong ghi ra day)'

# 4. Xin quyền Google Drive. Chỉ xin quyền drive.file: ứng dụng chỉ thấy các file do chính nó tạo.
#    rclone đọc tham số này bằng base64 chuẩn không đệm (đã thử: dạng base64 cho URL bị từ chối),
#    và khi nhận tham số dạng này thì trả quyền về cũng dưới dạng base64 chứ không phải JSON.
#    Vì vậy rclone chạy ở nền, kết quả ghi vào một file tạm (xóa ngay sau khi đọc) và không in ra
#    màn hình. Link gửi Google có thêm prompt=consent để Google luôn cấp refresh token, kể cả khi
#    tài khoản này đã từng cho phép ứng dụng.
function Read-Shared([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { return '' }
    try {
        $fs = [IO.File]::Open($Path, 'Open', 'Read', 'ReadWrite')
        try { return (New-Object IO.StreamReader($fs)).ReadToEnd() } finally { $fs.Dispose() }
    } catch { return '' }
}

$optionsJson = [ordered]@{ scope = 'drive.file'; client_id = $clientId; client_secret = $clientSecret } | ConvertTo-Json -Compress
$blob = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($optionsJson)).TrimEnd('=')
$optionsJson = $null
$work = Join-Path ([IO.Path]::GetTempPath()) ('atelier-drive-auth-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
$outFile = Join-Path $work 'out.txt'
$errFile = Join-Path $work 'err.txt'
$tokenJson = $null
$failure = $null
$proc = $null
try {
    do {
        $proc = Start-Process -FilePath $rclone -ArgumentList @('authorize', 'drive', $blob, '--auth-no-open-browser') -RedirectStandardOutput $outFile -RedirectStandardError $errFile -NoNewWindow -PassThru
        $null = $proc.Handle  # cần để đọc được ExitCode sau khi rclone thoát (PowerShell 5.1)

        $localUrl = $null
        for ($i = 0; $i -lt 60 -and -not $localUrl -and -not $proc.HasExited; $i++) {
            Start-Sleep -Milliseconds 500
            $m = [regex]::Match((Read-Shared $errFile), 'http://127\.0\.0\.1:53682/auth\?state=[A-Za-z0-9_-]+')
            if ($m.Success) { $localUrl = $m.Value }
        }
        if (-not $localUrl) {
            $failure = 'rclone không mở được trang cấp quyền trên máy (cổng 53682 có thể đang bị một rclone khác dùng). Chưa ghi gì lên VPS.'
            break
        }

        # Hỏi trang cấp quyền của rclone xem nó chuyển sang link Google nào, rồi thêm prompt=consent.
        $req = [Net.HttpWebRequest]::Create($localUrl)
        $req.AllowAutoRedirect = $false
        $req.Proxy = $null
        $req.Timeout = 15000
        $resp = $req.GetResponse()
        $googleUrl = $resp.Headers['Location']
        $resp.Close()
        if ($googleUrl -notmatch '^https://accounts\.google\.com/') {
            $failure = 'rclone không trả về link cấp quyền của Google. Chưa ghi gì lên VPS.'
            break
        }
        if ($googleUrl -notmatch '[?&]prompt=') { $googleUrl += '&prompt=consent' }

        Write-Host ''
        Write-Host 'Trình duyệt sẽ mở trang của Google:' -ForegroundColor Cyan
        Write-Host '  1. Chọn tài khoản Google sẽ chứa bản sao lưu.'
        Write-Host '  2. Google hỏi Atalier muốn truy cập Google Drive: bấm Tiếp tục / Cho phép.'
        Write-Host '     Ứng dụng chỉ thấy các file do chính nó tạo. Đừng bấm Hủy.'
        Write-Host '     (Nếu Google báo chưa xác minh ứng dụng: bấm "Nâng cao" rồi "Đi tới Atalier".)'
        Write-Host '  3. Thấy chữ "Success" thì đóng tab đó và quay lại cửa sổ này.'
        Write-Host ''
        Write-Host 'Nếu trình duyệt không tự mở, chép link sau vào trình duyệt:'
        Write-Host $googleUrl
        Write-Host ''
        Write-Host 'Đang chờ bạn cấp quyền (tối đa 15 phút)...' -ForegroundColor Cyan
        Start-Process $googleUrl
        Write-Status 'google: da mo trang cap quyen, dang cho'

        if (-not $proc.WaitForExit(15 * 60 * 1000)) {
            $failure = 'Quá 15 phút chưa cấp quyền. Chưa ghi gì lên VPS; chạy lại script.'
            break
        }
        if ($proc.ExitCode -ne 0) {
            $hint = ''
            if ((Read-Shared $errFile) -match 'access_denied') { $hint = ' Google báo bị từ chối (có thể đã bấm Hủy).' }
            $failure = "rclone authorize lỗi (mã $($proc.ExitCode)).$hint Chưa ghi gì lên VPS."
            break
        }

        $outText = Read-Shared $outFile
        $m = [regex]::Match($outText, '--->\s*\r?\n(?<p>[\s\S]+?)\r?\n\s*<---End paste')
        $outText = $null
        if (-not $m.Success) {
            $failure = 'Không đọc được kết quả cấp quyền của rclone. Chưa ghi gì lên VPS.'
            break
        }
        $payload = $m.Groups['p'].Value.Trim()
        $m = $null
        $hasRefresh = $false
        try {
            if ($payload.StartsWith('{')) {
                $tokenJson = $payload
            } else {
                # base64 chuẩn không đệm: thêm dấu = cho đủ bội số 4 trước khi giải mã.
                $b64 = $payload -replace '\s', ''
                switch ($b64.Length % 4) { 2 { $b64 += '==' } 3 { $b64 += '=' } }
                $decoded = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b64))
                $tokenJson = [string](($decoded | ConvertFrom-Json).token)
                $decoded = $null
                $b64 = $null
            }
            $tokenJson = ($tokenJson -replace '[\r\n]', '').Trim()
            $hasRefresh = [bool](($tokenJson | ConvertFrom-Json).refresh_token)
        } catch {
            $tokenJson = $null
        }
        $payload = $null
        if (-not $tokenJson) {
            $failure = 'Quyền Google trả về không đọc được. Chưa ghi gì lên VPS.'
            break
        }
        if (-not $hasRefresh) {
            $tokenJson = $null
            $failure = 'Google không cấp refresh token. Chưa ghi gì lên VPS.'
            break
        }
    } while ($false)
} catch {
    $tokenJson = $null
    $failure = "Lỗi khi xin quyền Google: $($_.Exception.Message) Chưa ghi gì lên VPS."
} finally {
    if ($proc -and -not $proc.HasExited) { try { $proc.Kill() } catch { } }
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
if ($failure) { Stop-Setup $failure }
Write-Status 'google: da cap quyen drive.file'

# 5. Tạo mật khẩu giải mã (sau khi đã có quyền Google, để lỗi cấp quyền không làm phí một mật khẩu): 30 ký tự ngẫu nhiên (150 bit), bỏ các ký tự dễ nhầm 0/O/1/I.
$alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
$bytes = New-Object byte[] 30
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$rng.Dispose()
$chars = foreach ($b in $bytes) { $alphabet[$b % 32] }
$groups = for ($i = 0; $i -lt 30; $i += 5) { -join $chars[$i..($i + 4)] }
$passphrase = $groups -join '-'

Write-Host ''
Write-Host '=== MẬT KHẨU GIẢI MÃ BẢN SAO LƯU (chỉ hiện MỘT lần) ===' -ForegroundColor Yellow
Write-Host ''
Write-Host "      $passphrase" -ForegroundColor Green
Write-Host ''
Write-Host 'Lưu ngay vào trình quản lý mật khẩu, hoặc ghi ra giấy và cất kỹ.'
Write-Host 'Mất mật khẩu này thì KHÔNG mở được các bản sao lưu trên Google Drive.'
Write-Host ''
$ok = $false
for ($try = 1; $try -le 3; $try++) {
    $answer = Read-Host 'Đã lưu xong? Gõ lại 5 ký tự của nhóm CUỐI CÙNG để xác nhận'
    if ($answer.Trim().ToUpperInvariant() -eq $groups[-1]) { $ok = $true; break }
    Write-Host 'Chưa đúng, hãy xem lại nhóm cuối cùng.' -ForegroundColor Yellow
}
if (-not $ok) { Stop-Setup 'Chưa xác nhận được mật khẩu. Chưa ghi gì lên VPS; chạy lại script (sẽ hỏi quyền Google lại và tạo mật khẩu mới).' }
Clear-Host
Write-Status 'mat khau: da xac nhan (khong ghi ra day)'

# 6. Ghi lên VPS qua ssh (stdin), quyền chỉ root đọc. Bỏ ký tự CR do PowerShell thêm vào.
#    rclone trên VPS cần cả client_id và client_secret để tự làm mới quyền truy cập.
$config = "[atelier-drive]`ntype = drive`nclient_id = $clientId`nclient_secret = $clientSecret`nscope = drive.file`ntoken = $tokenJson`n"
$config | & ssh -o BatchMode=yes -o ConnectTimeout=20 $Server "umask 077; mkdir -p /etc/nft-marketplace/rclone && tr -d '\r' > /etc/nft-marketplace/rclone/rclone.conf"
if ($LASTEXITCODE -ne 0) { Stop-Setup "Không ghi được cấu hình rclone lên VPS (mã $LASTEXITCODE)." }
$passphrase | & ssh -o BatchMode=yes -o ConnectTimeout=20 $Server "umask 077; mkdir -p /etc/nft-marketplace && tr -d '\r\n' > /etc/nft-marketplace/backup-passphrase"
if ($LASTEXITCODE -ne 0) { Stop-Setup "Không ghi được mật khẩu lên VPS (mã $LASTEXITCODE)." }
$passphrase = $null
$config = $null
$tokenJson = $null
$clientSecret = $null
$blob = $null
Write-Status 'vps: da ghi mat khau va cau hinh rclone (chi root doc)'

# 7. Thử kết nối Google Drive từ VPS: tạo thư mục Atelier-backups rồi liệt kê.
Write-Host 'Đang thử kết nối Google Drive từ VPS...' -ForegroundColor Cyan
$check = (& ssh -o BatchMode=yes -o ConnectTimeout=20 $Server "docker run --rm --name nft-marketplace-rclone-setup -v /etc/nft-marketplace/rclone:/config/rclone $RcloneImage mkdir atelier-drive:Atelier-backups -q && docker run --rm --name nft-marketplace-rclone-setup-ls -v /etc/nft-marketplace/rclone:/config/rclone $RcloneImage lsd atelier-drive: -q && echo DRIVE_OK") 2>&1
if (($check -join "`n") -notmatch 'DRIVE_OK') {
    Stop-Setup 'VPS chưa kết nối được Google Drive. Báo lại để kiểm tra.'
}
Write-Status 'drive: ket noi duoc, da co thu muc Atelier-backups'

Write-Host ''
Write-Host 'Xong. VPS đã kết nối được Google Drive (thư mục Atelier-backups).' -ForegroundColor Green
Write-Host 'Từ giờ mỗi lần sao lưu lúc 03:15 sẽ có thêm một bản đã mã hóa trên Drive, giữ 30 ngày.'
Write-Host 'Báo lại để chạy thử một lần gửi lên và khôi phục.'
Write-Status 'XONG'
