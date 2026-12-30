param(
    [string]$Server = '', # để trống thì đọc địa chỉ VPS từ deploy\vps.local
    [string]$RemoteDir = '/var/backups/nft-marketplace',
    [string]$Dest = (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'atelier-backups'),
    [int]$Keep = 14
)

$ErrorActionPreference = 'Stop'

if (-not $Server) { $Server = & (Join-Path $PSScriptRoot 'vps-host.ps1') }

if ($Keep -lt 1) {
    Write-Error 'Tham số -Keep phải lớn hơn hoặc bằng 1.'
    exit 1
}

New-Item -ItemType Directory -Force -Path $Dest | Out-Null

$remoteCmd = "ls -1t '$RemoteDir'/atelier-*.archive.gz 2>/dev/null | head -n 1"
$latestRemote = (& ssh -o BatchMode=yes $Server $remoteCmd)
if ($LASTEXITCODE -ne 0) {
    Write-Error "Không lấy được danh sách sao lưu từ $Server (mã lỗi $LASTEXITCODE)."
    exit 1
}

$latestRemote = (($latestRemote | Select-Object -First 1) -as [string]).Trim()
if ([string]::IsNullOrWhiteSpace($latestRemote)) {
    Write-Error "Không tìm thấy bản sao lưu nào trong $RemoteDir trên $Server."
    exit 1
}

$fileName = ($latestRemote -split '/')[-1]
if ($fileName -notmatch '^atelier-[A-Za-z0-9._-]+\.archive\.gz$') {
    Write-Error "Tên file sao lưu từ máy chủ không hợp lệ: $fileName"
    exit 1
}

$localFile = Join-Path $Dest $fileName
$localShaFile = Join-Path $Dest "$fileName.sha256"

& scp -o BatchMode=yes "${Server}:${RemoteDir}/${fileName}" "${Server}:${RemoteDir}/${fileName}.sha256" "$Dest/"
if ($LASTEXITCODE -ne 0) {
    Write-Error "Tải bản sao lưu thất bại (scp mã lỗi $LASTEXITCODE)."
    exit 1
}

if (-not (Test-Path $localFile) -or -not (Test-Path $localShaFile)) {
    Write-Error "Thiếu file sau khi tải về: $fileName"
    exit 1
}

$shaLine = (Get-Content -Path $localShaFile -TotalCount 1 -Encoding ASCII).Trim()
if ($shaLine -notmatch '^([0-9a-fA-F]{64})\b') {
    Write-Error "File kiểm tra SHA-256 không đúng định dạng: $localShaFile"
    exit 1
}
$expectedHash = $Matches[1].ToLowerInvariant()
$actualHash = (Get-FileHash -Path $localFile -Algorithm SHA256).Hash.ToLowerInvariant()

if ($actualHash -ne $expectedHash) {
    Remove-Item -Force -ErrorAction SilentlyContinue $localFile, $localShaFile
    Write-Error "Sai mã SHA-256 cho $fileName (kỳ vọng $expectedHash, thực tế $actualHash)."
    exit 1
}

Write-Host "Đã tải và kiểm tra: $fileName"

$oldBackups = Get-ChildItem -Path $Dest -Filter 'atelier-*.archive.gz' -File |
    Sort-Object LastWriteTime -Descending |
    Select-Object -Skip $Keep

foreach ($old in $oldBackups) {
    Remove-Item -Force -ErrorAction SilentlyContinue $old.FullName, "$($old.FullName).sha256"
}
