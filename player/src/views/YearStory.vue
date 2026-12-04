<template>
  <div class="ys" role="dialog" :aria-label="`Tu banda sonora ${year}`" :style="themeStyle">
    <div class="ys-backdrop" aria-hidden="true"></div>
    <div ref="stage" class="ys-stage" @pointerdown="down" @pointerup="up" @pointercancel="downAt = null" @contextmenu.prevent>

      <!-- the bars of the cards, and the way out -->
      <div v-if="told && slides.length && started" class="ys-bars" aria-hidden="true">
        <span v-for="(id, i) in slides.slice(1)" :key="id" :class="['ys-bar', { done: i + 1 <= index }]"><span></span></span>
      </div>
      <div class="ys-top">
        <span class="ys-tag">{{ demo ? `Ejemplo · ${year}` : year }}</span>
        <span class="rp-grow"></span>
        <!-- the volume of the songs it plays: silenced at a touch, or as loud as one likes -->
        <div v-if="started && nowSong" class="ys-vol" @pointerdown.stop @pointerup.stop>
          <button class="ys-round" :aria-label="silent ? 'Activar el sonido' : 'Silenciar'" @click.stop="toggleMute">
            <i :class="['rp-i', silent ? 'rp-i-volume-mute' : 'rp-i-volume']" aria-hidden="true"></i>
          </button>
          <input class="ys-vol-range" type="range" min="0" max="1" step="0.05" :value="silent ? 0 : volume" aria-label="Volumen"
                 :style="{ '--v': silent ? 0 : volume }" @input="setVolume(Number(($event.target as HTMLInputElement).value))" @click.stop />
        </div>
        <button class="ys-round" aria-label="Cerrar" @click.stop="close"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
      </div>

      <div v-if="!told" class="ys-slide ys-center">
        <div class="ys-vinyl ys-spin" aria-hidden="true"><span></span></div>
        <p class="ys-big ys-in">Preparando tu año…</p>
        <p class="ys-line ys-in" style="--d: .4s">Contando canciones, minutos y alguna que otra manía.</p>
      </div>
      <div v-else-if="!slides.length" class="ys-slide ys-center">
        <p class="ys-big ys-in">Aún no hay nada que contar</p>
        <p class="ys-line ys-in" style="--d: .3s">En {{ year }} no sonó música. Escucha algo y el año que viene tendrás el tuyo.</p>
      </div>

      <template v-else>
        <template v-for="(id, i) in slides" :key="id">
        <div v-if="near(i)" v-show="i === index || i === leaving" :class="['ys-slide', `ys-s-${id}`, { on: i === index, leaving: i === leaving }]"
             :style="themeOf(id)" :aria-hidden="i !== index">
          <span class="ys-blob a" aria-hidden="true"></span><span class="ys-blob b" aria-hidden="true"></span>
          <!-- ---- the cover ---- -->
          <div v-if="id === 'intro'" class="ys-center">
            <div class="ys-vinyl ys-spin ys-pop" aria-hidden="true"><span></span></div>
            <p class="ys-kicker ys-in" style="--d: .3s">El Reproductor presenta</p>
            <h1 class="ys-giant ys-in" style="--d: .5s">Tu banda sonora<br />{{ year }}</h1>
            <p class="ys-line ys-in" style="--d: .8s">{{ demo ? 'Un año de ejemplo, con datos inventados y tus canciones.' : 'Todo lo que sonó este año, contado a tu manera.' }}</p>
            <button class="ys-cta ys-in" style="--d: 1.1s" @click.stop="start"><i class="rp-i rp-i-play" aria-hidden="true"></i> Empezar</button>
            <p class="ys-hint ys-in" style="--d: 1.4s">{{ withMouse ? 'Haz clic a la derecha o usa → para avanzar; a la izquierda o ← para volver. ↑ y ↓, el volumen.' : 'Toca a la derecha para avanzar y a la izquierda para volver.' }} Sin prisa: cada una espera a que sigas.</p>
          </div>

          <!-- ---- how much ---- -->
          <div v-else-if="id === 'minutes'" class="ys-center">
            <p class="ys-kicker ys-in">Este año escuchaste</p>
            <p class="ys-huge ys-in" style="--d: .2s"><YearCount :to="minutes" :ms="2200" /></p>
            <p class="ys-big ys-in" style="--d: .4s">minutos de música</p>
            <p v-if="equivalence" class="ys-line ys-in" style="--d: 2.4s">{{ equivalence }}</p>
            <p v-if="loops" class="ys-line ys-in" style="--d: 3.2s">{{ loops }}</p>
          </div>

          <div v-else-if="id === 'days'" class="ys-center">
            <p class="ys-kicker ys-in">La música te acompañó</p>
            <p class="ys-huge ys-in" style="--d: .2s"><YearCount :to="s.days" /></p>
            <p class="ys-big ys-in" style="--d: .3s">{{ s.days === 1 ? 'día' : 'días' }} del año</p>
            <div class="ys-cal" aria-hidden="true">
              <span v-for="(c, i) in calendar" :key="i" :class="['ys-cell', `l${c}`]" :style="{ '--i': i }"></span>
            </div>
            <p v-if="s.streak && s.streak.days >= 2" class="ys-line ys-in" style="--d: 2.2s">
              Tu mejor racha: <b>{{ s.streak.days }} días seguidos</b>, del {{ dayName(s.streak.from) }} al {{ dayName(s.streak.to) }}.
            </p>
          </div>

          <div v-else-if="id === 'months'" class="ys-center">
            <p class="ys-kicker ys-in">Tu mes fue</p>
            <p class="ys-giant ys-in ys-cap" style="--d: .2s">{{ MONTHS[topMonth] }}</p>
            <p class="ys-line ys-in" style="--d: .4s">{{ hoursText(s.months[topMonth]) }} de música en {{ MONTHS[topMonth] }}.</p>
            <div class="ys-chart" aria-hidden="true">
              <span v-for="(m, i) in s.months" :key="i" :class="['ys-col', { top: i === topMonth }]">
                <span class="ys-col-bar" :style="{ '--h': `${Math.max(2, (m / maxMonth) * 100)}%`, '--i': i }"></span>
                <small>{{ MONTHS[i][0].toUpperCase() }}</small>
              </span>
            </div>
            <p v-if="quietMonth !== null" class="ys-line ys-in" style="--d: 1.8s">Y el más tranquilo, {{ MONTHS[quietMonth] }}.</p>
          </div>

          <div v-else-if="id === 'topDay' && s.topDay" class="ys-center">
            <p class="ys-kicker ys-in">Tu gran día</p>
            <p class="ys-giant ys-in ys-cap" style="--d: .2s">{{ dayName(s.topDay.day, true) }}</p>
            <p class="ys-big ys-in" style="--d: .5s">{{ hoursText(s.topDay.ms) }} de música</p>
            <div v-if="s.topDay.song" class="ys-songcard ys-in" style="--d: 1s">
              <Cover :src="s.topDay.song.song.cover" />
              <span><small>Lo que más sonó ese día</small><strong>{{ s.topDay.song.song.title }}</strong><em>{{ s.topDay.song.song.artist }}</em></span>
            </div>
          </div>

          <div v-else-if="id === 'clock'" class="ys-center">
            <p class="ys-kicker ys-in">Tu momento</p>
            <p class="ys-giant ys-in" style="--d: .2s">{{ moment.title }}</p>
            <svg class="ys-clock ys-in" style="--d: .4s" viewBox="-110 -110 220 220" aria-hidden="true">
              <circle r="34" class="ys-clock-core" />
              <path v-for="(h, i) in s.hours" :key="i" :d="wedge(i, h)" :class="['ys-wedge', { top: i === topHour }]" :style="{ '--i': i }" />
              <text v-for="h in [0, 6, 12, 18]" :key="h" :x="Math.sin((h / 24) * Math.PI * 2) * 100" :y="-Math.cos((h / 24) * Math.PI * 2) * 100 + 4" class="ys-clock-label">{{ h }}h</text>
            </svg>
            <p class="ys-line ys-in" style="--d: 1.4s">Tu hora: <b>las {{ topHour }}:00</b>. Tu día de la semana: <b>el {{ WEEKDAYS[topWeekday] }}</b>.</p>
            <p v-if="s.nightMs >= 3_600_000" class="ys-line ys-in" style="--d: 2s">🦉 {{ hoursText(s.nightMs) }} entre las 0 y las 6 de la mañana.</p>
          </div>

          <!-- ---- who ---- -->
          <div v-else-if="id === 'topArtist' && s.topArtists[0]" class="ys-center">
            <p class="ys-kicker ys-in">Tu artista del año es…</p>
            <div class="ys-reveal" style="--d: 1.3s">
              <span class="ys-ring" aria-hidden="true"></span>
              <Cover :src="picture(s.topArtists[0])" round big />
            </div>
            <p class="ys-giant ys-reveal-text" style="--d: 1.7s">{{ s.topArtists[0].name }}</p>
            <p class="ys-line ys-in" style="--d: 2.3s">
              <b><YearCount :to="Math.round(s.topArtists[0].ms / 60000)" :delay="2300" /> minutos</b> · {{ s.topArtists[0].songs }} {{ s.topArtists[0].songs === 1 ? 'canción' : 'canciones distintas' }}
            </p>
            <p v-if="artistShare >= 1" class="ys-line ys-in" style="--d: 2.8s">El {{ artistShare }} % de todo lo que escuchaste.</p>
          </div>

          <div v-else-if="id === 'artists'" class="ys-list-slide">
            <p class="ys-kicker ys-in">Tus artistas más escuchados</p>
            <ol class="ys-rank">
              <li v-for="(a, i) in s.topArtists.slice(0, 5)" :key="a.name" class="ys-row" :style="{ '--d': `${0.3 + i * 0.25}s` }">
                <b class="ys-n">{{ i + 1 }}</b><Cover :src="picture(a)" round />
                <span class="ys-row-text"><strong>{{ a.name }}</strong><small>{{ minutesText(a.ms) }}</small></span>
              </li>
            </ol>
            <p class="ys-line ys-in" style="--d: 1.8s">{{ s.artists }} artistas distintos en todo el año.</p>
          </div>

          <div v-else-if="id === 'topSong' && s.topSongs[0]" class="ys-center">
            <p class="ys-kicker ys-in">Tu canción del año</p>
            <div class="ys-sleeve ys-in" style="--d: .3s">
              <span class="ys-record" aria-hidden="true"><span></span></span>
              <Cover :src="s.topSongs[0].song.cover" big />
            </div>
            <p class="ys-big ys-in" style="--d: 1s">{{ s.topSongs[0].song.title }}</p>
            <p class="ys-line ys-in" style="--d: 1.2s">{{ s.topSongs[0].song.artist }}</p>
            <p class="ys-line ys-in" style="--d: 1.8s">La pusiste <b><YearCount :to="s.topSongs[0].plays" :delay="1800" /> {{ s.topSongs[0].plays === 1 ? 'vez' : 'veces' }}</b>: {{ minutesText(s.topSongs[0].ms) }}.</p>
          </div>

          <div v-else-if="id === 'songs'" class="ys-list-slide">
            <p class="ys-kicker ys-in">Tus canciones del año</p>
            <ol class="ys-rank">
              <li v-for="(x, i) in s.topSongs.slice(0, 5)" :key="x.song.key" :class="['ys-row', 'ys-tap', { on: nowSong?.key === x.song.key }]" :style="{ '--d': `${0.3 + i * 0.25}s` }"
                  data-tap @click.stop="sing(x.song, true)">
                <b class="ys-n">{{ i + 1 }}</b><Cover :src="x.song.cover" />
                <span class="ys-row-text"><strong>{{ x.song.title }}</strong><small>{{ x.song.artist }}</small></span>
                <small class="ys-row-n">{{ x.plays }}×</small>
              </li>
            </ol>
            <p class="ys-line ys-in" style="--d: 1.8s">{{ s.songs }} canciones distintas. Toca una para escucharla.</p>
          </div>

          <div v-else-if="id === 'album' && s.topAlbums[0]" class="ys-center">
            <p class="ys-kicker ys-in">Tu disco del año</p>
            <div class="ys-float ys-in" style="--d: .3s"><Cover :src="s.topAlbums[0].cover" big /></div>
            <p class="ys-big ys-in" style="--d: .8s">{{ s.topAlbums[0].name }}</p>
            <p class="ys-line ys-in" style="--d: 1s">{{ s.topAlbums[0].artist }}</p>
            <p class="ys-line ys-in" style="--d: 1.5s">{{ s.topAlbums[0].plays }} escuchas · {{ minutesText(s.topAlbums[0].ms) }}</p>
          </div>

          <div v-else-if="id === 'genres'" class="ys-center">
            <p class="ys-kicker ys-in">Lo que más te movió</p>
            <p class="ys-giant ys-in" style="--d: .2s">{{ s.genres[0].name }}</p>
            <div class="ys-bubbles">
              <span v-for="(g, i) in s.genres.slice(0, 7)" :key="g.name" class="ys-bubble"
                    :style="{ '--s': `${Math.max(.55, Math.sqrt(g.share / s.genres[0].share))}`, '--d': `${0.4 + i * 0.18}s`, '--k': i }">
                <strong>{{ g.name }}</strong><small>{{ Math.max(1, Math.round(g.share * 100)) }} %</small>
              </span>
            </div>
          </div>

          <div v-else-if="id === 'discoveries' && s.discoveries" class="ys-center">
            <p class="ys-kicker ys-in">Este año descubriste</p>
            <p class="ys-huge ys-in" style="--d: .2s"><YearCount :to="s.discoveries.songs" /></p>
            <p class="ys-big ys-in" style="--d: .3s">{{ s.discoveries.songs === 1 ? 'canción nueva' : 'canciones nuevas' }}</p>
            <p v-if="s.discoveries.artists" class="ys-line ys-in" style="--d: 1.2s">De {{ s.discoveries.artists }} {{ s.discoveries.artists === 1 ? 'artista que no habías escuchado' : 'artistas que no habías escuchado' }}.</p>
            <div v-if="s.discoveries.best" class="ys-songcard ys-in" style="--d: 1.8s">
              <Cover :src="s.discoveries.best.song.cover" />
              <span><small>Tu mejor descubrimiento</small><strong>{{ s.discoveries.best.song.title }}</strong><em>{{ s.discoveries.best.song.artist }}</em></span>
            </div>
          </div>

          <div v-else-if="id === 'obsession' && s.obsession" class="ys-center">
            <p class="ys-kicker ys-in">El {{ dayName(s.obsession.day) }} te dio fuerte</p>
            <div class="ys-stack" aria-hidden="true">
              <span v-for="i in Math.min(10, s.obsession.plays)" :key="i" class="ys-stack-card" :style="{ '--i': i, '--n': Math.min(10, s.obsession.plays) }">
                <Cover :src="s.obsession.song.cover" />
              </span>
            </div>
            <p class="ys-big ys-in" style="--d: 1.4s">«{{ s.obsession.song.title }}»</p>
            <p class="ys-line ys-in" style="--d: 1.7s">sonó <b>{{ s.obsession.plays }} veces</b> ese día. Sin juzgar.</p>
          </div>

          <div v-else-if="id === 'first' && s.first" class="ys-center">
            <p class="ys-kicker ys-in">Tu año empezó con…</p>
            <div class="ys-float ys-in" style="--d: .4s"><Cover :src="s.first.song.cover" big /></div>
            <p class="ys-big ys-in" style="--d: .9s">{{ s.first.song.title }}</p>
            <p class="ys-line ys-in" style="--d: 1.1s">{{ s.first.song.artist }}</p>
            <p class="ys-line ys-in" style="--d: 1.6s">El {{ dayName(dayOfAt(s.first.at)) }} a las {{ timeOf(s.first.at) }}.</p>
          </div>

          <div v-else-if="id === 'marathon' && s.marathon" class="ys-center">
            <p class="ys-kicker ys-in">Tu sesión más larga</p>
            <p class="ys-giant ys-in" style="--d: .2s">{{ hoursText(s.marathon.ms) }}</p>
            <div class="ys-track" aria-hidden="true"><span class="ys-runner">🏃</span></div>
            <p class="ys-line ys-in" style="--d: 1.2s">El {{ dayName(dayOfAt(s.marathon.at)) }}: {{ s.marathon.songs }} canciones seguidas, sin apenas parar.</p>
          </div>

          <!-- ---- how ---- -->
          <div v-else-if="id === 'habits'" class="ys-list-slide">
            <p class="ys-kicker ys-in">Así escuchas</p>
            <div :class="['ys-tiles', { many: habitTiles.length > 4 }]">
              <div v-for="(t, i) in habitTiles" :key="t.key" class="ys-tile" :style="{ '--d': `${0.3 + i * 0.2}s` }">
                <span class="ys-emoji">{{ emoji(t) }}</span>
                <strong><YearCount :to="t.value" :delay="400 + i * 200" />{{ t.unit === '%' ? ' %' : ` ${t.unit}` }}</strong>
                <small>{{ t.label }}</small>
              </div>
            </div>
          </div>

          <div v-else-if="id === 'where'" class="ys-list-slide">
            <p class="ys-kicker ys-in">Dónde sonó</p>
            <div :class="['ys-tiles', { many: placeTiles.length > 4 }]">
              <div v-for="(t, i) in placeTiles" :key="t.key" class="ys-tile" :style="{ '--d': `${0.3 + i * 0.2}s` }">
                <span class="ys-emoji">{{ emoji(t) }}</span>
                <strong><YearCount :to="t.value" :delay="400 + i * 200" /> {{ t.unit }}</strong>
                <small>{{ t.label }}</small>
              </div>
            </div>
          </div>

          <div v-else-if="id === 'sleep'" class="ys-center">
            <div class="ys-moon ys-in" aria-hidden="true">🌙<span v-for="i in 7" :key="i" class="ys-star" :style="{ '--i': i }">✦</span></div>
            <p class="ys-kicker ys-in" style="--d: .3s">Música para dormir</p>
            <p v-if="s.slept" class="ys-big ys-in" style="--d: .6s">Te dormiste con música <b>{{ s.slept }} {{ s.slept === 1 ? 'vez' : 'veces' }}</b></p>
            <p v-if="s.sleepTimers" class="ys-line ys-in" style="--d: 1.1s">Pusiste el temporizador {{ s.sleepTimers }} {{ s.sleepTimers === 1 ? 'vez' : 'veces' }}.</p>
            <p v-if="s.sleptPlays" class="ys-line ys-in" style="--d: 1.5s">{{ s.sleptPlays }} {{ s.sleptPlays === 1 ? 'canción sonó' : 'canciones sonaron' }} con él en marcha. Dulces sueños.</p>
          </div>

          <div v-else-if="id === 'curious'" class="ys-center">
            <p class="ys-kicker ys-in">Curiosidades</p>
            <template v-if="s.searches">
              <p class="ys-big ys-in" style="--d: .3s">Buscaste <b><YearCount :to="s.searches" :delay="300" /></b> {{ s.searches === 1 ? 'vez' : 'veces' }}</p>
              <div class="ys-chips">
                <span v-for="(q, i) in s.topSearches" :key="q.text" class="ys-chip" :style="{ '--d': `${0.8 + i * 0.15}s` }">{{ q.text }}<small v-if="q.n > 1"> ×{{ q.n }}</small></span>
              </div>
            </template>
            <p v-if="s.lyrics" class="ys-line ys-in" style="--d: 1.8s">🎤 Abriste la letra {{ s.lyrics }} {{ s.lyrics === 1 ? 'vez' : 'veces' }}. ¿Cantando a solas?</p>
          </div>

          <div v-else-if="id === 'collection'" class="ys-list-slide">
            <p class="ys-kicker ys-in">Tu música creció</p>
            <div :class="['ys-tiles', { many: collectionTiles.length > 4 }]">
              <div v-for="(t, i) in collectionTiles" :key="t.key" class="ys-tile" :style="{ '--d': `${0.3 + i * 0.15}s` }">
                <span class="ys-emoji">{{ emoji(t) }}</span>
                <strong><YearCount :to="t.value" :delay="400 + i * 150" /> {{ t.unit }}</strong>
                <small>{{ t.label }}</small>
              </div>
            </div>
          </div>

          <div v-else-if="id === 'devices'" class="ys-list-slide">
            <p class="ys-kicker ys-in">Tu música, en todas partes</p>
            <ul class="ys-rank">
              <li v-for="(d, i) in s.devices.slice(0, 4)" :key="d.name" class="ys-row" :style="{ '--d': `${0.3 + i * 0.25}s` }">
                <span class="ys-emoji">{{ DEVICES[d.name]?.[1] || '🎵' }}</span>
                <span class="ys-row-text"><strong>{{ DEVICES[d.name]?.[0] || d.name }}</strong><small>{{ hoursText(d.ms) }}</small></span>
              </li>
            </ul>
            <p v-if="s.handoffs" class="ys-line ys-in" style="--d: 1.6s">Pasaste la música de un dispositivo a otro {{ s.handoffs }} {{ s.handoffs === 1 ? 'vez' : 'veces' }}.</p>
          </div>

          <div v-else-if="id === 'personality'" class="ys-center">
            <p class="ys-kicker ys-in">Tu perfil musical</p>
            <div class="ys-badge ys-pop" style="--d: .4s" aria-hidden="true">{{ EMOJI[profile.icon] || '🎧' }}</div>
            <p class="ys-giant ys-in" style="--d: .9s">{{ profile.title }}</p>
            <p class="ys-line ys-in" style="--d: 1.3s">{{ profile.text }}</p>
          </div>

          <!-- ---- the end: the card to share ---- -->
          <div v-else-if="id === 'final'" class="ys-final">
            <div class="ys-card ys-in">
              <p class="ys-card-head">Mi banda sonora {{ year }}</p>
              <div class="ys-card-top">
                <Cover :src="s.topArtists[0] ? picture(s.topArtists[0]) : s.topSongs[0]?.song.cover || null" round />
                <span><small>Minutos escuchados</small><strong>{{ minutes.toLocaleString('es-ES') }}</strong>
                  <small v-if="s.genres[0]">Género</small><strong v-if="s.genres[0]" class="ys-card-genre">{{ s.genres[0].name }}</strong></span>
              </div>
              <div class="ys-card-cols">
                <div v-if="s.topArtists.length"><small>Artistas</small><ol><li v-for="a in s.topArtists.slice(0, 5)" :key="a.name">{{ a.name }}</li></ol></div>
                <div v-if="s.topSongs.length"><small>Canciones</small><ol><li v-for="x in s.topSongs.slice(0, 5)" :key="x.song.key">{{ x.song.title }}</li></ol></div>
              </div>
              <p v-if="s.plays >= 10" class="ys-card-profile">{{ EMOJI[profile.icon] || '🎧' }} {{ profile.title }}</p>
              <p class="ys-card-foot"><span class="rp-brand-mark" aria-hidden="true"><span class="rp-brand-disc"></span></span> El Reproductor</p>
            </div>
            <div class="ys-actions ys-in" style="--d: .6s">
              <button class="ys-cta" :disabled="sharing" @click.stop="shareCard"><i class="rp-i rp-i-up" aria-hidden="true"></i> Compartir</button>
              <button class="ys-cta ys-ghost" :disabled="sharing" @click.stop="saveCard"><i class="rp-i rp-i-save" aria-hidden="true"></i> {{ savingWords().label }}</button>
              <button class="ys-cta ys-ghost" @click.stop="restart"><i class="rp-i rp-i-repeat" aria-hidden="true"></i> Ver otra vez</button>
            </div>
          </div>
        </div>
        </template>
      </template>

      <!-- what sounds -->
      <div v-if="started && nowSong" class="ys-now" aria-live="polite">
        <span class="ys-eq" :class="{ off: muted || !sounding }" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="rp-ellipsis">{{ nowSong.title }} · {{ nowSong.artist }}</span>
      </div>
      <canvas ref="confettiEl" class="ys-confetti" aria-hidden="true"></canvas>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { songOfDiary, type DiarySong } from '../lib/diary'
