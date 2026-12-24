@echo off
title BloxAtelier Studio - Instalador y Lanzador
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se encontro Node.js instalado.
  echo Descargalo gratis en: https://nodejs.org (version LTS)
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [1/2] Instalando dependencias de BloxAtelier Studio...
  call npm install
  if errorlevel 1 (
    echo [ERROR] Fallo npm install. Revisa el mensaje de arriba.
    pause
    exit /b 1
  )
)

echo [2/2] Abriendo BloxAtelier Studio...
call npm run electron:dev
if errorlevel 1 (
  echo [ERROR] No se pudo iniciar la aplicacion.
  pause
)
