@echo off
title USAA Claims Dual-Port Live Voice Server
echo Starting USAA Claims Dual-Port Server...
echo   Customer Portal:   http://localhost:3000
echo   Specialist Portal: http://localhost:9001 (or :9000 if free)
start "" "http://localhost:3000"
start "" "http://localhost:9001"
node "%~dp0server.js"
pause
