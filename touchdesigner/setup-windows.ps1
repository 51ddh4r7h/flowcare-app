#Requires -Version 5.1
<#
.SYNOPSIS
  Downloads the TouchDesigner MCP component (touchdesigner-mcp-td) for the FlowCare orb.

.DESCRIPTION
  Extracts the component to %USERPROFILE%\touchdesigner-mcp-td and opens that folder in
  Explorer. Drag mcp_webserver_base.tox into /project1 in TouchDesigner, keep the folder
  structure intact, then run OpenCode in this repo and use /touchdesigner-orb.

.PARAMETER Update
  Re-download and replace an existing copy.
#>
[CmdletBinding()]
param(
  [string]$InstallDir = (Join-Path $env:USERPROFILE 'touchdesigner-mcp-td'),
  [switch]$Update,
  [switch]$NoExplorer
)

$ErrorActionPreference = 'Stop'
$zipUrl = 'https://github.com/8beeeaaat/touchdesigner-mcp/releases/latest/download/touchdesigner-mcp-td.zip'
$tox = Join-Path $InstallDir 'mcp_webserver_base.tox'

Write-Host 'FlowCare TouchDesigner MCP setup'
Write-Host ''

try {
  $nodeVersion = (& node --version) 2>$null
  if ($LASTEXITCODE -eq 0 -and $nodeVersion) {
    Write-Host "Node.js: $nodeVersion"
  } else {
    Write-Warning 'Node.js not found. Install Node 22.18+, 24.x or 26+ for touchdesigner-mcp-server.'
  }
} catch {
  Write-Warning 'Node.js not found. Install Node 22.18+, 24.x or 26+ for touchdesigner-mcp-server.'
}

try {
  $openCodeVersion = (& opencode --version) 2>$null
  if ($LASTEXITCODE -eq 0 -and $openCodeVersion) {
    Write-Host "OpenCode: $openCodeVersion"
  } else {
    Write-Warning 'OpenCode CLI not found on PATH. Install OpenCode before running /touchdesigner-orb.'
  }
} catch {
  Write-Warning 'OpenCode CLI not found on PATH. Install OpenCode before running /touchdesigner-orb.'
}

try {
  $uvxVersion = (& uvx --version) 2>$null
  if ($LASTEXITCODE -eq 0 -and $uvxVersion) {
    Write-Host "uvx: $uvxVersion (Windows-MCP computer use)"
  } else {
    Write-Warning 'uvx not found. The "windows" MCP server in opencode.json needs uvx and Python 3.14+:'
    Write-Warning '  irm https://astral.sh/uv/install.ps1 | iex'
    Write-Warning '  uv python install 3.14'
  }
} catch {
  Write-Warning 'uvx not found. The "windows" MCP server in opencode.json needs uvx and Python 3.14+:'
  Write-Warning '  irm https://astral.sh/uv/install.ps1 | iex'
  Write-Warning '  uv python install 3.14'
}

if ((Test-Path -LiteralPath $tox) -and -not $Update) {
  Write-Host "TouchDesigner MCP component already present: $InstallDir"
  Write-Host 'Use -Update to replace it with the latest release.'
} else {
  $zip = Join-Path $env:TEMP 'touchdesigner-mcp-td.zip'
  Write-Host "Downloading $zipUrl"
  Invoke-WebRequest -Uri $zipUrl -OutFile $zip -UseBasicParsing
  if (Test-Path -LiteralPath $InstallDir) {
    Remove-Item -LiteralPath $InstallDir -Recurse -Force
  }
  New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
  Expand-Archive -LiteralPath $zip -DestinationPath $InstallDir -Force
  Remove-Item -LiteralPath $zip -Force
  Write-Host "Extracted to $InstallDir"
}

if (-not $NoExplorer) {
  Start-Process explorer.exe -ArgumentList $InstallDir
}

Write-Host ''
Write-Host 'Next steps:'
Write-Host '1. Open a terminal in the flowcare-app repo folder and run: opencode'
Write-Host '2. Run: opencode mcp list   (both "touchdesigner" and "windows" should be configured).'
Write-Host '3. In OpenCode run: /touchdesigner-orb'
Write-Host '   The agent follows touchdesigner/OPENCODE-AGENT.md: it can launch TouchDesigner with'
Write-Host '   mcp_webserver_base.tox opened as a document, so you do not need to drag files by hand.'
Write-Host '   If TouchDesigner is already open, let the agent drag mcp_webserver_base.tox into /project1.'
Write-Host '   Keep mcp_webserver_base.tox, import_modules.py and modules/ together in this folder.'
Write-Host '4. Approve Windows-MCP consent prompts if shown; the agent will take over mouse/keyboard.'
Write-Host '   A TouchDesigner license/sign-in dialog still needs you to complete it.'
