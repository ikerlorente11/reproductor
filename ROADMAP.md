# Próximas cosas

Escritorio y web suenan con un solo `<audio>` (`htmlOutput` en `player/src/lib/player.ts`); Android, con ExoPlayer
(salida continua: ya recibe las canciones de alrededor). Casi todo lo de sonido va dos veces, una por plataforma. Lo
de la ventana de Windows va en la app de escritorio (`pc-toolkit/tools/reproductor/app`).

En orden: cada bloque se apoya en los anteriores; dentro de cada uno, de lo más pequeño a lo más grande.

## 1. Lo rápido y lo que no depende de nada

- [x] **Precargar la siguiente canción.** Android ya lo hace (ExoPlayer). En escritorio/web, un segundo `<audio>` que
  carga la siguiente 30 s antes de que acabe la actual (`preload` en `htmlOutput`); al llegar, se intercambian. Es la
  base de quitar los silencios y de pasar de una canción a otra sin hueco.
- [x] **Cerrar y minimizar desde el mini reproductor**, en la tarjeta y en la barra (`minimize`/`close` de
  `MiniWindow`).
- [x] **Seguir sonando en segundo plano al cerrar** (Ajustes › Ventana, apagado por defecto): la ventana se esconde en
  la bandeja del sistema y la música sigue; su icono la abre, y su menú pausa, pasa de canción o sale del todo
  (`window.rs` de la app de escritorio).
- [x] **Botones en la vista previa de la barra de tareas** (anterior, reproducir/pausar, siguiente), como Spotify:
  `ITaskbarList3::ThumbBarAddButtons` desde Rust, con la ventana subclasificada para recibir los clics; se vuelven a
  poner con `TaskbarButtonCreated`. Los iconos se dibujan en Rust al tamaño de la pantalla. Pendiente: «Me gusta».
- [x] **Atajos de teclado**: espacio; Ctrl+←/→ canción, Ctrl+↑/↓ volumen, Mayús+←/→ 5 s; en el mini, las flechas
  solas (posición y volumen).
- [x] **Temporizador para dormir**: en X minutos o al acabar la canción, con un fundido de 10 s. En Android lo hace
  ExoPlayer (la página se duerme con la pantalla apagada).
- [x] **Velocidad de reproducción** y **recordar la posición** en canciones de 20 min o más (sesiones, audiolibros,
  podcasts): al volver, sigue donde se dejó.

## 2. El análisis de cada canción

- [x] **Circuito de audio de escritorio/web** (Web Audio, en `htmlOutput`): cada `<audio>` → su ganancia → limitador.
  El ecualizador irá entre medias. CORS comprobado: `media://` del escritorio (equipo y nube) manda `*`; la web del
  drive usa URLs firmadas de su mismo origen; Navidrome manda `*` (también en la petición previa con `Range`). Jellyfin,
  sin servidor con que probar: una fuente que no deje pasa a sonar por un tercer `<audio>` fuera del circuito.
- [x] **Normalizador de volumen** (a −14 LUFS, de −15 a +6 dB) y **quitar los silencios del principio y del final**
  (Ajustes › Sonido, los dos activados). La página mide cada canción la primera vez (`analysis.ts`: BS.1770 a 16 kHz y
  bordes a −50 dBFS) y lo guarda en IndexedDB; mide la actual al empezar y la siguiente mientras tanto.
  - Los silencios no se quitan entre dos canciones seguidas del mismo disco sin aleatorio.
  - Android: ExoPlayer baja con el volumen y sube con `LoudnessEnhancer` sobre su sesión de audio; salta los bordes
    al pasar de canción (no `skipSilence`, que quita también los de en medio).
  - Pendiente, como mejora: medir en el servidor (la nube) o en Rust (el equipo), y leer las etiquetas ReplayGain.

## 3. Ecualizador y salidas (sobre el circuito del bloque 2)

- [x] **Ecualizador** de 10 bandas (`eq.ts`) con 11 preajustes y uno propio (Ajustes › Ecualizador). Escritorio/web:
  filtros de Web Audio entre la ganancia de cada canción y el limitador. Android: el `Equalizer` del sistema sobre la
  sesión de ExoPlayer; cada una de sus bandas (suelen ser 5) toma lo que dicen las 10 a su frecuencia.
