!macro NSIS_HOOK_PREINSTALL
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /IM "muse-switcher.exe" /T'
  Pop $0
  Sleep 600
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /IM "muse-switcher.exe" /T'
  Pop $0
  Sleep 600
!macroend
