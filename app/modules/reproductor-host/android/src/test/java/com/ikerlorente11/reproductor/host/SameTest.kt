package com.ikerlorente11.reproductor.host

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SameTest {
    private fun same(artist: String, title: String, d: Long, hit: String, by: String, hd: Long) = Same.score(artist, title, d, hit, by, hd) > 0

    @Test fun theSameSong() {
        assertTrue(same("KAROL G", "BbY WOW", 226, "BbY WOW", "KAROL G, Judeline y rusowsky", 226))
        assertTrue(same("Tyler, The Creator", "EARFQUAKE", 190, "EARFQUAKE", "Tyler, The Creator", 191))
        assertTrue(same("Queen", "Bohemian Rhapsody - Remastered 2011", 354, "Bohemian Rhapsody", "Queen", 355))
        assertTrue(same("Rosalía", "La Fama (feat. The Weeknd)", 188, "LA FAMA", "ROSALÍA y The Weeknd", 188))
    }
    @Test fun anotherOne() {
        // same artist and length, another title: it used to play
        assertEquals(false, same("KAROL G", "BbY WOW", 226, "Si Antes Te Hubiera Conocido", "KAROL G", 226))
        assertEquals(false, same("KAROL G", "BbY WOW", 226, "BbY WOW (Karaoke)", "KAROL G", 226))
        assertEquals(false, same("KAROL G", "BbY WOW", 226, "BbY WOW", "Pasque", 226))
        assertEquals(false, same("Oasis", "Wonderwall", 258, "Wonderwall (Live)", "Oasis", 290))
        assertEquals(false, same("Orquesta", "Concierto – I. Allegro", 300, "Concierto – II. Largo", "Orquesta", 303))
    }
}