- [x] **Volumen extra** (0 a +12 dB, Ajustes › Sonido). Escritorio/web: una ganancia antes del limitador. Android:
  `LoudnessEnhancer`, junto con lo que sube cada canción.
- [x] **Elegir la salida de audio** (Ajustes › Sonido) con `setSinkId`. El sistema solo nombra sus salidas a una página
  con permiso de micrófono: el escritorio se lo da a su página (`on_permission_request`, solo el micrófono), que lo pide
  y lo suelta al momento; la web lo pide con «Ver mis salidas».
- [x] **Ecualizador por salida**: un ajuste para cada salida. Escritorio/web: cada dispositivo elegido. Android:
  altavoz, auriculares con cable o cada aparato Bluetooth (`AudioDeviceCallback`), que cambia solo.
- [x] **Ajustes en apartados** (`SettingsMenu`): en el móvil, una lista y cada apartado en su página; en pantalla
  ancha, la lista a la izquierda. El apartado va en la ruta (`#v=settings&s=eq`).

## 4. Lo independiente, cuando apetezca

- [x] **Radio al acabar la cola** (Ajustes › Reproducción, apagada por defecto; `radio.ts`): cuando quedan dos
  canciones, añade 25 que tienes: de los últimos artistas, de los que Deezer relaciona con ellos (escritorio y Android,
  que pueden preguntarle; la web no), y si son pocas, lo que más escuchas y otros artistas de la biblioteca. Nada de lo
  escuchado hace poco ni de lo que ya está en la cola.
- [x] **Selector de calidad** (Ajustes › Reproducción; en el móvil, otra con datos móviles; `quality.ts`). Solo
  recodifican Navidrome/Subsonic (`maxBitRate`) y Jellyfin (`MaxStreamingBitrate`). La nube (WebDAV) y lo guardado sin
  conexión van siempre en original: el servidor de El Archivador no recodifica.
  - Pendiente, si hace falta: que el servidor recodifique la nube (o la sirva a través de Navidrome, que tiene los
    mismos archivos) para escucharla con datos móviles en calidad baja.

## Hecho además

- [x] **Ajustes compartidos entre dispositivos** (con servidor conectado; `prefs.ts`, y `GET`/`PUT /api/prefs` en El
  Archivador): igualar el volumen, quitar los silencios, el ecualizador general, la radio, la calidad con wifi y la
  velocidad son los mismos en la web, el escritorio y el móvil; gana el último cambio. Son de cada dispositivo: la
  salida y el ecualizador de cada salida, el volumen extra, la calidad con datos móviles, la ventana y el tema.
- [x] **Escuchar sin descargar, desde YouTube Music** (escritorio y Android, sin servidor): cualquier canción, disco,
  lista o artista del catálogo suena al momento, con ▶ y aleatorio en cada página. Se busca por su ISRC (o artista,
  título y duración) en YouTube Music y su audio se pide como el cliente de visionOS de yt-dlp; las canciones que se ven
  se preparan antes (`Files.prepare`). Escritorio: `src-tauri/src/yt.rs`; Android: `Yt.kt`.
- [x] **Seguir no es descargar**: «Seguir» (artistas) y «Guardar» (discos, listas de Deezer) solo lo ponen en tu
  biblioteca, en el dispositivo y, con servidor, igual en todos (`saved.ts`, `GET`/`PUT /api/saved`). «Descargar» (la
  nube) es aparte: baja la música del artista y lo nuevo que saque.
- [x] **Android sin servidor** («de bolsillo», `pocket.ts`): la app responde ella misma a las páginas del catálogo
  (busca en Deezer, artista, disco, listas) y descarga al teléfono: cada canción de YouTube Music en AAC, etiquetada y
  con su portada, en `Música/El Reproductor/<artista>/<disco>/` (`Dl.kt`); los artistas que descargas se mantienen al
  día con las mismas reglas que el servidor (`discography.ts`). Borrar manda a la papelera de Android.

