@echo off
chcp 65001 >nul
title Quan MIN - ORDER
cd /d "%~dp0QuanMin.Api"

where dotnet >nul 2>&1
if errorlevel 1 (
  echo [LOI] May chua cai .NET SDK 9.
  echo Tai tai: https://dotnet.microsoft.com/download/dotnet/9.0  ^(chon ".NET SDK x64"^), cai xong chay lai tep nay.
  pause
  exit /b 1
)

echo Dang tat ban QuanMin.Api cu (neu co)...
taskkill /IM QuanMin.Api.exe /F >nul 2>&1
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":5080 .*LISTENING"') do taskkill /PID %%p /F >nul 2>&1

echo Dang khoi dong he thong tai http://localhost:5080 ...
echo (Lan dau co the mat 1-2 phut de build. Trinh duyet se tu mo khi may chu san sang.)
echo GIU NGUYEN CUA SO NAY trong luc dung ung dung. Dong cua so = tat may chu.
echo.
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 180;$i++){try{Invoke-WebRequest http://localhost:5080/api/health -UseBasicParsing -TimeoutSec 2 | Out-Null; Start-Process 'http://localhost:5080'; break}catch{Start-Sleep 1}}"
dotnet run --launch-profile http
echo.
echo [May chu da dung] Neu thay loi o tren, chup man hinh gui lai de duoc ho tro.
pause
