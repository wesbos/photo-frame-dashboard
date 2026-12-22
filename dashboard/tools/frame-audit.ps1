# Read-only audit of the frame over USB ADB: what's installed, what runs as root, what talks to
# the network, how it boots, and what the kiosk is set to. Changes nothing on the frame.
#
#   .\tools\frame-audit.ps1                 # adb from PATH, or set $env:ADB to adb.exe's full path
#
# Raw output goes to ..\diagnostics\frame-audit-<time>\ (git-ignored; it holds IP addresses and
# package lists). The kiosk's saved address and Access token are summarised, never written out.
$ErrorActionPreference = 'Stop'
$adb = if ($env:ADB) { $env:ADB } else { (Get-Command adb -ErrorAction Stop).Source }
$out = Join-Path $PSScriptRoot ("..\..\diagnostics\frame-audit-" + (Get-Date -Format 'yyyyMMdd-HHmm'))
New-Item -ItemType Directory -Force $out | Out-Null

function Invoke-Frame([string]$cmd) { & $adb shell $cmd 2>&1 | ForEach-Object { "$_".TrimEnd("`r") } }
function Save-Frame([string]$name, [string]$cmd) {
  $lines = Invoke-Frame $cmd
  [IO.File]::WriteAllLines((Join-Path $out "$name.txt"), [string[]]$lines)
  return $lines
}

$state = (& $adb get-state 2>&1) -join ''
if ($state -ne 'device') { throw "No frame on ADB (adb get-state: $state). Plug in the USB-A to USB-C cable." }

$fp = Save-Frame 'build' 'getprop ro.build.fingerprint; getprop ro.build.version.security_patch; getprop ro.product.model'
$all = Save-Frame 'packages-all' 'pm list packages -f'
$disabled = Save-Frame 'packages-disabled' 'pm list packages -d'
$third = Save-Frame 'packages-third-party' 'pm list packages -3'
$ps = Save-Frame 'processes' 'ps'
$net = Save-Frame 'network' "su -c 'cat /proc/net/tcp /proc/net/tcp6 /proc/net/udp /proc/net/udp6'"
Save-Frame 'netstat' 'netstat -n' | Out-Null
$iotv = Save-Frame 'iotv' 'ls -l /system/bin/iotv* /system/bin/run_iotv.sh; cat /system/bin/run_iotv.sh; getprop init.svc.run_iotv'
$adbs = Save-Frame 'adb-settings' 'settings get global adb_enabled; getprop service.adb.tcp.port; getprop persist.adb.tcp.port'
Save-Frame 'accessibility' 'settings get secure enabled_accessibility_services' | Out-Null
Save-Frame 'device-admins' 'dumpsys device_policy' | Out-Null
Save-Frame 'activities' 'dumpsys activity activities' | Out-Null
Save-Frame 'su' 'ls -l /system/xbin/su /system/bin/su' | Out-Null

# Kiosk settings: report the host and whether a token is set, without saving either.
$prefs = (Invoke-Frame "su -c 'cat /data/data/com.wesbos.homehq/shared_prefs/kiosk.xml'") -join "`n"
$url = if ($prefs -match 'name="url">([^<]+)<') { $Matches[1] } else { '' }
$kioskHost = if ($url) { ([Uri]$url).Host } else { '(none saved: uses the built-in default)' }
$hasToken = $prefs -match 'name="access_id">[^<]+<'
# Filtered here, not with grep on the frame: Windows PowerShell 5.1 drops inner double quotes
# from native command arguments.
$pkg = Invoke-Frame 'dumpsys package com.wesbos.homehq'
$bootRecv = @()
for ($i = 0; $i -lt $pkg.Count; $i++) {
  if ($pkg[$i] -match 'versionName') { $bootRecv += $pkg[$i].Trim() }
  if ($pkg[$i] -match '^\s*(enabled|disabled)Components:') {
    $bootRecv += $pkg[$i].Trim()
    for ($j = $i + 1; $j -lt $pkg.Count -and $pkg[$j] -match '^\s+com\.'; $j++) { $bootRecv += '  ' + $pkg[$j].Trim() }
  }
}
$bootRecv = ($bootRecv + "(Home alias listed under enabledComponents = kiosk is the Home app)") -join "`n"

# Root processes that aren't kernel threads (kernel threads have no size: VSIZE 0).
$rootProcs = $ps | Where-Object { $_ -match '^root\s' } | ForEach-Object {
  $f = $_ -split '\s+'; if ($f.Count -ge 9 -and $f[3] -ne '0') { $f[-1] } } | Sort-Object -Unique

# Connections from /proc/net (hex). ESTABLISHED = 01, LISTEN = 0A.
function Convert-Endpoint([string]$hex) {
  $ip, $port = $hex -split ':'
  if ($ip.Length -eq 8) { $b = for ($i = 6; $i -ge 0; $i -= 2) { [Convert]::ToInt32($ip.Substring($i, 2), 16) }; $ip = $b -join '.' }
  "${ip}:" + [Convert]::ToInt32($port, 16)
}
$conns = $net | Where-Object { $_ -match '^\s*\d+:\s' } | ForEach-Object {
  $f = ($_.Trim() -split '\s+')
  [pscustomobject]@{ local = Convert-Endpoint $f[1]; remote = Convert-Endpoint $f[2]; st = $f[3]; uid = $f[7] } }

$watch = 'iotv|adups|fota|rockchip\.update|frameo|com\.android\.webview|wesbos'
$report = @(
  "# Frame audit $(Get-Date -Format 'yyyy-MM-dd HH:mm')", '',
  "Build: $($fp -join ' | ')", '',
  "## Packages: $($all.Count) installed, $($disabled.Count) disabled, $($third.Count) user-installed",
  'User-installed:'; ($third | ForEach-Object { "  $_" }), '',
  'Of interest (vendor updaters, Frameo, root agents, WebView, kiosk):',
  ($all | Where-Object { $_ -match $watch } | ForEach-Object { "  $_" + $(if ($disabled -contains ('package:' + ($_ -split '=')[-1])) { '   [disabled]' } else { '' }) }), '',
  '## iotv (hidden root agent shipped on P200 frames)'; ($iotv | ForEach-Object { "  $_" }), '',
  '## Root processes (not kernel threads)'; ($rootProcs | ForEach-Object { "  $_" }), '',
  '## Listening sockets'; ($conns | Where-Object { $_.st -eq '0A' } | ForEach-Object { "  $($_.local) uid $($_.uid)" }), '',
  '## Open connections'; ($conns | Where-Object { $_.st -eq '01' } | ForEach-Object { "  $($_.local) -> $($_.remote) uid $($_.uid)" }), '',
  '## ADB'; "  adb_enabled / tcp port / persist tcp port: $($adbs -join ' / ')", '',
  '## Kiosk'; "  saved address host: $kioskHost"; "  Access token set: $hasToken"; ($bootRecv -split "`n" | ForEach-Object { "  $_" })
)
$report = $report | ForEach-Object { $_ }
[IO.File]::WriteAllLines((Join-Path $out 'REPORT.md'), [string[]]$report)
$report
"`nRaw output: $((Resolve-Path $out).Path)"
