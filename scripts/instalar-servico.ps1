# Instala o bot como tarefa do Windows: inicia junto com o sistema e reinicia se cair.
# Rode no PowerShell como ADMINISTRADOR, na pasta do projeto:
#   .\scripts\instalar-servico.ps1            -> compila a dashboard, instala e inicia
#   .\scripts\instalar-servico.ps1 -Remover   -> para e remove
param([switch]$Remover)
$ErrorActionPreference = 'Stop'
$nome = 'BaiconBot'
$raiz = Split-Path -Parent $PSScriptRoot

function Stop-BotProcess {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -like '*bot\src\index.js*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

if ($Remover) {
  Stop-ScheduledTask -TaskName $nome -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $nome -Confirm:$false -ErrorAction SilentlyContinue
  Stop-BotProcess
  Write-Host 'Servico removido e bot parado.'
  return
}

if (-not (Test-Path (Join-Path $raiz '.env'))) { throw 'Crie o arquivo .env antes (copie de .env.example e preencha).' }
$envTexto = Get-Content -Raw (Join-Path $raiz '.env')
if ($envTexto -notmatch '(?m)^DISCORD_TOKEN=\S+') { throw 'Preencha DISCORD_TOKEN no .env antes de instalar o servico.' }

Write-Host 'Compilando a dashboard...'
Push-Location $raiz
# o vite escreve avisos (ex.: "chunks are larger") no stderr: isso não é erro, só o código de saída conta
$antes = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
  & (Join-Path $env:ProgramFiles 'nodejs\npm.cmd') run build 2>&1 | ForEach-Object { "$_" } | Out-Host
  if ($LASTEXITCODE) { throw 'Falha ao compilar a dashboard.' }
}
finally { $ErrorActionPreference = $antes; Pop-Location }

# se ja existir, substitui
Stop-ScheduledTask -TaskName $nome -ErrorAction SilentlyContinue
Stop-BotProcess

$runner = Join-Path $PSScriptRoot 'rodar.ps1'
$acao = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$runner`"" -WorkingDirectory $raiz
$gatilho = New-ScheduledTaskTrigger -AtStartup
$ajustes = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew `
  -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
$quem = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest

Register-ScheduledTask -TaskName $nome -Action $acao -Trigger $gatilho -Settings $ajustes -Principal $quem `
  -Description 'Bot de Discord + dashboard (reinicia sozinho)' -Force | Out-Null
Start-ScheduledTask -TaskName $nome

Write-Host ''
Write-Host "Pronto! O bot esta rodando e vai iniciar junto com o Windows."
Write-Host "Logs: $raiz\logs"
Write-Host "Ver status:  Get-ScheduledTask $nome"
Write-Host "Remover:     .\scripts\instalar-servico.ps1 -Remover"
