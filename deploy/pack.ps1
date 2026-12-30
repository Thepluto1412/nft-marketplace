# Đóng gói mã nguồn để chép lên VPS (chạy trên máy Windows của bạn).
# Kết quả: deploy\nft-marketplace.tgz, không kèm node_modules, dist hay file .env nào.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $PSScriptRoot 'nft-marketplace.tgz'

Push-Location $root
try {
    if (Test-Path $out) { Remove-Item $out }
    # tar.exe của Windows không mở được đường dẫn có dấu tiếng Việt, nên dùng đường dẫn tương đối
    tar -czf deploy/nft-marketplace.tgz `
        --exclude=node_modules --exclude=dist --exclude=coverage `
        --exclude=.env --exclude=.env.local --exclude=.env.production `
        --exclude=*.tgz --exclude=vps.local `
        backend frontend deploy
    if ($LASTEXITCODE -ne 0) { throw "tar lỗi (mã $LASTEXITCODE)" }
    $size = [math]::Round((Get-Item $out).Length / 1MB, 2)
    Write-Host "Đã tạo $out ($size MB)"
} finally {
    Pop-Location
}
