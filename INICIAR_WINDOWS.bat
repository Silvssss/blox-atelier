@echo off
title BloxAtelier Studio - Instalador y Lanzador
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto :no_node

if exist "node_modules" goto :launch

echo [1/2] Instalando dependencias de BloxAtelier Studio...
echo Esto solo ocurre la primera vez y tarda 1 a 2 minutos.
call npm install
if errorlevel 1 goto :install_error

:launch
echo [2/2] Abriendo BloxAtelier Studio...
call npm run electron:dev
if errorlevel 1 goto :launch_error
goto :eof

:no_node
echo.
echo [ERROR] No se encontro Node.js instalado en esta PC.
echo Descargalo gratis desde: https://nodejs.org
echo Luego cierra y vuelve a abrir INICIAR_WINDOWS.bat
echo.
pause
exit /b 1

:install_error
echo.
echo [ERROR] Fallo npm install. Revisa el mensaje de arriba.
echo.
pause
exit /b 1

:launch_error
echo.
echo [ERROR] No se pudo iniciar BloxAtelier Studio. Revisa el mensaje de arriba.
echo.
pause
exit /b 1
