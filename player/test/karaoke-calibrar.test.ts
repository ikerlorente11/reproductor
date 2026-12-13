import assert from 'node:assert/strict'
import { ajusteDeVoz, arranques, nombreNota, retrasoDeTa, type Oido } from '../src/karaoke/calibracion.ts'
import { nombreMicro } from '../src/karaoke/micro.ts'

const silencio = Array(250).fill(0.001)
const aaa = (rms: number, f0 = 220, n = 400): Oido[] => [...Array(n)].map((_, i) => ({ t: i * 0.01, rms, f0 }))

// a close microphone, a bit quiet: turned up to the target, voice from a sixth of the «aaa»
{
  const r = ajusteDeVoz(silencio, aaa(0.02))
  assert.ok(r.ok)
  if (r.ok) {
    assert.equal(r.ganancia, 4)
    assert.ok(Math.abs(r.umbral - (0.02 / 6) * 4) < 1e-4)
    assert.equal(r.deteccion, 1)
  }
}
// muted: nothing at all
assert.deepEqual((ajusteDeVoz(Array(250).fill(0), aaa(0, 0)) as any).motivo, 'mudo')
// the voice does not stand out from the room
assert.equal((ajusteDeVoz(silencio, aaa(0.002)) as any).motivo, 'bajo')
// heard, but no clear pitch (a whisper)
assert.equal((ajusteDeVoz(silencio, aaa(0.03, 0)) as any).motivo, 'tono')
// far, in a noisy room: the threshold stays over the room once turned up
{
  const r = ajusteDeVoz(Array(250).fill(0.003), aaa(0.012))
  assert.ok(r.ok)
  if (r.ok) assert.ok(r.umbral > 0.003 * r.ganancia)
}

// «ta» with each beep: the voice starts 0.18 s after each beep (two beeps not answered)
{
  const golpes = [...Array(8)].map((_, k) => 1 + k * 0.75)
  const oidos: Oido[] = []
  for (let t = 0; t < 8; t += 0.01) {
    const k = golpes.findIndex((g) => t >= g + 0.18 + 0.032 && t < g + 0.18 + 0.032 + 0.15)
    oidos.push({ t, rms: k >= 0 && k !== 2 && k !== 5 ? 0.05 : 0.001, f0: 0 })
  }
  assert.equal(arranques(oidos, 1, 0.01).length, 6)
  const r = retrasoDeTa(golpes, oidos, 1, 0.01)!
  assert.ok(Math.abs(r - 0.18) < 0.015, String(r))
  // only two answered: not enough
  assert.equal(retrasoDeTa(golpes, oidos.filter((o) => o.t < 2.6), 1, 0.01), null)
}

assert.equal(nombreNota(69), 'La 4')
assert.equal(nombreNota(60), 'Do 4')
assert.equal(nombreMicro('Predeterminado - Microphone (Razer Barracuda X 2.4)'), 'Microphone (Razer Barracuda X 2.4)')
assert.equal(nombreMicro('Microphone (Trust USB Microphone)'), 'Microphone (Trust USB Microphone)')

console.log('karaoke-calibrar: ok')
