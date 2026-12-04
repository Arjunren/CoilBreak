param(
    [string]$AndroidSdk = $env:ANDROID_SDK_ROOT,
    [string]$Jdk = $env:JAVA_HOME,
    [switch]$WebViewDebug
)
$ErrorActionPreference = 'Stop'
if (!$AndroidSdk) { $AndroidSdk = $env:ANDROID_HOME }
if (!$AndroidSdk) { $AndroidSdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
if (!$Jdk -or !(Test-Path (Join-Path $Jdk 'bin\javac.exe'))) { throw 'Pass -Jdk with a JDK 17 installation, or set JAVA_HOME.' }
$env:JAVA_HOME = $Jdk
$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root 'app\src\main'
$out = Join-Path $root 'build'
$classes = Join-Path $out 'classes'
$dex = Join-Path $out 'dex'
$android = Join-Path $AndroidSdk 'platforms\android-35\android.jar'
$bin = Join-Path $AndroidSdk 'build-tools\35.0.0'
if (!(Test-Path $android) -or !(Test-Path "$bin\aapt2.exe")) { throw 'Install Android platform 35 and build-tools 35.0.0, or pass -AndroidSdk with their SDK path.' }
New-Item -ItemType Directory -Force $out,$classes,$dex | Out-Null
function Invoke-Tool($program, [string[]]$arguments) {
    & $program @arguments
    if ($LASTEXITCODE -ne 0) { throw "$program exited with code $LASTEXITCODE" }
}
Invoke-Tool "$bin\aapt2.exe" @('compile','--dir',"$src\res",'-o',"$out\resources.zip")
$link = @('link','-I',$android,'--manifest',"$src\AndroidManifest.xml",'-A',"$src\assets",'-o',"$out\unsigned.apk","$out\resources.zip")
if ($WebViewDebug) { $link += '--debug-mode' }
Invoke-Tool "$bin\aapt2.exe" $link
$sources = @(Get-ChildItem "$src\java" -Recurse -Filter '*.java' | ForEach-Object FullName)
Invoke-Tool "$Jdk\bin\javac.exe" (@('--release','8','-encoding','UTF-8','-classpath',$android,'-d',$classes) + $sources)
Invoke-Tool "$Jdk\bin\jar.exe" @('cf',"$out\classes.jar",'-C',$classes,'.')
Invoke-Tool "$bin\d8.bat" @('--min-api','24','--lib',$android,'--output',$dex,"$out\classes.jar")
Invoke-Tool "$Jdk\bin\jar.exe" @('uf',"$out\unsigned.apk",'-C',$dex,'classes.dex')
Invoke-Tool "$bin\zipalign.exe" @('-f','4',"$out\unsigned.apk","$out\aligned.apk")
$key = Join-Path $out 'debug.keystore'
if (!(Test-Path $key)) {
    Invoke-Tool "$Jdk\bin\keytool.exe" @('-genkeypair','-keystore',$key,'-storepass','android','-keypass','android',
        '-alias','androiddebugkey','-keyalg','RSA','-keysize','2048','-validity','10000','-dname','CN=Android Debug,O=Android,C=US')
}
Invoke-Tool "$bin\apksigner.bat" @('sign','--ks',$key,'--ks-pass','pass:android','--key-pass','pass:android',
    '--out',"$out\coilbreak-debug.apk","$out\aligned.apk")
Invoke-Tool "$bin\apksigner.bat" @('verify','--verbose',"$out\coilbreak-debug.apk")
Write-Output "$out\coilbreak-debug.apk"
