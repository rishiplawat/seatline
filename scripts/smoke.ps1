param(
    [string]$BaseUrl = 'http://localhost:8080',
    [string]$EventId = '10000000-0000-0000-0000-000000000004'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http
$client = New-Object System.Net.Http.HttpClient
$client.Timeout = [TimeSpan]::FromSeconds(15)
$BaseUrl = $BaseUrl.TrimEnd('/')

function Invoke-Api {
    param([string]$Method, [string]$Path, [string]$Token, $Body, [string]$Key)
    $request = New-Object System.Net.Http.HttpRequestMessage
    $request.Method = New-Object System.Net.Http.HttpMethod($Method)
    $request.RequestUri = [Uri]($BaseUrl + $Path)
    if ($Token) { $request.Headers.Authorization = New-Object System.Net.Http.Headers.AuthenticationHeaderValue('Bearer', $Token) }
    if ($Key) { [void]$request.Headers.TryAddWithoutValidation('Idempotency-Key', $Key) }
    if ($null -ne $Body) {
        $request.Content = New-Object System.Net.Http.StringContent(($Body | ConvertTo-Json -Compress -Depth 8), [Text.Encoding]::UTF8, 'application/json')
    }
    $response = $client.SendAsync($request).GetAwaiter().GetResult()
    try {
        $text = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
        $replayed = $false
        if ($response.Headers.Contains('Idempotency-Replayed')) { $replayed = @($response.Headers.GetValues('Idempotency-Replayed'))[0] -eq 'true' }
        return [pscustomobject]@{ Status = [int]$response.StatusCode; Json = ($text | ConvertFrom-Json); Replayed = $replayed; RequestId = @($response.Headers.GetValues('X-Request-ID'))[0] }
    } finally { $response.Dispose(); $request.Dispose() }
}
function Assert-Status($Response, [int]$Expected) {
    if ($Response.Status -ne $Expected) { throw "Expected HTTP $Expected, received $($Response.Status): $($Response.Json | ConvertTo-Json -Compress -Depth 8)" }
}

try {
    $alice = Invoke-Api GET '/api/v1/me' 'demo-alice-token'
    $bob = Invoke-Api GET '/api/v1/me' 'demo-bob-token'
    Assert-Status $alice 200; Assert-Status $bob 200
    $event = Invoke-Api GET "/api/v1/events/$EventId"
    $map = Invoke-Api GET "/api/v1/events/$EventId/seats"
    Assert-Status $event 200; Assert-Status $map 200
    $seat = @($map.Json.seats | Where-Object availability -eq 'AVAILABLE' | Select-Object -First 1)
    if ($seat.Count -eq 0) { throw 'This event has no available seats. Choose another -EventId or follow the documented project-data reset.' }
    $prefix = [Guid]::NewGuid().ToString('N')
    $selection = @{ eventId = $EventId; seatIds = @($seat[0].id) }
    $held = Invoke-Api POST '/api/v1/holds' 'demo-alice-token' $selection "$prefix-hold"
    Assert-Status $held 201
    $competing = Invoke-Api POST '/api/v1/holds' 'demo-bob-token' $selection "$prefix-compete"
    Assert-Status $competing 409
    if ($competing.Json.code -ne 'SEAT_UNAVAILABLE') { throw 'Unexpected contention response' }
    $checkout = "/api/v1/holds/$($held.Json.id)/simulated-checkout"
    $confirmed = Invoke-Api POST $checkout 'demo-alice-token' @{ outcome = 'SUCCESS' } "$prefix-confirm"
    $replayed = Invoke-Api POST $checkout 'demo-alice-token' @{ outcome = 'SUCCESS' } "$prefix-confirm"
    Assert-Status $confirmed 200; Assert-Status $replayed 200
    if (!$replayed.Replayed -or $confirmed.Json.id -ne $replayed.Json.id) { throw 'Confirmation replay did not preserve one booking' }
    $booking = Invoke-Api GET "/api/v1/bookings/$($confirmed.Json.id)" 'demo-alice-token'
    $history = Invoke-Api GET '/api/v1/bookings' 'demo-alice-token'
    Assert-Status $booking 200; Assert-Status $history 200
    [pscustomobject]@{
        Result = 'PASS'; Event = $event.Json.title; Seat = "$($seat[0].section) $($seat[0].row)$($seat[0].label)"
        HoldId = $held.Json.id; ExpiresAt = $held.Json.expiresAt; CompetingStatus = $competing.Status
        BookingId = $booking.Json.id; ReplayedBookingId = $replayed.Json.id; ConfirmationRequestId = $confirmed.RequestId
        TotalMinor = $booking.Json.totalMinor; Currency = $booking.Json.currency; CustomerBookings = $history.Json.total
    } | ConvertTo-Json
} finally { $client.Dispose() }
