# Sample server-side TCP connections without printing peer addresses.
# Run on the Windows host that serves the dashboard.
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidateRange(1, 65535)]
    [int]$Port,

    [Parameter(Mandatory)]
    [ipaddress]$Peer,

    [ValidateRange(1, 3600)]
    [int]$Seconds = 30
)

$peerAddress = $Peer.ToString()
if ($Peer.IsIPv4MappedToIPv6) {
    $peerAddress = $Peer.MapToIPv4().ToString()
}
$mappedAddress = "::ffff:$peerAddress"

$seen = New-Object 'System.Collections.Generic.HashSet[string]'
$started = [datetime]::UtcNow
$timer = [System.Diagnostics.Stopwatch]::StartNew()
$samples = 0

do {
    try {
        $connections = @(Get-NetTCPConnection -ErrorAction Stop)
    } catch {
        throw 'Cannot read the Windows TCP table. Check that the NetTCPIP module is available and try an elevated PowerShell session if access was denied.'
    }
    $samples++

    foreach ($connection in $connections) {
        if ($connection.LocalPort -ne $Port -or $connection.State -ne 'Established') {
            continue
        }
        if ($connection.RemoteAddress -ne $peerAddress -and $connection.RemoteAddress -ne $mappedAddress) {
            continue
        }
        if ($null -eq $connection.CreationTime -or $connection.CreationTime.ToUniversalTime() -lt $started) {
            continue
        }

        $identity = '{0}|{1}|{2}' -f $connection.LocalAddress, $connection.RemotePort, $connection.CreationTime.Ticks
        [void]$seen.Add($identity)
    }

    if ($timer.Elapsed.TotalSeconds -lt $Seconds) {
        Start-Sleep -Milliseconds 250
    }
} while ($timer.Elapsed.TotalSeconds -lt $Seconds)

[pscustomobject]@{
    Samples = $samples
    NewConnectionsObserved = $seen.Count
}