- [x] **La web, sin descargar**: escucha desde YouTube Music a través del servidor (la web no puede pedir a YouTube
  por sí misma): `yt.py` del servicio busca y retransmite por trozos; `POST /api/yt` da a cada canción una dirección
  firmada (12 h) que el `<audio>` reproduce sin sesión, y prepara antes las de cada página.
- [x] **Si ya la tienes, suena de ahí**: una canción del catálogo que tienes (en el dispositivo, en tu nube o descargada
  después) no se pide a YouTube Music: antes de sonar, y para toda la cola, se busca la tuya (`localize.ts`,
  `setLocalizer` en `player.ts`; `POST /api/have` del servicio y de `pocket.ts`). La web toca la nube por trozos (la
  dirección firmada de OpenCloud) en vez de bajarla entera antes de sonar.
- [x] **Listas sin descargar**: suenan enteras, lo que falta desde YouTube Music en su sitio (una canción, un disco, la
  discografía de un artista); solo descargan con su «Descargar en tu nube» (`playlists.download`, las de antes con él).
  Sin servidor, «Añadir a lista» usa las listas del teléfono.
- [x] **Dónde está cada canción** (`place.ts`): en este teléfono/equipo, en tu nube o sin descargar, en todas las
  listas, la cola y el reproductor; un resumen en cada disco y lista; cada botón de descargar dice a dónde va. Lo que se
  guarda en el dispositivo se puede parar (`/host/offline/cancel`, `offline_cancel`).
- [x] **Artistas sin «más escuchadas» en Deezer** (los nuevos, los de solo sencillos): «Populares» sale de su
  discografía ordenada por escuchas (`rank`), y ▶ y aleatorio están aunque no tengas nada suyo. La pestaña
  «Canciones» es toda su discografía una vez (`songsOnce`, `/api/artists/<id>/songs`), no solo lo descargado.
- [x] **ⓘ del artista y del disco** (`CatalogInfo.vue`, `/api/artists/<id>/info` y `/api/albums/<id>/info`): fans,
  lanzamientos, el primero y el último, género y artistas parecidos; del disco, quién sale, fecha, duración,
  discográfica, género y UPC.
- [x] **Buscador más cómodo** (`SearchView`, `SearchBox`, `SearchRecents`, `searchmemory.ts`): título y caja grande con
  lupa y ✕; en el móvil, sin nada escrito la caja espera a media pantalla (bajo el pulgar) y al tocarla sube. Las
  pestañas (Todo, Artistas…) solo con algo escrito, en una fila que se desliza. «Recientes» (al tocar la caja) con lo que
  buscaste y lo que abriste desde los resultados (en este dispositivo), cada uno con su ✕. «Buscar» vuelve a tu última búsqueda con
  sus resultados en vez de a una caja vacía.
- [x] **Carátula de las listas** (`ListCover.vue`, `listcover.ts`): sin carátula propia, una mezcla de cuatro de lo que
  tienen (al azar, la misma todo el día, fuera y dentro); con dos o tres, en cruz. Se les puede poner una (la imagen
  recortada en cuadrado, JPEG pequeño): en las del servidor se guarda allí (`PUT /api/playlists/{id}/cover`, que la
  manda en la lista de listas junto a `covers`), en las del teléfono, en el teléfono.

## 5. Tu banda sonora (resumen de fin de año)

- [x] **Diario de escucha** (`player/src/lib/diary.ts`, IndexedDB, sin límite): cada canción con cuándo empezó, cuánto
  sonó de verdad, dónde empezó y se dejó, cómo acabó (entera, saltada, parada), aleatorio, repetir, radio, lista,
  temporizador, sin conexión, dispositivo, por dónde sonó (altavoz, auriculares, el Bluetooth por su nombre) y si la
  pantalla estaba apagada. Cada canción con su ficha (género y año de sus etiquetas, ids de Deezer, primera y última
  escucha) y lo demás: «me gusta», listas creadas y lo añadido a ellas, guardar y seguir artistas/discos/listas,
  descargas y copias sin conexión, búsquedas, letras, temporizador, pasar la música entre dispositivos. El dispositivo:
  móvil, tablet, escritorio o navegador. Empezó con lo que tenía el historial (sin duración).
