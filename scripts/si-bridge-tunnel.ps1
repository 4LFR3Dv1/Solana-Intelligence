param(
  [string]$Remote = 'renan@192.168.15.63',
  [int]$Port = 18764
)

Write-Host "Opening LLMRouter bridge tunnel on 127.0.0.1:$Port (Ctrl+C to stop)..."
ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -L "${Port}:127.0.0.1:${Port}" $Remote
