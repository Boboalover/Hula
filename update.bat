@echo off
setlocal
cd /d "%~dp0" || goto :failed
call scripts\check-node.cmd || goto :failed
for /f "delims=" %%B in ('git symbolic-ref --quiet HEAD') do if "%%B"=="refs/heads/main" goto :update
goto :branch
:update
git diff --quiet HEAD -- || goto :dirty
git fetch origin main || goto :failed
rem Read these steps together because the merge can update this batch file.
(
  git merge --ff-only --no-autostash --no-overwrite-ignore FETCH_HEAD || goto :failed
  call npm.cmd ci --include=dev || goto :failed
  call npm.cmd run build || goto :failed
  echo Update complete. Run register.bat for command changes, then start.bat.
  exit /b 0
)
:branch
echo Run update.bat from the Hula Git checkout on the main branch.
goto :failed
:dirty
echo Local tracked changes must be saved before updating.
goto :failed
:failed
echo Update failed. Review the error above before restarting Hula.
pause
exit /b 1
