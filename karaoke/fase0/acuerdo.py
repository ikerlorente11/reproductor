"""
How much two melody extractors agree, song by song: of the frames both hear a voice in, how many give the same note
(±50 cents, the octave not counted, as the game scores) and how many are an octave apart; and how often they agree on
whether somebody sings at all.

    python fase0/acuerdo.py voc_ft-dml swift pyin
"""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from comun import SALIDA  # noqa: E402


def main():
    etiqueta, a, b = sys.argv[1:4]
    filas = []
    for c in sorted((SALIDA / 'sep' / etiqueta).iterdir()):
        if not (c / f'{a}.json').exists() or not (c / f'{b}.json').exists():
            continue
        fa = np.array(json.loads((c / f'{a}.json').read_text())['f0'])
        fb = np.array(json.loads((c / f'{b}.json').read_text())['f0'])
        n = min(len(fa), len(fb))
        fa, fb = fa[:n], fb[:n]
        va, vb = fa > 0, fb > 0
        ambos = va & vb
        cents = 1200 * np.log2(fa[ambos] / fb[ambos])
        plegado = np.abs(((cents + 600) % 1200) - 600)
        misma = np.mean(plegado <= 50)
        octava = np.mean((np.abs(cents) > 600) & (plegado <= 50))
        filas.append((c.name, np.mean(va == vb), misma, octava, va.mean(), vb.mean()))
        print(f'{c.name[:30]:30s} ¿canta? coinciden {100 * filas[-1][1]:3.0f} % · misma nota {100 * misma:3.0f} % '
              f'(a una octava {100 * octava:2.0f} %) · con voz {a} {100 * va.mean():3.0f} % / {b} {100 * vb.mean():3.0f} %')
    if filas:
        m = np.array([f[1:] for f in filas]).mean(axis=0)
        print(f'{"MEDIA":30s} ¿canta? coinciden {100 * m[0]:3.0f} % · misma nota {100 * m[1]:3.0f} % (a una octava {100 * m[2]:2.0f} %)')


if __name__ == '__main__':
    main()
