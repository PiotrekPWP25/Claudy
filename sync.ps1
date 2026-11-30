<#
.SYNOPSIS
  Synchronizuje moda Claudy (folder crab-pet) między ~/.claude/mods/crab-pet a tym repo.

.EXAMPLE
  .\sync.ps1                        # mod -> repo, pokaż zmiany
  .\sync.ps1 -Push -Message "Nowa skórka"   # mod -> repo, commit i push
  .\sync.ps1 -Install               # repo -> mod (np. po git pull)
#>
param(
  [switch]$Push,
  [string]$Message = "Aktualizacja Claudy",
  [switch]$Install
)

$ErrorActionPreference = 'Stop'
$Repo = $PSScriptRoot
$Mod  = Join-Path $HOME '.claude\mods\crab-pet'

# Foldery lustrzane (usunięte pliki też znikają) i pojedyncze pliki.
$Dirs  = @('hooks', 'tests', 'types')
$Files = @('tsconfig.json', '.claude-plugin\plugin.json')

if ($Install) { $From = $Repo; $To = $Mod } else { $From = $Mod; $To = $Repo }

if (-not (Test-Path $From)) { throw "Brak folderu źródłowego: $From" }
Write-Host "Synchronizacja: $From -> $To"

foreach ($d in $Dirs) {
  $src = Join-Path $From $d
  if (-not (Test-Path $src)) { continue }
  robocopy $src (Join-Path $To $d) /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy nie powiódł się dla $d (kod $LASTEXITCODE)" }
}
$global:LASTEXITCODE = 0

foreach ($f in $Files) {
  $src = Join-Path $From $f
  if (-not (Test-Path $src)) { continue }
  $dst = Join-Path $To $f
  New-Item -ItemType Directory -Force (Split-Path $dst) | Out-Null
  Copy-Item -Force $src $dst
}

if ($Install) {
  Write-Host "Gotowe. Mod w $Mod zaktualizowany z repo."
  return
}

Push-Location $Repo
try {
  $changes = git status --porcelain
  if (-not $changes) { Write-Host "Brak zmian - repo jest aktualne."; return }

  Write-Host "Zmiany:"
  git status --short

  if ($Push) {
    git add -A
    git commit -m $Message
    git push
    Write-Host "Wypchnięto na GitHub."
  } else {
    Write-Host "`nAby wypchnąć: .\sync.ps1 -Push -Message `"opis zmiany`""
  }
} finally {
  Pop-Location
}