import type { Song } from '../lib/library'
import { pause as pausePlayer, player, resume as resumePlayer } from '../lib/player'
import { useStore } from '../lib/store'
import { save, savingWords, share, canShare, vibrate } from '../lib/system'
import { markSeen, poolOfMine, tellYear, type ToldYear } from '../lib/year'
import { collection, dayOf, habits, personality, places, yearSlides, type ArtistStat, type SlideId, type Tile } from '../lib/yearstats'
import YearCount from './YearCount.vue'

/**
 * «Tu banda sonora»: the year told in cards, one after another as stories (each one stays till touched: the right
 * goes on, the left back; the next ones are there already, with their pictures and songs loaded), with the songs it talks about sounding (a bit of each, faded in and out,
 * the player paused meanwhile and going on after), confetti where it deserves it, and at the end a card to share.
 */
const props = defineProps<{ year: number; demo?: boolean }>()
const { files, go, notify, device } = useStore()

const Cover = defineComponent({
  props: { src: { type: String, default: null }, round: Boolean, big: Boolean },
  setup(p) {
    const broken = ref(false)
    watch(() => p.src, () => { broken.value = false })
    return () => h('span', { class: ['ys-cover', { round: p.round, big: p.big }] },
      p.src && !broken.value ? [h('img', { src: p.src, alt: '', onError: () => { broken.value = true } })] : [h('span', { class: 'ys-cover-none' }, '♪')])
  }
})

