@echo off
title Voice Claims Assistant (FNOL Demo)
echo Starting Voice-Native Motor Insurance Claims Assistant on http://localhost:3000 ...
start "" "http://localhost:3000"
node "%~dp0server.js"
pause
