#Requires -Version 7.0
[CmdletBinding()]
param(
    [ValidatePattern('^(health|fortnite_[a-z_]+)$')]
    [string] $Tool = 'health',

    [hashtable] $Arguments = @{},

    [uri] $Endpoint = 'http://127.0.0.1:6010/mcp',

    [ValidateRange(1, 300)]
    [int] $TimeoutSeconds = 15
)

$ErrorActionPreference = 'Stop'

if ($Tool -eq 'health') {
    Invoke-RestMethod -Uri ([uri]::new($Endpoint, '/health')) -TimeoutSec $TimeoutSeconds
    return
}

$headers = @{ Accept = 'application/json, text/event-stream' }

function Invoke-PortingRpc([hashtable] $Message) {
    $Message.jsonrpc = '2.0'
    $response = Invoke-WebRequest -Uri $Endpoint -Method Post -Headers $headers `
        -ContentType 'application/json' -TimeoutSec $TimeoutSeconds `
        -Body ($Message | ConvertTo-Json -Depth 20 -Compress)

    if (!$Message.ContainsKey('id')) { return }

    $body = $response.Content
    if ($response.Headers['Content-Type'] -match 'text/event-stream') {
        $body = [regex]::Match($body, '(?m)^data:\s*(\{[^\r\n]+\})\s*$').Groups[1].Value
    }
    if (!$body) { throw "Respuesta MCP vacía para $($Message.method)." }

    $rpc = ConvertFrom-Json -InputObject $body -AsHashtable
    if ($rpc.error) { throw "MCP $($rpc.error.code). $($rpc.error.message)" }
    if ($rpc.id -ne $Message.id -or !$rpc.Contains('result')) {
        throw "Respuesta MCP inesperada para $($Message.method)."
    }

    if ($response.Headers['Mcp-Session-Id']) {
        $headers['Mcp-Session-Id'] = $response.Headers['Mcp-Session-Id'] -join ''
    }
    $rpc.result
}

$hello = Invoke-PortingRpc @{
    id = 1
    method = 'initialize'
    params = @{
        protocolVersion = '2025-03-26'
        capabilities = @{}
        clientInfo = @{ name = 'playcanvas-workflow'; version = '1.0' }
    }
}
if ($hello.protocolVersion) { $headers['MCP-Protocol-Version'] = $hello.protocolVersion }
Invoke-PortingRpc @{ method = 'notifications/initialized' }

$result = Invoke-PortingRpc @{
    id = 2
    method = 'tools/call'
    params = @{ name = $Tool; arguments = $Arguments }
}
$text = @($result.content | Where-Object { $_.type -eq 'text' } | ForEach-Object { $_.text })
if ($result.isError) { throw "${Tool}. $($text -join ' ')" }
foreach ($item in $text) {
    try {
        $data = ConvertFrom-Json -InputObject $item -AsHashtable -NoEnumerate -ErrorAction Stop
    } catch {
        $item
        continue
    }
    if ($data -is [System.Collections.IDictionary] -and $data.error) {
        throw "${Tool}. $($data.error) $($data.hint)".TrimEnd()
    }
    Write-Output -NoEnumerate $data
}
