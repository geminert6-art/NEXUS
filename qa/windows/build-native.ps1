$ErrorActionPreference='Stop'
if($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:GITHUB_REPOSITORY -ine 'geminert6-art/NEXUS' -or $env:GITHUB_ACTOR -ne $env:GITHUB_REPOSITORY_OWNER -or ($env:GITHUB_EVENT_NAME -ne 'workflow_dispatch' -and !($env:GITHUB_EVENT_NAME -eq 'push' -and $env:GITHUB_REF -eq 'refs/heads/fix/native-qualification-and-integrity'))){throw 'Hosted owner-dispatched qualification only'}
if((git rev-parse HEAD) -ne $env:GITHUB_SHA){throw 'Unexpected source revision'}
$root=(Get-Location).Path
$work=Join-Path $env:RUNNER_TEMP 'nexus-native-windows'
if(Test-Path $work){throw 'Choose fresh workspace'}
New-Item -ItemType Directory $work | Out-Null
$package=Join-Path $work 'webview.zip'
Invoke-WebRequest -Uri 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3405.78/microsoft.web.webview2.1.0.3405.78.nupkg' -OutFile $package
if((Get-FileHash $package -Algorithm SHA256).Hash.ToLowerInvariant() -ne 'd035807b2aaba871e8c014759626f566e96934e6ce6f0587056ee81d5228c373'){throw 'WebView2 SDK checksum mismatch'}
Expand-Archive $package (Join-Path $work 'sdk')
$sdk=Join-Path $work 'sdk'
$vs=& "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -requires Microsoft.Component.MSBuild -property installationPath
$csc=Join-Path $vs 'MSBuild\Current\Bin\Roslyn\csc.exe'
$ref="${env:ProgramFiles(x86)}\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8"
if(!(Test-Path $csc) -or !(Test-Path $ref)){throw 'Compiler or net48 references missing'}
$out=Join-Path $root 'out\win'; New-Item -ItemType Directory $out -Force|Out-Null
$refs=@('mscorlib','System','System.Core','System.Drawing','System.Windows.Forms','System.Web.Extensions')|ForEach-Object {"-r:$ref\$_.dll"}
$wv=@("$sdk\lib\net462\Microsoft.Web.WebView2.Core.dll","$sdk\lib\net462\Microsoft.Web.WebView2.WinForms.dll")
$wv|ForEach-Object {Copy-Item $_ $out}; Copy-Item "$sdk\runtimes\win-x64\native\WebView2Loader.dll" $out
$refs+=($wv|ForEach-Object {"-r:$_"})
$files=@(Get-ChildItem windows\*.cs|ForEach-Object FullName)
& $csc -nologo -noconfig '-nostdlib+' -langversion:7.2 -platform:x64 -optimize+ -target:winexe '-win32icon:windows/nexus.ico' "-out:$out\NEXUS.exe" @refs @files
if($LASTEXITCODE){throw 'Windows compiler failed'}
Copy-Item app "$out\app" -Recurse
$catalog=Join-Path $work 'TestCatalog.exe'
& $csc -nologo -noconfig '-nostdlib+' -langversion:7.2 -platform:x64 "-out:$catalog" @refs windows\Catalog.cs tests\TestCatalog.cs
if($LASTEXITCODE){throw 'Catalog test compile failed'}
& $catalog
if($LASTEXITCODE){throw 'Native catalog test failed'}
$picker=Join-Path $work 'Picker.exe'
$uia=@('UIAutomationClient','UIAutomationTypes','WindowsBase') | ForEach-Object {"-r:$ref\$_.dll"}
& $csc -nologo -noconfig '-nostdlib+' -langversion:7.2 -platform:x64 "-out:$picker" @refs @uia qa\windows\Picker.cs
if($LASTEXITCODE){throw 'Picker driver compile failed'}
$nsis=@("${env:ProgramFiles(x86)}\NSIS\makensis.exe","$env:ProgramFiles\NSIS\makensis.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if(!$nsis){
 # Standard signed/checksummed Chocolatey package, only on this disposable hosted runner.
 choco install nsis --version=3.11 --yes --no-progress
 if($LASTEXITCODE){throw 'Pinned NSIS installation failed'}
 $nsis=@("${env:ProgramFiles(x86)}\NSIS\makensis.exe","$env:ProgramFiles\NSIS\makensis.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if(!$nsis){throw 'NSIS missing after install'}
$nsisVersion=& $nsis /VERSION
if($LASTEXITCODE -or "$nsisVersion" -notmatch '3\.11'){throw 'Unexpected NSIS version'}
Push-Location windows
try { & $nsis /V2 setup.nsi; if($LASTEXITCODE){throw 'NSIS failed'} } finally {Pop-Location}
$profile=Join-Path $env:LOCALAPPDATA 'NEXUSAtlas';$install=Join-Path $env:LOCALAPPDATA 'Programs\NEXUS'
if((Test-Path $profile) -or (Test-Path $install)){throw 'Refusing existing NEXUS data or installation'}
$installer=Start-Process -FilePath (Join-Path $root 'out\NEXUS-Setup-x64.exe') -ArgumentList '/S' -PassThru -Wait
if($installer.ExitCode){throw 'Installer failed'}
Get-ChildItem $out -File -Recurse | ForEach-Object {
 $rel=$_.FullName.Substring($out.Length+1);$dest=Join-Path $install $rel
 if(!(Test-Path $dest) -or (Get-FileHash $_.FullName).Hash -ne (Get-FileHash $dest).Hash){throw 'Installed payload mismatch'}
}
# Probe the actual WebView2 runtime with the same SDK/loader as the installed host.
$probe=Join-Path $work 'RuntimeProbe.exe'
& $csc -nologo -noconfig '-nostdlib+' -langversion:7.2 -platform:x64 "-out:$probe" @refs qa\windows\RuntimeProbe.cs
if($LASTEXITCODE){throw 'Runtime probe compile failed'}
Copy-Item "$sdk\lib\net462\Microsoft.Web.WebView2.Core.dll" $work;Copy-Item "$sdk\runtimes\win-x64\native\WebView2Loader.dll" $work
& $probe
if($LASTEXITCODE){
 # Microsoft official Evergreen bootstrapper; accept only valid Microsoft Authenticode signature.
 $bootstrapper=Join-Path $work 'MicrosoftEdgeWebview2Setup.exe'
 Invoke-WebRequest -Uri 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $bootstrapper
 $signature=Get-AuthenticodeSignature $bootstrapper
 if($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '(^|, )O=Microsoft Corporation(,|$)'){throw 'Microsoft WebView2 bootstrapper signature verification failed'}
 $setup=Start-Process -FilePath $bootstrapper -ArgumentList '/silent','/install' -PassThru -Wait
 if($setup.ExitCode){throw 'WebView2 runtime install failed'}
 & $probe
 if($LASTEXITCODE){throw 'WebView2 runtime still unavailable'}
}
node qa/android/exchange-fixtures.mjs write $work
if($LASTEXITCODE){throw 'Synthetic exchange fixtures failed'}
$expectedRecovery=(Get-FileHash "$work\Nexus QA remote.nexus").Hash.ToLowerInvariant()
$installedQA=Join-Path $work 'InstalledQualification.exe'
& $csc -nologo -noconfig '-nostdlib+' -langversion:7.2 -platform:x64 "-out:$installedQA" @refs @uia qa\windows\InstalledQualification.cs
if($LASTEXITCODE){throw 'Installed UI Automation driver compile failed'}
$native=Start-Process -FilePath $installedQA -ArgumentList "`"$install\NEXUS.exe`"","`"$picker`"","`"$work`"" -PassThru -NoNewWindow
if(!$native.WaitForExit(360000)){Stop-Process -Id $native.Id -Force;throw 'Installed UI Automation exceeded test timeout'}
$installedExit=$native.ExitCode
if(Test-Path "$work\installed-ui-summary.json"){
 $summary=Get-Content "$work\installed-ui-summary.json" -Raw|ConvertFrom-Json -AsHashtable
 $summary.source=$env:GITHUB_SHA;$summary.installedUiPassed=$summary.passed;$summary.passed=$false;$summary.installedExeSha256=(Get-FileHash "$install\NEXUS.exe").Hash.ToLowerInvariant();$summary.installerSha256=(Get-FileHash "$root\out\NEXUS-Setup-x64.exe").Hash.ToLowerInvariant();$summary|ConvertTo-Json -Depth 5 | Set-Content "$work\summary.json"
}
if($installedExit -ne 0){
 if((Test-Path "$work\remote-result.nexus") -and (Test-Path "$work\summary.json")){
  node qa/android/exchange-fixtures.mjs verify $work
  if($LASTEXITCODE -eq 0){$partial=Get-Content "$work\summary.json" -Raw|ConvertFrom-Json -AsHashtable;$partial.nativeV2PayloadIndependentlyDecrypted=$true;$partial|ConvertTo-Json -Depth 5|Set-Content "$work\summary.json"}
 }
 # Diagnose exact Host source independently of CDP. Never report this as an
 # installed-binary gate pass. The original process is already closed by native.py.
 if(Get-Process -Name NEXUS -ErrorAction SilentlyContinue){throw 'Owned installed app did not close; refusing a second process'}
 $diag=Join-Path $work 'host-probe';New-Item -ItemType Directory $diag|Out-Null
 Copy-Item "$out\app" "$diag\app" -Recurse
 Copy-Item "$out\Microsoft.Web.WebView2.Core.dll","$out\Microsoft.Web.WebView2.WinForms.dll","$out\WebView2Loader.dll" $diag
 & $csc -nologo -noconfig '-nostdlib+' -langversion:7.2 -platform:x64 -target:exe '-main:Nexus.StartupProbe' '-win32icon:windows/nexus.ico' "-out:$diag\StartupProbe.exe" @refs @files qa\windows\StartupProbe.cs
 if($LASTEXITCODE){throw 'Host-source startup probe compile failed'}
 if((Test-Path "$work\remote-result.nexus") -and (Test-Path "$work\summary.json")){
  # Only the fresh owned synthetic runner profile from the now-closed installed
  # app. Independently verify its persisted encrypted backup, not a new profile.
  Remove-Item Env:WEBVIEW2_USER_DATA_FOLDER -ErrorAction SilentlyContinue
  Remove-Item Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
  $rp=Start-Process -FilePath "$diag\StartupProbe.exe" -ArgumentList $expectedRecovery -PassThru -NoNewWindow
  if(!$rp.WaitForExit(45000)){Stop-Process -Id $rp.Id -Force;Write-Output 'Same-profile recovery probe timed out'}
  elseif($rp.ExitCode -eq 0){$partial=Get-Content "$work\summary.json" -Raw|ConvertFrom-Json -AsHashtable;$partial.nativeRecoveryStoredVerified=$true;$partial|ConvertTo-Json -Depth 5|Set-Content "$work\summary.json"}
 }
 $env:WEBVIEW2_USER_DATA_FOLDER=Join-Path $diag 'Profile'
 Remove-Item Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
 $dp=Start-Process -FilePath "$diag\StartupProbe.exe" -PassThru -NoNewWindow
 if(!$dp.WaitForExit(45000)){Stop-Process -Id $dp.Id -Force;Write-Output 'Host source startup probe timed out'}
 else{Write-Output "Host source startup probe exit: $($dp.ExitCode)"}
 throw 'Actual installed native UI gate failed (diagnostic only)'
}

node qa/android/exchange-fixtures.mjs verify $work
if($LASTEXITCODE){throw 'Actual selected Windows V2 file independent verification failed'}
git diff --exit-code
if($LASTEXITCODE){throw 'Source changed during test'}
git diff --cached --exit-code
if($LASTEXITCODE){throw 'Source index changed during test'}
$summary=Get-Content "$work\summary.json" -Raw|ConvertFrom-Json -AsHashtable
if(!$summary.installedUiPassed){throw 'Installed UI evidence absent'}
$summary.nativeV2PayloadIndependentlyDecrypted=$true;$summary.sourceAfterVerified=$true;$summary.passed=$true;$summary|ConvertTo-Json -Depth 5|Set-Content "$work\summary.json"
