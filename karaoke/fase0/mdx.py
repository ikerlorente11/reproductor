"""
MDX-Net separation with nothing but numpy and onnxruntime: what the karaoke pack would carry (no torch). The model
sees a spectrogram (left real, left imaginary, right real, right imaginary; the lowest `dim_f` bins, `dim_t` frames)
and gives back that of its stem; the other stem is the mix minus it. The song goes in chunks of `dim_t` frames whose
edges (half an FFT on each side) are dropped, so no chunk boundary is heard.
"""
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import onnxruntime as ort

HOP = 1024


@dataclass
class Modelo:
    fichero: str
    n_fft: int = 0
    dim_f: int = 0
    dim_t: int = 0
    compensar: float = 1.0
    # what the model gives: 'voz' or 'instrumental'
    da: str = ''

    def cargar_parametros(self, carpeta: Path):
        """UVR's data for the model, found by the hash of its last 10 MB (as UVR finds them)."""
        datos = json.loads((carpeta / 'mdx_model_data.json').read_text())
        with open(carpeta / self.fichero, 'rb') as f:
            f.seek(0, 2)
            f.seek(max(0, f.tell() - 10000 * 1024))
            d = datos[hashlib.md5(f.read()).hexdigest()]
        self.n_fft, self.dim_f, self.dim_t = d['mdx_n_fft_scale_set'], d['mdx_dim_f_set'], 2 ** d['mdx_dim_t_set']
        self.compensar = d['compensate']
        self.da = 'voz' if d['primary_stem'] == 'Vocals' else 'instrumental'
        return self


MODELOS = {
    'voc_ft': Modelo('UVR-MDX-NET-Voc_FT.onnx'),
    'kim2': Modelo('Kim_Vocal_2.onnx'),
    'inst_hq3': Modelo('UVR-MDX-NET-Inst_HQ_3.onnx'),
    'inst_hq4': Modelo('UVR-MDX-NET-Inst_HQ_4.onnx'),
}


def _ventana(n):
    return (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(n) / n)).astype(np.float32)  # periodic Hann, as torch's


def stft(x: np.ndarray, n_fft: int) -> np.ndarray:
    """(channels, samples) → (channels, bins, frames), centred with reflection as torch.stft."""
    w = _ventana(n_fft)
    xp = np.pad(x, ((0, 0), (n_fft // 2, n_fft // 2)), mode='reflect')
    n = 1 + (xp.shape[1] - n_fft) // HOP
    idx = np.arange(n_fft)[None, :] + HOP * np.arange(n)[:, None]
    return np.fft.rfft(xp[:, idx] * w, axis=-1).transpose(0, 2, 1)


def istft(spec: np.ndarray, n_fft: int, length: int) -> np.ndarray:
    w = _ventana(n_fft)
    frames = np.fft.irfft(spec.transpose(0, 2, 1), n=n_fft, axis=-1) * w
    c, n, _ = frames.shape
    total = n_fft + HOP * (n - 1)
    y = np.zeros((c, total), np.float64)
    env = np.zeros(total, np.float64)
    for i in range(n):
        y[:, i * HOP:i * HOP + n_fft] += frames[:, i]
        env[i * HOP:i * HOP + n_fft] += w * w
    y /= np.where(env > 1e-11, env, 1)
    return y[:, n_fft // 2:n_fft // 2 + length].astype(np.float32)


def sesion(m: Modelo, ruta_modelo: str, dispositivo: str) -> ort.InferenceSession:
    proveedores = ['DmlExecutionProvider', 'CPUExecutionProvider'] if dispositivo == 'dml' else ['CPUExecutionProvider']
    op = ort.SessionOptions()
    op.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    if dispositivo == 'dml':  # DirectML wants these two
        op.enable_mem_pattern = False
        op.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    s = ort.InferenceSession(ruta_modelo, op, providers=proveedores)
    if dispositivo == 'dml' and s.get_providers()[0] != 'DmlExecutionProvider':
        raise RuntimeError('DirectML no disponible')
    return s


def separar(mezcla: np.ndarray, m: Modelo, s: ort.InferenceSession, progreso=None,
            denoise: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """(2, samples) at 44.1 kHz → (voz, instrumental). `denoise`: the model also sees the song upside down, and the
    two answers are averaged: what the model makes up (its noise) does not turn over with the song, so it cancels."""
    if denoise:
        a, _ = separar(mezcla, m, s, progreso)
        b, _ = separar(-mezcla, m, s, progreso)
        voz = (a - b) / 2
        return voz, mezcla - voz
    n = mezcla.shape[1]
    trim = m.n_fft // 2
    chunk = HOP * (m.dim_t - 1)
    gen = chunk - 2 * trim
    pad = gen - n % gen
    mp = np.concatenate([np.zeros((2, trim), np.float32), mezcla, np.zeros((2, pad + trim), np.float32)], axis=1)
    nombre_in = s.get_inputs()[0].name
    partes = []
    pasos = list(range(0, n + pad, gen))
    for k, i in enumerate(pasos):
        spec = stft(mp[:, i:i + chunk], m.n_fft)[:, :m.dim_f]
        x = np.stack([spec[0].real, spec[0].imag, spec[1].real, spec[1].imag])[None].astype(np.float32)
        y = s.run(None, {nombre_in: x})[0][0]
        full = np.zeros((2, m.n_fft // 2 + 1, m.dim_t), np.complex64)
        full[0, :m.dim_f] = y[0] + 1j * y[1]
        full[1, :m.dim_f] = y[2] + 1j * y[3]
        partes.append(istft(full, m.n_fft, chunk)[:, trim:-trim])
        if progreso:
            progreso((k + 1) / len(pasos))
    fuente = np.concatenate(partes, axis=1)[:, :n] * m.compensar
    otra = mezcla - fuente
    return (fuente, otra) if m.da == 'voz' else (otra, fuente)
