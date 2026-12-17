param([Parameter(Mandatory)][string]$Source,[string]$FFmpeg="ffmpeg")
$ErrorActionPreference='Stop'
$media=Join-Path (Split-Path $PSScriptRoot) media
$entries=Get-Content "$PSScriptRoot/videos.json" -Raw | ConvertFrom-Json
$entries | ForEach-Object -Parallel {
    $id=$_.id
    $sourceName = if ($_.wger) { "$($_.wger).mp4" } else { Split-Path $_.url -Leaf }
    $src=Join-Path $using:Source $sourceName
    if (!(Test-Path $src)) {
        curl.exe --retry 2 -fsSL $_.url -o $src
    }
    if ((Get-FileHash $src).Hash -ne $_.sha256) {throw "Source mismatch $id"}
    $fps=$_.fps
    $mp4=Join-Path $using:media "$id.mp4"
    $jpg=Join-Path $using:media "$id.jpg"
    $filter = if ($_.sourceFps) { "setpts=N/($fps*TB)" } else { "scale=1280:720,fps=$fps" }
    & $using:FFmpeg -loglevel error -ss $_.start -threads 2 -i $src -t 9 -an -filter_threads 1 -vf $filter -r $fps -pix_fmt yuv420p -c:v libx264 -threads 2 -crf 22 -maxrate 1800k -bufsize 2700k -preset veryfast -movflags +faststart -y $mp4
    if ($LASTEXITCODE) {throw "Video failed $id"}
    & $using:FFmpeg -loglevel error -ss 1.5 -i $mp4 -vf "scale=384:216" -frames:v 1 -q:v 3 -y $jpg
    if ($LASTEXITCODE) {throw "Cover failed $id"}
    $id
} -ThrottleLimit 3