- [x] **Android con la pantalla apagada**: ExoPlayer apunta lo que suena (`Journal.kt`) y la página lo recoge al
  despertar, con su hora. Antes se perdía casi todo pasados unos minutos.
- [x] **Lo nativo que el resumen pueda necesitar**, para que vaya entero por OTA (`system.ts`; `Sharing.kt`,
  `Reminders.kt`): compartir imágenes/vídeo/texto, guardar en la galería, vibrar, avisos a una hora que abren la app en
  una página (`reproductor://abrir?…`, también tras reiniciar el móvil).
- [x] **La pantalla del resumen** (`YearStory.vue`, cálculo en `yearstats.ts`): hasta 23 tarjetas como historias
  que no pasan solas (tocar o deslizar a un lado para cambiar, hacia abajo para cerrar; las dos siguientes ya montadas,
  con sus fotos y canciones cargadas), con contadores, gráficos
  (calendario, meses, reloj de 24 h), confeti, un trozo de cada canción de la que habla (la música principal se pausa y
  vuelve al salir) y una imagen final para compartir o guardar. Lo que está a 0 no sale. Géneros de Deezer para las
  canciones más escuchadas y fotos de los artistas (con el fetch de la app; la web, a través del servidor:
  `GET /api/deezer/raw`, solo búsquedas, canciones, discos y artistas). «Guardar imagen» va a la galería en Android, al
  «Guardar como…» del sistema en el escritorio (comando `save_picture`) y a descargas en el navegador.
- [x] **Banner en Inicio en diciembre** (se quita deslizándolo), **«Tus bandas sonoras»** (Tu biblioteca y la barra lateral)
  con cada año (los datos de prueba de `yeardemo.ts`, solo por la dirección `#v=year&y=AAAA&demo=1`), y aviso el 1 de diciembre a las 12:00.
- [x] **Diario compartido entre dispositivos** (`player/src/lib/diarysync.ts`; servidor: `POST /api/diary`,
  `GET /api/diary`, `GET /api/diary/years`): con un servidor conectado, cada dispositivo envía lo que apunta (una bandeja
  de salida en IndexedDB, que al estrenarla se llena con todo lo guardado antes) y el resumen del año junta el de todos,
  cada escucha una vez. Las canciones que solo tiene un dispositivo viajan con su nombre (`dev:42@@<dispositivo>`: dos
  móviles numeran igual) y en los demás suenan desde YouTube Music. Sin servidor, cada uno el suyo. Hace también de copia:
  borrar los datos de la app ya no pierde lo enviado.
- [x] **Volumen y pantalla grande**: el resumen tiene su barra de volumen (también ↑/↓), que se recuerda; en una
  pantalla ancha (escritorio, web) cada tarjeta se reparte en dos mitades, el texto a un lado y lo que enseña al otro.
- [ ] **Botón de «Me gusta»** en el reproductor: el diario lo apunta, pero hoy solo se puede quitar desde su lista.

## 6. Karaoke (escritorio)

Un modo de juego aparte: participantes, buscador y cola, y en pantalla solo la letra, las notas y el feedback. De
momento solo en el escritorio y con el micro del PC; la lógica en `player/src/karaoke/` (para llevarlo al móvil sin
rehacerla) y lo de plataforma en la app de escritorio. Se instala en cualquier PC, con o sin GPU: todo tiene que
funcionar en uno modesto, solo que más despacio.

- **Modos de juego**: *solo* (uno canta), *duelo* (dos cantan la misma canción entera y gana el que más puntos saca),
  *dueto* (la canción repartida por partes). Cualquiera, con o sin puntuación (*modo diversión*). Cada canción, con la
  instrumental o con la voz original (a un volumen que se elige; también puntúa, con el
  aviso de que la nota puede salir distinta: el micro oye también la voz original).
- **Una actuación tiene partes** (`Part`: participante, micro, las líneas que le tocan) y cada micro es un
  `MicInput { deviceId, channel }`: el duelo son dos partes con todas las líneas, el dueto dos con líneas repartidas.
  Mientras haya un solo micro, el duelo y el dueto van por turnos (el segundo justo después del primero); con dos, a
  la vez (pendiente de tener micros).
