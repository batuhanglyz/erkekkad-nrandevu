@echo off
chcp 65001 >nul
title Randevu Sistemi
cd /d "%~dp0"
echo.
echo  ==========================================
echo   Randevu Sistemi baslatiliyor...
echo  ==========================================
echo.
where node >nul 2>&1
if errorlevel 1 (
  echo  HATA: Node.js bulunamadi!
  echo  https://nodejs.org adresinden LTS surumunu kurun.
  echo.
  pause
  exit /b 1
)
node server.js
pause
