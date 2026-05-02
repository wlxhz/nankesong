@echo off
chcp 65001 >nul
set "ROOT=%~dp0"
if not defined NKS_PORT set NKS_PORT=8010
start "Agentry API" "%ROOT%backend\run_server.bat"
ping 127.0.0.1 -n 4 >nul
start "" "http://127.0.0.1:%NKS_PORT%/"
