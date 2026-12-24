@echo off
title BloxAtelier Studio - Compilador Nativo .EXE para Windows
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto :no_node

echo [1/3] Instalando dependencias...
call npm install
if errorlevel 1 goto :err

echo [2/3] Compilando aplicacion...
call npm run build
if errorlevel 1 goto :err

echo [3/3] Generando ejecutables nativos de Windows (.exe)...
call npx electron-builder --win --publish never
if errorlevel 1 goto :err

echo.
echo [LISTO] Tus ejecutables nativos estan en la carpeta "release":
echo   - release\BloxAtelier-Studio-Portable.exe
echo   - release\BloxAtelier-Studio-Setup.exe
echo.
start "" explorer "%~dp0release"
pause
goto :eof

:no_node
echo [ERROR] Necesitas Node.js (https://nodejs.org) para compilar localmente.
pause
exit /b 1

:err
echo [ERROR] Ocurrio un error durante la compilacion. Revisa el mensaje de arriba.
pause
exit /b 1
