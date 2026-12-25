package com.ikerlorente11.reproductor.host

import java.text.Normalizer
import kotlin.math.abs

/** Whether a song of YouTube Music is the one wanted, by its title, artist and length: the same rules as the page's
 *  (player/src/lib/ytmusic.ts, `sameSong`), for what this host looks for by itself while the page sleeps. */
object Same {
    private val VERSIONS = listOf(
        "live" to Regex("""\b(live|en vivo|en directo|directo|unplugged)\b"""), "remix" to Regex("""\b(remix|rmx|bootleg|mashup|turreo)\b"""),
        "acoustic" to Regex("""\b(acoustic|acustic[oa])\b"""), "instrumental" to Regex("""\b(instrumental|karaoke|backing track)\b"""),
        "fast" to Regex("""\b(sped up|speed up|nightcore)\b"""), "slow" to Regex("""\b(slowed|reverb)\b"""), "demo" to Regex("""\bdemo\b"""),
        "cover" to Regex("""\b(cover|tribute|tributo|version de|made famous)\b"""))
    private val BRACKETS = Regex("""[(\[][^)\]]*[)\]]""")
    private val DASH = Regex("""\s[-–—]\s(.*)$""")
    private val FEAT = Regex("""\s(feat|ft|featuring)\.?\s.*$""", RegexOption.IGNORE_CASE)
    private val BETWEEN = Regex("""\s*(?:,|;|&|/|\+|\s(?:y|e|and|x|con|with|feat\.?|ft\.?|featuring)\s)\s*""", RegexOption.IGNORE_CASE)
    private val PLAIN_TAIL = Regex("""remaster|version|edit|mix|live|vivo|directo|mono|stereo|feat|\d{4}""")

    private fun base(s: String) = Normalizer.normalize(s, Normalizer.Form.NFKD).replace(Regex("""\p{M}"""), "").lowercase()
    private fun letters(s: String) = base(s).filter { it.isLetterOrDigit() }
    private fun versions(title: String): Set<String> {
        val t = base(title)
        val extra = BRACKETS.findAll(t).joinToString(" ") { it.value } + " " + (DASH.find(t)?.value ?: "")
        return VERSIONS.filter { it.second.containsMatchIn(extra) }.map { it.first }.toSet()
    }
    private fun core(title: String) = letters(title.replace(BRACKETS, " ").replace(DASH, " ").replace(FEAT, " ")).ifEmpty { letters(title) }
    private fun tail(title: String) = letters(DASH.find(title)?.groupValues?.get(1) ?: "")
    private fun names(artist: String) = artist.split(BETWEEN).map { letters(it) }.filter { it.isNotEmpty() }
    private fun sameArtist(a: String, b: String): Boolean {
        val x = letters(a)
        val y = letters(b)
        if (x.isEmpty() || y.isEmpty()) return false
        val n = names(b)
        return x == y || names(a).any { it in n } || (minOf(x.length, y.length) > 3 && (x.contains(y) || y.contains(x)))
    }

    /** 0: it is not; else the more the better. Lengths in seconds (0: not known). `byCode`: found by its ISRC. */
    fun score(artist: String, title: String, duration: Long, hitTitle: String, hitArtist: String, hitDuration: Long, byCode: Boolean = false): Int {
        val off = if (duration > 0 && hitDuration > 0) abs(duration - hitDuration).toInt() else null
        if (off != null && off > 8) return 0
        val a = core(title)
        val b = core(hitTitle)
        val near = off != null && off <= 2
        val whole = a == b || letters(title) == letters(hitTitle)
        if (!whole && !(minOf(a.length, b.length) >= 4 && (a.contains(b) || b.contains(a)) && near)) return 0
        val t = tail(title)
        val u = tail(hitTitle)
        if (t.isNotEmpty() && u.isNotEmpty() && t != u && !PLAIN_TAIL.containsMatchIn(t) && !PLAIN_TAIL.containsMatchIn(u)) return 0
        val sung = sameArtist(artist, hitArtist)
        if (!sung && !(byCode && whole && near)) return 0
        val v = versions(title)
        val w = versions(hitTitle)
        val different = (v - w) + (w - v)
        if ("instrumental" in different || "cover" in different || (different.isNotEmpty() && !near)) return 0
        return 20 + (if (whole) 6 else 0) + (if (sung) 4 else 0) - different.size * 3 - (off ?: 4)
    }
}
