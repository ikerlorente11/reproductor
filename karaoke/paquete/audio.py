"""Reading and writing audio with PyAV (FFmpeg inside: any song the app plays, and Opus out), no ffmpeg.exe needed."""
from pathlib import Path

import av
import numpy as np

RATE = 44100


def _abrir(ruta: Path):
    """A song opened to read. Its tags are not needed, and they come in any encoding (ID3v1 in Latin-1, lyrics said
    to be UTF-8 that are not): PyAV up to 18 decodes them strictly unless told otherwise, and one «á» stopped the song."""
    try:
        return av.open(str(ruta), metadata_errors='replace')
    except TypeError:  # PyAV 19 dropped the option: it no longer fails on them
        return av.open(str(ruta))


def leer(ruta: Path, rate: int = RATE, canales: int = 2) -> np.ndarray:
    """A song decoded whole: float32, (channels, samples), at `rate`."""
    layout = 'stereo' if canales == 2 else 'mono'
    partes = []
    with _abrir(ruta) as f:
        pista = next((s for s in f.streams if s.type == 'audio'), None)
        if pista is None:
            raise ValueError('el archivo no tiene sonido')
        conv = av.AudioResampler(format='fltp', layout=layout, rate=rate)
        for paquete in f.demux(pista):
            for trama in paquete.decode():
                for t in conv.resample(trama):
                    partes.append(t.to_ndarray())
        for t in conv.resample(None):
            partes.append(t.to_ndarray())
    if not partes:
        raise ValueError('el archivo no tiene sonido')
    return np.concatenate(partes, axis=1).astype(np.float32)


def a_16k_mono(x: np.ndarray) -> np.ndarray:
    """(2, samples) at 44.1 kHz → mono at 16 kHz, through FFmpeg's resampler."""
    conv = av.AudioResampler(format='flt', layout='mono', rate=16000)
    mono = np.ascontiguousarray(x.mean(axis=0, keepdims=True), dtype=np.float32)
    out = []
    paso = RATE * 10
    for i in range(0, mono.shape[1], paso):
        trama = av.AudioFrame.from_ndarray(np.ascontiguousarray(mono[:, i:i + paso]), format='flt', layout='mono')
        trama.sample_rate = RATE
        out += [t.to_ndarray()[0] for t in conv.resample(trama)]
    out += [t.to_ndarray()[0] for t in conv.resample(None)]
    return np.concatenate(out).astype(np.float32)


def escribir_opus(ruta: Path, x: np.ndarray, kbps: int = 128):
    """(2, samples) float32 at 44.1 kHz → Ogg Opus (it plays at 48 kHz: resampled on the way)."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_suffix('.part')
    with av.open(str(tmp), 'w', format='ogg') as f:
        s = f.add_stream('libopus', rate=48000, layout='stereo')
        s.bit_rate = kbps * 1000
        conv = av.AudioResampler(format=s.codec_context.format.name, layout='stereo', rate=48000)
        paso = RATE  # one second at a time
        for i in range(0, x.shape[1], paso):
            trama = av.AudioFrame.from_ndarray(np.ascontiguousarray(x[:, i:i + paso], dtype=np.float32), format='fltp', layout='stereo')
            trama.sample_rate = RATE
            for t in conv.resample(trama):
                for p in s.encode(t):
                    f.mux(p)
        for t in conv.resample(None):
            for p in s.encode(t):
                f.mux(p)
        for p in s.encode(None):
            f.mux(p)
    tmp.replace(ruta)
