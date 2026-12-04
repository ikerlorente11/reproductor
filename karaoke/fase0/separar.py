"""
Separates the test songs and measures how long it takes.

    python fase0/separar.py mdx voc_ft dml      # our own MDX-Net (numpy + onnxruntime), on DirectML or the CPU
    python fase0/separar.py as htdemucs_ft.yaml  # audio-separator with torch on the CPU: a quality reference
    (--solo 1,3 for some songs only)

Each song → salida/sep/<label>/<song>/: voz.opus, instrumental.opus and voz16k.wav (the voice, mono at 16 kHz, for
the melody); the times → salida/separacion.csv.
"""
import argparse
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from comun import MODELOS, RATE, SALIDA, Reloj, apuntar, canciones, escribir, leer, nombre  # noqa: E402


def descargar(fichero: str):
    """audio-separator knows where every model is published; it fetches it into modelos/."""
    if (MODELOS / fichero).exists():
        return
    from audio_separator.separator import Separator
    Separator(model_file_dir=str(MODELOS), output_dir=str(SALIDA / 'tmp'), log_level=logging.WARNING).load_model(fichero)


def remuestrear_mono16k(voz):
    import scipy.signal as ss
    return ss.resample_poly(voz.mean(axis=0), 160, 441).astype('float32')[None]


def main():
    a = argparse.ArgumentParser()
    a.add_argument('motor', choices=['mdx', 'as'])
    a.add_argument('modelo')
    a.add_argument('dispositivo', nargs='?', default='cpu', choices=['cpu', 'dml'])
    a.add_argument('--solo', default='')
    a.add_argument('--denoise', action='store_true', help='the model twice, the song upside down the second time')
    a.add_argument('--puerta', action='store_true', help='nothing taken from the song where nobody sings')
    o = a.parse_args()
    lista = canciones()
    elegidas = [int(x) for x in o.solo.split(',') if x] or range(1, len(lista) + 1)

    if o.motor == 'mdx':
        import mdx
        m = mdx.MODELOS[o.modelo]
        descargar(m.fichero)
        m.cargar_parametros(MODELOS)
        print(m)
        with Reloj() as r:
            s = mdx.sesion(m, str(MODELOS / m.fichero), o.dispositivo)
        print(f'modelo cargado en {r.s:.1f} s ({s.get_providers()[0]})')
        etiqueta = f'{o.modelo}-{o.dispositivo}' + ('-dn' if o.denoise else '') + ('-pt' if o.puerta else '')
    else:
        from audio_separator.separator import Separator
        sep = Separator(model_file_dir=str(MODELOS), output_dir=str(SALIDA / 'tmp'), log_level=logging.WARNING,
                        output_format='WAV')
        sep.load_model(o.modelo)
        etiqueta = Path(o.modelo).stem.replace('.', '_')[:30] + '-cpu'

    for i in elegidas:
        cancion = lista[i - 1]
        dest = SALIDA / 'sep' / etiqueta / f'{i:02d} {nombre(cancion)}'
        mezcla = leer(cancion)
        dur = mezcla.shape[1] / RATE
        with Reloj() as r:
            if o.motor == 'mdx':
                voz, inst = mdx.separar(mezcla, m, s, denoise=o.denoise)
            else:
                voz, inst = separar_as(sep, cancion)
            if o.puerta:
                from puerta import puerta
                voz, abierta = puerta(mezcla, voz)
                inst = mezcla - voz
                print(f'   puerta abierta el {abierta * 100:.0f} % de la canción')
        escribir(dest / 'voz.opus', voz)
        escribir(dest / 'instrumental.opus', inst)
        escribir(dest / 'voz16k.wav', remuestrear_mono16k(voz), 16000)
        print(f'{i:2d} {nombre(cancion)[:30]:30s} {dur:6.0f} s de canción → {r.s:6.1f} s ({r.s / dur:.2f}× su duración)')
        apuntar('separacion', {'etiqueta': etiqueta, 'cancion': i, 'nombre': nombre(cancion), 'duracion_s': round(dur, 1),
                               'separar_s': round(r.s, 1), 'factor': round(r.s / dur, 3)})


def separar_as(sep, cancion):
    """audio-separator writes its stems as files: read back the voice and make the rest the instrumental."""
    from comun import leer as l
    salidas = sep.separate(str(cancion))
    ruta = lambda f: Path(f) if Path(f).is_absolute() else Path(sep.output_dir) / f  # noqa: E731
    voz = next(ruta(f) for f in salidas if '(Vocals)' in f)
    v = l(voz)
    mezcla = l(cancion)
    n = min(v.shape[1], mezcla.shape[1])
    for f in salidas:
        ruta(f).unlink(missing_ok=True)
    return v[:, :n], mezcla[:, :n] - v[:, :n]


if __name__ == '__main__':
    main()
