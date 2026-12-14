@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "CARGO_TARGET_DIR=%CD%\target"
set "CARGO_BUILD_TARGET="
set "ORT_SKIP_DOWNLOAD="
where node >nul 2>nul || goto missing
where pnpm >nul 2>nul || goto missing
where cargo >nul 2>nul || goto missing
call pnpm install --frozen-lockfile || goto failed
cargo test --locked -p kawarimi-comfy || goto failed
call pnpm tauri build --no-bundle -- --locked || goto failed
set "BIN=target\release"
set "OUT=release\Kawarimi-Local"
if not exist "%OUT%" mkdir "%OUT%"
if not exist "%OUT%" goto failed
copy /y "%BIN%\kawarimi.exe" "%OUT%\Kawarimi-Local.exe" >nul || goto failed
for %%F in (onnxruntime_providers_cuda.dll onnxruntime_providers_shared.dll) do (
    copy /y "%BIN%\%%F" "%OUT%\" >nul || goto failed
)
copy /y "src-tauri\resources\THIRD_PARTY_LICENSES.md" "%OUT%\" >nul || goto failed
copy /y "LICENSE" "%OUT%\" >nul || goto failed
echo Built %OUT%\Kawarimi-Local.exe
exit /b 0
:missing
echo Missing Node, pnpm or Cargo. See LOCAL-RU.md.
:failed
echo Build failed. See the first error above.
pause
exit /b 1
