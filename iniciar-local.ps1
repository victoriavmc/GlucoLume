# GlucoLume - arranque local (sin Docker) contra SQL Server local (victoriavmc-win\GLUCOLUME, puerto 1435).
# Abre dos ventanas: la API (backend, http://127.0.0.1:8000) y el frontend (http://127.0.0.1:5173).
# No modifica el .env: los valores de base se pasan como variables de entorno, que tienen prioridad sobre el archivo.
# Uso (desde la raíz del proyecto):  powershell -ExecutionPolicy Bypass -File .\iniciar-local.ps1

$ErrorActionPreference = "Stop"
$raiz = $PSScriptRoot

$baseVars = "`$env:DB_HOST='localhost'; `$env:DB_PORT='1435'; `$env:DB_DRIVER='ODBC Driver 18 for SQL Server'"

$api = "$baseVars; Set-Location '$raiz\backend'; python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"
Start-Process powershell -ArgumentList @("-NoExit", "-Command", $api)

$web = "`$env:VITE_API_BASE_URL='http://127.0.0.1:8000'; Set-Location '$raiz\frontend'; npm run dev -- --host 127.0.0.1 --port 5173 --strictPort"
Start-Process powershell -ArgumentList @("-NoExit", "-Command", $web)

Write-Host "Arrancando. Cuando las ventanas digan listo:"
Write-Host "  Web: http://127.0.0.1:5173"
Write-Host "  API: http://127.0.0.1:8000/docs"
