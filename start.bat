@echo off
title Super Git
cd /d "%~dp0"
if "%PORT%"=="" set PORT=4777

rem Single instance: stop any old Super Git server (this folder's server.js, or whatever node server.js holds our port)
powershell -NoProfile -Command ^
  "$app = (Join-Path '%~dp0' 'server.js').ToLower();" ^
  "$ids = @(Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLower().Contains($app) } | ForEach-Object ProcessId);" ^
  "$ids += @(Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Get-CimInstance Win32_Process -Filter \"ProcessId=$($_.OwningProcess)\" } | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match 'server\.js' } | ForEach-Object ProcessId);" ^
  "$ids | Sort-Object -Unique | ForEach-Object { $par = (Get-CimInstance Win32_Process -Filter \"ProcessId=$_\").ParentProcessId; Stop-Process -Id $_ -Force; Write-Host \"Stopped old instance (PID $_)\";" ^
  "  $pp = Get-CimInstance Win32_Process -Filter \"ProcessId=$par\" -ErrorAction SilentlyContinue; if ($pp -and $pp.Name -eq 'cmd.exe' -and $pp.CommandLine -match 'start\.bat') { Stop-Process -Id $par -Force } }"

set MGC_OPEN=1
node "%~dp0server.js"
pause
