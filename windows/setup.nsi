Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"
Name "Together"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\Together"
RequestExecutionLevel user
SetCompressor /FINAL zlib
Icon "Together.ico"
UninstallIcon "Together.ico"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Together"
VIAddVersionKey "FileDescription" "Together 安装程序"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Together"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Together"
!define MUI_ICON "Together.ico"
!define MUI_UNICON "Together.ico"
!define MUI_WELCOMEPAGE_TITLE "安装 Together ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "此程序会为当前用户安装 Together 完整版，并创建桌面和开始菜单快捷方式。$\r$\n$\r$\n仅限非商业使用。安装前请先退出正在运行的 Together。"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Together.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Section
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "${SOURCE}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  ; The isolated package test must leave the user's shortcuts and registry alone.
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/TEST" $1
  IfErrors register
  Goto done
  register:
  CreateShortCut "$DESKTOP\Together.lnk" "$INSTDIR\Together.exe" "" "$INSTDIR\Together.ico"
  CreateShortCut "$SMPROGRAMS\Together.lnk" "$INSTDIR\Together.exe" "" "$INSTDIR\Together.ico"
  WriteRegStr HKCU "${KEY}" "DisplayName" "Together"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\Together.ico"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  done:
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  ReadRegStr $0 HKCU "${KEY}" "InstallLocation"
  StrCmp $0 "$INSTDIR" 0 files
  Delete "$DESKTOP\Together.lnk"
  Delete "$SMPROGRAMS\Together.lnk"
  DeleteRegKey HKCU "${KEY}"
  files:
  !include "${LIST}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
