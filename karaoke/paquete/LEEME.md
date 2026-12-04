# Paquete karaoke

Lo que hace el trabajo pesado del karaoke en el escritorio: de una canción saca la instrumental, la voz y la melodía.
La app lo descarga aparte la primera vez (releases `karaoke-v*` de este repo, el zip `reproductor-karaoke-win-x64.zip`)
y lo llama una vez por canción (`src-tauri/src/karaoke.rs` de la app de escritorio, en pc-toolkit).

```sh
karaoke.exe procesar <canción> <carpeta> [--dispositivo auto|dml|cpu]
karaoke.exe info
```

Deja en la carpeta `instrumental.opus` y `voz.opus` (juntas al mismo volumen son la canción; las dos van bajadas por
igual, `meta.ganancia`, para que la voz no sature), `melodia.json` (el tono cada 10 ms, 0 donde no canta nadie) y
`meta.json` (lo último: una carpeta con él es una canción terminada). Va diciendo cómo va en stdout, un JSON por línea.

- Separación: `UVR-MDX-NET-Voc_FT` (MDX-Net, `mdx.py`, con numpy y onnxruntime-directml): DirectML si hay una GPU con
  DirectX 12, la CPU si no o si falla. Unos 0,2× la duración de la canción con GPU; 0,9× sin ella.
- Melodía: SwiftF0 (2–3 s por canción).
- Audio: PyAV (FFmpeg dentro): lee lo que suene en la app y escribe Opus. No hace falta el ffmpeg del motor.

Compilar (Windows, Python 3.13): `powershell -File karaoke\paquete\build.ps1` deja `karaoke/paquete/dist/` con la
carpeta y el zip (~130 MB). Por qué así y no de otra manera: `karaoke/fase0/LEEME.md`.