const told = shallowRef<ToldYear | null>(null)
const s = computed(() => told.value!.summary)
const slides = computed<SlideId[]>(() => (told.value ? yearSlides(told.value.summary) : []))
const index = ref(0)
const current = computed<SlideId>(() => slides.value[index.value] || 'intro')
const started = ref(false)
const atEnd = computed(() => current.value === 'final')

// ---- words ----
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
const DEVICES: Record<string, [string, string]> = {
  phone: ['El móvil', '📱'], tablet: ['La tablet', '📲'], desktop: ['El ordenador', '💻'], web: ['El navegador', '🌐'], 'web-phone': ['El navegador del móvil', '🌐']
}
const EMOJI: Record<string, string> = {
  check: '✅', next: '⏭️', shuffle: '🔀', music: '📻', time: '⏱️', headphones: '🎧', bluetooth: '🔊', volume: '🔈', phone: '🤫', cloud: '✈️',
  heart: '💚', playlist: '📜', 'add-list': '➕', saved: '📌', follow: '⭐', download: '⬇️', save: '📲', moon: '🌙', sun: '☀️', compass: '🧭',
  calendar: '📅', repeat: '🔁'
}
const emoji = (t: Tile) => (t.key.startsWith('bt:') && /coche|car|auto|vw|seat|ford|toyota|bmw|audi|kia|hyundai|renault|peugeot/i.test(t.key) ? '🚗' : EMOJI[t.icon] || '🎵')
const dateOf = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12) }
const dayName = (day: string, weekday = false) => {
  const d = dateOf(day)
  return `${weekday ? `${WEEKDAYS[(d.getDay() + 6) % 7]} ` : ''}${d.getDate()} de ${MONTHS[d.getMonth()]}`
}
const dayOfAt = dayOf
const timeOf = (at: number) => new Date(at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
const minutesText = (ms: number) => { const m = Math.round(ms / 60000); return `${m.toLocaleString('es-ES')} ${m === 1 ? 'minuto' : 'minutos'}` }
const hoursText = (ms: number) => {
  const total = Math.round(ms / 60000)
  const hh = Math.floor(total / 60), mm = total % 60
  return hh ? `${hh.toLocaleString('es-ES')} h${mm ? ` ${mm} min` : ''}` : `${mm} min`
}

// ---- what each card shows ----
const minutes = computed(() => Math.round(s.value.ms / 60000))
const equivalence = computed(() => {
  const days = s.value.ms / 86_400_000
  if (days >= 2) return `Eso son ${Math.floor(days)} días enteros de música sin parar.`
  if (days >= 1) return 'Más de un día entero de música sin parar.'
  const hours = Math.floor(s.value.ms / 3_600_000)
  return hours >= 2 ? `Eso son ${hours} horas de música.` : ''
})
const loops = computed(() => {
  const top = s.value.topSongs[0]?.song
  if (!top?.duration) return ''
  const n = Math.floor(s.value.ms / (top.duration * 1000))
  return n >= 20 ? `Tiempo de sobra para escuchar «${top.title}» ${n.toLocaleString('es-ES')} veces seguidas.` : ''
})
const calendar = computed(() => {
  const start = new Date(props.year, 0, 1)
  const daysMs = s.value.dayMs
  const max = Math.max(1, ...Object.values(daysMs))
  const out: number[] = Array((start.getDay() + 6) % 7).fill(-1)
  for (let d = new Date(start); d.getFullYear() === props.year; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const ms = daysMs[dayOf(d.getTime())] || 0
    out.push(ms ? Math.min(4, 1 + Math.floor((ms / max) * 4)) : 0)
  }
  return out.map((x) => (x < 0 ? 'x' : x))
})
const maxMonth = computed(() => Math.max(1, ...s.value.months))
const topMonth = computed(() => s.value.months.indexOf(Math.max(...s.value.months)))
const quietMonth = computed(() => {
  const now = new Date()
  const last = props.year === now.getFullYear() ? now.getMonth() - 1 : 11
  const months = s.value.months.map((m, i) => [m, i]).filter(([m, i]) => m > 0 && i <= last)
  if (months.length < 3) return null
  return months.sort((a, b) => a[0] - b[0])[0][1]
})
const topHour = computed(() => s.value.hours.indexOf(Math.max(...s.value.hours)))
const topWeekday = computed(() => s.value.weekdays.indexOf(Math.max(...s.value.weekdays)))
const moment = computed(() => {
  const h = s.value.hours
  const sum = (a: number, b: number) => h.slice(a, b).reduce((x, y) => x + y, 0)
  const parts = [{ title: 'Eres de madrugadas', ms: sum(0, 6) }, { title: 'Eres de mañanas', ms: sum(6, 13) }, { title: 'Eres de tardes', ms: sum(13, 21) },
    { title: 'Eres de noches', ms: sum(21, 24) }]
  return parts.sort((a, b) => b.ms - a.ms)[0]
})
const maxHour = computed(() => Math.max(1, ...s.value.hours))
function wedge(i: number, ms: number) {
  const r = 38 + (ms / maxHour.value) * 56
  const a0 = ((i / 24) * Math.PI * 2) + 0.02, a1 = (((i + 1) / 24) * Math.PI * 2) - 0.02
  const p = (a: number, rr: number) => `${(Math.sin(a) * rr).toFixed(2)} ${(-Math.cos(a) * rr).toFixed(2)}`
  return `M ${p(a0, 36)} L ${p(a0, r)} A ${r} ${r} 0 0 1 ${p(a1, r)} L ${p(a1, 36)} A 36 36 0 0 0 ${p(a0, 36)} Z`
}
const artistShare = computed(() => (s.value.topArtists[0] ? Math.round((s.value.topArtists[0].ms / s.value.ms) * 100) : 0))
const habitTiles = computed(() => habits(s.value))
const placeTiles = computed(() => places(s.value))
const collectionTiles = computed(() => collection(s.value))
const profile = computed(() => personality(s.value))
const picture = (a: ArtistStat) => told.value?.pictures[a.name] || a.cover

// ---- the colours of each card ----
const THEMES: Record<string, [string, string, string]> = {
  intro: ['#1fb866', '#0b3d2a', '#7cf2b4'], minutes: ['#ff4f8b', '#3b0a45', '#ffc6dc'], days: ['#2d6bff', '#0b1a4a', '#a8c4ff'],
  months: ['#ff8a00', '#4a1600', '#ffd29a'], topDay: ['#a259ff', '#1e0a3c', '#dcc2ff'], clock: ['#00b3c7', '#04262b', '#a6f3fb'],
  topArtist: ['#ff3d3d', '#2a0505', '#ffb4b4'], artists: ['#ff5e3a', '#3a0d02', '#ffc1b0'], topSong: ['#1fb866', '#04170c', '#b8ffd8'],
  songs: ['#13a05a', '#062814', '#a7f0c7'], album: ['#6a5cff', '#120c3d', '#c9c3ff'], genres: ['#ff2fbf', '#2c0626', '#ffc0ef'],
  discoveries: ['#00c27a', '#00261a', '#a0ffd8'], obsession: ['#ff2d55', '#330013', '#ffb3c4'], first: ['#ffb800', '#3a2600', '#ffe6a3'],
  marathon: ['#ff6a00', '#331400', '#ffcfa3'], habits: ['#3d8bff', '#05173a', '#b6d3ff'], where: ['#00a6ff', '#001f33', '#a8e1ff'],
  sleep: ['#3b2d8f', '#07051c', '#c7beff'], curious: ['#f5b300', '#2e2100', '#ffe8a3'], collection: ['#e94bff', '#2a0533', '#f6c2ff'],
  devices: ['#00c2a8', '#002621', '#a3fff0'], personality: ['#ff4f8b', '#1d0b3a', '#ffd0e2'], final: ['#1fb866', '#081a12', '#b8ffd8']
}
const themeOf = (id: SlideId) => { const [a, b, c] = THEMES[id]; return { '--ys-a': a, '--ys-b': b, '--ys-c': c } }
const themeStyle = computed(() => themeOf(told.value && slides.value.length ? current.value : 'intro'))

// ---- moving on: only when touched (each card waits as long as one likes) ----
/** the cards around the one shown are there already, ready to show at once (and the one leaving, while it fades) */
const near = (i: number) => (i >= index.value - 1 && i <= index.value + 2) || i === leaving.value
const leaving = ref(-1)
let leftTimer: ReturnType<typeof setTimeout> | null = null
function show(i: number) {
  if (i < 1 && started.value) i = 1
  if (i >= slides.value.length || i === index.value) return
  leaving.value = index.value
  index.value = i
  if (leftTimer) clearTimeout(leftTimer)
  leftTimer = setTimeout(() => { leaving.value = -1 }, 450)
}
function next() { if (index.value < slides.value.length - 1) show(index.value + 1) }
function prev() { if (index.value > 1) show(index.value - 1) }
function restart() { show(1) }
function start() {
  started.value = true
  pauseMain()
  show(1)
  if (!props.demo) markSeen(props.year)
}
function close() {
  if (history.length > 1) history.back()
  else go({ v: 'home' })
}

// touching: the right goes on, the left back (or sliding a side); a swipe down closes
let downAt: { x: number; y: number } | null = null
const stage = ref<HTMLElement | null>(null)
function down(e: PointerEvent) {
  if (!started.value || (e.target as HTMLElement).closest('button, a, [data-tap]')) return
  downAt = { x: e.clientX, y: e.clientY }
}
function up(e: PointerEvent) {
  if (!downAt) return
  const from = downAt
  downAt = null
  if (e.clientY - from.y > 90 && Math.abs(e.clientX - from.x) < 60) { close(); return }
  if (Math.abs(e.clientX - from.x) > 60) { if (e.clientX < from.x) { if (!atEnd.value) next() } else prev(); return }
  const box = stage.value!.getBoundingClientRect()
  if (e.clientX - box.left < box.width * 0.3) prev()
  else if (!atEnd.value) next()
}
function key(e: KeyboardEvent) {
  // the volume's bar takes its own arrows
  if ((e.target as HTMLElement | null)?.closest?.('input')) { if (e.key === 'Escape') close(); return }
  if (e.key === 'Escape') close()
  else if (started.value && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); setVolume(volume.value + (e.key === 'ArrowUp' ? 0.1 : -0.1)) }
  else if (!started.value) { if (e.key === 'Enter' || e.key === ' ') start() }
  else if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); next() }
  else if (e.key === 'ArrowLeft') prev()
}

