package net.lablo.player

import kotlin.math.roundToInt

/**
 * The player's rules (RELAY step 101e, ADR-020 decisions 1 and 4), kept free of Android and Media3
 * classes so the JVM tests (`PlayerRulesTest`) cover them. `ShellPlayer` applies them.
 *
 * The page's `ExoEngine` (`@lablo/platform-android`) gets the player's events as one shell event,
 * `player`, whose value is a JSON object: `t` the load's token, `e` the event's name, and for an
 * error `code` (Media3's error code name, or ours) and `status` (the HTTP status, when one came).
 * A stop's answer carries `s`, the stop's own number, and `open`, the connections still open.
 */
internal object PlayerRules {
    // The player's events (`ExoEvent` in platform-android's `exo-engine.ts`).
    /** The first time the source is ready to play: the page's `load()` resolves. */
    const val READY = "ready"
    const val FIRST_FRAME = "firstFrame"
    const val BUFFERING = "buffering"
    const val PLAYING = "playing"
    const val ENDED = "ended"
    const val ERROR = "error"
    /** A stop is over: the player is released and its connections are closed (or [STOP_WAIT_MS] went by). */
    const val STOPPED = "stopped"
    /** The audio or text tracks changed (step 101f): the page reads them again (`playerTracks`). */
    const val TRACKS = "tracks"
    /** The text cues on screen now (`texts`), replacing those before; empty: none. */
    const val CUES = "cues"

    // Our own error codes, beside Media3's names.
    /** A stream whose pictures none of the device's decoders can show (Media3 would play its sound alone). */
    const val VIDEO_UNSUPPORTED = "VIDEO_UNSUPPORTED"
    /** An exception of the shell's own while it drove the player. */
    const val SHELL_ERROR = "SHELL_ERROR"

    /** The page's width in its CSS pixels: the space of its rects (AVPlay's 1920 × 1080). */
    const val PAGE_WIDTH = 1920.0

    /** HLS's MIME type (Media3's `MimeTypes.APPLICATION_M3U8`): an `hls` source is opened as one. */
    const val HLS_MIME = "application/x-mpegURL"

    /** How long a stop waits for the player's connections to close before it answers anyway. */
    const val STOP_WAIT_MS = 2000L
    /** How often a stop looks again (and cancels again what is still open). */
    const val STOP_POLL_MS = 20L
    /** How often the shell reads the player's clock for the page (`playerPosition`, `playerDuration`). */
    const val TICK_MS = 200L

    /** A load's event as the page reads it. */
    fun eventJson(token: Int, name: String, code: String? = null, status: Int? = null): String {
        val out = StringBuilder("{\"t\":").append(token).append(",\"e\":").append(ShellRules.jsonString(name))
        if (code != null) out.append(",\"code\":").append(ShellRules.jsonString(code))
        if (status != null) out.append(",\"status\":").append(status)
        return out.append('}').toString()
    }

    /** A stop's answer: its number and the connections still open (0 unless the wait ran out). */
    fun stoppedJson(seq: Int, open: Int): String = "{\"s\":$seq,\"e\":\"$STOPPED\",\"open\":$open}"

    /** The text cues on screen now, as the page reads them: each cue's text, blank ones left out. */
    fun cuesJson(token: Int, texts: List<String>): String {
        val out = StringBuilder("{\"t\":").append(token).append(",\"e\":\"").append(CUES).append("\",\"texts\":[")
        var first = true
        for (text in texts) {
            if (text.isBlank()) continue
            if (!first) out.append(',')
            first = false
            out.append(ShellRules.jsonString(text))
        }
        return out.append("]}").toString()
    }

    /** One audio or text track as the page lists it (`Track` in `@lablo/player`). */
    data class TrackInfo(val id: String, val lang: String, val label: String, val selected: Boolean)

    /** A track's id: its group's place in Media3's current tracks and its own place in the group. */
    fun trackId(group: Int, track: Int): String = "$group:$track"

    /** A track id's group and track, or null when it isn't one of ours. */
    fun parseTrackId(id: String): IntArray? {
        val parts = id.split(':')
        if (parts.size != 2 || parts.any { part -> part.isEmpty() || !part.all { it in '0'..'9' } }) return null
        val group = parts[0].toIntOrNull() ?: return null
        val track = parts[1].toIntOrNull() ?: return null
        return intArrayOf(group, track)
    }

    /** The page's track lists (`playerTracks`): `{"audio":[…],"text":[…]}`. */
    fun tracksJson(audio: List<TrackInfo>, text: List<TrackInfo>): String {
        val out = StringBuilder("{\"audio\":")
        list(out, audio)
        out.append(",\"text\":")
        list(out, text)
        return out.append('}').toString()
    }

    private fun list(out: StringBuilder, tracks: List<TrackInfo>) {
        out.append('[')
        tracks.forEachIndexed { i, t ->
            if (i > 0) out.append(',')
            out.append("{\"id\":").append(ShellRules.jsonString(t.id))
                .append(",\"lang\":").append(ShellRules.jsonString(t.lang))
                .append(",\"label\":").append(ShellRules.jsonString(t.label))
                .append(",\"selected\":").append(t.selected)
                .append('}')
        }
        out.append(']')
    }

    // Media3's `Cue.DIMEN_UNSET` and `Cue.ANCHOR_TYPE_*`, as plain values so the JVM tests need no Media3.
    const val DIMEN_UNSET = -Float.MAX_VALUE
    const val ANCHOR_START = 0
    const val ANCHOR_MIDDLE = 1
    const val ANCHOR_END = 2

