/**
 * A list's picture: one of its own (chosen by the user), else a mix of the covers of what it has, so it shows at a
 * glance that it is many things. The mix is random but the same all day (and the same in the sidebar and inside the
 * list): a list is recognised by it, and it changes from one day to the next.
 */

/** A number from a text, to shuffle with. */
function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

/** The covers to show of a list: none, one (it has only one), or four (two or three are repeated crosswise). */
export function mixOf(covers: readonly (string | null | undefined)[] | undefined, seed: string, day = Math.floor(Date.now() / 86400000)): string[] {
  const all = [...new Set((covers || []).filter((c): c is string => !!c))]
  if (all.length <= 1) return all
  // a shuffle of its own (the same for the same list and day)
  let s = hash(`${seed}|${day}`) || 1
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296 }
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [all[i], all[j]] = [all[j], all[i]] }
  const [a, b, c, d] = all
  return d ? [a, b, c, d] : c ? [a, b, c, a] : [a, b, b, a]
}

/** The covers of some songs, each once (the first ones, for a mix). */
export const coversOf = (songs: readonly { cover?: string | null }[], max = 12): string[] =>
  [...new Set(songs.map((s) => s.cover).filter((c): c is string => !!c))].slice(0, max)

/** An image chosen by the user made a list's picture: square (the middle of it), small, as a JPEG data: URL. */
export async function squarePicture(file: Blob, size = 480): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => { throw new Error('Esa imagen no se puede abrir') })
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    if (!side) throw new Error('Esa imagen no se puede abrir')
    const out = Math.min(size, side)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = out
    const g = canvas.getContext('2d')!
    g.imageSmoothingQuality = 'high'
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out)
    return canvas.toDataURL('image/jpeg', 0.84)
  } finally { URL.revokeObjectURL(url) }
}

/** Asks for an image (the system's file picker) and gives it made a list's picture; null if none was chosen. */
export function pickPicture(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.style.display = 'none'
    let done = false
    const finish = () => { done = true; input.remove() }
    input.addEventListener('change', () => {
      const file = input.files?.[0]
      finish()
      if (!file) return resolve(null)
      squarePicture(file).then(resolve, reject)
    })
    input.addEventListener('cancel', () => { if (!done) { finish(); resolve(null) } })
    document.body.appendChild(input)
    input.click()
  })
}
