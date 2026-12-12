@echo off
setlocal
cd /d "%~dp0" || goto :failed
call scripts\check-node.cmd || goto :failed
node --env-file-if-exists=.env dist/register.js %* || goto :failed
echo Registration complete.
exit /b 0
:failed
echo Registration failed. Check the configuration, guild IDs, and bot installations.
pause
exit /b 1
