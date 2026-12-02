[CmdletBinding()]
param([ValidateSet('Apply','Rollback')][string]$Mode = 'Apply')

$ErrorActionPreference = 'Stop'
$name = 'XiGua AI Farm Windows Collector'
$base = Join-Path $env:LOCALAPPDATA 'XiGua/ai-farm-center'
$deployment = Join-Path $base 'quiet-collector-v1'
$config = Join-Path $deployment 'action.txt'
$launcher = Join-Path $deployment 'XiGuaQuietCollector.exe'
$backup = Join-Path $deployment 'original-task.xml'
$task = Get-ScheduledTask -TaskName $name -TaskPath '\'
$current = @($task.Actions)
if ($current.Count -ne 1) { throw 'Expected exactly one collector action.' }

function Read-Original {
    $lines = @(Get-Content -LiteralPath $config -Encoding UTF8)
    if ($lines.Count -ne 3 -or (Split-Path -Leaf $lines[0]) -ne 'node.exe' -or
        $lines[1] -notmatch 'publisher\.mjs') { throw 'Invalid saved collector action.' }
    New-ScheduledTaskAction -Execute $lines[0] -Argument $lines[1] -WorkingDirectory $lines[2]
}
function CollectorProcesses {
    @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {
        $_.CommandLine -like "*$base*" -and $_.CommandLine -match 'publisher\.mjs'
    })
}
function Stop-Collector {
    Stop-ScheduledTask -TaskName $name -TaskPath '\'
    for ($i = 0; $i -lt 12; $i++) {
        if (!(CollectorProcesses).Count) { return }
        Start-Sleep -Milliseconds 500
    }
    throw 'Collector still running. No replacement action was started.'
}

if ($Mode -eq 'Rollback') {
    if ($current[0].Execute -ne $launcher) { throw 'The quiet collector action is not installed.' }
    $original = Read-Original
    Stop-Collector
    Set-ScheduledTask -TaskName $name -TaskPath '\' -Action $original | Out-Null
    Start-ScheduledTask -TaskName $name -TaskPath '\'
    return
}

if ($current[0].Execute -eq $launcher) { Write-Output 'Quiet collector already installed.'; return }
if ((Split-Path -Leaf $current[0].Execute) -ne 'node.exe' -or
    $current[0].Arguments -notmatch 'publisher\.mjs' -or
    !$current[0].WorkingDirectory.StartsWith($base + '\',[StringComparison]::OrdinalIgnoreCase) -or
    $task.Principal.LogonType -ne 'Interactive' -or $task.Settings.MultipleInstances -ne 'IgnoreNew') {
    throw 'Collector action or scheduler ownership differs from the verified installation.'
}
if (!(@($task.Triggers | Where-Object { $_.Repetition.Interval -eq 'PT1M' })).Count) {
    throw 'Expected the existing one-minute recovery trigger.'
}

New-Item -ItemType Directory -Path $deployment -Force | Out-Null
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$source = Join-Path $PSScriptRoot 'QuietCollector.cs'
$staged = Join-Path $deployment 'XiGuaQuietCollector.next.exe'
& $compiler /nologo /target:winexe /optimize+ "/out:$staged" $source
if ($LASTEXITCODE -ne 0) { throw 'Compiling the collector launcher failed.' }
Move-Item -LiteralPath $staged -Destination $launcher -Force
Export-ScheduledTask -TaskName $name -TaskPath '\' | Set-Content -LiteralPath $backup -Encoding Unicode
@($current[0].Execute,$current[0].Arguments,$current[0].WorkingDirectory) |
    Set-Content -LiteralPath $config -Encoding UTF8
$original = Read-Original
$quiet = New-ScheduledTaskAction -Execute $launcher -Argument ('"' + $config + '"') -WorkingDirectory $deployment
Stop-Collector
try {
    Set-ScheduledTask -TaskName $name -TaskPath '\' -Action $quiet | Out-Null
    Start-ScheduledTask -TaskName $name -TaskPath '\'
    for ($i = 0; $i -lt 20; $i++) {
        $children = @(CollectorProcesses)
        $parents = @(Get-CimInstance Win32_Process -Filter "Name='XiGuaQuietCollector.exe'")
        if ($children.Count -eq 1 -and $parents.Count -eq 1 -and
            $children[0].ParentProcessId -eq $parents[0].ProcessId) {
            Write-Output "Quiet collector running. Launcher=$($parents[0].ProcessId) Node=$($children[0].ProcessId)"
            return
        }
        Start-Sleep -Milliseconds 500
    }
    throw 'Quiet collector failed its single-instance startup check.'
} catch {
    Stop-Collector
    Set-ScheduledTask -TaskName $name -TaskPath '\' -Action $original | Out-Null
    Start-ScheduledTask -TaskName $name -TaskPath '\'
    throw
}
