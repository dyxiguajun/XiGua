[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [uri]$Endpoint,

    [Parameter(Mandatory)]
    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$')]
    [string]$DeviceId,

    [ValidateRange(256, 1048576)]
    [int]$PauseBelowMiB = 1536,

    [ValidateRange(257, 1048576)]
    [int]$ResumeAboveMiB = 2560,

    [switch]$Prepare
)

$ErrorActionPreference = 'Stop'
if ($ResumeAboveMiB -le $PauseBelowMiB) {
    throw 'The resume threshold must be higher than the pause threshold.'
}
if ($Endpoint.Scheme -ne 'https' -or $Endpoint.Host -notlike '*.ts.net' -or
    $Endpoint.AbsolutePath -ne '/api/v2/ingest' -or $Endpoint.UserInfo -or
    $Endpoint.Query -or $Endpoint.Fragment) {
    throw 'Use the private HTTPS Tailnet v2 ingestion endpoint.'
}

$directory = Join-Path $env:LOCALAPPDATA 'XiGuaPresence'
[void][System.IO.Directory]::CreateDirectory($directory)
$sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
& icacls.exe $directory '/inheritance:r' '/grant:r' ('*' + $sid + ':(OI)(CI)F') '*S-1-5-18:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw 'Could not restrict access to the local application directory.'
}

$encoding = [System.Text.UTF8Encoding]::new($false)
$settingsPath = Join-Path $directory 'settings.json'
if (Test-Path -LiteralPath $settingsPath) {
    $previous = Get-Content -LiteralPath $settingsPath -Raw | ConvertFrom-Json
    if ($previous.deviceId -ne $DeviceId -or $previous.endpoint -ne $Endpoint.AbsoluteUri) {
        throw 'The existing installation is registered to a different device or endpoint.'
    }
}

$exe = Join-Path $directory 'XiGuaPresence.exe'
$running = Get-Process -Name XiGuaPresence -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }
if ($running) {
    throw 'Exit the existing XiGua Presence processes before replacing the binary.'
}

$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$webExtensions = Join-Path $framework 'System.Web.Extensions.dll'
& (Join-Path $framework 'csc.exe') /nologo /target:winexe /optimize+ "/out:$exe" "/r:$webExtensions" (Join-Path $PSScriptRoot 'windows_presence.cs')
if ($LASTEXITCODE -ne 0) {
    throw 'The Windows presence client did not compile.'
}

$keyPath = Join-Path $directory 'upload.key'
if (-not (Test-Path -LiteralPath $keyPath)) {
    $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $bytes = [byte[]]::new(32)
        $random.GetBytes($bytes)
        $key = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
        [System.IO.File]::WriteAllText($keyPath, $key, $encoding)
    } finally {
        $random.Dispose()
    }
}

$settings = [ordered]@{
    endpoint = $Endpoint.AbsoluteUri
    deviceId = $DeviceId
    pauseBelowMiB = $PauseBelowMiB
    resumeAboveMiB = $ResumeAboveMiB
}
[System.IO.File]::WriteAllText($settingsPath, ($settings | ConvertTo-Json), $encoding)
if (!$Prepare) {
    $run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
    New-ItemProperty -Path $run -Name 'XiGua Windows Presence' -Value ('"' + $exe + '"') -PropertyType String -Force | Out-Null
    Start-Process -FilePath $exe -WindowStyle Hidden
}