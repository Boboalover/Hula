@echo off
setlocal
cd /d "%~dp0" || goto :failed
call scripts\check-node.cmd || goto :failed
echo Starting Hula. Press Ctrl+C to stop.
node --env-file-if-exists=.env dist/index.js || goto :failed
exit /b 0
:failed
echo Hula could not start. Check the settings above and run setup.bat if the build is missing.
pause
exit /b 1
