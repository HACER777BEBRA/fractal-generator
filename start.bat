@echo off
set "PAGE=%~dp0index.html"
set "PAGE=%PAGE:\=/%"
start "" msedge --app="file:///%PAGE%"
