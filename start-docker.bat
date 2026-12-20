@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
cd /d "%~dp0"

echo ==================================================
echo   3DO Money - 3DO TECH - Khoi chay bang Docker
echo ==================================================
echo.

if not exist ".dev.vars" goto create_env
goto check_docker_cli

:create_env
if exist ".dev.vars.example" copy /y ".dev.vars.example" ".dev.vars" >nul
> ".dev.vars" echo APP_ENCRYPTION_KEY=local-dev-encryption-key-at-least-32-chars-long
echo [INFO] Da tao file .dev.vars mac dinh cho moi truong local.

:check_docker_cli
where docker >nul 2>&1
if errorlevel 1 goto err_no_docker

echo [INFO] Dang kiem tra Docker Desktop...
docker info >nul 2>&1
if not errorlevel 1 goto docker_ready

if not exist "C:\Program Files\Docker\Docker\Docker Desktop.exe" goto err_docker_not_running
echo [INFO] Docker Desktop chua chay. Dang khoi dong Docker Desktop...
start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe"

set "count=0"
:wait_docker
docker info >nul 2>&1
if not errorlevel 1 goto docker_ready
set /a count+=1
if !count! geq 60 goto err_docker_timeout
echo [INFO] Dang cho Docker khoi dong... !count!/60
timeout /t 2 /nobreak >nul
goto wait_docker

:docker_ready
echo [INFO] Docker da san sang.
echo [INFO] Dang build va khoi chay container...
echo [INFO] Truy cap web tai: http://localhost:8787
echo [INFO] Nhan Ctrl+C de dung server.
echo.

docker compose up --build --renew-anon-volumes
if errorlevel 1 goto err_compose_failed

echo.
echo [INFO] Server da dung.
pause
exit /b 0

:err_no_docker
echo [LOI] Khong tim thay lenh docker. Vui long cai dat Docker Desktop truoc.
pause
exit /b 1

:err_docker_not_running
echo [LOI] Docker daemon chua chay. Vui long mo Docker Desktop roi thu lai.
pause
exit /b 1

:err_docker_timeout
echo [LOI] Het thoi gian cho Docker Desktop khoi dong sau 120 giay.
echo Vui long mo Docker Desktop thu cong cho den khi san sang roi chay lai start-docker.bat.
pause
exit /b 1

:err_compose_failed
echo.
echo [LOI] Khoi chay Docker that bai. Hay xem thong bao loi o tren.
pause
exit /b 1