- **La voz del que canta no se oye nunca** por los altavoces: el micro solo se escucha para puntuar.

### Fase 0: prueba técnica (punto de decisión)

Resultados en `karaoke/fase0/LEEME.md`.
- [x] Elegir el modelo de separación (calidad frente a tiempo en un PC sin GPU) y el extractor de tono de la voz
  (RMVPE/CREPE) con `onnxruntime` (DirectML si hay GPU, CPU si no). Medirlo en un PC modesto y en uno con GPU. El
  peso del paquete (~150–250 MB) vale si separa bien. → `UVR-MDX-NET-Voc_FT` con nuestro MDX (numpy + onnxruntime),
  sin denoise: 0,2× la duración con GPU, 0,9× sin ella. Melodía con SwiftF0 (135 KB, 2–3 s por canción). ~190 MB.
- [x] Calidad de la melodía sacada en ~10 canciones variadas (pop, rock con guitarras, rap, coros, dúos).
- [ ] Detector de tono del micro (YIN/MPM en un `AudioWorklet`) en WebView2: precisión y retraso real. Con la voz
  separada en lugar del micro, 97 % de afinación; falta cantar de verdad y medir el retraso altavoz → micro.

### Fase 1: paquete karaoke y cola de procesado
- [x] **Paquete aparte** (releases `karaoke-v*`, como el motor): se descarga al entrar al karaoke la primera vez y va
  en su propio proceso. Por canción deja en `<app data>/karaoke/<clave>/` la instrumental y la voz (`opus`), la
  melodía (`melodia.json`: tono cada 10 ms y notas segmentadas) y `meta.json` (versión del modelo: si cambia, se
  rehace). → `karaoke/paquete/` (`karaoke.exe procesar`: PyAV, numpy, onnxruntime-directml, SwiftF0; ~130 MB).
  Publicado como `karaoke-v0.1.0`.
- [x] **Cola de procesado** que sigue a la de canto: pendiente → descargando (catálogo con soundlift, nube) →
  separando (%) → analizando → lista / error. Siempre la primera que toca cantar; al reordenar la cola, se reordena
  también. Tiempo estimado por canción, medido en ese PC. → `karaoke.rs` en el escritorio (la canción se trae de
  la URL con la que suena: archivo, nube, YouTube, servidor de música) y `KaraokeProcesado` en `player/src/karaoke/`.
- [x] **Caché** con límite: 5 GB (unas 500 canciones, ~10 MB cada una entre instrumental y voz), y nunca más del
  10 % del espacio libre del disco. Al llenarse se borra lo que hace más tiempo que no se canta; vaciarla en Ajustes
  (Ajustes › Karaoke, con el límite a elegir entre 2, 5, 10 y 20 GB).

### Fase 2: Mesa (preparar la fiesta)
- [x] Entrada al modo karaoke: «Karaoke» en la barra lateral (escritorio). **Participantes** guardados en este PC con su
  historial (nombre y color; el avatar es su inicial en su color), con sus cantadas, su récord y su media.
- [x] **Buscador**: tus canciones (las del PC y las descargadas) y el catálogo, que no hace falta descargar: suena (y
  se prepara) desde YouTube Music por `y/`. Las que no tienen letra salen en la cola con el aviso «Sin letra»; las de
  letra sin sincronizar, con el suyo.
- [x] **Cola**: en el orden en que se añaden, reordenable en cualquier momento (arrastrando o con las flechas); cada
  entrada con su modo (solo, duelo, dueto), participante(s), instrumental o voz original (avisando de que la
  puntuación puede salir distinta), modo diversión y su estado de procesado (lista, preparándose con su %, o cuánto
  falta, contando primero la que ya se está preparando).
- [x] **Histórico**: cada actuación, acabada o cancelada, con la nota de cada uno (en un duelo, la copa al que gana),
  filtrable por participante. Cualquiera se puede volver a cantar, por el mismo o por otro: vuelve a la cola, ya
  procesada si sigue en la caché. Lo llena el Escenario (fase 3).
- Sin probar aún: añadir una canción del catálogo de verdad (hace falta el motor arrancado) y una sin letra.

