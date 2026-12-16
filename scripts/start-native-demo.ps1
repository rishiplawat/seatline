param([int]$ApiPort = 8080, [int]$DatabasePort = 55432)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$tools = Join-Path $project '.tools'
$pgExe = Join-Path $tools 'postgres\bin\postgres.exe'
$pgData = Join-Path $tools 'pgdata'
$jar = Join-Path $project 'backend\target\seatline-0.1.0.jar'
# Convenience for the current workstation's verified project-local tools. A fresh
# checkout uses the documented Docker Compose route or supplies its own native DB.
$jdk = Join-Path $tools 'jdk-21.0.13+9'
if ($env:JAVA_HOME) { $jdk = $env:JAVA_HOME }
$java = Join-Path $jdk 'bin\java.exe'
foreach ($required in @($java, $pgExe, (Join-Path $pgData 'PG_VERSION'), $jar)) {
    if (!(Test-Path -LiteralPath $required)) { throw "Missing $required. See README setup; this helper needs the project-local tools prepared during implementation." }
}
function Test-LocalPort([int]$Port) {
    $connection = New-Object System.Net.Sockets.TcpClient
    try { $connection.Connect('127.0.0.1', $Port); return $true } catch { return $false } finally { $connection.Dispose() }
}
if (!(Test-LocalPort $DatabasePort)) {
    $pgProcess = Start-Process -FilePath $pgExe -ArgumentList @('-D', ('"' + $pgData + '"'), '-p', $DatabasePort, '-h', '127.0.0.1') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $tools 'pg.stdout.log') -RedirectStandardError (Join-Path $tools 'pg.stderr.log')
    $deadline = [DateTime]::UtcNow.AddSeconds(15)
    while (!(Test-LocalPort $DatabasePort)) {
        if ([DateTime]::UtcNow -gt $deadline -or $pgProcess.HasExited) { throw 'PostgreSQL did not start; inspect .tools/pg.stderr.log' }
        Start-Sleep -Milliseconds 100
    }
}
$postmaster = Join-Path $pgData 'postmaster.pid'
if (!(Test-Path -LiteralPath $postmaster)) { throw 'The database port is occupied by a server outside this project.' }
$pidLines = Get-Content -LiteralPath $postmaster
if ([int]$pidLines[3] -ne $DatabasePort -or (Get-Process -Id ([int]$pidLines[0])).Path -ne $pgExe) { throw 'The database port is not owned by this project PostgreSQL instance.' }
Write-Host "Seatline native demo: http://localhost:$ApiPort/docs. Ctrl+C stops the API. PostgreSQL stays on loopback port $DatabasePort."
& $java -jar $jar '--spring.profiles.active=demo,diagnostic' "--server.port=$ApiPort" '--server.address=127.0.0.1' "--spring.datasource.url=jdbc:postgresql://127.0.0.1:$DatabasePort/postgres?connectTimeout=3&socketTimeout=15" '--spring.datasource.username=seatline' '--spring.datasource.password=' '--spring.datasource.hikari.schema=seatline_demo' '--spring.flyway.schemas=seatline_demo' '--spring.data.redis.host=127.0.0.1' '--spring.data.redis.port=1'
exit $LASTEXITCODE
