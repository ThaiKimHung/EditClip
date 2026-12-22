# Windows x64, PowerShell 5.1+
$ErrorActionPreference = 'Stop'
$bin = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\bin\voice'))
$model = Join-Path $PSScriptRoot 'vi_VN-vais1000-medium.onnx'
$zip = Join-Path ([IO.Path]::GetTempPath()) ("piper-" + [guid]::NewGuid() + ".zip")
$part = "$model.part"
function Get-VoicePayload([string]$Url, [string]$Path, [string]$Sha) {
    curl.exe --fail --location --retry 2 --output $Path $Url
    if ($LASTEXITCODE -ne 0) { throw "Download failed: $Url" }
    if ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -ne $Sha) { throw "SHA256 mismatch: $Path" }
}
try {
    Get-VoicePayload 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip' $zip 'F3C58906402B24F3A96D92145F58ACBA6D86C9B5DB896D207F78DC80811EFCEA'
    Get-VoicePayload 'https://huggingface.co/rhasspy/piper-voices/resolve/b4e358ffcb232591bf73a540e70f7de528e4174a/vi/vi_VN/vais1000/medium/vi_VN-vais1000-medium.onnx' $part 'EC7C89E2C85F4D1EDC24B6120C18AAF1BDA614F06B511567EB9C7C0DE15E2DAB'
    New-Item -ItemType Directory -Path $bin -Force | Out-Null
    tar.exe -xf $zip -C $bin --strip-components 1
    if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath (Join-Path $bin 'piper.exe'))) { throw 'Piper extraction failed' }
    Move-Item -LiteralPath $part -Destination $model -Force
    Write-Output 'Vietnamese voice installed.'
} finally {
    foreach ($path in @($zip,$part)) {
        if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
    }
}
