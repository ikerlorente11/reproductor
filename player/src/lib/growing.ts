/**
 * A long list (a playlist of a thousand songs) is drawn a piece at a time: the first rows at once, more as one scrolls
 * near its end. Drawing them all made the page take seconds to open on a phone, and every change of a row (a copy
 * kept on the device) drew them all again.
 */
import { onBeforeUnmount, ref, watch } from 'vue'

export function useGrowing(first = 80, step = 160) {
  const shown = ref(first)
  /** the mark after the last row drawn: when it comes near the screen, more */
  const end = ref<HTMLElement | null>(null)
  let seen: IntersectionObserver | null = null

  function scroller(el: HTMLElement): HTMLElement | null {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY
      if (o === 'auto' || o === 'scroll') return p
    }
    return null
  }
  function observe(el: HTMLElement | null) {
    seen?.disconnect()
    seen = null
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') { shown.value = Infinity; return }
    // a screen and a half ahead of the scroll, so the rows are there before one reaches them
    seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) shown.value += step
    }, { root: scroller(el), rootMargin: '0px 0px 1500px 0px' })
    seen.observe(el)
  }
  // the mark is drawn again after each piece: observed anew, so it fires again if it is still near
  watch(end, observe, { flush: 'post' })
  watch(shown, () => { if (end.value) observe(end.value) }, { flush: 'post' })
  onBeforeUnmount(() => seen?.disconnect())
  return { shown, end }
}
