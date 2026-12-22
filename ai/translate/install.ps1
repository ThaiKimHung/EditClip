$ErrorActionPreference = 'Stop'
$model = 'https://huggingface.co/Xenova/m2m100_418M/resolve/9c374f0b7aca709787cea97b047bfbbd1559d177'
$files = @{
    'onnx/decoder_model_merged_quantized.onnx' = '007654bcabb6cea6fd3bde34ce933137b431330b3755781145d7b6906270b45a'
    'onnx/encoder_model_quantized.onnx' = '13a94e354a9140764eb81102d77d3ec6952d796e6f113c651eeb3c3443da0386'
    'tokenizer.json' = '03d9e111731c2d71f39a2c2a88499743e4c251385d07f0384b4349a23ba54363'
}
foreach ($key in $files.Keys) {
    $dest = Join-Path $PSScriptRoot ([IO.Path]::GetFileName($key))
    if (Test-Path -LiteralPath $dest) {
        if ((Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash -eq $files[$key]) { continue }
        throw "Existing file differs. Back it up and move it before retrying: $dest"
    }
    $tmp = "$dest.$([guid]::NewGuid()).part"
    try {
        curl.exe --fail --location --retry 3 --output $tmp "$model/$key"
        if ($LASTEXITCODE -ne 0) { throw "Download failed: $key" }
        if ((Get-FileHash -LiteralPath $tmp -Algorithm SHA256).Hash -ne $files[$key]) { throw "Invalid checksum: $key" }
        Move-Item -LiteralPath $tmp -Destination $dest
    } finally {
        if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp }
    }
}
Write-Output 'M2M100 is ready.'
