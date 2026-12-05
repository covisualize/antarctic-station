# Headless Edge screenshot of a camera pose (needs serve.ps1 running).
# Usage: powershell -File tools\shot.ps1 -Cam "x,y,z,yaw,pitch" -Out shot.png [-T 5]
param([string]$Cam = "4,2.2,2,0.73,-0.05", [string]$Out = "$env:TEMP\shot.png", [int]$T = 5, [int]$Port = 8080)
$e = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
Remove-Item $Out -ErrorAction SilentlyContinue
Start-Process $e -ArgumentList '--headless=new', '--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-logging=stderr', '--v=0', '--virtual-time-budget=20000', '--window-size=1280,720', "--screenshot=$Out", "`"http://localhost:$Port/?shot=1&t=$T&cam=$Cam`"" -NoNewWindow -Wait -RedirectStandardError "$env:TEMP\shot.err"
Test-Path $Out
