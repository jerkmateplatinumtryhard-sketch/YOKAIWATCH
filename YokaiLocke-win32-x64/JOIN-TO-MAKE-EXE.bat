@echo off
copy /b YokaiLocke.exe.part00+YokaiLocke.exe.part01+YokaiLocke.exe.part02 YokaiLocke.exe
if exist YokaiLocke.exe (
  del YokaiLocke.exe.part00 YokaiLocke.exe.part01 YokaiLocke.exe.part02
  echo.
  echo  Done! Now double-click YokaiLocke.exe to play.
) else (
  echo  Something went wrong - make sure all .part files are in this folder.
)
pause
