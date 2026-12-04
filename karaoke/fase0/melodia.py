"""
The melody of the separated voices, with several pitch extractors, and how long each takes.

    python fase0/melodia.py voc_ft-dml pyin swift crepe-tiny   (--solo 1,3)

Reads salida/sep/<label>/*/voz16k.wav; writes next to it <method>.json (f0 every 10 ms, 0 where nobody sings) and
melodia.png (the voice's spectrogram with every method's line over it); the times → salida/melodia.csv.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from comun import SALIDA, Reloj, apuntar, leer  # noqa: E402

SR = 16000
HOP = 160  # 10 ms
FMIN, FMAX = 65.0, 1100.0  # C2 to about C#6: every voice, falsettos included


def pyin(x):
    import librosa
    f0, voiced, _ = librosa.pyin(x, fmin=FMIN, fmax=FMAX, sr=SR, frame_length=1024, hop_length=HOP)
    return np.where(voiced, np.nan_to_num(f0), 0.0)


def swift(x):
    from swift_f0 import SwiftF0
    r = SwiftF0().detect(x, SR, fmin=FMIN, fmax=FMAX)
    # voiced from 0.5 (as it is calibrated); the separation's leftovers are quiet: under -45 dB is nobody singing
    con_voz = (r.confidence >= 0.5) & (r.loudness_db > -45)
    return _a_10ms(r.timestamps, np.where(con_voz, r.pitch_hz, 0.0), len(x))


def crepe(x, modelo):
    import torch
    import torchcrepe
    audio = torch.from_numpy(x)[None]
    f0, per = torchcrepe.predict(audio, SR, HOP, FMIN, FMAX, modelo, return_periodicity=True, batch_size=512,
                                 device='cpu', decoder=torchcrepe.decode.viterbi)
    per = torchcrepe.filter.median(per, 3)
    f0, per = f0[0].numpy(), per[0].numpy()
    return np.where(per > 0.5, f0, 0.0)


def _a_10ms(t, f0, n):
    """A line with its own times → one value every 10 ms (the nearest)."""
    salida = np.arange(n // HOP + 1) * HOP / SR
    idx = np.clip(np.searchsorted(t, salida), 0, len(t) - 1)
    return f0[idx]


METODOS = {'pyin': pyin, 'swift': swift, 'crepe-tiny': lambda x: crepe(x, 'tiny'), 'crepe-full': lambda x: crepe(x, 'full')}


def dibujar(x, lineas: dict, destino: Path, titulo: str):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    import scipy.signal as ss
    # the most sung 30 s: where the voice is loudest
    win = 30 * SR
    energia = (x[:len(x) // SR * SR] ** 2).reshape(-1, SR).sum(axis=1)  # per second
    ini = int(np.argmax(np.convolve(energia, np.ones(30), 'valid'))) * SR if len(energia) > 30 else 0
    seg = x[ini:ini + win]
    f, t, S = ss.spectrogram(seg, SR, nperseg=2048, noverlap=2048 - HOP)
    fig, ejes = plt.subplots(len(lineas), 1, figsize=(16, 3.2 * len(lineas)), sharex=True, squeeze=False)
    for ax, (nom, f0) in zip(ejes[:, 0], lineas.items()):
        ax.pcolormesh(t + ini / SR, f, 10 * np.log10(S + 1e-10), shading='auto', cmap='magma', vmin=-110, vmax=-30)
        tt = np.arange(len(f0)) * HOP / SR
        sel = (tt >= ini / SR) & (tt < (ini + win) / SR)
        ax.plot(tt[sel], np.where(f0[sel] > 0, f0[sel], np.nan), color='cyan', lw=1.4)
        ax.set_yscale('log')
        ax.set_ylim(60, 1500)
        ax.set_ylabel(f'{nom}\nHz')
    ejes[0, 0].set_title(titulo)
    ejes[-1, 0].set_xlabel('segundos')
    fig.tight_layout()
    fig.savefig(destino, dpi=80)
    plt.close(fig)


def main():
    a = argparse.ArgumentParser()
    a.add_argument('etiqueta')
    a.add_argument('metodos', nargs='+', choices=list(METODOS))
    a.add_argument('--solo', default='')
    o = a.parse_args()
    carpetas = sorted(p for p in (SALIDA / 'sep' / o.etiqueta).iterdir() if (p / 'voz16k.wav').exists())
    if o.solo:
        carpetas = [c for c in carpetas if int(c.name[:2]) in {int(x) for x in o.solo.split(',')}]
    for c in carpetas:
        x = leer(c / 'voz16k.wav', SR, mono=True)[0]
        dur = len(x) / SR
        lineas = {}
        for m in o.metodos:
            with Reloj() as r:
                f0 = METODOS[m](x).astype(np.float32)
            lineas[m] = f0
            (c / f'{m}.json').write_text(json.dumps({'hop_s': HOP / SR, 'f0': [round(float(v), 1) for v in f0]}))
            print(f'{c.name[:34]:34s} {m:10s} {r.s:6.1f} s ({r.s / dur:.3f}× su duración), con voz el '
                  f'{100 * np.mean(f0 > 0):.0f} %')
            apuntar('melodia', {'separacion': o.etiqueta, 'cancion': c.name, 'metodo': m, 'duracion_s': round(dur, 1),
                                'extraer_s': round(r.s, 1), 'factor': round(r.s / dur, 4),
                                'con_voz_pct': round(100 * float(np.mean(f0 > 0)), 1)})
        # every method drawn, also those of earlier runs
        for j in sorted(c.glob('*.json')):
            if j.stem not in lineas:
                lineas[j.stem] = np.array(json.loads(j.read_text())['f0'], np.float32)
        dibujar(x, lineas, c / 'melodia.png', f'{c.name} · {o.etiqueta}')


if __name__ == '__main__':
    main()
