$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting WattWise 4-Layer Stack..." -ForegroundColor Green

# 1. Start Python FastAPI ML Service (:8000)
$MlCmd = "Set-Location '$Root\ml-service'; .\.venv\Scripts\uvicorn.exe main:app --host 0.0.0.0 --port 8000 --reload"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $MlCmd -WindowStyle Normal

# 2. Start Node.js + Express + Socket.IO Backend (:5000)
$BeCmd = "Set-Location '$Root\backend'; npm.cmd run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $BeCmd -WindowStyle Normal

# 3. Start React + Vite Frontend (:5173)
$FeCmd = "Set-Location '$Root\frontend'; npm.cmd run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $FeCmd -WindowStyle Normal

Write-Host "Launched ML Service (:8000), Backend (:5000), and Frontend (:5173)." -ForegroundColor Cyan
Write-Host "Open http://localhost:5173 and sign in with demo@wattwise.in / wattwise123." -ForegroundColor Yellow
