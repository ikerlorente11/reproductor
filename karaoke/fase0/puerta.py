"""
The voice gate: where nobody sings, nothing is taken from the song, so the instrumental there is the song itself and
the separation's noise (the «waterfall» in quiet passages) cannot be heard. Someone sings where the separated voice
has a pitch (SwiftF0) or is about as loud as the song; around it a margin is kept for consonants, breaths and the
voice's reverb, short gaps are filled and the gate opens and closes with short fades.
"""
import numpy as np
import scipy.signal as ss
from scipy.ndimage import binary_closing

RATE = 44100
SR = 16000
PASO = 0.016  # SwiftF0's frames
ANTES, DESPUES = 0.25, 0.40  # margin kept before and after the singing (s)
HUECO = 0.40  # gaps shorter than this stay open (s)
FUNDIDO = 0.04  # the gate's fades (s)


def _db_por_trama(x: np.ndarray, rate: int, n: int) -> np.ndarray:
    hop = int(PASO * rate)
    x = x[:n * hop].reshape(n, hop) if x.size >= n * hop else np.pad(x, (0, n * hop - x.size)).reshape(n, hop)
    return 10 * np.log10((x ** 2).mean(axis=1) + 1e-12)


def actividad(mezcla: np.ndarray, voz: np.ndarray) -> np.ndarray:
    """Per 16 ms frame: is somebody singing (after the margins)?"""
    from swift_f0 import SwiftF0
    v16 = ss.resample_poly(voz.mean(axis=0), 160, 441).astype(np.float32)
    r = SwiftF0().detect(v16, SR)
    n = len(r.pitch_hz)
    con_tono = (r.confidence >= 0.5) & (r.loudness_db > -45)
    v_db = _db_por_trama(voz.mean(axis=0), RATE, n)
    m_db = _db_por_trama(mezcla.mean(axis=0), RATE, n)
    # unpitched but clearly voice: shouts, whispers, spoken parts
    fuerte = (v_db > m_db - 6) & (v_db > -40)
    activa = con_tono | fuerte
    # short gaps filled (a closing), then widened by the margins: frame j is open if somebody sings in [j-after, j+before]
    activa = binary_closing(activa, structure=np.ones(int(HUECO / PASO)))
    a, d = int(ANTES / PASO), int(DESPUES / PASO)
    c = np.convolve(activa.astype(np.float32), np.ones(a + d + 1, np.float32), 'full')
    return c[a:a + n] > 0.5


def puerta(mezcla: np.ndarray, voz: np.ndarray) -> tuple[np.ndarray, float]:
    """The voice with the gate applied, and how much of the song the gate leaves open (0–1)."""
    activa = actividad(mezcla, voz)
    n = voz.shape[1]
    g = np.repeat(activa.astype(np.float32), int(PASO * RATE))
    g = np.pad(g, (0, max(0, n - g.size)))[:n]
    f = int(FUNDIDO * RATE)
    g = np.convolve(g, np.ones(f, np.float32) / f, 'same')
    return voz * g, float(activa.mean())
