param([Parameter(Mandatory)][string]$SmokeInstaller)
$ErrorActionPreference = "Stop"
function Invoke-CheckedProcess($File, $Options) {
    $p = Start-Process -FilePath $File -ArgumentList $Options -WindowStyle Hidden -Wait -PassThru
    if ($p.ExitCode -ne 0) { throw "$File failed with exit code $($p.ExitCode)" }
}
$root = Join-Path $env:TEMP ("DocPack check " + [guid]::NewGuid())
foreach ($task in "desktopicon","!desktopicon") {
    $dest = Join-Path $root $task
    Invoke-CheckedProcess $SmokeInstaller "/CURRENTUSER /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /TASKS=$task /DIR=""$dest"" /LOG=""$root-$task.log"""
    $found = @(Get-ChildItem -Path (Join-Path $dest "versions\*\DocPack.exe"))
    if ($found.Count -ne 1) { throw "Expected one installed version, found $($found.Count)" }
    $exe = $found[0].FullName
    Invoke-CheckedProcess $exe "--self-test"
    $shortcut = Join-Path $dest "Desktop test.lnk"
    if ((Test-Path -LiteralPath $shortcut) -ne ($task -eq "desktopicon")) { throw "Shortcut mismatch" }
    if ($task -eq "desktopicon") {
        $link = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut)
        if ($link.TargetPath -ne $exe) { throw "Incorrect shortcut target" }
    }
    Invoke-CheckedProcess (Join-Path $dest "unins000.exe") "/VERYSILENT /NORESTART /SUPPRESSMSGBOXES"
    if (Test-Path -LiteralPath $exe) { throw "Uninstall incomplete" }
    Write-Output "Passed setup, launcher, shortcut and removal for $task"
}
