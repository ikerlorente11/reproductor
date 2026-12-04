"""
The synced lyrics of each test song (LRCLIB, as the app finds them) against where the separated voice really sings:
does each line start when the voice does, and if not, by how much is the whole LRC off? The karaoke could correct it
by itself with this (phase 5).

    python fase0/letras.py voc_ft-dml swift
"""
import json
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from comun import FFMPEG, SALIDA, canciones, nombre  # noqa: E402

HOP = 0.01
UA = {'User-Agent': 'reproductor-karaoke-prueba/0.1'}


def etiquetas(p: Path) -> dict:
    ffprobe = str(Path(FFMPEG).with_name('ffprobe.exe'))
    out = subprocess.run([ffprobe, '-v', 'error', '-show_entries', 'format=duration:format_tags', '-of', 'json', str(p)],
                         capture_output=True, check=True, text=True, encoding='utf-8').stdout
    f = json.loads(out)['format']
    t = {k.lower(): v for k, v in f.get('tags', {}).items()}
    return {'artist': t.get('artist', ''), 'title': t.get('title', p.stem), 'album': t.get('album', ''),
            'duration': float(f.get('duration', 0))}


def lrclib(e: dict) -> str | None:
    def pedir(url):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as err:
            if err.code == 404:
                return None
            raise
    q = {'artist_name': e['artist'], 'track_name': e['title'], 'duration': str(round(e['duration']))}
    if e['album']:
        q['album_name'] = e['album']
    hit = pedir('https://lrclib.net/api/get?' + urllib.parse.urlencode(q))
    if not hit or not hit.get('syncedLyrics'):
        hits = pedir('https://lrclib.net/api/search?' + urllib.parse.urlencode(
            {'artist_name': e['artist'], 'track_name': e['title']})) or []
        # the closest in length, with synced lyrics
        hits = sorted((h for h in hits if h.get('syncedLyrics')), key=lambda h: abs((h.get('duration') or 0) - e['duration']))
        hit = hits[0] if hits else None
    return hit.get('syncedLyrics') if hit else None


def lineas(lrc: str) -> list[tuple[float, str]]:
    import re
    out = []
    for raw in lrc.splitlines():
        texto = re.sub(r'\[\d+:\d+(?:[.:]\d+)?\]', '', raw).strip()
        for m in re.finditer(r'\[(\d+):(\d+(?:[.:]\d+)?)\]', raw):
            if texto:
                out.append((int(m[1]) * 60 + float(m[2].replace(':', '.')), texto))
    return sorted(out)


def ajuste(inicios: np.ndarray, activa: np.ndarray) -> tuple[float, float, float]:
    """The shift (s) that best puts the line starts where the voice starts: (shift, fit with it, fit without).
    The fit: of each line's first second, how much has voice, minus how much of the half second before it has."""
    def encaje(d):
        v = []
        for t in inicios + d:
            i = int(round(t / HOP))
            if i - 50 < 0 or i + 100 > len(activa):
                continue
            v.append(activa[i:i + 100].mean() - activa[i - 50:i].mean())
        return float(np.mean(v)) if v else 0.0
    pruebas = np.arange(-3, 3.001, 0.05)
    valores = [encaje(d) for d in pruebas]
    k = int(np.argmax(valores))
    return float(pruebas[k]), valores[k], encaje(0.0)


def main():
    etiqueta, metodo = sys.argv[1:3]
    destino = SALIDA / 'letras'
    destino.mkdir(parents=True, exist_ok=True)
    for i, p in enumerate(canciones(), 1):
        e = etiquetas(p)
        c = SALIDA / 'sep' / etiqueta / f'{i:02d} {nombre(p)}'
        lrc = lrclib(e)
        if not lrc:
            print(f'{i:02d} {e["artist"][:18]} – {e["title"][:28]}: sin letra sincronizada en LRCLIB')
            continue
        (destino / f'{i:02d}.lrc').write_text(lrc, encoding='utf-8')
        ls = lineas(lrc)
        activa = np.array(json.loads((c / f'{metodo}.json').read_text())['f0']) > 0
        d, con, sin = ajuste(np.array([t for t, _ in ls]), activa.astype(float))
        print(f'{i:02d} {e["artist"][:18]} – {e["title"][:28]}: {len(ls)} líneas · desfase {d:+.2f} s · '
              f'encaje {sin:.2f} tal cual → {con:.2f} corregido')


if __name__ == '__main__':
    main()
