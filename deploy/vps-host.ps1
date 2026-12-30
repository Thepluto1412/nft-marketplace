# Trả về địa chỉ SSH của VPS (dạng root@địa-chỉ-máy-chủ), đọc từ deploy\vps.local.
# vps.local chỉ nằm trên máy này: git bỏ qua nó để địa chỉ thật của máy chủ không lên kho công khai.
$file = Join-Path $PSScriptRoot 'vps.local'
$target = ''
if (Test-Path -LiteralPath $file) {
    $target = [string](Get-Content -LiteralPath $file -Encoding UTF8 |
        Where-Object { $_.Trim() -and -not $_.Trim().StartsWith('#') } | Select-Object -First 1)
}
if (-not $target.Trim()) {
    throw 'Chưa có địa chỉ VPS. Tạo file deploy\vps.local, ghi một dòng dạng root@địa-chỉ-máy-chủ.'
}
$target.Trim()
