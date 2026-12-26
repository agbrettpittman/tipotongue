# Run once per PC: stores the signing key and its password so release.ps1 can use them.
param(
  [string]$Key,
  [string]$SigningDir,
  # An APK already signed with the right key. Defaults to downloading the latest release.
  [string]$ReferenceApk,
  [securestring]$Password
)
. (Join-Path $PSScriptRoot 'signing.ps1')
if (-not $SigningDir) { $SigningDir = $DefaultSigningDir }

if (-not $Key) { $Key = Read-Host 'Path to tipotongue-release.jks' }
$Key = (Resolve-Path $Key.Trim('"', ' ')).Path
if (-not $Password) { $Password = Read-Host 'Keystore password' -AsSecureString }

$keytool = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin\keytool.exe' } else { 'keytool' }
$listing = Invoke-WithPassword $Password {
  & $keytool '-J-Duser.language=en' -list -v -keystore $Key '-storepass:env' TIPOTONGUE_KEY_PASSWORD
}
if ($LASTEXITCODE -ne 0) { throw 'Could not open the key. Check the password and the file.' }
$alias = ($listing | Select-String '^Alias name: (.+)$' | Select-Object -First 1).Matches[0].Groups[1].Value.Trim()
$fingerprint = ($listing | Select-String 'SHA256: ([0-9A-F:]{95})' | Select-Object -First 1).Matches[0].Groups[1].Value
$fingerprint = $fingerprint.Replace(':', '').ToLower()

$temp = $null
try {
  if (-not $ReferenceApk) {
    $temp = Join-Path $env:TEMP "tipotongue-$([guid]::NewGuid())"
    Write-Host 'Checking the key against the latest release...'
    Push-Location (Split-Path $PSScriptRoot)
    try { Invoke-Native 'gh' @('release', 'download', '--pattern', '*.apk', '--dir', $temp) } finally { Pop-Location }
    $ReferenceApk = (Get-ChildItem $temp -Filter *.apk | Select-Object -First 1).FullName
  }
  if ((Get-ApkFingerprint $ReferenceApk) -ne $fingerprint) {
    throw 'This is not the key your releases are signed with. Phones would refuse the update, so nothing was saved.'
  }
} finally {
  if ($temp -and (Test-Path $temp)) { Remove-Item $temp -Recurse }
}

New-Item -ItemType Directory -Force $SigningDir | Out-Null
$stored = Join-Path $SigningDir 'tipotongue-release.jks'
if ($Key -ne $stored) { Copy-Item $Key $stored }
ConvertFrom-SecureString $Password | Set-Content (Join-Path $SigningDir 'password.txt') -Encoding ASCII
@{ alias = $alias; fingerprint = $fingerprint } | ConvertTo-Json | Set-Content (Join-Path $SigningDir 'signing.json') -Encoding ASCII
Write-Host "All set. The key matches your releases, and it's saved in $SigningDir."
