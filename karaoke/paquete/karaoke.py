"""
The karaoke pack of El Reproductor's desktop app: a song in, what the karaoke needs out. Frozen with PyInstaller
(build.ps1) with its model; the app downloads it apart (releases `karaoke-v*`) and calls it once per song:

    karaoke.exe procesar <song> <folder> [--dispositivo auto|dml|cpu]
    karaoke.exe letra <folder> --modelo <whisper folder> [--idioma es|en|…]
    karaoke.exe info          what it carries and whether this PC's GPU takes DirectML (JSON)

`procesar` leaves in <folder>:
- instrumental.opus, voz.opus: the song without its voice and the voice alone (Ogg Opus, 128 kbps, 48 kHz); played
  together at the same volume they are the song again;
- melodia.json: the voice's pitch every 10 ms (`f0`, Hz; 0 where nobody sings);
- meta.json: the pack's version, the model, where it ran, how long the song is and how long each step took.

`letra` writes the lyrics of a song already processed (its voz.opus) into <folder>/letra.json, with Whisper
(letra.py; the model is downloaded apart by the app): {"idioma", "modelo", "lineas": [{"t", "e", "text", "palabras"}]}.

It tells how it goes on stdout, one JSON per line: {"fase": "leyendo"|"separando"|"melodia"|"guardando", "progreso":
0–1} ("transcribiendo" for `letra`) and at the end {"fase": "lista", ...meta} or {"error": "..."} (exit code 1). It ends with the app (the app's
process, KARAOKE_PARENT_PID).
"""
from __future__ import annotations

import json
import os
import sys
import threading
import time
from pathlib import Path

VERSION = '0.2.2'


def _aqui() -> Path:
    return Path(getattr(sys, '_MEIPASS', Path(__file__).resolve().parent))


def _decir(**datos):
    sys.stdout.write(json.dumps(datos, ensure_ascii=False) + '\n')
    sys.stdout.flush()


def _vivo(pid: int) -> bool:
    if sys.platform != 'win32':
        try:
            os.kill(pid, 0)
            return True
        except OSError:
            return False
    import ctypes
    k = ctypes.windll.kernel32
    h = k.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not h:
        return False
    code = ctypes.c_ulong()
    ok = k.GetExitCodeProcess(h, ctypes.byref(code))
    k.CloseHandle(h)
    return bool(ok) and code.value == 259  # STILL_ACTIVE


def _seguir_a_la_app():
    pid = int(os.environ.get('KARAOKE_PARENT_PID') or 0)
    if not pid:
        return

    def vigilar():
        while _vivo(pid):
            time.sleep(2)
        os._exit(0)
    threading.Thread(target=vigilar, daemon=True).start()


def melodia(voz16k):
    """The voice's pitch every 10 ms (SwiftF0 gives one every 16 ms: the nearest is taken)."""
    import numpy as np
    from swift_f0 import SwiftF0
    r = SwiftF0().detect(voz16k, 16000, fmin=65.0, fmax=1100.0)
    # voiced from 0.5 (as it is calibrated); the separation's leftovers are quiet: under -45 dB nobody sings
    f0 = np.where((r.confidence >= 0.5) & (r.loudness_db > -45), r.pitch_hz, 0.0)
    t = np.arange(len(voz16k) // 160 + 1) * 0.01
    idx = np.clip(np.searchsorted(r.timestamps, t), 0, len(f0) - 1)
    return [round(float(v), 1) for v in f0[idx]]


def procesar(entrada: Path, carpeta: Path, dispositivo: str):
    import numpy as np

    import audio
    import mdx
    tiempos = {}
    t0 = time.perf_counter()
    _decir(fase='leyendo', progreso=0)
    mezcla = audio.leer(entrada)
    duracion = mezcla.shape[1] / audio.RATE
    tiempos['leer'] = time.perf_counter() - t0

    t = time.perf_counter()
    modelo = mdx.Modelo.de(_aqui() / 'modelo')
    sesion, donde = mdx.sesion(modelo, dispositivo)
    _decir(fase='separando', progreso=0, dispositivo=donde)
    ultimo = [0.0]

    def progreso(p):
        if p - ultimo[0] >= 0.02 or p >= 1:
            ultimo[0] = p
            _decir(fase='separando', progreso=round(p, 3))
    try:
        voz, inst = mdx.separar(mezcla, modelo, sesion, progreso)
    except Exception:
        # DirectML can also fail halfway (a busy integrated GPU: a Vega 8 did, now and then), and then Windows' message,
        # in its own code page, reaches Python as a UnicodeDecodeError: the song again on the CPU, slower but sure.
        if donde != 'dml' or dispositivo == 'dml':
            raise
        del sesion
        sesion, donde = mdx.sesion(modelo, 'cpu')
        ultimo[0] = 0.0
        _decir(fase='separando', progreso=0, dispositivo=donde)
        voz, inst = mdx.separar(mezcla, modelo, sesion, progreso)
    tiempos['separar'] = time.perf_counter() - t

    t = time.perf_counter()
    _decir(fase='melodia', progreso=0)
    f0 = melodia(audio.a_16k_mono(voz))
    tiempos['melodia'] = time.perf_counter() - t

    t = time.perf_counter()
    _decir(fase='guardando', progreso=0)
    # the voice can pass 1 (the model's compensation): both parts lowered alike, so together they still are the song
    pico = float(max(np.abs(voz).max(), np.abs(inst).max(), 1e-9))
    ganancia = min(1.0, 0.98 / pico)
    carpeta.mkdir(parents=True, exist_ok=True)
    audio.escribir_opus(carpeta / 'instrumental.opus', inst * ganancia)
    audio.escribir_opus(carpeta / 'voz.opus', voz * ganancia)
    (carpeta / 'melodia.json').write_text(json.dumps({'hop': 0.01, 'f0': f0}), encoding='utf-8')
    tiempos['guardar'] = time.perf_counter() - t
    meta = {
        'paquete': VERSION, 'modelo': Path(modelo.fichero).stem, 'dispositivo': donde, 'duracion': round(duracion, 2),
        'ganancia': round(ganancia, 4), 'con_voz': round(float(np.mean(np.array(f0) > 0)), 3),
        'tiempos': {k: round(v, 1) for k, v in tiempos.items()}, 'hecho': time.strftime('%Y-%m-%dT%H:%M:%S'),
    }
    # meta.json last: a folder with it is a song finished
    (carpeta / 'meta.json').write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding='utf-8')
    _decir(fase='lista', progreso=1, **meta)


