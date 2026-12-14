@echo off
setlocal
cd /d "%~dp0"
set "SUZI_NODE=node.exe"
node.exe -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||a===22&&b>=18?0:1)" >nul 2>nul
if not errorlevel 1 goto ready
set "SUZI_ARCH=x64"
if /I "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "SUZI_ARCH=arm64"
if /I "%PROCESSOR_ARCHITEW6432%"=="ARM64" set "SUZI_ARCH=arm64"
set "SUZI_NODE=%USERPROFILE%\.suzi-connect\node-v24.24.0-win-%SUZI_ARCH%\node.exe"
echo Checking the private Node.js runtime. Missing files will be downloaded from nodejs.org.
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $out=$env:SUZI_NODE; $arch=$env:SUZI_ARCH; $expected=if($arch -eq 'arm64'){'d195496fd982b3eb399836039a4e94a110c887aa500d33ac3e4c0a4f347de096'}else{'48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'}; if(-not (Test-Path -LiteralPath $out)){ [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($out)) | Out-Null; $tmp=$out+'.'+[Guid]::NewGuid().ToString()+'.tmp'; Invoke-WebRequest -UseBasicParsing ('https://nodejs.org/dist/v24.24.0/win-'+$arch+'/node.exe') -OutFile $tmp; if((Get-FileHash -LiteralPath $tmp -Algorithm SHA256).Hash -ne $expected){throw 'Node checksum failed'}; [IO.File]::Move($tmp,$out) }; if((Get-FileHash -LiteralPath $out -Algorithm SHA256).Hash -ne $expected){throw 'Unexpected Node checksum'}"
if errorlevel 1 goto failed
:ready
"%SUZI_NODE%" "%~dp0connect.mjs"
if errorlevel 1 goto failed
exit /b 0
:failed
echo Setup stopped. Check the message above and open START HERE.txt for help.
pause
exit /b 1
