# build.ps1 - Compila el paquete karaoke de El Reproductor para Windows (x64): karaoke.py congelado con PyInstaller,
# con onnxruntime-directml (DirectML: cualquier GPU con DirectX 12; si no, la CPU), PyAV (FFmpeg dentro: lee cualquier
# canción y escribe Opus), SwiftF0 (la melodía), el modelo de separación de la voz (UVR-MDX-NET-Voc_FT) y faster-whisper
# (CTranslate2) para escribir las letras que no tiene nadie (el modelo de Whisper no va dentro: la app lo baja aparte).
#
#   powershell -File karaoke\paquete\build.ps1 [-Python python] [-Out <carpeta>]
#
# Deja <Out>\reproductor-karaoke\ (la carpeta del paquete) y <Out>\reproductor-karaoke-win-x64.zip (lo que se publica en
# las releases "karaoke-v<versión>" del repo reproductor; la app lo descarga y lo descomprime).
param(
    [string]$Python = 'python',
    [string]$Out = (Join-Path $PSScriptRoot 'dist')
)

$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $Out | Out-Null
$Out = (Resolve-Path $Out).Path
$work = Join-Path $Out 'work'
$venv = Join-Path $work 'venv'

# Un entorno propio. SwiftF0 pide el onnxruntime de CPU, que es el mismo módulo que el de DirectML: va sin dependencias.
if (-not (Test-Path (Join-Path $venv 'Scripts\python.exe'))) { & $Python -m venv $venv }
$py = Join-Path $venv 'Scripts\python.exe'
& $py -m pip install --quiet --upgrade pip
& $py -m pip install --quiet numpy onnxruntime-directml av pyinstaller
if ($LASTEXITCODE) { throw 'pip install falló' }
& $py -m pip install --quiet --no-deps swift-f0
if ($LASTEXITCODE) { throw 'pip install swift-f0 falló' }
# faster-whisper también pide el onnxruntime de CPU (para su filtro de voz): sus dependencias, a mano
& $py -m pip install --quiet ctranslate2 tokenizers huggingface_hub tqdm
& $py -m pip install --quiet --no-deps faster-whisper
if ($LASTEXITCODE) { throw 'pip install faster-whisper falló' }

# El modelo, de los publicados por UVR, con sus parámetros (los de su model data para Voc_FT)
$modelo = Join-Path $work 'modelo'
New-Item -ItemType Directory -Force -Path $modelo | Out-Null
$onnx = Join-Path $modelo 'UVR-MDX-NET-Voc_FT.onnx'
if (-not (Test-Path $onnx)) {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest 'https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/UVR-MDX-NET-Voc_FT.onnx' -OutFile $onnx -UseBasicParsing
}
'{"fichero": "UVR-MDX-NET-Voc_FT.onnx", "n_fft": 7680, "dim_f": 3072, "dim_t": 256, "compensar": 1.021, "da": "voz"}' |
    Set-Content (Join-Path $modelo 'modelo.json') -Encoding ascii

# Congelar: los módulos del paquete, el modelo y el de SwiftF0 dentro
& $py -m PyInstaller --noconfirm --clean --onedir --name reproductor-karaoke `
    --distpath $Out --workpath (Join-Path $work 'build') --specpath $work `
    --paths $PSScriptRoot --hidden-import audio --hidden-import mdx --hidden-import letra `
    --collect-data swift_f0 --copy-metadata swift-f0 --collect-binaries onnxruntime --collect-binaries av `
    --collect-data faster_whisper --collect-binaries ctranslate2 --collect-submodules faster_whisper `
    --add-data "$modelo;modelo" `
    (Join-Path $PSScriptRoot 'karaoke.py')
if ($LASTEXITCODE) { throw 'PyInstaller falló' }
$dir = Join-Path $Out 'reproductor-karaoke'
Move-Item -Force (Join-Path $dir 'reproductor-karaoke.exe') (Join-Path $dir 'karaoke.exe')

# Qué lleva dentro (la app lo enseña)
$version = (& $py -c "import sys; sys.path.insert(0, r'$PSScriptRoot'); import karaoke; print(karaoke.VERSION)").Trim()
$ort = (& $py -c "import onnxruntime; print(onnxruntime.__version__)").Trim()
# el modelo de Whisper que la app baja aparte (Hugging Face, fijado a una revisión), como lo dice letra.py
$whisper = (& $py -c "import sys, json; sys.path.insert(0, r'$PSScriptRoot'); import letra; print(json.dumps({'repo': letra.MODELO, 'revision': letra.REVISION, 'ficheros': letra.FICHEROS}))").Trim() | ConvertFrom-Json
@{ paquete = $version; modelo = 'UVR-MDX-NET-Voc_FT'; onnxruntime = $ort; whisper = $whisper; built = (Get-Date -Format 'yyyy-MM-dd') } |
    ConvertTo-Json -Depth 4 | Set-Content (Join-Path $dir '_internal\karaoke.json') -Encoding utf8

$zip = Join-Path $Out 'reproductor-karaoke-win-x64.zip'
Remove-Item $zip -ErrorAction SilentlyContinue
Compress-Archive -Path (Join-Path $dir '*') -DestinationPath $zip
"Paquete karaoke listo: $zip ($([math]::Round((Get-Item $zip).Length / 1MB)) MB; versión $version)"