def letra(carpeta: Path, modelo: Path, idioma: str | None):
    import audio
    import letra as whisper
    t0 = time.perf_counter()
    voz = carpeta / 'voz.opus'
    if not voz.is_file():
        raise FileNotFoundError('la canción no está separada (falta voz.opus)')
    if not (modelo / 'model.bin').is_file():
        raise FileNotFoundError('falta el modelo de Whisper')
    _decir(fase='transcribiendo', progreso=0)
    ultimo = [0.0]

    def progreso(p):
        if p - ultimo[0] >= 0.02 or p >= 1:
            ultimo[0] = p
            _decir(fase='transcribiendo', progreso=round(p, 3))
    try:
        m = json.loads((carpeta / 'melodia.json').read_text(encoding='utf-8'))
        f0, hop = m['f0'], m['hop']
    except (OSError, ValueError, KeyError):
        f0, hop = None, 0.01
    hecha = whisper.transcribir(audio.leer(voz, 16000, 1)[0], modelo, idioma, progreso, f0, hop)
    datos = {'paquete': VERSION, 'modelo': whisper.MODELO.split('/')[-1], **hecha,
             'tiempo': round(time.perf_counter() - t0, 1), 'hecho': time.strftime('%Y-%m-%dT%H:%M:%S')}
    tmp = carpeta / 'letra.part'
    tmp.write_text(json.dumps(datos, ensure_ascii=False), encoding='utf-8')
    tmp.replace(carpeta / 'letra.json')
    _decir(fase='lista', progreso=1, idioma=datos['idioma'], lineas=len(datos['lineas']), tiempo=datos['tiempo'])


def info():
    import onnxruntime as ort
    datos = {'paquete': VERSION, 'proveedores': ort.get_available_providers()}
    try:
        datos.update(json.loads((_aqui() / 'karaoke.json').read_text(encoding='utf-8-sig')))
    except OSError:
        pass
    print(json.dumps(datos, ensure_ascii=False))


def main():
    # into a pipe Windows would write in its own code page (cp1252): the JSON lines go out in UTF-8, tildes and all
    sys.stdout.reconfigure(encoding='utf-8')
    sys.path.insert(0, str(_aqui()))
    _seguir_a_la_app()
    args = sys.argv[1:]
    if args[:1] == ['info']:
        return info()
    if args[:1] == ['procesar'] and len(args) >= 3:
        disp = 'auto'
        if '--dispositivo' in args:
            disp = args[args.index('--dispositivo') + 1]
        try:
            procesar(Path(args[1]), Path(args[2]), disp)
        except Exception as e:  # noqa: BLE001 — whatever it is, the app shows it
            _decir(error=f'{type(e).__name__}: {e}')
            sys.exit(1)
        return
    if args[:1] == ['letra'] and len(args) >= 2 and '--modelo' in args:
        idioma = args[args.index('--idioma') + 1] if '--idioma' in args else None
        try:
            letra(Path(args[1]), Path(args[args.index('--modelo') + 1]), idioma)
        except Exception as e:  # noqa: BLE001 — whatever it is, the app shows it
            _decir(error=f'{type(e).__name__}: {e}')
            sys.exit(1)
        return
    print(__doc__)
    sys.exit(2)


if __name__ == '__main__':
    main()
