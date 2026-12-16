; The version comes from docpack/__init__.py. scripts/package_windows.py writes version.iss.
#ifndef AppVersion
  #if FileExists(AddBackslash(SourcePath) + "version.iss")
    #include "version.iss"
  #else
    #error Run scripts/package_windows.py first. It writes packaging/version.iss.
  #endif
#endif
#ifndef Stage
#define Stage "..\dist\DocPack-Complete"
#endif
[Setup]
AppId={{BE763199-6B25-4AFD-87F1-F3F3B82E1A61}
AppName=DocPack
AppVersion={#AppVersion}
AppVerName=DocPack {#AppVersion}
AppPublisher=Aaditya Budakoti
VersionInfoCompany=Aaditya Budakoti
VersionInfoProductName=DocPack
VersionInfoDescription=DocPack Setup
VersionInfoVersion={#AppVersion}.0
VersionInfoTextVersion={#AppVersion}
VersionInfoProductVersion={#AppVersion}.0
VersionInfoProductTextVersion={#AppVersion}
AppPublisherURL=https://github.com/AadityaBudakoti/DocPack
AppSupportURL=https://github.com/AadityaBudakoti/DocPack/issues
DefaultDirName={autopf}\DocPack
DefaultGroupName=DocPack
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog commandline
DisableDirPage=no
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir=..\dist
OutputBaseFilename=DocPack-Setup-{#AppVersion}
SetupIconFile=docpack.ico
UninstallDisplayIcon={app}\versions\{#AppVersion}\DocPack.exe
UninstallDisplayName=DocPack
WizardStyle=modern
Compression=lzma2/fast
SolidCompression=yes
#ifdef Sign
SignTool=docpack
SignedUninstaller=yes
#endif
CloseApplications=yes
RestartApplications=no
#ifdef SmokeTest
CreateUninstallRegKey=no
UsePreviousAppDir=no
UsePreviousTasks=no
#endif

[Tasks]
Name: desktopicon; Description: "Create a &desktop shortcut"; GroupDescription: "Shortcuts:"
Name: explorer; Description: "Add Open in DocPack to the PDF right-click menu"; GroupDescription: "File Explorer:"

[Files]
Source: "{#Stage}\*"; DestDir: "{app}\versions\{#AppVersion}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
#ifndef SmokeTest
Name: "{autoprograms}\DocPack"; Filename: "{app}\versions\{#AppVersion}\DocPack.exe"; WorkingDir: "{app}\versions\{#AppVersion}"
Name: "{autoprograms}\DocPack User Manual"; Filename: "{app}\versions\{#AppVersion}\docpack\static\manual.html"; IconFilename: "{app}\versions\{#AppVersion}\DocPack.exe"
Name: "{autoprograms}\Uninstall DocPack"; Filename: "{uninstallexe}"
Name: "{autodesktop}\DocPack"; Filename: "{app}\versions\{#AppVersion}\DocPack.exe"; WorkingDir: "{app}\versions\{#AppVersion}"; Tasks: desktopicon
#else
Name: "{app}\Desktop test"; Filename: "{app}\versions\{#AppVersion}\DocPack.exe"; WorkingDir: "{app}\versions\{#AppVersion}"; Tasks: desktopicon
#endif
Name: "{app}\Uninstall DocPack"; Filename: "{uninstallexe}"

#ifndef SmokeTest
[Registry]
Root: HKA; Subkey: "Software\Classes\DocPack.PDF"; ValueType: string; ValueData: "DocPack PDF"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\DocPack.PDF\DefaultIcon"; ValueType: string; ValueData: """{app}\versions\{#AppVersion}\DocPack.exe"",0"
Root: HKA; Subkey: "Software\Classes\DocPack.PDF\shell\open\command"; ValueType: string; ValueData: """{app}\versions\{#AppVersion}\DocPack.exe"" ""%1"""
Root: HKA; Subkey: "Software\Classes\.pdf\OpenWithProgids"; ValueType: string; ValueName: "DocPack.PDF"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\DocPack\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "DocPack"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\DocPack\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "Open and edit PDFs offline"
Root: HKA; Subkey: "Software\DocPack\Capabilities\FileAssociations"; ValueType: string; ValueName: ".pdf"; ValueData: "DocPack.PDF"
Root: HKA; Subkey: "Software\RegisteredApplications"; ValueName: "DocPack"; ValueType: string; ValueData: "Software\DocPack\Capabilities"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\DocPack"; Flags: deletekey; Check: not WizardIsTaskSelected('explorer')
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\DocPack"; ValueType: string; ValueData: "Open in DocPack"; Tasks: explorer; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\DocPack\command"; ValueType: string; ValueData: """{app}\versions\{#AppVersion}\DocPack.exe"" ""%1"""; Tasks: explorer
#endif

[Run]
Filename: "{app}\versions\{#AppVersion}\DocPack.exe"; Description: "Open DocPack"; WorkingDir: "{app}\versions\{#AppVersion}"; Flags: nowait postinstall skipifsilent
Filename: "{app}\versions\{#AppVersion}\docpack\static\manual.html"; Description: "Read the user manual"; Flags: shellexec postinstall unchecked skipifsilent

[Code]
function NextButtonClick(CurPageID: Integer): Boolean;
var Target: String;
begin
  Result := True;
  if CurPageID = wpSelectDir then begin
    Target := AddBackslash(WizardDirValue);
    if FileExists(Target+'Unregister.bat') or
       (DirExists(Target+'runtime') and not FileExists(Target+'DocPack.exe')) then begin
      MsgBox('This folder contains an earlier portable or preview build. Choose a new folder to keep that copy intact.', mbError, MB_OK);
      Result := False;
    end;
  end;
end;