// ---- the songs it talks about, a bit of each: each got ready before its card shows (its address asked, the file
// loading, at its place), and faded into the next one ----
interface Ready { key: string; el: HTMLAudioElement; from: number; ok: Promise<boolean>; release?: () => void }
const readies = new Map<string, Ready>()
let now: Ready | null = null
const nowSong = ref<DiarySong | null>(null)
const sounding = ref(false)
const muted = ref(false)
/** a mouse (a computer): the hint speaks of clicks and keys */
const withMouse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: fine)').matches
const VOLUME = 'reproductor.year.volume'
/** the songs' volume (0-1), kept for the next time */
const volume = ref((() => { try { const v = Number(localStorage.getItem(VOLUME) ?? 1); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1 } catch (_) { return 1 } })())
const silent = computed(() => muted.value || volume.value === 0)
let wasPlaying = false
let singing = 0
let gone = false
function pauseMain() {
  if (player.playing) { wasPlaying = true; pausePlayer() }
}
/** `to`: a volume, or the volume chosen (as it is at each moment: moved while it fades in, it follows) */
function fade(el: HTMLAudioElement, to: number | (() => number), ms = 600): Promise<void> {
  return new Promise((resolve) => {
    const from = el.volume
    const t0 = performance.now()
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / ms)
      const end = typeof to === 'function' ? to() : to
      try { el.volume = Math.max(0, Math.min(1, from + (end - from) * t)) } catch (_) {}
      if (t < 1) requestAnimationFrame(step); else resolve()
    }
    step()
  })
}
/** The song got ready to sound at once: from about a third of it (the chorus' place, more or less). */
function prepare(d: DiarySong | null | undefined): Ready | null {
  if (!d || typeof Audio === 'undefined' || gone) return null
  const had = readies.get(d.key)
  if (had) return had
  const song = songOfDiary(d)
  if (!song) return null
  const el = new Audio()
  el.preload = 'auto'
  const r: Ready = { key: d.key, el, from: 0, ok: Promise.resolve(false) }
  readies.set(d.key, r)
  r.ok = files.play(song).then((p) => {
    if (gone || readies.get(d.key) !== r) { p.release?.(); return false }
    r.release = p.release
    const length = song.duration || 0
    r.from = length > 60 ? Math.min(length * 0.33, length - 40) : 0
    el.addEventListener('loadedmetadata', () => { try { el.currentTime = r.from } catch (_) {} }, { once: true })
    el.src = p.url
    el.load()
    return true
  }).catch(() => false)
  return r
}
function drop(r: Ready) {
  readies.delete(r.key)
  try { r.el.pause(); r.el.removeAttribute('src'); r.el.load() } catch (_) {}
  r.release?.()
}
/** Plays the bit of this song (the one sounding fades out); `asked`: touched in a list. */
async function sing(d: DiarySong | null | undefined, asked = false) {
  if (!d || !started.value || now?.key === d.key) return
  const r = prepare(d)
  if (!r) return
  const mine = ++singing
  const ok = await r.ok
  if (mine !== singing || gone) return
  if (!ok) { if (asked) notify(`No se pudo reproducir «${d.title}».`, true); return }
  const old = now
  now = r
  r.el.muted = muted.value
  r.el.volume = 0
  try { await r.el.play() } catch (_) {
    if (now === r) now = old
    if (asked) notify(`No se pudo reproducir «${d.title}».`, true)
    return
  }
  if (mine !== singing) { r.el.pause(); return }
  nowSong.value = d
  sounding.value = true
  pauseMain()
  if (old && old !== r) fade(old.el, 0, 500).then(() => { if (now !== old) old.el.pause() })
  fade(r.el, () => volume.value, 900)
}
const songFor = (id: SlideId): DiarySong | null | undefined => {
  const x = told.value?.summary
  if (!x) return null
  return ({
    topArtist: x.topArtists[0]?.top, topSong: x.topSongs[0]?.song, album: x.topAlbums[0]?.top, discoveries: x.discoveries?.best?.song,
    obsession: x.obsession?.song, first: x.first?.song, topDay: x.topDay?.song?.song, final: x.topSongs[0]?.song,
    minutes: x.topSongs[1]?.song || x.topSongs[0]?.song, artists: x.topArtists[1]?.top, songs: x.topSongs[0]?.song
  } as Partial<Record<SlideId, DiarySong | undefined>>)[id]
}
/** What the cards around need, got ready beforehand: the songs of the one shown and the next two (those far away go),
 *  and every picture of the story (loaded once it is told). */
