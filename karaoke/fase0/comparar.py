"""
The same 20 s of every variant of a song, to compare by ear: where the instrumental is quietest (but the song is not
silent), which is where the separation's noise is heard. → salida/comparar/<song>/<n> <variant>.opus

    python fase0/comparar.py 1,4,5,8 voc_ft-dml voc_ft-dml-dn voc_ft-dml-pt voc_ft-dml-dn-pt
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from comun import RATE, SALIDA, canciones, escribir, leer, nombre  # noqa: E402

VENTANA = 20


def main():
    elegidas = [int(x) for x in sys.argv[1].split(',')]
    variantes = sys.argv[2:]
    lista = canciones()
    for i in elegidas:
        cancion = lista[i - 1]
        carpeta = f'{i:02d} {nombre(cancion)}'
        mezcla = leer(cancion)
        base = leer(SALIDA / 'sep' / variantes[0] / carpeta / 'instrumental.opus')
        n = min(mezcla.shape[1], base.shape[1])
        # the instrumental's loudness per second, and the 20 s with the least (the song not silent there)
        seg = lambda x: 10 * np.log10((x[:, :n // RATE * RATE].reshape(2, -1, RATE) ** 2).mean(axis=(0, 2)) + 1e-12)  # noqa: E731
        inst_db, mix_db = seg(base), seg(mezcla)
        mejor, ini = 1e9, 0
        for s in range(0, len(inst_db) - VENTANA):
            if mix_db[s:s + VENTANA].min() < -55:
                continue
            v = inst_db[s:s + VENTANA].mean()
            if v < mejor:
                mejor, ini = v, s
        a, b = ini * RATE, (ini + VENTANA) * RATE
        dest = SALIDA / 'comparar' / carpeta
        escribir(dest / '0 original.opus', mezcla[:, a:b])
        for k, v in enumerate(variantes, 1):
            x = leer(SALIDA / 'sep' / v / carpeta / 'instrumental.opus')
            escribir(dest / f'{k} {v}.opus', x[:, a:b])
        print(f'{carpeta}: del segundo {ini} al {ini + VENTANA} → {dest}')


if __name__ == '__main__':
    main()
