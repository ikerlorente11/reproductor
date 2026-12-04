"""Shared by the phase 0 scripts: the songs, reading and writing audio with the engine's ffmpeg, where results go."""
import csv
import os
import subprocess
import time
from pathlib import Path

import numpy as np

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent
MODELOS = RAIZ / 'modelos'
SALIDA = RAIZ / 'salida'
RATE = 44100

# the ffmpeg the download engine already carries (the karaoke pack will use the same one)
_MOTOR = Path(os.environ['LOCALAPPDATA']) / 'com.ikerlorente11.reproductor' / 'motor'
FFMPEG = next((str(p) for p in sorted(_MOTOR.glob('motor-v*/ffmpeg.exe'))), 'ffmpeg')
os.environ['PATH'] = str(Path(FFMPEG).parent) + os.pathsep + os.environ['PATH']


def canciones() -> list[Path]:
    return [Path(l.strip()) for l in (RAIZ / 'canciones.txt').read_text(encoding='utf-8').splitlines() if l.strip()]


def nombre(p: Path) -> str:
    """A short name for a song's results folder."""
    s = p.stem.replace('SpotiDown.App - ', '').split(' _from')[0].split(' (From')[0]
    return ''.join(c if c.isalnum() or c in ' -' else '_' for c in s).strip()[:40]


def leer(p: Path, rate: int = RATE, mono: bool = False) -> np.ndarray:
    """A song decoded: float32, (channels, samples)."""
    ch = 1 if mono else 2
    out = subprocess.run([FFMPEG, '-v', 'error', '-i', str(p), '-f', 'f32le', '-ac', str(ch), '-ar', str(rate), '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(out, dtype=np.float32).reshape(-1, ch).T.copy()


def escribir(p: Path, audio: np.ndarray, rate: int = RATE):
    """Writes (channels, samples) float32; the extension says the format (.opus at 128 kbps, .wav)."""
    p.parent.mkdir(parents=True, exist_ok=True)
    a = np.ascontiguousarray(audio.T.astype(np.float32))
    args = ['-c:a', 'libopus', '-b:a', '128k'] if p.suffix == '.opus' else []
    subprocess.run([FFMPEG, '-v', 'error', '-y', '-f', 'f32le', '-ac', str(a.shape[1]), '-ar', str(rate), '-i', '-',
                    *args, str(p)], input=a.tobytes(), check=True)


def apuntar(fichero: str, fila: dict):
    """Adds a row of measures to salida/<fichero>.csv."""
    SALIDA.mkdir(parents=True, exist_ok=True)
    p = SALIDA / f'{fichero}.csv'
    nuevo = not p.exists()
    with p.open('a', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=list(fila))
        if nuevo:
            w.writeheader()
        w.writerow(fila)


class Reloj:
    def __enter__(self):
        self.t = time.perf_counter()
        return self

    def __exit__(self, *_):
        self.s = time.perf_counter() - self.t