    /**
     * Where a picture cue (DVB, PGS: Media3's bitmap cue; step 101f part 2) goes in a box of
     * [boxWidth] × [boxHeight] pixels, the picture's place, as `left, top, width, height`, as Media3's
     * own `SubtitlePainter` lays a bitmap out: [position] and [line] are its anchor's place as fractions
     * of the box's width and height, [positionAnchor] and [lineAnchor] which of its edges (or its middle)
     * sits there, [size] its width as a fraction of the box's, and [bitmapHeight] its height (unset: the
     * bitmap's own shape kept). Null when the cue has no place or no size, or nothing would show.
     */
    fun pictureCueRect(
        position: Float,
        positionAnchor: Int,
        line: Float,
        lineAnchor: Int,
        size: Float,
        bitmapHeight: Float,
        bitmapPixelsWide: Int,
        bitmapPixelsHigh: Int,
        boxWidth: Int,
        boxHeight: Int,
    ): IntArray? {
        if (position == DIMEN_UNSET || line == DIMEN_UNSET || size == DIMEN_UNSET) return null
        if (bitmapPixelsWide <= 0 || bitmapPixelsHigh <= 0 || boxWidth <= 0 || boxHeight <= 0) return null
        val anchorX = boxWidth * position
        val anchorY = boxHeight * line
        val width = (boxWidth * size).roundToInt()
        val height = if (bitmapHeight != DIMEN_UNSET) (boxHeight * bitmapHeight).roundToInt() else (width * (bitmapPixelsHigh.toFloat() / bitmapPixelsWide)).roundToInt()
        if (width <= 0 || height <= 0) return null
        val x = when (positionAnchor) {
            ANCHOR_END -> anchorX - width
            ANCHOR_MIDDLE -> anchorX - width / 2
            else -> anchorX
        }.roundToInt()
        val y = when (lineAnchor) {
            ANCHOR_END -> anchorY - height
            ANCHOR_MIDDLE -> anchorY - height / 2
            else -> anchorY
        }.roundToInt()
        return intArrayOf(x, y, width, height)
    }

    /** The MIME type a source is opened as: HLS by name, the rest found by Media3 from the bytes (TS, MP4, MKV). */
    fun mimeFor(container: String): String? = if (container == "hls") HLS_MIME else null

    /**
     * Whether Media3 may load again after a failed load. Never on a live stream: the page's
     * controller owns the retries (its ladder, its open timeout). Never after an HTTP error status
     * either: a retry of a 404 only delays the answer the controller acts on.
     */
    fun mayRetry(live: Boolean, httpError: Boolean): Boolean = !live && !httpError

    // How the picture fills the page's rect (`PictureFit` in `@lablo/player`; step 101f part 3).
    /** Its shape kept, bars beside or above it. */
    const val FIT_CONTAIN = "contain"
    /** Stretched to the rect. */
    const val FIT_FILL = "fill"
    /**
     * Its shape kept, the rect filled and what overflows cut off: the surface is larger than the rect
     * and the frame around it, the rect's size, clips it. (Media3's `SCALE_TO_FIT_WITH_CROPPING`
     * changed nothing on the API 28 emulator, leg 680.)
     */
    const val FIT_COVER = "cover"

    /** The page's fit as the shell keeps it: an unknown one is `contain`, as `setFit`'s contract says. */
    fun fitFor(fit: String): String = if (fit == FIT_FILL || fit == FIT_COVER) fit else FIT_CONTAIN

    /** The page's rect ([x], [y], [width], [height] in its CSS pixels) in the view's pixels, as `left, top, width, height`. */
    fun box(x: Double, y: Double, width: Double, height: Double, viewWidth: Int): IntArray {
        val scale = viewWidth / PAGE_WIDTH
        return intArrayOf((x * scale).roundToInt(), (y * scale).roundToInt(), (width * scale).roundToInt(), (height * scale).roundToInt())
    }

    /**
     * Where the picture's surface goes in the view's pixels, as `left, top, width, height`: in the
     * page's rect ([box]) with [fit] `contain` keeping its shape (bars beside or above it), `fill`
     * the whole rect, `cover` keeping its shape and overflowing the rect on two sides (the frame
     * clips it). Before the picture's size is known, the whole rect.
     */
    fun place(
        x: Double,
        y: Double,
        width: Double,
        height: Double,
        viewWidth: Int,
        videoWidth: Int,
        videoHeight: Int,
        pixelRatio: Float,
        fit: String = FIT_CONTAIN,
    ): IntArray {
        val (left, top, w, h) = box(x, y, width, height, viewWidth).toList()
        if (fit == FIT_FILL || videoWidth <= 0 || videoHeight <= 0 || w <= 0 || h <= 0) return intArrayOf(left, top, w, h)
        val ratio = if (pixelRatio > 0f) pixelRatio else 1f
        val aspect = videoWidth * ratio / videoHeight.toDouble()
        // `contain` fits the picture's height to a rect wider than it, `cover` its width.
        val byHeight = (w.toDouble() / h > aspect) == (fit != FIT_COVER)
        return if (byHeight) {
            val inner = (h * aspect).roundToInt()
            intArrayOf(left + (w - inner) / 2, top, inner, h)
        } else {
            val inner = (w / aspect).roundToInt()
            intArrayOf(left, top + (h - inner) / 2, w, inner)
        }
    }
}
