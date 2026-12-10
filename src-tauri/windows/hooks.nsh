!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Classes\*\shell\LazyFusen.Open" "" "LazyFusenで開く"
  WriteRegStr HKCU "Software\Classes\*\shell\LazyFusen.Open" "Icon" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
  WriteRegStr HKCU "Software\Classes\*\shell\LazyFusen.Open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  WriteRegStr HKCU "Software\Classes\Directory\shell\LazyFusen.Open" "" "LazyFusenで開く"
  WriteRegStr HKCU "Software\Classes\Directory\shell\LazyFusen.Open" "Icon" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
  WriteRegStr HKCU "Software\Classes\Directory\shell\LazyFusen.Open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey HKCU "Software\Classes\*\shell\LazyFusen.Open"
  DeleteRegKey HKCU "Software\Classes\Directory\shell\LazyFusen.Open"
!macroend