function prepareNear() {
  const wanted = new Set<string>()
  for (let i = index.value; i <= index.value + 2; i++) {
    const id = slides.value[i]
    const r = id ? prepare(songFor(id)) : null
    if (r) wanted.add(r.key)
  }
  for (const r of [...readies.values()]) if (!wanted.has(r.key) && r !== now) drop(r)
}
const pictures: HTMLImageElement[] = []
function preloadPictures() {
  const x = told.value?.summary
  if (!x || typeof Image === 'undefined') return
  const urls = new Set([
    ...x.topArtists.slice(0, 5).map((a) => picture(a)), ...x.topSongs.slice(0, 5).map((t) => t.song.cover), x.topAlbums[0]?.cover,
    x.discoveries?.best?.song.cover, x.first?.song.cover, x.obsession?.song.cover, x.topDay?.song?.song.cover
  ].filter((u): u is string => !!u))
  for (const url of urls) {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    img.decode?.().catch(() => {})
    pictures.push(img)
  }
}
watch(told, () => { preloadPictures(); prepareNear() })
watch(index, prepareNear)
watch(current, (id) => {
  if (!started.value) return
  sing(songFor(id))
  // confetti where it deserves it
  const at = ({ topArtist: 1500, topSong: 900, personality: 700, final: 300 } as Partial<Record<SlideId, number>>)[id]
  if (at !== undefined) setTimeout(() => { if (current.value === id) { confetti(); vibrate([0, 30, 60, 30]) } }, at)
})
function toggleMute() {
  // silenced by the bar at 0: the sound comes back at a middle volume
  if (!muted.value && volume.value === 0) { setVolume(0.6); return }
  muted.value = !muted.value
  for (const r of readies.values()) r.el.muted = muted.value
}
function setVolume(v: number) {
  volume.value = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100
  try { localStorage.setItem(VOLUME, String(volume.value)) } catch (_) {}
  if (volume.value > 0 && muted.value) { muted.value = false; for (const r of readies.values()) r.el.muted = false }
  if (now) try { now.el.volume = volume.value } catch (_) {}
}

