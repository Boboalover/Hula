@echo off
node -e "const [m,n]=process.versions.node.split('.').map(Number);process.exit(m===24 && n>=17 ? 0 : 1)"
if not errorlevel 1 exit /b 0
echo Hula requires Node.js 24.17 or newer in the 24.x line on PATH.
exit /b 1
