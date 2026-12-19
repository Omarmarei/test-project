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
    fun aTextTrackOfPicturesSaysSoAndNoOtherDoes() {
        val text = listOf(PlayerRules.TrackInfo("2:0", "eng", "PGS", true, picture = true), PlayerRules.TrackInfo("3:0", "eng", "", false))
        assertEquals(
            "{\"audio\":[],\"text\":[{\"id\":\"2:0\",\"lang\":\"eng\",\"label\":\"PGS\",\"selected\":true,\"picture\":true},{\"id\":\"3:0\",\"lang\":\"eng\",\"label\":\"\",\"selected\":false}]}",
            PlayerRules.tracksJson(emptyList(), text),
        )
        // By the sample type, or by the codecs once Media3 parsed the track while reading the file.
        for (mime in listOf("application/pgs", "application/dvbsubs", "application/vobsub")) {
            assertTrue(mime, PlayerRules.isPictureText(mime, null))
            assertTrue(mime, PlayerRules.isPictureText("application/x-media3-cues", mime))
        }
        for (mime in listOf("application/x-subrip", "text/vtt", "application/x-media3-cues", "application/dvbsubs2", "audio/ac3", null)) {
            assertFalse(mime ?: "null", PlayerRules.isPictureText(mime, null))
            assertFalse(mime ?: "null", PlayerRules.isPictureText("application/x-media3-cues", mime))
        }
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

    @Test
    fun fillStretchesToTheRectAndCoverOverflowsIt() {
        // 4:3 in a 16:9 rect: contain has bars; fill takes the rect; cover its width, overflowing above and below.
        assertArrayEquals(intArrayOf(240, 0, 1440, 1080), PlayerRules.place(0.0, 0.0, 1920.0, 1080.0, 1920, 640, 480, 1f, PlayerRules.FIT_CONTAIN))
        assertArrayEquals(intArrayOf(0, 0, 1920, 1080), PlayerRules.place(0.0, 0.0, 1920.0, 1080.0, 1920, 640, 480, 1f, PlayerRules.FIT_FILL))
        assertArrayEquals(intArrayOf(0, -180, 1920, 1440), PlayerRules.place(0.0, 0.0, 1920.0, 1080.0, 1920, 640, 480, 1f, PlayerRules.FIT_COVER))
        // 16:9 in a wide rect (32:9) on a 960 view: cover takes its width, contain its height.
        // (The frame is 0, 135, 960, 270: cover overflows it by 135 above and below.)
        assertArrayEquals(intArrayOf(0, 0, 960, 540), PlayerRules.place(0.0, 270.0, 1920.0, 540.0, 960, 1280, 720, 1f, PlayerRules.FIT_COVER))
        assertArrayEquals(intArrayOf(240, 135, 480, 270), PlayerRules.place(0.0, 270.0, 1920.0, 540.0, 960, 1280, 720, 1f, PlayerRules.FIT_CONTAIN))
        // A tall rect: cover takes its height, overflowing at the sides.
        assertArrayEquals(intArrayOf(-80, 0, 480, 270), PlayerRules.place(0.0, 0.0, 640.0, 540.0, 960, 1280, 720, 1f, PlayerRules.FIT_COVER))
        // The frame: the rect scaled to the view.
        assertArrayEquals(intArrayOf(50, 100, 320, 180), PlayerRules.box(100.0, 200.0, 640.0, 360.0, 960))
    }

    @Test
    fun anUnknownFitIsContain() {
        assertEquals(PlayerRules.FIT_FILL, PlayerRules.fitFor("fill"))
        assertEquals(PlayerRules.FIT_COVER, PlayerRules.fitFor("cover"))
        assertEquals(PlayerRules.FIT_CONTAIN, PlayerRules.fitFor("contain"))
        assertEquals(PlayerRules.FIT_CONTAIN, PlayerRules.fitFor("zoom"))
        assertEquals(PlayerRules.FIT_CONTAIN, PlayerRules.fitFor(""))
    }

    // A picture cue as Media3's PGS parser makes it: its place and size as fractions of a 1920 × 1080 plane.
    private fun pgs(x: Int, y: Int, w: Int, h: Int, bitmapW: Int, bitmapH: Int, boxW: Int, boxH: Int) = PlayerRules.pictureCueRect(
        x / 1920f, PlayerRules.ANCHOR_START, y / 1080f, PlayerRules.ANCHOR_START, w / 1920f, h / 1080f, bitmapW, bitmapH, boxW, boxH,
    )

    @Test
    fun aPictureCueTakesItsPlaceInThePicture() {
        // Full screen: the plane's own pixels.
        assertArrayEquals(intArrayOf(480, 900, 960, 120), pgs(480, 900, 960, 120, 960, 120, 1920, 1080))
        // The live list's preview box: the same place, scaled (the bitmap's own pixels don't matter).
        assertArrayEquals(intArrayOf(240, 450, 480, 60), pgs(480, 900, 960, 120, 960, 120, 960, 540))
        // DVB: a region of a 720 × 576 display in a 1920 × 1080 picture (PAL's wide pixels).
        assertArrayEquals(
            intArrayOf(192, 844, 1536, 150),
            PlayerRules.pictureCueRect(72 / 720f, PlayerRules.ANCHOR_START, 450 / 576f, PlayerRules.ANCHOR_START, 576 / 720f, 80 / 576f, 576, 80, 1920, 1080),
        )
    }

    @Test
    fun aPictureCuesAnchorsAndUnsetHeightAreMedia3s() {
        // Its middle at 0.5, its bottom at 0.9; no height given: the bitmap's 4:1 shape at half the box's width.
        assertArrayEquals(
            intArrayOf(250, 325, 500, 125),
            PlayerRules.pictureCueRect(0.5f, PlayerRules.ANCHOR_MIDDLE, 0.9f, PlayerRules.ANCHOR_END, 0.5f, PlayerRules.DIMEN_UNSET, 200, 50, 1000, 500),
        )
        // Its end at 0.9, its middle at 0.5.
        assertArrayEquals(
            intArrayOf(400, 188, 500, 125),
            PlayerRules.pictureCueRect(0.9f, PlayerRules.ANCHOR_END, 0.5f, PlayerRules.ANCHOR_MIDDLE, 0.5f, PlayerRules.DIMEN_UNSET, 200, 50, 1000, 500),
        )
    }

    @Test
    fun aPictureCueWithNoPlaceOrNothingToShowIsLeftOut() {
        val unset = PlayerRules.DIMEN_UNSET
        val start = PlayerRules.ANCHOR_START
        assertNull(PlayerRules.pictureCueRect(unset, start, 0.8f, start, 0.5f, 0.1f, 100, 20, 1920, 1080))
        assertNull(PlayerRules.pictureCueRect(0.2f, start, unset, start, 0.5f, 0.1f, 100, 20, 1920, 1080))
        assertNull(PlayerRules.pictureCueRect(0.2f, start, 0.8f, start, unset, 0.1f, 100, 20, 1920, 1080))
        assertNull(PlayerRules.pictureCueRect(0.2f, start, 0.8f, start, 0.5f, 0.1f, 0, 20, 1920, 1080))
        // The view not laid out yet.
        assertNull(PlayerRules.pictureCueRect(0.2f, start, 0.8f, start, 0.5f, 0.1f, 100, 20, 0, 0))
        // Too small to cover a pixel.
        assertNull(PlayerRules.pictureCueRect(0.2f, start, 0.8f, start, 0.0001f, 0.1f, 100, 20, 1920, 1080))
    }

    @Test
    fun theStatsCarryEveryFieldANullForWhatMedia3DoesNotHaveAndNoBytes() {
        assertEquals(
            "{\"width\":1920,\"height\":1080,\"bitrate\":4500000,\"droppedFrames\":3,\"decodedFrames\":250,\"decodedBytes\":null,\"videoCodec\":\"H264\",\"audioCodec\":\"AAC\",\"audioChannels\":2}",
            PlayerRules.statsJson(1920, 1080, 4_500_000, 3, 250, "H264", "AAC", 2),
        )
        // Radio: no picture, its sound's bitrate; a negative figure is Media3's NO_VALUE.
        assertEquals(
            "{\"width\":0,\"height\":0,\"bitrate\":128000,\"droppedFrames\":null,\"decodedFrames\":null,\"decodedBytes\":null,\"videoCodec\":\"\",\"audioCodec\":\"MP3\",\"audioChannels\":null}",
            PlayerRules.statsJson(0, 0, 128_000, null, null, "", "MP3", -1),
        )
        assertEquals(
            "{\"width\":0,\"height\":0,\"bitrate\":null,\"droppedFrames\":null,\"decodedFrames\":null,\"decodedBytes\":null,\"videoCodec\":\"\",\"audioCodec\":\"\",\"audioChannels\":null}",
            PlayerRules.NO_STATS,
        )
    }

    @Test
    fun aCodecIsNamedAsAvplayNamesItAnotherByItsSubtype() {
        assertEquals("H264", PlayerRules.codecName("video/avc"))
        assertEquals("HEVC", PlayerRules.codecName("video/hevc"))
        assertEquals("AAC", PlayerRules.codecName("audio/mp4a-latm"))
        assertEquals("EAC3", PlayerRules.codecName("audio/eac3-joc"))
        // Media3 writes MPEG audio layer 2 with a capital L.
        assertEquals("MP2", PlayerRules.codecName("audio/mpeg-L2"))
        assertEquals("VP9", PlayerRules.codecName("video/x-vnd.on2.vp9"))
        assertEquals("NEWCODEC", PlayerRules.codecName("video/x-newcodec"))
        assertEquals("", PlayerRules.codecName(null))
        assertEquals("", PlayerRules.codecName(""))
    }

    @Test
    fun theDeclaredBitrateIsThePicturesElseTheSounds() {
        assertEquals(4_500_000, PlayerRules.declaredBitrate(4_500_000, 128_000))
        // A TS picture declares none: the sound's would mislead.
        assertNull(PlayerRules.declaredBitrate(-1, 128_000))
        assertEquals(128_000, PlayerRules.declaredBitrate(null, 128_000))
        assertNull(PlayerRules.declaredBitrate(null, -1))
        assertNull(PlayerRules.declaredBitrate(null, null))
    }

    // Media3 1.11's own: min and max 50 s, 1 s to play, 2 s after a stall.
    private fun buffer(playMs: Long, resumeMs: Long) = PlayerRules.bufferDurationsMs(playMs, resumeMs, 50_000, 50_000, 1_000, 2_000)

    @Test
    fun thePagesBufferIsMedia3sPlayAndResumeEachUnsetOneMedia3sOwn() {
        assertArrayEquals(intArrayOf(50_000, 50_000, 1_000, 2_000), buffer(PlayerRules.BUFFER_UNSET, PlayerRules.BUFFER_UNSET))
        // Fast start: 5 s before playing, the engine's own after a stall.
        assertArrayEquals(intArrayOf(50_000, 50_000, 5_000, 2_000), buffer(5_000, PlayerRules.BUFFER_UNSET))
        // Stable: 10 s and 15 s.
        assertArrayEquals(intArrayOf(50_000, 50_000, 10_000, 15_000), buffer(10_000, 15_000))
        assertArrayEquals(intArrayOf(50_000, 50_000, 0, 2_000), buffer(0, PlayerRules.BUFFER_UNSET))
    }

    @Test
    fun aBufferAboveMedia3sMinimumRaisesItAndTheMostIsTwoMinutes() {
        assertArrayEquals(intArrayOf(60_000, 60_000, 60_000, 15_000), buffer(60_000, 15_000))
        assertArrayEquals(intArrayOf(70_000, 70_000, 5_000, 70_000), buffer(5_000, 70_000))
        assertArrayEquals(intArrayOf(120_000, 120_000, 120_000, 120_000), buffer(600_000, 3_600_000))
    }

    @Test
    fun thePlayerHoldsAQuarterOfTheHeapAtLeast16MbAndNoMoreThanMedia3s() {
        val own = 144_179_200
        assertEquals(32 * 1024 * 1024, PlayerRules.bufferBytes(128, own))
        assertEquals(48 * 1024 * 1024, PlayerRules.bufferBytes(192, own))
        assertEquals(16 * 1024 * 1024, PlayerRules.bufferBytes(32, own))
        assertEquals(16 * 1024 * 1024, PlayerRules.bufferBytes(0, own))
        assertEquals(own, PlayerRules.bufferBytes(1024, own))
    }
}
