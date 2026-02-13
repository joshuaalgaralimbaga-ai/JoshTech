@echo off
echo =================================
echo ISP Monitoring System
echo =================================
echo.

REM Check if node_modules exists
if not exist "node_modules" (
    echo Installing dependencies...
    echo Please wait, this may take a few minutes...
    echo.
    call npm install
    if errorlevel 1 (
        echo Failed to install dependencies!
        echo Please run 'npm install' manually.
        pause
        exit /b 1
    )
    echo Dependencies installed successfully!
    echo.
)

echo Starting ISP Monitoring System...
echo Dashboard will be available at: http://localhost:3000
echo.
echo Press Ctrl+C to stop the server
echo =================================
node server.js

pause
