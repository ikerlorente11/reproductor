"""A song's lyrics written from its separated voice (Whisper large-v3-turbo through faster-whisper, CTranslate2 on the
CPU in int8), for the songs no source has lyrics for. Lines with the second they start and end at and each word's
times, so the app shows them synced like an LRC (and the karaoke can fill them word by word).

Measured on the 10 songs of the phase 0 (karaoke/fase0/LEEME.md, «Letras generadas»): 2–3 % of the words wrong in
Spanish, ~0.4× the song's length on a 6-core i7. Whisper's own voice filter (VAD) stays: without it, or cut where the
melody says somebody sings, it was slower and made up more words in the instrumental parts.
"""
from __future__ import annotations

import os
import re
from pathlib import Path

# the model, as the app downloads it (Hugging Face, pinned; the repo was mobiuslabsgmbh's): CTranslate2 float16, computed in int8
MODELO = 'dropbox-dash/faster-whisper-large-v3-turbo'
REVISION = '0a363e9161cbc7ed1431c9597a8ceaf0c4f78fcf'
FICHEROS = ['config.json', 'model.bin', 'preprocessor_config.json', 'tokenizer.json', 'vocabulary.json']

# where a line may end (between two words), scored: a punctuation mark, a capital letter (Whisper starts each verse
# with one) and the voice's pause; it ends at a good place once it is long enough, and never past LARGA
SIN_CORTE = {'i', "i'm", "i'll", "i've", "i'd"}
LARGA = 64
# words a line does not end with (articles, prepositions, conjunctions: what comes next belongs to them)
ATADAS = {'y', 'e', 'o', 'u', 'ni', 'a', 'en', 'de', 'del', 'al', 'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas',
          'que', 'se', 'su', 'sus', 'mi', 'mis', 'tu', 'tus', 'por', 'con', 'sin', 'para', 'como', 'muy', 'lo', 'le',
          'the', 'a', 'an', 'and', 'or', 'of', 'to', 'my', 'your', 'his', 'her', 'our', 'their', 'with', 'for',
          'der', 'die', 'das', 'den', 'dem', 'und', 'ein', 'eine', 'einen', 'mit', 'zu', 'le', 'les', 'des', 'et'}


def _corte(antes: str, despues: str, pausa: float) -> int:
    nota = 0
    fin = antes.rstrip()[-1:]
    if fin in '.!?…':
        nota += 3
    elif fin in ',;:':
        nota += 2
    palabra = despues.strip()
    if palabra[:1].isupper() and palabra.casefold().strip('¡¿"\'') not in SIN_CORTE:
        nota += 2
    nota += 3 if pausa >= 1.2 else 2 if pausa >= 0.7 else 1 if pausa >= 0.3 else 0
    if not fin.strip() or fin.isalnum():
        if antes.strip().casefold() in ATADAS:
            nota -= 3
    return nota


def _toca(nota: int, largo: int) -> bool:
    return (nota >= 3 and largo >= 12) or (nota >= 2 and largo >= 30) or (nota >= 1 and largo >= 45)


# what Whisper writes when it hears music and nobody singing (YouTube's endings and subtitle credits it learnt from)
_INVENTADAS = re.compile(
    r"^(thank you( (so much|very much))?( for watching)?|thanks for watching|please subscribe|subscribe|bye|you|"
    r"we'll be right back|gracias( por ver( el video)?)?|suscr[ií]bete|subt[ií]tulos.*|amara\.org.*|"
    r"vielen dank|untertitel.*|ご視聴ありがとうございました|ありがとうございました)[.!¡?]*$", re.I)


def _texto(s: str) -> str:
    return ' '.join(s.split())


def _sin_inventos(segs) -> list:
    """The segments that are lyrics: not the stock phrases, not music taken for words, not a word looping."""
    buenos = []
    for s in segs:
        texto = _texto(s.text)
        if not texto or _INVENTADAS.match(texto.strip(' .,!?¡¿…')):
            continue
        # quiet and unsure: music, not a voice
        if s.no_speech_prob > 0.6 and s.avg_logprob < -0.8:
            continue
        # the same thing over and over (Whisper looping): compresses too well
        if s.compression_ratio > 2.6:
            continue
        palabras = [p for p in (s.words or []) if p.word.strip()]
        if palabras and all(p.word.strip().casefold() == palabras[0].word.strip().casefold() for p in palabras) and len(palabras) > 3:
            continue
        buenos.append(s)
    return buenos


def _cerrar(linea: list) -> dict:
    texto = _texto(''.join(p['w'] for p in linea))
    texto = texto.rstrip(' ,.;:')  # lyrics carry no full stop at the end of a line
    if texto[:1].islower():
        texto = texto[0].upper() + texto[1:]
    return {'t': linea[0]['t'], 'e': linea[-1]['e'], 'text': texto,
            'palabras': [{'t': p['t'], 'e': p['e'], 'w': p['w'].strip()} for p in linea if p['w'].strip()]}


def lineas(segs) -> list[dict]:
    """Whisper's segments (sentences, up to 30 s in a rap) cut into lines as lyrics come: at a punctuation mark, a verse's
    capital letter or a pause of the voice, once the line is long enough; a line too long, at its best place."""
    out = []
    for s in segs:
        ws = [{'t': round(p.start, 2), 'e': round(p.end, 2), 'w': p.word} for p in s.words or [] if p.word.strip()]
        linea: list[dict] = []
        opciones: list[tuple[int, int]] = []   # (score, index in the line) of each place it could end
        for w in ws:
            if linea:
                largo = len(''.join(x['w'] for x in linea).strip())
                nota = _corte(linea[-1]['w'], w['w'], w['t'] - linea[-1]['e'])
                if _toca(nota, largo):
                    out.append(_cerrar(linea))
                    linea, opciones = [], []
                elif largo >= LARGA:
                    # too long: at its best place since it had 20 letters (the latest of the best), else here
                    nota_max, i = max(opciones, default=(0, len(linea)))
                    out.append(_cerrar(linea[:i]))
                    linea = linea[i:]
                    opciones = []
                else:
                    if largo >= 20:
                        opciones.append((nota, len(linea)))
            linea.append(w)
        if linea:
            out.append(_cerrar(linea))
    return [l for l in out if l['text']]


def transcribir(voz16k, modelo: Path, idioma: str | None = None, progreso=None) -> dict:
    """The lyrics of a voice (mono, 16 kHz, float32): {'idioma', 'lineas': [{'t', 'e', 'text', 'palabras'}]}.
    `idioma`: ISO 639-1 (es, en…), or none to let Whisper tell (from where somebody sings)."""
    from faster_whisper import WhisperModel
    hilos = max(1, min(8, (os.cpu_count() or 4)))
    m = WhisperModel(str(modelo), device='cpu', compute_type='int8', cpu_threads=hilos)
    duracion = len(voz16k) / 16000
    segs, info = m.transcribe(voz16k, language=idioma or None, word_timestamps=True, vad_filter=True,
                              condition_on_previous_text=False, beam_size=5, language_detection_segments=3)
    todos = []
    for s in segs:
        todos.append(s)
        if progreso and duracion:
            progreso(min(1.0, s.end / duracion))
    return {'idioma': info.language, 'idioma_seguro': round(info.language_probability, 2), 'lineas': lineas(_sin_inventos(todos))}
