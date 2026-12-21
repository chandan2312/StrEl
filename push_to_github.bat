@echo off
echo === StreamElements Widget Factory v5.3 - GitHub Push ===
python helper_scripts\build_registry.py
set /p REPO_URL=Paste your GitHub repo HTTPS URL (leave blank if already linked): 
if not exist .git (
  git init
  git branch -M main
)
if not "%REPO_URL%"=="" (
  git remote remove origin 2>nul
  git remote add origin %REPO_URL%
)
git add .
git commit -m "Update v5.3: Both Projects (Autumn Herb Witch + PuffPom Aqua Reef v5.3) + Registry + Updated Skills"
git push -u origin main
echo.
echo Done! Your modular studio repo is live on GitHub.
pause
