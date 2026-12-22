$ErrorActionPreference = 'Stop'
$watcher = Join-Path $PSScriptRoot 'watch-dashboard-lan.ps1'

# Supply repeat observations of the same synthetic Windows TCP table in every sample.
function Get-NetTCPConnection {
    [CmdletBinding()]
    param()

    $peer = '192.0.2.10'
    $established = 'Established'
    foreach ($row in @(
        @($peer, 5173, 50001, $established, $created),
        @("::ffff:$peer", 5173, 50002, $established, $created),
        @($peer, 5173, 50003, 'TimeWait', $created),
        @($peer, 5173, 50004, $established, $created.AddMinutes(-1)),
        @($peer, 5173, 50005, $established, $null),
        @($peer, 8080, 50006, $established, $created),
        @('192.0.2.11', 5173, 50007, $established, $created)
    )) {
        [pscustomobject]@{
            LocalAddress = '192.0.2.20'
            RemoteAddress = $row[0]
            LocalPort = $row[1]
            RemotePort = $row[2]
            State = $row[3]
            CreationTime = $row[4]
        }
    }
}

$created = [datetime]::UtcNow.AddSeconds(1)
$result = & $watcher -Port 5173 -Peer '192.0.2.10' -Seconds 1
if ($result.Samples -lt 2 -or $result.NewConnectionsObserved -ne 2) {
    throw 'Expected two new connections across repeated samples.'
}
if (($result | ConvertTo-Json) -match '192\.0\.2\.') {
    throw 'Connection summary exposed an address.'
}

$result = & $watcher -Port 5173 -Peer '192.0.2.12' -Seconds 1
if ($result.NewConnectionsObserved -ne 0) {
    throw 'Expected zero new connections for a peer absent from the table.'
}

function Get-NetTCPConnection {
    [CmdletBinding()]
    param()
    throw 'Synthetic provider failure'
}
try {
    & $watcher -Port 5173 -Peer '192.0.2.10' -Seconds 1
    throw 'Expected TCP table failure to stop the script.'
} catch {
    if ($_.Exception.Message -notlike 'Cannot read the Windows TCP table.*') {
        throw
    }
}

Write-Output 'Windows LAN dashboard watcher checks passed.'
