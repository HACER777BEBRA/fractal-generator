@echo off
chcp 65001 >nul
rem Показ с живой Qwen4: сцена "Сон: мысли Qwen4" берёт состояния слоёв у модели на этом компьютере
cd /d "%~dp0"
python tools\qwen\server.py --open %*
pause
