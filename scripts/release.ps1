# Tests, builds, signs and publishes a release from this PC:
#   powershell -ExecutionPolicy Bypass -File scripts\release.ps1 0.2.6
# -DryRun does everything except publish, and allows work that isn't pushed yet.
param(
  [Parameter(Mandatory)][ValidatePattern('^\d+\.\d{1,2}\.\d{1,2}$')][string]$Version,
  [switch]$DryRun,
  [string]$SigningDir
)
. (Join-Path $PSScriptRoot 'signing.ps1')
if (-not $SigningDir) { $SigningDir = $DefaultSigningDir }

$repo = Split-Path $PSScriptRoot
$tag = "v$Version"
# A separate clone, so only committed work is released. Its path has to stay this short:
# Android's native build breaks on Windows' 260-character limit from a longer one.
$build = 'C:\tipo'
$abi = 'arm64-v8a'
$started = Get-Date
# Everything started from here inherits this, so a build doesn't slow down whatever else is running.
(Get-Process -Id $PID).PriorityClass = 'BelowNormal'

function Write-Step([string]$Text) { Write-Host "[$([int]((Get-Date) - $started).TotalSeconds)s] $Text" }

Set-Location $repo
$commit = Invoke-Native 'git' @('rev-parse', 'HEAD')
if (-not $DryRun) {
  if (Invoke-Native 'git' @('status', '--porcelain')) { throw 'There are uncommitted changes.' }
  Invoke-Native 'git' @('fetch', '--quiet', '--tags', 'origin')
  if ($commit -ne (Invoke-Native 'git' @('rev-parse', 'origin/master'))) { throw 'This commit is not the latest one on GitHub. Push or pull first.' }
  if (Invoke-Native 'git' @('tag', '--list', $tag)) { throw "$tag already exists." }
}
foreach ($file in 'tipotongue-release.jks', 'password.txt', 'signing.json') {
  if (-not (Test-Path (Join-Path $SigningDir $file))) { throw "No signing key set up on this PC ($file is missing). Run scripts\setup-signing.ps1." }
}
$signing = Get-Content (Join-Path $SigningDir 'signing.json') -Raw | ConvertFrom-Json

Write-Step "Preparing $tag from $($commit.Substring(0, 7))"
if (-not (Test-Path $build)) { Invoke-Native 'git' @('clone', '--quiet', '--no-checkout', $repo, $build) }
Set-Location $build
Invoke-Native 'git' @('fetch', '--quiet', $repo, $commit)
Invoke-Native 'git' @('checkout', '--quiet', '--force', '--detach', $commit)
Invoke-Native 'git' @('clean', '-fdq')

$lock = (Get-FileHash package-lock.json).Hash
$installed = Join-Path $build 'node_modules\.installed-lock'
if (-not (Test-Path $installed) -or (Get-Content $installed) -ne $lock) {
  Write-Step 'Installing packages'
  Invoke-Native 'npm.cmd' @('ci', '--no-fund', '--no-audit', '--loglevel=error')
  Set-Content $installed $lock
}

Write-Step 'Typecheck and tests'
$checks = foreach ($command in 'npx tsc --noEmit', 'npm test -- --ci') {
  $process = Start-Process cmd.exe -ArgumentList "/c $command" -NoNewWindow -PassThru
  $null = $process.Handle # Without this, ExitCode is empty after it exits.
  $process
}
$checks | ForEach-Object { $_.WaitForExit() }
if ($checks | Where-Object { $_.ExitCode -ne 0 }) { throw 'The typecheck or tests failed.' }

Write-Step 'Building'
$env:CI = '1'
$env:APP_VERSION = $Version
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
Invoke-Native 'npx.cmd' @('expo', 'prebuild', '--platform', 'android', '--no-install', '--clean')
Set-Location android
Invoke-Native '.\gradlew.bat' @('assembleRelease', "-PreactNativeArchitectures=$abi", '--no-daemon', '--quiet', '--console=plain', '-I', (Join-Path $build 'scripts\short-native-paths.gradle'))
Set-Location $build

# Gradle leaves the APK signed with the debug key. Signing here keeps the password out of the build.
Write-Step 'Signing'
$apk = Join-Path $build "tipotongue-$Version.apk"
$password = Get-Content (Join-Path $SigningDir 'password.txt') | ConvertTo-SecureString
Invoke-WithPassword $password {
  Invoke-Native (Get-ApkSigner) @(
    'sign', '--ks', (Join-Path $SigningDir 'tipotongue-release.jks'), '--ks-key-alias', $signing.alias,
    '--ks-pass', 'env:TIPOTONGUE_KEY_PASSWORD', '--out', $apk, 'android\app\build\outputs\apk\release\app-release.apk'
  )
}
if ((Get-ApkFingerprint $apk) -ne $signing.fingerprint) { throw 'The APK is not signed with the release key.' }

if ($DryRun) {
  Write-Step "Dry run done, nothing published: $apk"
  exit
}
Write-Step 'Publishing'
Set-Location $repo
Invoke-Native 'gh' @('release', 'create', $tag, $apk, '--target', $commit, '--title', $tag, '--generate-notes')
Invoke-Native 'git' @('fetch', '--quiet', '--tags', 'origin')
Write-Step "Published $tag"
