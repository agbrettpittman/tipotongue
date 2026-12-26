# Shared by setup-signing.ps1 and release.ps1. The signing folder holds:
#   tipotongue-release.jks   the signing key
#   password.txt             its password, encrypted for this Windows account on this PC (DPAPI)
#   signing.json             the key's alias and certificate fingerprint
$ErrorActionPreference = 'Stop'
$DefaultSigningDir = Join-Path $env:USERPROFILE '.tipotongue'

function Invoke-Native([string]$Exe, [string[]]$Arguments) {
  & $Exe @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$(Split-Path $Exe -Leaf) failed with exit code $LASTEXITCODE" }
}

# An SDK installed from inside the Claude desktop app lands in the app's private copy of
# LOCALAPPDATA, which other terminals only see under Packages.
function Get-AndroidSdk {
  $candidates = @($env:ANDROID_HOME, "$env:LOCALAPPDATA\Android\Sdk", "$env:LOCALAPPDATA\Packages\Claude_*\LocalCache\Local\Android\Sdk")
  foreach ($candidate in $candidates | Where-Object { $_ }) {
    $sdk = Get-Item $candidate -ErrorAction SilentlyContinue | Where-Object { Test-Path "$_\build-tools" } | Select-Object -First 1
    if ($sdk) { return $sdk.FullName }
  }
  throw 'No Android SDK found. Install it, or set ANDROID_HOME.'
}

function Get-ApkSigner {
  $sdk = Get-AndroidSdk
  $tools = Get-ChildItem (Join-Path $sdk 'build-tools') -Directory |
    Where-Object { $_.Name -match '^\d+\.\d+\.\d+$' } | Sort-Object { [version]$_.Name } | Select-Object -Last 1
  if (-not $tools) { throw "No Android build-tools found in $sdk" }
  Join-Path $tools.FullName 'apksigner.bat'
}

function Get-ApkFingerprint([string]$Apk) {
  $output = Invoke-Native (Get-ApkSigner) @('verify', '--print-certs', $Apk)
  $match = $output | Select-String 'certificate SHA-256 digest: ([0-9a-f]{64})' | Select-Object -First 1
  if (-not $match) { throw "Could not read who signed $Apk" }
  $match.Matches[0].Groups[1].Value
}

# Hands the password over in an environment variable, so it never shows on a command line.
function Invoke-WithPassword([securestring]$Password, [scriptblock]$Action) {
  $env:TIPOTONGUE_KEY_PASSWORD = (New-Object System.Net.NetworkCredential('', $Password)).Password
  try { & $Action } finally { Remove-Item Env:TIPOTONGUE_KEY_PASSWORD }
}