// ---- confetti ----
const confettiEl = ref<HTMLCanvasElement | null>(null)
let confettiFrame = 0
function confetti(n = 160) {
  const c = confettiEl.value
  if (!c || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const box = c.getBoundingClientRect()
  const dpr = Math.min(2, devicePixelRatio || 1)
  c.width = box.width * dpr
  c.height = box.height * dpr
  const ctx = c.getContext('2d')!
  ctx.scale(dpr, dpr)
  const colors = ['#1fb866', '#ffd23f', '#ff4f8b', '#3d8bff', '#ffffff', '#ff8a00', '#a259ff']
  const parts = Array.from({ length: n }, () => ({
    x: box.width / 2 + (Math.random() - 0.5) * box.width * 0.3, y: box.height * 0.45,
    vx: (Math.random() - 0.5) * 14, vy: -6 - Math.random() * 12, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4,
    w: 6 + Math.random() * 6, h: 8 + Math.random() * 8, color: colors[Math.floor(Math.random() * colors.length)]
  }))
  cancelAnimationFrame(confettiFrame)
  const t0 = performance.now()
  const step = (now: number) => {
    ctx.clearRect(0, 0, box.width, box.height)
    let alive = 0
    for (const p of parts) {
      p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr
      if (p.y > box.height + 20) continue
      alive++
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.color
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2))); ctx.restore()
    }
    if (alive && now - t0 < 6000) confettiFrame = requestAnimationFrame(step)
    else ctx.clearRect(0, 0, box.width, box.height)
  }
  confettiFrame = requestAnimationFrame(step)
}

