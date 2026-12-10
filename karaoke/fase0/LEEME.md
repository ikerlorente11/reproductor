# Karaoke · fase 0 (prueba técnica)

Para decidir con datos antes de construir el paquete karaoke: qué modelo separa la voz, cuánto tarda en un PC normal
(con y sin GPU), qué extractor saca mejor la melodía y si el micro del PC, en el navegador, da para puntuar.

Nada de esto va en la app: el entorno (`.venv/`), los modelos (`modelos/`), los resultados (`salida/`) y la lista de
canciones (`canciones.txt`, una ruta por línea) se quedan fuera de git.

```sh
cd karaoke
python -m venv .venv
.venv/Scripts/pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu
.venv/Scripts/pip install "audio-separator[cpu]" torchcrepe swift-f0 matplotlib audioread
# DirectML en vez del onnxruntime de CPU (los dos son el mismo módulo: solo puede quedar uno)
.venv/Scripts/pip uninstall -y onnxruntime onnxruntime-directml && .venv/Scripts/pip install onnxruntime-directml

# separar (nuestro MDX con numpy + onnxruntime, el que llevaría el paquete), en la GPU (dml) o en la CPU
.venv/Scripts/python fase0/separar.py mdx voc_ft dml
# referencia de calidad con torch (lento): Demucs, Roformer…
.venv/Scripts/python fase0/separar.py as htdemucs_ft.yaml --solo 1,4
# la melodía de las voces separadas
.venv/Scripts/python fase0/melodia.py voc_ft-dml pyin swift crepe-tiny
# cuánto coinciden dos extractores, y las letras de LRCLIB contra la voz
.venv/Scripts/python fase0/acuerdo.py voc_ft-dml swift pyin
.venv/Scripts/python fase0/letras.py voc_ft-dml swift
# la prueba del micro: http://localhost:8765/fase0/micro/
.venv/Scripts/python fase0/servir.py
```

Los tiempos quedan en `salida/separacion.csv` y `salida/melodia.csv`; cada canción separada, en
`salida/sep/<modelo>-<dispositivo>/<canción>/` (`voz.opus`, `instrumental.opus`, las melodías y `melodia.png`).

La prueba del micro pone la instrumental, dibuja la melodía en barras y tu voz encima (verde afinada, ámbar cerca, rojo
fuera; sin tener en cuenta la octava). *Medir retraso* pone 8 clics por los altavoces y mide cuándo los oye el micro.
*Cantante perfecto* mete la voz separada en lugar del micro: sirve para comprobar el detector y la puntuación.

## Resultados (4 de diciembre de 2026)

En un portátil con i7-9750H (6 núcleos), 32 GB y una NVIDIA Quadro T1000 (4 GB), con 10 canciones variadas (pop, metal
con voz grave, rap en castellano, voz femenina con dueto, japonés, rock español, rap rápido y un piano sin voz).

**Separación: `UVR-MDX-NET-Voc_FT` con nuestro MDX (`mdx.py`: numpy + onnxruntime), sin denoise.**

| | GPU (DirectML) | Solo CPU |
|---|---|---|
| Voc_FT | 0,19–0,22× la duración (~50 s una canción de 4 min) | 0,87–0,91× (~3,5 min) |
| Kim Vocal 2 | 0,18–0,20× | — |
| Inst HQ 4 | 0,14–0,15× | — |
| Voc_FT con denoise | 0,45–0,49× | ~1,8× |
| Demucs (htdemucs_ft, torch) | — | 8,3× (descartado) |

- Separa como `audio-separator` (la misma voz, 16,7 dB de parecido, salvo su normalización de volumen) y más deprisa.
- En el piano sin voz, Voc_FT y Kim apenas sacan «voz» (−52 dB respecto a la instrumental); Inst HQ 4, −35 dB.
- Escuchadas: quitan bien la voz. El denoise quita un ruido de −13 a −22 dB en los tramos flojos, pero de oído se
  prefiere sin él (y es el doble de lento). El «shhh» que se oía en *Keine Lust* es de la propia canción.
- La puerta de voz (`puerta.py`: no restar nada donde no canta nadie) queda abierta el 86–95 % de la canción; no hace
  falta, pero está ahí si un modelo deja ruido en los silencios.
- Sin GPU va casi al ritmo de cantar: la cola tiene que ir por delante, y la primera canción de la noche espera.

**Melodía: SwiftF0** (modelo ONNX de 135 KB): 0,01× la duración (2–3 s por canción), frente a pYIN (0,1–0,2×) y
CREPE tiny (0,23×). Con pYIN coincide en la nota (±50 cents, sin contar la octava) el 77–94 % de lo que los dos oyen
cantar; lo que menos, el rap (77 %: es casi hablado, en el rap pesará más el ritmo que la afinación). En el piano sin
voz SwiftF0 no oye a nadie (0 %); pYIN, el 11 %.

**El micro en el navegador** (`micro/`): YIN en un `AudioWorklet`. Con la voz separada en lugar del micro («cantante
perfecto») da un 97 % de afinación contra la melodía de SwiftF0, y la alineación automática encuentra el desfase (10 ms
de resto). Pendiente: probarlo cantando de verdad y medir el retraso real altavoz → micro.

**Letras** (`letras.py`): LRCLIB tiene letra sincronizada de 8 de las 10 (faltan una de rap en castellano y el piano).
Las líneas van entre 0,1 y 0,6 s antes que la voz; moverlas con la voz separada encaja mejor en todas, así que se puede
corregir solo (fase 5).

**El paquete karaoke** saldría con onnxruntime-directml (73 MB), numpy (55 MB), Voc_FT (64 MB), SwiftF0 (135 KB) y el
ffmpeg del motor: unos 190 MB sin comprimir. Sin scipy (el remuestreo, con ffmpeg).

## Letras generadas (10 de diciembre de 2026)

Whisper sobre la voz separada (`voz16k.wav` de `voc_ft-dml`), con faster-whisper (CTranslate2) en la CPU en int8, en el
mismo portátil. Error = palabras distintas de la letra de LRCLIB (8 de las 10 la tienen).

| | small | large-v3-turbo |
|---|---|---|
| Tiempo | 0,02–0,3× (Bling-Bang-Bang-Born, 1,1×) | 0,07–0,64× (Bling-Bang-Bang-Born, 1,2×) |
| Español (Alucinante, Las Pastillas) | 11 %, 3 % | **2 %, 3 %** |
| Alemán (Keine Lust) | 26 % | 22 % |
| Inglés (Burn, Snakes, Immortals) | 41 %, 75 %, 82 % | 32 %, 68 %, 82 % |

- Lo que escribe está bien en todos los idiomas (el japonés, en kanji y kana; el rap en castellano, sin una falta).
  El error del inglés viene de los **trozos que se salta** el filtro de voz (VAD), no de palabras mal entendidas.
- Probado también sin el filtro y cortando donde la melodía dice que se canta (`clip_timestamps`): no se salta
  estribillos, pero tarda 2–3 veces más, se inventa frases en lo instrumental («Thank you», «I'm» ×5) y tomó Keine
  Lust por inglés. Se queda el filtro; lo que falle se corrige a mano en la app.
- Las «frases» de Whisper llegan a 10 s en el rap: el paquete las corta en líneas por la puntuación, la mayúscula de
  cada verso y las pausas (`letra.py`).
- Elegido `large-v3-turbo` (1,6 GB en float16, calculado en int8; se baja aparte la primera vez).