### Fase 3: Escenario (la tele)
- [x] **Una o dos pantallas**: con una sola, el Escenario ocupa la tele y la cola se abre encima sin cortar la canción;
  con dos, el Escenario en la tele y la Mesa en el monitor del PC (estado compartido por eventos de Tauri). → «¡A
  cantar!» en la Mesa; con otra pantalla, una ventana `escenario` a pantalla completa en la más grande de las otras, y
  la Mesa queda de mando (cuenta atrás, pasar al final, volumen, cerrar). La cola, en el `localStorage` de las dos
  ventanas (cada una sigue los cambios de la otra); la letra se guarda con cada canción de la cola, así el Escenario no
  necesita servidor.
- [x] «Siguiente: X canta Y» con cuenta atrás; la letra grande sincronizada, las barras de notas que avanzan y la
  línea de tu voz encima. Sin barra de reproductor ni controles: solo el volumen y salir (la actuación va al histórico como cancelada).
  → `player/src/karaoke/`: `escenario.ts` (el bucle de canciones y rondas; instrumental y voz en Web Audio, con el
  mismo reloj que el micro), `micro.ts` (el YIN de la fase 0 en un `AudioWorklet`), `melodia.ts` (notas a partir del
  tono cada 10 ms; tu voz, a la octava de la nota) y `actuacion.ts` (las partes: el duelo en dos rondas con un micro,
  el dueto repartido por estrofas y el estribillo para los dos). La letra sin sincronizar se reparte por la canción.
  Probado en el navegador con una canción sintética y un «cantante perfecto» (solo, duelo, dueto, salir a medias).
- Sin probar aún: en la app de verdad (con la tele por HDMI, el permiso del micro en WebView2 y una canción procesada).
  Al acabar, la actuación entra en el histórico con la nota de cada uno (fase 4).

### Fase 4: puntuación y juego
- [x] Puntuación de miles (máximo 10 000), sin niveles de dificultad: tono (sin tener en cuenta la octava), ritmo y
  constancia, por nota y por línea. Pura y con pruebas (`player/test/`). → `puntuacion.ts`: afinación (todo a menos
  de 40 cents, nada a 150), entrada a tiempo (todo a menos de 100 ms, nada a 400) y constancia en las notas de 0,3 s o
  más (el vibrato no resta); cada nota vale su duración (hasta 1,2 s) y lo cantado de ella. La voz se puede desplazar
  hasta ±80 ms por nota (el retraso hasta el micro, hasta que se calibre en la fase 5). El 80 % de la nota es cómo se
  canta cada nota y el 20 %, lo mismo con el multiplicador de la racha: media canción perfecta, ~4.500.
- [x] Feedback en vivo tipo arcade («¡Perfecto!», combos, multiplicador); resultados con nota, estrellas, desglose y
  un comentario; marcador de la sesión; en el duelo, los dos lado a lado y el ganador. → Los puntos y el ×2/×3/×4
  junto a cada cantante, «N notas seguidas», un aviso al acabar cada línea (y al subir la racha) y las notas cantadas
  en dorado (perfectas) o apagadas (falladas). En «Siguiente», el récord de la canción; en la segunda ronda del duelo,
  la nota a batir. En el dueto, cada uno puntúa sus líneas y sale la media de los dos. El modo diversión no puntúa.
- [x] Historial de cada participante y récords por canción. → El histórico guarda el desglose y las estrellas de cada
  uno y marca los récords; pestaña «Récords» con el de cada canción, quién tiene más y «Batir el récord».
- Probado en el navegador con un cantante sintético que sigue el reloj de la canción (solo, duelo con media canción
  contra entera, dueto). Falta cantar de verdad: con voz humana puede hacer falta ajustar los umbrales.

