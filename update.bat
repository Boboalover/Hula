@echo off
setlocal
cd /d "%~dp0" || goto :failed
call scripts\check-node.cmd || goto :failed
echo Stop Hula before updating. Building in isolation and checking a local backup.
(
 node scripts\update.mjs || goto :failed
 echo Update complete. Run register.bat and start.bat.
 exit /b 0
)
:failed
echo Update failed. Check the deployment guide before restarting.
pause
exit /b 1
