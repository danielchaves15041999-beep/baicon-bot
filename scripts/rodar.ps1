# Mantem o bot rodando: se o processo parar, reinicia em 5 segundos.
# Usado pela tarefa criada por instalar-servico.ps1 (nao precisa rodar na mao).
$ErrorActionPreference = 'Continue'
$raiz = Split-Path -Parent $PSScriptRoot
$node = Join-Path $env:ProgramFiles 'nodejs\node.exe'
if (-not (Test-Path $node)) { $node = (Get-Command node -ErrorAction SilentlyContinue).Source }
$logs = Join-Path $raiz 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null

while ($true) {
  # apaga logs com mais de 14 dias
  Get-ChildItem $logs -Filter 'bot-*' -ErrorAction SilentlyContinue |
    Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-14) } |
    Remove-Item -Force -ErrorAction SilentlyContinue

  $stamp = Get-Date -Format 'yyyy-MM-dd_HH-mm-ss'
  $p = Start-Process -FilePath $node `
    -ArgumentList @('--disable-warning=ExperimentalWarning', 'bot\src\index.js') `
    -WorkingDirectory $raiz `
    -RedirectStandardOutput (Join-Path $logs "bot-$stamp.log") `
    -RedirectStandardError (Join-Path $logs "bot-$stamp.err.log") `
    -NoNewWindow -PassThru -Wait
  Add-Content -Path (Join-Path $logs 'reinicios.log') -Value "$(Get-Date -Format s) bot parou (codigo $($p.ExitCode)), reiniciando em 5s"
  Start-Sleep -Seconds 5
}
