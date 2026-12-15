$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$src = Join-Path $scriptDir 'hat_engine.cpp'
$out = Join-Path $scriptDir 'hat_engine.wasm'

zig c++ -target wasm32-freestanding -O3 -nostdlib -fno-exceptions -fno-rtti "-Wl,--no-entry" "-Wl,--export-dynamic" "-Wl,--strip-all" -o $out $src
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

$info = Get-Item $out
Write-Host "Compilado OK: $($info.FullName) ($($info.Length) bytes)"
