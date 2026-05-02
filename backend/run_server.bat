@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "app\main.py" (
  echo [错误] 请在 backend 目录内保留 app\main.py
  pause
  exit /b 1
)
if not defined NKS_PORT set NKS_PORT=8010
echo 工作目录: %CD%
echo 端口: %NKS_PORT% （若占用可先关掉占用进程，或启动前执行 set NKS_PORT=8020）
python -m uvicorn app.main:app --host 127.0.0.1 --port %NKS_PORT%
pause
