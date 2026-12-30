# ตั้งค่าบัญชีสำหรับสำรองข้อมูลอัตโนมัติ (เรียกจาก ตั้งค่าสำรองข้อมูล.cmd)
# เก็บรหัสแบบเข้ารหัสด้วย Windows (DPAPI) เปิดได้เฉพาะบัญชี Windows นี้บนเครื่องนี้
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$cfg = Get-Content -Raw -Encoding utf8 (Join-Path $PSScriptRoot '..\src\config.js')
$url = [regex]::Match($cfg, 'SUPABASE_URL\s*=\s*"([^"]+)"').Groups[1].Value
$key = [regex]::Match($cfg, 'SUPABASE_ANON_KEY\s*=\s*"([^"]+)"').Groups[1].Value
Write-Host ''
Write-Host '=== ตั้งค่าบัญชีสำหรับสำรองข้อมูล ===' -ForegroundColor Cyan
Write-Host 'ใช้บัญชีผู้ดูแลสูงสุด (ตอนพิมพ์รหัสผ่านจะเห็นเป็น *)'
Write-Host ''
$user = (Read-Host 'ชื่อผู้ใช้').Trim().ToLower()
$pw = Read-Host 'รหัสผ่าน' -AsSecureString
if (-not $user -or $pw.Length -eq 0) { Write-Host 'ยังไม่ได้กรอกข้อมูล ลองใหม่อีกครั้ง' -ForegroundColor Red; exit 1 }
$cred = New-Object Management.Automation.PSCredential($user, $pw)
try {
  $json = @{ email = "$user@rp60.invalid"; password = $cred.GetNetworkCredential().Password } | ConvertTo-Json
  $r = Invoke-RestMethod -Method Post -Uri "$url/auth/v1/token?grant_type=password" -Headers @{ apikey = $key } `
    -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($json))
} catch {
  Write-Host 'ล็อกอินไม่ได้: ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรืออินเทอร์เน็ตมีปัญหา' -ForegroundColor Red; exit 1
}
$h = @{ apikey = $key; Authorization = "Bearer $($r.access_token)" }
$me = @(Invoke-RestMethod -Uri "$url/rest/v1/staff?select=role,active&user_id=eq.$($r.user.id)" -Headers $h)
try { Invoke-RestMethod -Method Post -Uri "$url/auth/v1/logout?scope=local" -Headers $h | Out-Null } catch { }
if (-not $me -or $me[0].role -ne 'super' -or -not $me[0].active) {
  Write-Host 'บัญชีนี้ไม่ใช่ผู้ดูแลสูงสุด จึงสำรองข้อมูลได้ไม่ครบ' -ForegroundColor Red; exit 1
}
$dir = Join-Path $env:USERPROFILE '.face-attendance'
New-Item -ItemType Directory -Force $dir | Out-Null
$cred | Export-Clixml -LiteralPath (Join-Path $dir 'backup-login.xml')
Write-Host ''
Write-Host 'บันทึกบัญชีแล้ว กำลังลองสำรองข้อมูล 1 รอบ (รอสักครู่)...' -ForegroundColor Green
& node (Join-Path $PSScriptRoot 'backup.js')
if ($LASTEXITCODE -eq 0) { Write-Host 'เรียบร้อย ระบบจะสำรองให้เองตามเวลาที่ตั้งไว้' -ForegroundColor Green }
else { Write-Host 'สำรองไม่สำเร็จ ถ่ายภาพหน้าจอนี้ส่งให้ Claude ได้เลย' -ForegroundColor Red }