### Fase 5: pulido
- [x] Calibración del retraso (la tele por HDMI suma 50–150 ms) y alineación automática de la voz con la referencia.
  → «Calibrar el sonido» en la Mesa (`calibracion.ts`): 8 clics por los altavoces o la tele, el micro los oye (un golpe
  tras un silencio, en el mismo `AudioWorklet` del tono) y se guarda en el PC la mediana de la ida y vuelta. El
  Escenario la quita a la voz y, como la tele tarda más de lo que el navegador sabe, también mueve la letra y las notas
  a lo que se oye. Lo que quede lo encuentra la puntuación durante la canción: cada nota se busca alrededor del desfase
  de las últimas notas cantadas (hasta ±250 ms) y el ritmo se mide contra ese desfase, no contra el de cada nota. Solo
  dentro de la canción: no se aprende para siempre, para no acabar perdonando a quien siempre entra tarde. Sin
  calibrar, el Escenario lo aconseja en «Siguiente».
- [x] Corregir solo el desfase del LRC con la voz separada; resaltado palabra a palabra. → `letra.ts`: el desfase
  (±2,5 s) que acerca el comienzo de las líneas a las entradas de la voz separada; solo si se nota (al menos 0,15 s y
  una décima más cerca de media), y el Escenario dice «letra ajustada +0,6 s». Casi ninguna letra trae tiempos por
  palabra: el relleno avanza mientras la voz separada canta la línea, repartido por sílabas, y se para en los silencios.
- Probado en el navegador simulando la sala (lo que suena llega al micro 120 o 300 ms después): la calibración da el
  retraso más ~20 ms del propio micro; con una tele de 300 ms calibrada, 9.998; sin calibrar y llegando 240 ms tarde,
  9.844 (la alineación lo encuentra en las primeras notas). Falta probarlo con la tele y el micro de verdad.

### Fase 6: letras generadas
Para las canciones que no tienen letra en ninguna fuente (Deezer, LRCLIB, un `.lrc`): el paquete karaoke la escribe
con Whisper a partir de la voz separada, y se puede corregir a mano. Prueba con las 10 canciones de la fase 0 en
`karaoke/fase0/LEEME.md` («Letras generadas»).
- [x] **Paquete 0.2.0**: `karaoke.exe letra <carpeta> --modelo <whisper> [--idioma xx]` → `letra.json` (líneas con
  inicio y fin, y los tiempos de cada palabra). `letra.py`: faster-whisper (CTranslate2, CPU int8) con
  `large-v3-turbo`, su filtro de voz, sin las frases que Whisper se inventa en lo instrumental, y las líneas cortadas
  como en una letra (puntuación, la mayúscula de cada verso, las pausas; nunca tras «y», «de», «the»…). El modelo
  (1,6 GB, Hugging Face fijado a una revisión) no va en el paquete: la app lo baja la primera vez. Sin publicar.
- [x] **Escritorio**: «Generar letra» en el panel de la letra cuando no hay ninguna (con el idioma, si lo adivina mal);
  va antes que la cola de la Mesa, separa la canción si no lo estaba, y sigue aunque se cierre el panel. →
  `karaoke_letra*` en `karaoke.rs`; lo escrito se guarda en `<app data>/letras/` (`letras.rs`), fuera de la caché.
- [x] **Servidor**: `PUT/DELETE /api/lyrics/generated`, la misma para todos; `/api/lyrics` la da como fuente
  «Generada» cuando nadie la tiene sincronizada (Deezer o LRCLIB ganan si algún día la tienen). Gana la versión más
  nueva. Lo escrito o corregido sin servidor se sube solo al conectar (y cada 10 minutos).
- [x] **Editar**: en las letras generadas (también en la web y el móvil, que no las escriben): el texto de cada línea
  con los tiempos quietos; Intro parte la línea donde está el cursor, «Unir ↓» la junta con la siguiente; «Generar
  de nuevo» (avisa si estaba corregida) y «Quitar». → `player/src/lib/generadas.ts`, `LyricsPanel.vue`.
- [ ] Probarlo en la app con el paquete 0.2.0 (sin publicar aún) y publicar `karaoke-v0.2.0`.
- Limitación conocida: el filtro de voz de Whisper se come la voz susurrada (en *Keine Lust* se salta los 2 primeros
  minutos); para eso está «Editar», o se ajustará el filtro si pasa a menudo.

### Pendiente
- [ ] Duelo y dueto a la vez con dos micros (la lógica ya preparada en las fases 2 y 4).
- [ ] Añadir canciones desde el móvil; el karaoke en Android.
