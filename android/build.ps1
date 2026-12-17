#Requires -Version 7.0
param(
    [string]$Sdk = $env:ANDROID_HOME,
    [string]$Jdk = $env:JAVA_HOME,
    [string]$KeyDirectory = "$env:LOCALAPPDATA\MuscleMapSigning"
)
$ErrorActionPreference = 'Stop'
if (!$Sdk -or !$Jdk) { throw 'Set ANDROID_HOME and JAVA_HOME (JDK 17).' }
$env:JAVA_HOME = $Jdk
$tools = Join-Path $Sdk 'build-tools\35.0.0'
$androidJar = Join-Path $Sdk 'platforms\android-35\android.jar'
$repo = Split-Path $PSScriptRoot
$work = Join-Path ([IO.Path]::GetTempPath()) ('musclemap-' + [guid]::NewGuid())
$dist = Join-Path $repo 'dist'
$apk = Join-Path $dist 'MuscleMap.apk'
function Invoke-BuildTool([string]$exe) {
    & $exe @args
    if ($LASTEXITCODE -ne 0) { throw "Failed to run $exe" }
}
New-Item -ItemType Directory -Force $work,$dist,$KeyDirectory | Out-Null
Push-Location $work
try {
    New-Item -ItemType Directory -Path assets,assets\data,assets\fonts,classes | Out-Null
    # Explicit file list keeps backups, local-workout.js and private images out of the APK.
    foreach ($file in 'index.html','icon.png','storage.js','guides.js','workout.css','workout.js','data/body.js','data/exercises.js') {
        Copy-Item -LiteralPath "$repo\$file" -Destination "assets\$file"
    }
    Copy-Item "$repo\fonts\*.ttf","$repo\fonts\OFL*.txt" assets\fonts
    New-Item -ItemType Directory -Path assets\media | Out-Null
    Copy-Item -LiteralPath "$repo\ASSETS.md","$repo\tools\videos.json" -Destination assets
    foreach ($clip in (Get-Content "$repo\tools\videos.json" -Raw | ConvertFrom-Json)) {
        if ($clip.id -notmatch '^[0-9]{4}$') { throw 'Invalid video identifier' }
        Copy-Item -LiteralPath "$repo\media\$($clip.id).mp4","$repo\media\$($clip.id).jpg" -Destination assets\media
    }
    Copy-Item -Recurse -LiteralPath "$PSScriptRoot\res" -Destination res
    Copy-Item -LiteralPath "$repo\icon.png" -Destination res\drawable\emblem.png
    Copy-Item -LiteralPath "$PSScriptRoot\AndroidManifest.xml" -Destination AndroidManifest.xml
    Invoke-BuildTool "$tools\aapt2.exe" compile --dir res -o res.zip
    Invoke-BuildTool "$tools\aapt2.exe" link -I $androidJar --manifest AndroidManifest.xml --java generated -o base.apk res.zip
    # aapt2 on Windows can embed backslashes in nested asset names.
    $zip = [IO.Compression.ZipFile]::Open("$work\base.apk", 'Update')
    try {
        foreach ($asset in Get-ChildItem assets -File -Recurse) {
            $entry = [IO.Path]::GetRelativePath($work, $asset.FullName).Replace('\','/')
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $asset.FullName, $entry) | Out-Null
        }
    } finally { $zip.Dispose() }
    Invoke-BuildTool "$Jdk\bin\javac.exe" -encoding UTF-8 -source 8 -target 8 -bootclasspath "$androidJar;$tools\core-lambda-stubs.jar" -d classes "$PSScriptRoot\MainActivity.java" "$PSScriptRoot\RestAlarm.java" generated\com\voypoka\musclemap\R.java
    Invoke-BuildTool "$Jdk\bin\jar.exe" cf app.jar -C classes .
    Invoke-BuildTool "$Jdk\bin\java.exe" -cp "$tools\lib\d8.jar" com.android.tools.r8.D8 --min-api 26 --lib $androidJar app.jar
    Invoke-BuildTool "$tools\aapt.exe" add base.apk classes.dex
    Invoke-BuildTool "$tools\zipalign.exe" -f -p 4 base.apk aligned.apk

    $key = Join-Path $KeyDirectory 'musclemap.p12'
    $passwordFile = Join-Path $KeyDirectory 'password.dpapi'
    if (!(Test-Path $key) -and !(Test-Path $passwordFile)) {
        $password = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
        ConvertTo-SecureString $password -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $passwordFile
    }
    $env:MM_SIGN = Get-Content $passwordFile | ConvertTo-SecureString | ConvertFrom-SecureString -AsPlainText
    if (!(Test-Path $key)) {
        Invoke-BuildTool "$Jdk\bin\keytool.exe" -genkeypair -keystore $key -storetype PKCS12 '-storepass:env' MM_SIGN -alias musclemap -keyalg RSA -keysize 3072 -validity 12000 -dname 'CN=Muscle Map'
    }
    Invoke-BuildTool "$Jdk\bin\java.exe" -jar "$tools\lib\apksigner.jar" sign --ks $key --ks-pass env:MM_SIGN --out $apk aligned.apk
    Invoke-BuildTool "$Jdk\bin\java.exe" -jar "$tools\lib\apksigner.jar" verify --verbose --print-certs $apk
    Get-FileHash $apk
} finally {
    Remove-Item Env:\MM_SIGN -ErrorAction SilentlyContinue
    Pop-Location
    if ((Resolve-Path $work).Path -eq $work -and (Split-Path $work -Leaf) -match '^musclemap-[0-9a-f-]{36}$') {
        Remove-Item -LiteralPath $work -Force -Recurse
    }
}
