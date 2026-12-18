@echo off
setlocal
cd /d "%~dp0"

set "ELECTRON_EXE=%~dp0node_modules\electron\dist\electron.exe"

if exist "%ELECTRON_EXE%" goto check_dist
echo [VoiceIdea] Electron not found. Installing dependencies...
call pnpm install

:check_dist
if exist "%~dp0dist\index.html" goto launch
echo [VoiceIdea] Building web assets...
call pnpm build

:launch
if exist "%ELECTRON_EXE%" goto start_app
echo [VoiceIdea] Launch failed: Electron not installed.
pause
exit /b 1

:start_app
pushd "%~dp0"
start "" "%ELECTRON_EXE%" .
popd
endlocal