// ---- the card to share: drawn as a picture ----
const sharing = ref(false)
function loadImage(src: string | null, cors: boolean): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return }
    const img = new Image()
    if (cors) img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
    setTimeout(() => resolve(null), 5000)
  })
}
async function drawCard(withPictures: boolean): Promise<Blob> {
  const W = 1080, H = 1920
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const g = c.getContext('2d')!
  const bg = g.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#0b3d2a'); bg.addColorStop(0.55, '#081a12'); bg.addColorStop(1, '#1d0b3a')
  g.fillStyle = bg; g.fillRect(0, 0, W, H)
  const blob = (x: number, y: number, r: number, color: string) => {
    const rg = g.createRadialGradient(x, y, 0, x, y, r)
    rg.addColorStop(0, color); rg.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  blob(900, 250, 520, 'rgba(31,184,102,.55)'); blob(120, 1650, 600, 'rgba(255,79,139,.35)'); blob(980, 1500, 380, 'rgba(61,139,255,.3)')
  const font = (size: number, weight = 800) => `${weight} ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`
  const fit = (text: string, max: number) => { let t = text; while (g.measureText(t).width > max && t.length > 1) t = t.slice(0, -2) + '…'; return t }
  g.fillStyle = '#ffffff'; g.font = font(92, 900)
  g.fillText('Mi banda sonora', 80, 190); g.fillText(String(props.year), 80, 290)
  // the artist's picture
  const top = s.value.topArtists[0]
  const pic = withPictures ? await loadImage(top ? picture(top) : s.value.topSongs[0]?.song.cover || null, true) : null
  const cx = W / 2, cy = 650, r = 250
  g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.closePath()
  if (pic) { g.clip(); g.drawImage(pic, cx - r, cy - r, r * 2, r * 2) } else { g.fillStyle = '#1fb866'; g.fill() }
  g.restore()
  g.lineWidth = 10; g.strokeStyle = '#7cf2b4'; g.beginPath(); g.arc(cx, cy, r + 16, 0, Math.PI * 2); g.stroke()
  if (!pic) { g.fillStyle = '#04170c'; g.font = font(200, 900); g.textAlign = 'center'; g.fillText('♪', cx, cy + 70); g.textAlign = 'left' }
  // the lists
  const col = (title: string, rows: string[], x: number) => {
    g.fillStyle = 'rgba(255,255,255,.65)'; g.font = font(40, 700); g.fillText(title, x, 1020)
    rows.forEach((t, i) => {
      g.fillStyle = '#7cf2b4'; g.font = font(46, 900); g.fillText(String(i + 1), x, 1100 + i * 72)
      g.fillStyle = '#ffffff'; g.font = font(44, 700); g.fillText(fit(t, 390), x + 48, 1100 + i * 72)
    })
  }
  if (s.value.topArtists.length) col('Artistas', s.value.topArtists.slice(0, 5).map((a) => a.name), 80)
  if (s.value.topSongs.length) col('Canciones', s.value.topSongs.slice(0, 5).map((x) => x.song.title), 560)
  g.fillStyle = 'rgba(255,255,255,.65)'; g.font = font(40, 700); g.fillText('Minutos escuchados', 80, 1530)
  g.fillStyle = '#ffffff'; g.font = font(110, 900); g.fillText(minutes.value.toLocaleString('es-ES'), 80, 1640)
  if (s.value.genres[0]) {
    g.fillStyle = 'rgba(255,255,255,.65)'; g.font = font(40, 700); g.fillText('Género', 560, 1530)
    g.fillStyle = '#ffffff'; g.font = font(64, 900); g.fillText(fit(s.value.genres[0].name, 440), 560, 1620)
  }
  if (s.value.plays >= 10) { g.fillStyle = '#ffd0e2'; g.font = font(46, 800); g.fillText(fit(`${EMOJI[profile.value.icon] || '🎧'} ${profile.value.title}`, 920), 80, 1740) }
  g.fillStyle = 'rgba(255,255,255,.8)'; g.font = font(40, 800); g.fillText('El Reproductor', 80, 1840)
  return new Promise((resolve, reject) => {
    try { c.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo crear la imagen'))), 'image/png') } catch (e) { reject(e) }
  })
}
/** The picture (if the pictures cannot be drawn, those of another site that does not let them: without them). */
async function cardFile() {
  let blob: Blob
  try { blob = await drawCard(true) } catch (_) { blob = await drawCard(false) }
  return { blob, name: `mi-banda-sonora-${props.year}.png` }
}
async function shareCard() {
  sharing.value = true
  try {
    const file = await cardFile()
    if (canShare([file])) await share([file], `Mi banda sonora ${props.year}, con El Reproductor 🎧`, `Mi banda sonora ${props.year}`)
    else if (await save([file])) notify(savingWords().done)
  } catch (err: any) {
    if (err?.name !== 'AbortError') notify(err?.message || String(err), true)
  } finally { sharing.value = false }
}
async function saveCard() {
  sharing.value = true
  try { if (await save([await cardFile()])) notify(savingWords().done) }
  catch (err: any) { notify(err?.message || String(err), true) } finally { sharing.value = false }
}

// ---- getting it ready ----
onMounted(async () => {
  window.addEventListener('keydown', key)
  let pool: Song[] = []
  if (props.demo) {
    const mine = poolOfMine()
    const tracks = device?.state.tracks || []
    // the device's songs, a sample of them (all would be too many for a year made up)
    const step = Math.max(1, Math.floor(tracks.length / 300))
    pool = [...mine, ...tracks.filter((_, i) => i % step === 0).slice(0, 300).map((t) => device!.song(t))]
  }
  // this device's songs, with their covers as they are served now
  const tracks = new Map((device?.state.tracks || []).map((t) => [t.id, t]))
  told.value = await tellYear(props.year, !!props.demo, pool, (d) => {
    const t = d.device ? tracks.get(d.device) : undefined
    return t ? device!.cover(t.cover) : undefined
  })
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', key)
  cancelAnimationFrame(confettiFrame)
  if (leftTimer) clearTimeout(leftTimer)
  gone = true
  singing++
  for (const r of [...readies.values()]) drop(r)
  if (wasPlaying) resumePlayer()
})
</script>
