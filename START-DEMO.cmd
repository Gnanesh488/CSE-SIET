@echo off
setlocal
cd /d "%~dp0" || exit /b 1
where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 with npm, then start this file again.
  pause
  exit /b 1
)
if not exist "node_modules\next\package.json" goto install
if not exist "node_modules\jiti\package.json" goto install
goto start
:install
echo Installing project dependencies. Internet access is required for this step.
call npm.cmd ci
if errorlevel 1 (
  echo Installation failed. Check the npm output above.
  pause
  exit /b 1
)
:start
call npm.cmd run demo
if errorlevel 1 (
  echo Check the messages above. Close any other server in this folder before retrying.
  pause
  exit /b 1
)
endlocal
