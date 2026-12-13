// node --experimental-strip-types test/karaoke-letra-micro.test.ts
import assert from 'node:assert/strict'
import { conPalabras, finCanto, lineaMostrada, notasConLetra } from '../src/karaoke/letra.ts'
import { Depurador, RACHA_MIN, RMS_MIN_LEJOS, esDelPc } from '../src/karaoke/micro.ts'
import type { Nota } from '../src/karaoke/melodia.ts'

const nota = (a: number, b: number, n = 60): Nota => ({ a, b, n })

// ---- what is sung with words ----
assert.equal(conPalabras({ t: 0, text: '♪' }), false)
assert.equal(conPalabras({ t: 0, text: '' }), false)
assert.equal(conPalabras({ t: 0, text: 'Hola' }), true)

{
  // two lines, then a long «uoooo» with no lyrics after the last one (a gap of 2 s), and a hum before the first
  const lineas = [{ t: 10, text: 'quiero ser un buen chaval' }, { t: 15, text: 'y vivir en la ciudad' }]
  const notas = [nota(2, 3), nota(10.1, 11), nota(11.2, 13), nota(15, 16.5), nota(16.6, 18), nota(20, 23), nota(23.1, 26), nota(26.1, 30)]
  // the first line ends where its phrase does (before the next line), the second at its phrase's silence
  assert.equal(finCanto(lineas, 0, notas), 13)
  assert.equal(finCanto(lineas, 1, notas), 18)
  assert.deepEqual(notasConLetra(notas, lineas), [false, true, true, true, true, false, false, false])
  // without lyrics, all of them
  assert.deepEqual(notasConLetra(notas, []), notas.map(() => true))
}

{
  // a «uoooo» right after the last line, without a breath: only what the line's words take is that line's
  const lineas = [{ t: 10, text: 'adiós' }]
  const notas = [nota(10, 11), nota(11.1, 14), nota(14.1, 20), nota(20.1, 26)]
  assert.equal(finCanto(lineas, 0, notas), 4 + 10)  // «adiós»: 2 syllables → at least 4 s
  assert.deepEqual(notasConLetra(notas, lineas), [true, true, false, false])
}

{
  // an empty line (♪) put early: the line still sung stays on screen until its voice ends
  const lineas = [{ t: 10, text: 'una línea larga que se canta' }, { t: 12, text: '' }, { t: 20, text: 'otra' }]
  const notas = [nota(10, 11.5), nota(11.6, 13.4), nota(20, 21)]
  assert.equal(lineaMostrada(lineas, notas, 11), 0)
  assert.equal(lineaMostrada(lineas, notas, 13), 0)       // the ♪ came at 12, the voice goes on to 13.4
  assert.equal(lineaMostrada(lineas, notas, 14), 1)       // now it is the break
  assert.equal(lineaMostrada(lineas, notas, 20.5), 2)
  assert.equal(lineaMostrada(lineas, notas, 5), -1)
  // the empty line does not cut the line's singing either
  assert.equal(finCanto(lineas, 0, notas), 13.4)
}

// ---- the microphone: stray noises and the room ----
{
  const d = new Depurador()
  // a short knock with a pitch: taken back when it ends
  const out = [...Array(3)].map(() => d.medir(60, 0.2))
  assert.ok(out.every((o) => o.tono === 60 && o.tirar === 0))
  assert.deepEqual(d.medir(NaN, 0.001), { tono: NaN, tirar: 3 })
  // a sung note: kept
  for (let i = 0; i < RACHA_MIN + 4; i++) d.medir(62, 0.2)
  assert.equal(d.medir(NaN, 0.001).tirar, 0)
  // too quiet to be voice
  assert.ok(isNaN(d.medir(64, 0.005).tono))
}
{
  // the room loud (the speakers, ~0.03): after a while, that level with a pitch is not voice; singing over it is
  const d = new Depurador()
  for (let i = 0; i < 3000; i++) d.medir(NaN, 0.03)
  assert.ok(isNaN(d.medir(60, 0.035).tono))
  assert.equal(d.medir(60, 0.15).tono, 60)
}

{
  // from afar (the computer's own microphone): a fainter voice still counts
  const d = new Depurador(RMS_MIN_LEJOS)
  assert.equal(d.medir(60, 0.007).tono, 60)
  assert.ok(isNaN(new Depurador().medir(60, 0.007).tono))
}
{
  // the computer's own microphone, by its name, or one held close
  for (const n of ['Matriz de micrófonos (Tecnología Intel® Smart Sound para micrófonos digitales)', 'Predeterminado - Micrófono (Realtek(R) Audio)',
    'Microphone Array (AMD Audio Device)', 'Micrófono (C920 HD Pro Webcam)', 'Integrated Microphone']) assert.ok(esDelPc(n), n)
  for (const n of ['Micrófono (USB PnP Sound Device)', 'Auriculares con micrófono (MOMENTUM 4 Hands-Free AG Audio)', 'Micrófono (Yeti Stereo Microphone)',
    'Micrófono (2- Wireless Microphone RX)', 'Micro']) assert.ok(!esDelPc(n), n)
}

console.log('karaoke-letra-micro: ok')
