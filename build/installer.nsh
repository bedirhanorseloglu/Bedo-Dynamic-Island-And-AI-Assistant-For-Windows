!include "WordFunc.nsh"

; Electron's fourth file version field is a build number.
!macro bedoCheckInstalled
  ClearErrors
  GetDLLVersion "$INSTDIR\${APP_EXECUTABLE_FILENAME}" $R0 $R1
  IfErrors bedoContinue
  IntOp $R2 $R0 >> 16
  IntOp $R3 $R0 & 0xFFFF
  IntOp $R4 $R1 >> 16
  StrCpy $R5 "$R2.$R3.$R4"
  ${VersionCompare} "$R5" "${VERSION}" $R6
  StrCmp $R6 "2" bedoContinue
  System::Call 'kernel32::GetUserDefaultUILanguage() i.r0'
  IntOp $0 $0 & 0x3FF
  StrCmp $R6 "1" bedoNewer

  ; Allow a missing application archive to be repaired without prompting.
  IfFileExists "$INSTDIR\resources\app.asar" 0 bedoContinue
  StrCpy $R7 "Bedo $R5 is already installed.$\r$\n$\r$\nDo you want to reinstall it? Your settings will be kept."
  StrCmp $0 31 0 +2
  StrCpy $R7 "Bedo $R5 zaten yüklü.$\r$\n$\r$\nYeniden yüklemek istiyor musun? Ayarların korunacak."
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$R7" /SD IDNO IDYES bedoContinue
  SetErrorLevel 0
  Quit

  bedoNewer:
  StrCpy $R7 "A newer version of Bedo ($R5) is already installed.$\r$\n$\r$\nBedo ${VERSION} will not be installed."
  StrCmp $0 31 0 +2
  StrCpy $R7 "Bedo’nun daha güncel bir sürümü ($R5) zaten yüklü.$\r$\n$\r$\nBedo ${VERSION} yüklenmeyecek."
  MessageBox MB_OK|MB_ICONINFORMATION "$R7" /SD IDOK
  SetErrorLevel 1638
  Quit

  bedoContinue:
  ClearErrors
!macroend

!macro customInit
  ${if} ${isUpdated}
    SetSilent silent
  ${endif}
  !insertmacro bedoCheckInstalled
!macroend
