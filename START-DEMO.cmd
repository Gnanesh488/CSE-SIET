@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "ERRORLEVEL="
cd /d "%~dp0" || exit /b 1
where node.exe >nul 2>&1
if not "%ERRORLEVEL%"=="0" goto neednode
node.exe -e "const n=Number(process.versions.node.split('.')[0]);process.exit(n>=22&&n<=24?0:1)"
if not "%ERRORLEVEL%"=="0" goto neednode
if not exist "scripts\check-demo-install.mjs" goto incomplete
if not exist "package-lock.json" goto incomplete
if not exist "scripts\demo.mjs" goto incomplete
node.exe scripts\check-demo-install.mjs
if "%ERRORLEVEL%"=="0" goto ready
if /i "%~1"=="--verify-only" goto failed
where npm.cmd >nul 2>&1
if not "%ERRORLEVEL%"=="0" goto neednode
echo Installing missing packages. Keep your internet connection active.
echo npm will reuse its cache and retry interrupted downloads.
call npm.cmd ci --include=dev --include=optional --prefer-offline --no-audit --no-fund --maxsockets=4 --fetch-retries=4 --fetch-retry-mintimeout=3000 --fetch-retry-maxtimeout=20000 --fetch-timeout=180000
if not "%ERRORLEVEL%"=="0" goto installfailed
node.exe scripts\check-demo-install.mjs
if not "%ERRORLEVEL%"=="0" goto installfailed
:ready
echo Demo packages verified.
if /i "%~1"=="--verify-only" exit /b 0
if /i "%~1"=="--install-only" exit /b 0
node.exe scripts\demo.mjs
if not "%ERRORLEVEL%"=="0" goto demofailed
exit /b 0

:installfailed
echo Setup did not finish. The demo has not started.
echo For ECONNRESET, reconnect or try a mobile hotspot and open this file again.
echo For EPERM, close other windows using this folder. Try a fresh extraction
echo outside OneDrive, for example in "%USERPROFILE%\CSE-Demo".
echo Keep the original data\private\demos folder if it contains saved work.
goto failed
:neednode
echo Install Node.js 24 with npm and reopen this file.
goto failed
:incomplete
echo Extract the entire project ZIP before running START-DEMO.cmd.
goto failed
:demofailed
echo The packages were verified but the demo could not run. Check the message above.
:failed
if /i "%~1"=="--verify-only" exit /b 1
if /i "%~1"=="--install-only" exit /b 1
pause
exit /b 1
