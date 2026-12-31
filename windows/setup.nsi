Unicode True
!include "MUI2.nsh"
Name "NEXUS"
OutFile "..\out\NEXUS-Setup-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\NEXUS"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "nexus.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\NEXUS.exe"
!define MUI_WELCOMEPAGE_TEXT "Install NEXUS for your Windows account.$\r$\n$\r$\nRequires 64-bit Windows 10 or 11, .NET Framework 4.8 and the current Microsoft Edge WebView2 Runtime. This installer does not download dependencies."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Section
SetOutPath "$INSTDIR"
File /r "..\out\win\*.*"
WriteUninstaller "$INSTDIR\Uninstall.exe"
CreateShortcut "$SMPROGRAMS\NEXUS.lnk" "$INSTDIR\NEXUS.exe"
WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NEXUS" "DisplayName" "NEXUS"
WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NEXUS" "DisplayVersion" "1.1.0-rc1"
WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NEXUS" "DisplayIcon" "$INSTDIR\NEXUS.exe"
WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NEXUS" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
Delete "$SMPROGRAMS\NEXUS.lnk"
DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\NEXUS"
Delete "$INSTDIR\NEXUS.exe"
Delete "$INSTDIR\Microsoft.Web.WebView2.Core.dll"
Delete "$INSTDIR\Microsoft.Web.WebView2.WinForms.dll"
Delete "$INSTDIR\WebView2Loader.dll"
Delete "$INSTDIR\Uninstall.exe"
RMDir /r "$INSTDIR\app"
RMDir "$INSTDIR"
SectionEnd
