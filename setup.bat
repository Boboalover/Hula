@echo off
setlocal
cd /d "%~dp0" || goto :failed
call scripts\check-node.cmd || goto :failed
call npm.cmd ci --include=dev || goto :failed
node -e "const fs=require('node:fs');try{fs.copyFileSync('.env.example','.env',fs.constants.COPYFILE_EXCL)}catch(e){if(e.code!=='EEXIST')throw e}" || goto :failed
call npm.cmd run build || goto :failed
echo Setup complete. Configure .env, then run register.bat and start.bat.
exit /b 0
:failed
echo Setup failed. Check the error above, then rerun setup.bat.
pause
exit /b 1
