package net.lablo.player

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The player's rules (RELAY step 101e): what the page hears, how a source opens, retries, where the picture goes. */
class PlayerRulesTest {
    @Test
    fun anEventCarriesItsLoadsTokenAndName() {
        assertEquals("{\"t\":7,\"e\":\"ready\"}", PlayerRules.eventJson(7, PlayerRules.READY))
        assertEquals("{\"t\":8,\"e\":\"firstFrame\"}", PlayerRules.eventJson(8, PlayerRules.FIRST_FRAME))
    }

    @Test
    fun anErrorCarriesItsCodeAndTheHttpStatusWhenOneCame() {
        assertEquals(
            "{\"t\":3,\"e\":\"error\",\"code\":\"ERROR_CODE_IO_BAD_HTTP_STATUS\",\"status\":404}",
            PlayerRules.eventJson(3, PlayerRules.ERROR, "ERROR_CODE_IO_BAD_HTTP_STATUS", 404),
        )
        assertEquals("{\"t\":3,\"e\":\"error\",\"code\":\"VIDEO_UNSUPPORTED\"}", PlayerRules.eventJson(3, PlayerRules.ERROR, PlayerRules.VIDEO_UNSUPPORTED))
        // A code is a JSON string whatever it holds.
        assertEquals("{\"t\":1,\"e\":\"error\",\"code\":\"a\\\"b\"}", PlayerRules.eventJson(1, PlayerRules.ERROR, "a\"b"))
    }

    @Test
    fun aStopsAnswerCarriesItsNumberAndWhatIsStillOpen() {
        assertEquals("{\"s\":4,\"e\":\"stopped\",\"open\":0}", PlayerRules.stoppedJson(4, 0))
        assertEquals("{\"s\":5,\"e\":\"stopped\",\"open\":2}", PlayerRules.stoppedJson(5, 2))
    }

    @Test
    fun theCuesOnScreenGoUpAsTextBlankOnesLeftOut() {
        assertEquals("{\"t\":2,\"e\":\"tracks\"}", PlayerRules.eventJson(2, PlayerRules.TRACKS))
        assertEquals(
            "{\"t\":2,\"e\":\"cues\",\"texts\":[\"Hello\\nthere\",\"\\\"Quoted\\\" \\u2028\"]}",
            PlayerRules.cuesJson(2, listOf("Hello\nthere", " ", "", "\"Quoted\" \u2028")),
        )
        assertEquals("{\"t\":2,\"e\":\"cues\",\"texts\":[]}", PlayerRules.cuesJson(2, emptyList()))
        assertEquals("{\"t\":2,\"e\":\"cues\",\"texts\":[]}", PlayerRules.cuesJson(2, listOf(" \n ")))
    }

    @Test
    fun aTracksIdIsItsGroupAndItsPlaceAndNothingElseReadsAsOne() {
        assertEquals("3:1", PlayerRules.trackId(3, 1))
        assertArrayEquals(intArrayOf(3, 1), PlayerRules.parseTrackId("3:1"))
        assertArrayEquals(intArrayOf(0, 0), PlayerRules.parseTrackId(PlayerRules.trackId(0, 0)))
        for (id in listOf("", "3", "3:", ":1", "3:1:2", "-1:0", "+1:0", "a:b", "3 :1", "99999999999:0")) assertNull(id, PlayerRules.parseTrackId(id))
    }

    @Test
    fun theTrackListsCarryEachTracksIdLanguageLabelAndChoice() {
        val audio = listOf(PlayerRules.TrackInfo("1:0", "ara", "عربي", true), PlayerRules.TrackInfo("1:1", "", "", false))
        val text = listOf(PlayerRules.TrackInfo("2:0", "fr", "Sous-titres \"FR\"", false))
        // One literal, so bridge-wire.test.ts reads it whole with the page's parser.
        assertEquals(
            "{\"audio\":[{\"id\":\"1:0\",\"lang\":\"ara\",\"label\":\"عربي\",\"selected\":true},{\"id\":\"1:1\",\"lang\":\"\",\"label\":\"\",\"selected\":false}],\"text\":[{\"id\":\"2:0\",\"lang\":\"fr\",\"label\":\"Sous-titres \\\"FR\\\"\",\"selected\":false}]}",
            PlayerRules.tracksJson(audio, text),
        )
        assertEquals("{\"audio\":[],\"text\":[]}", PlayerRules.tracksJson(emptyList(), emptyList()))
    }

    @Test
    fun anHlsSourceOpensAsHlsAndTheRestByTheirBytes() {
        assertEquals("application/x-mpegURL", PlayerRules.mimeFor("hls"))
        for (container in listOf("ts", "mp4", "mkv", "other")) assertNull(container, PlayerRules.mimeFor(container))
    }

    @Test
    fun mediaRetriesNothingLiveAndNoHttpError() {
        assertFalse(PlayerRules.mayRetry(live = true, httpError = false))
        assertFalse(PlayerRules.mayRetry(live = true, httpError = true))
        assertFalse(PlayerRules.mayRetry(live = false, httpError = true))
        assertTrue(PlayerRules.mayRetry(live = false, httpError = false))
    }

    @Test
    fun beforeThePicturesSizeIsKnownItFillsThePagesRectScaledToTheView() {
        // A 4K view: the page's 1920 CSS pixels are 3840 of the view's.
        assertArrayEquals(intArrayOf(0, 0, 3840, 2160), PlayerRules.place(0.0, 0.0, 1920.0, 1080.0, 3840, 0, 0, 1f))
        // The live list's preview box on a 960-pixel view.
        assertArrayEquals(intArrayOf(50, 100, 320, 180), PlayerRules.place(100.0, 200.0, 640.0, 360.0, 960, 0, 0, 1f))
    }

    @Test
    fun aPictureKeepsItsShapeInsideTheRect() {
        // 16:9 fills a 16:9 rect.
        assertArrayEquals(intArrayOf(0, 0, 1920, 1080), PlayerRules.place(0.0, 0.0, 1920.0, 1080.0, 1920, 1280, 720, 1f))
        // 4:3: bars at the sides.
        assertArrayEquals(intArrayOf(240, 0, 1440, 1080), PlayerRules.place(0.0, 0.0, 1920.0, 1080.0, 1920, 640, 480, 1f))
        // 21:9: bars above and below.
        assertArrayEquals(intArrayOf(0, 135, 1920, 810), PlayerRules.place(0.0, 0.0, 1920.0, 1080.0, 1920, 2560, 1080, 1f))
        // Inside a preview box away from the corner.
        assertArrayEquals(intArrayOf(110, 200, 480, 360), PlayerRules.place(30.0, 200.0, 640.0, 360.0, 1920, 640, 480, 1f))
    }

    @Test
    fun anAnamorphicPictureTakesItsPixelsShape() {
        // PAL 720 × 576 with 64:45 pixels is 16:9.
        assertArrayEquals(intArrayOf(0, 0, 1920, 1080), PlayerRules.place(0.0, 0.0, 1920.0, 1080.0, 1920, 720, 576, 64f / 45f))
        // A ratio of 0 (not known) counts as square pixels: 720 × 576 is 5:4.
        assertArrayEquals(intArrayOf(285, 0, 1350, 1080), PlayerRules.place(0.0, 0.0, 1920.0, 1080.0, 1920, 720, 576, 0f))
    }
}
