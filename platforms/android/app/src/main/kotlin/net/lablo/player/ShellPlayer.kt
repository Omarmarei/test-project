package net.lablo.player

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.Gravity
import android.view.SurfaceView
import android.view.View
import android.widget.FrameLayout
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.text.CueGroup
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.HttpDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.analytics.AnalyticsListener
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory
import okhttp3.OkHttpClient
import androidx.media3.common.util.Log as Media3Log

/**
 * The player (RELAY step 101e, ADR-020 decisions 1 and 4): Media3's ExoPlayer into the [surface] under
 * the page, driven by the page's `ExoEngine` through the bridge. One player for the live list's preview
 * and the full screen: the page's rect moves the picture ([rect]). Every method runs on the main thread,
 * where Media3 lives; the bridge posts its commands there.
 *
 * - **One ExoPlayer per load,** released at the stop: a released player sends no more events, so
 *   nothing of a channel left behind reaches the next one's token.
 * - **`stop`** answers (`stopped`) only once the player's connections are closed: [CallTracker] cancels
 *   them and counts them down, for at most [PlayerRules.STOP_WAIT_MS]. Providers often allow one.
 * - **Subtitles** (step 101f): text cues go up to the page, which draws them with its own settings;
 *   picture cues (DVB, PGS) the shell draws itself, in [pictures] over the picture.
 * - **Sound** (step 101g): FFmpeg's AC3, E-AC3 and MP2 decoders (the `:ffmpeg` module) where the
 *   device has none of its own; a debug build logs each sound decoder ([DecoderLog]).
 * - **Retries** belong to the page's controller: none of Media3's own on a live stream
 *   ([PlayerRules.mayRetry]).
 * - **Errors** go up with Media3's error code name and the HTTP status when one came; the page sorts
 *   them into its kinds (`exoError`). A stream whose pictures no decoder can show is an error too
 *   ([PlayerRules.VIDEO_UNSUPPORTED]), unless the page asked for its sound alone (radio).
 * - **No exception** of the player's ends the app ([guard]); only a debug build logs, and never an
 *   address (a provider's carries its login). A store build silences Media3's own log.
 */
@OptIn(UnstableApi::class)
internal class ShellPlayer(
    private val context: Context,
    /** The picture's box, the page's rect: it holds [surface] and [pictures] and cuts off what overflows it. */
    private val frame: FrameLayout,
    private val surface: SurfaceView,
    /** Picture subtitles (step 101f part 2), over [surface]. */
    private val pictures: PictureCueView,
    private val client: OkHttpClient,
    private val tracker: CallTracker,
    private val userAgent: String,
    private val debuggable: Boolean,
    /** Sends the page one `player` event's value. */
    private val send: (String) -> Unit,
) {
    private val main = Handler(Looper.getMainLooper())
    private var player: ExoPlayer? = null
    private var current: Load? = null
    /** Counts loads: a stop still waiting for its connections ends its wait when a load comes. */
    private var loads = 0
    /** The page's rect for the picture, in its CSS pixels; the whole page until it says otherwise. */
    private var rect = pageRect()
    private var video = VideoSize.UNKNOWN

    /** The clock as the page reads it, from the bridge's thread (`playerPosition`, `playerDuration`). */
    @Volatile
    var positionMs = 0L
        private set

    @Volatile
    var durationMs = 0L
        private set

    /** The page's stats (`playerStats`, step 101f part 3), read at each tick and read on the bridge's thread. */
    @Volatile
    var statsJson: String = PlayerRules.NO_STATS
        private set

    /** The media bytes a player may hold, from the device's memory class ([PlayerRules.bufferBytes]). */
    private val bufferBytes by lazy {
        val memoryClass = (context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager)?.memoryClass ?: 0
        PlayerRules.bufferBytes(memoryClass, DefaultLoadControl.DEFAULT_VIDEO_BUFFER_SIZE + DefaultLoadControl.DEFAULT_AUDIO_BUFFER_SIZE)
    }

    /** The page's track lists (`playerTracks`, step 101f), kept at each change and read on the bridge's thread. */
    @Volatile
    var tracksJson: String = NO_TRACKS
        private set

    // The ids the lists hold, so the bridge can answer a selection at once (the change itself runs on the main thread).
    @Volatile
    private var audioIds: Set<String> = emptySet()

    @Volatile
    private var textIds: Set<String> = emptySet()

    /** A text track is on: its cues go up to the page. Off at each load, as on the TVs, until the page picks one. */
    private var textOn = false

    /** The picture cues on show (a debug build logs each change, for the walk). */
    private var pictureCount = 0

    // The page's fit and mute (step 101f part 3), kept for every later load as the rect is.
    private var fit = PlayerRules.FIT_CONTAIN
    private var muted = false

    init {
        if (!debuggable) Media3Log.setLogLevel(Media3Log.LOG_LEVEL_OFF)
    }

    private class Load(val token: Int, val audioOnly: Boolean) {
        var ready = false
        var framed = false
        var waiting = false
        var failed = false
    }

    /**
     * Opens [url] and plays it; its events carry [token]. [playMs] and [resumeMs] are the media to hold
     * before playing and after a stall ([PlayerRules.BUFFER_UNSET]: Media3's own).
     */
    fun load(token: Int, url: String, container: String, live: Boolean, startMs: Long, audioOnly: Boolean, playMs: Long, resumeMs: Long) {
        // The page always stops first; a load without a stop replaces the player all the same.
        release()
        loads++
        val load = Load(token, audioOnly)
        current = load
        positionMs = 0
        durationMs = 0
        video = VideoSize.UNKNOWN
        surface.visibility = View.VISIBLE
        layout()
        val exo = build(live, playMs, resumeMs)
        player = exo
        exo.volume = if (muted) 0f else 1f
        exo.trackSelectionParameters = exo.trackSelectionParameters.buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true).build()
        exo.addListener(Watch(load))
        exo.setVideoSurfaceView(surface)
        val item = MediaItem.Builder().setUri(url).setMimeType(PlayerRules.mimeFor(container)).build()
        if (!live && startMs > 0) exo.setMediaItem(item, startMs) else exo.setMediaItem(item)
        exo.playWhenReady = true
        exo.prepare()
        main.postDelayed(tick, PlayerRules.TICK_MS)
        log("load token=$token container=$container live=$live start=$startMs buffer=$playMs/$resumeMs")
    }

    /** Releases the player, then answers stop [seq] once its connections are closed. */
    fun stop(seq: Int) {
        try {
            release()
            surface.visibility = View.INVISIBLE
        } finally {
            awaitClosed(seq, loads, SystemClock.elapsedRealtime() + PlayerRules.STOP_WAIT_MS)
        }
    }

    fun play() {
        player?.play()
    }

    fun pause() {
        player?.pause()
    }

    /** Whether [id] is one of the current audio tracks (`playerSelectAudio` answers this at once). */
    fun knowsAudio(id: String): Boolean = id in audioIds

    /** Whether [id] is one of the current text tracks, or '' (subtitles off). */
    fun knowsText(id: String): Boolean = id.isEmpty() || id in textIds

    /** Plays the audio track [id] (`group:track`) from now on. */
    fun selectAudio(id: String) {
        val exo = player ?: return
        val override = overrideFor(exo, id, C.TRACK_TYPE_AUDIO) ?: return
        exo.trackSelectionParameters = exo.trackSelectionParameters.buildUpon().setOverrideForType(override).build()
    }

    /** Shows the text track [id] (its cues go up to the page), or none for ''. */
    fun selectText(id: String) {
        val exo = player ?: return
        val params = exo.trackSelectionParameters.buildUpon()
        if (id.isEmpty()) {
            textOn = false
            pictureCount = 0
            pictures.clear()
            params.clearOverridesOfType(C.TRACK_TYPE_TEXT).setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
        } else {
            val override = overrideFor(exo, id, C.TRACK_TYPE_TEXT) ?: return
            textOn = true
            params.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false).setOverrideForType(override)
        }
        exo.trackSelectionParameters = params.build()
    }

    fun seek(ms: Long) {
        val exo = player ?: return
        exo.seekTo(ms)
        positionMs = ms
    }

    /** The picture's place on the page, in its CSS pixels; kept for every later load. */
    fun rect(x: Double, y: Double, width: Double, height: Double) {
        rect = doubleArrayOf(x, y, width, height)
        layout()
    }

    /** How the picture fills the page's rect (`contain`, `fill`, `cover`; another is `contain`); kept for every later load. */
    fun fit(name: String) {
        fit = PlayerRules.fitFor(name)
        layout()
        log("fit $fit")
    }

    /** The stream's own sound off or on again; kept for every later load. */
    fun mute(on: Boolean) {
        muted = on
        player?.volume = if (on) 0f else 1f
        log("mute $on")
    }

    /** The activity ends: the player goes, with no answer to anyone. */
    fun destroy() {
        release()
    }

    /**
     * The page is gone (its renderer died; the shell opens a new one, step 101h): the player goes and its
     * connections are cancelled at once, a stop still waiting answers no one (the next page counts its own
     * stops from 1 again), and the next page starts from the defaults: the whole page, `contain`, sound on.
     */
    fun reset() {
        release()
        main.removeCallbacksAndMessages(null)
        tracker.cancelAll()
        surface.visibility = View.INVISIBLE
        rect = pageRect()
        fit = PlayerRules.FIT_CONTAIN
        muted = false
        positionMs = 0
        durationMs = 0
        log("reset")
    }

    /** Runs a step of the player: an exception never ends the app, and the page hears it as its load's error. */
    fun guard(step: () -> Unit) {
        try {
            step()
        } catch (e: RuntimeException) {
            log("shell error ${e.javaClass.simpleName}")
            current?.let { fail(it, PlayerRules.SHELL_ERROR, null) }
        }
    }

    private fun release() {
        main.removeCallbacks(tick)
        current = null
        textOn = false
        pictureCount = 0
        pictures.clear()
        tracksJson = NO_TRACKS
        statsJson = PlayerRules.NO_STATS
        audioIds = emptySet()
        textIds = emptySet()
        val old = player ?: return
        player = null
        // Stops its loads and sends no more events.
        old.release()
    }

    private fun awaitClosed(seq: Int, loadsAtStop: Int, deadline: Long) {
        // A load came while the stop waited: its calls are its own, never cancelled here.
        val fresh = loads != loadsAtStop
        if (!fresh) tracker.cancelAll()
        val open = tracker.open()
        if (fresh || open == 0 || SystemClock.elapsedRealtime() >= deadline) {
            log("stopped seq=$seq open=$open")
            send(PlayerRules.stoppedJson(seq, open))
        } else {
            main.postDelayed({ awaitClosed(seq, loadsAtStop, deadline) }, PlayerRules.STOP_POLL_MS)
        }
    }

    private val tick = object : Runnable {
        override fun run() {
            guard {
                val exo = player ?: return@guard
                positionMs = exo.currentPosition.coerceAtLeast(0)
                val duration = exo.duration
                durationMs = if (exo.isCurrentMediaItemLive || duration == C.TIME_UNSET) 0 else duration
                keepStats(exo)
                main.postDelayed(this, PlayerRules.TICK_MS)
            }
        }
    }

    /** The playing formats and the video decoder's counters, for the page's stream info. */
    private fun keepStats(exo: ExoPlayer) {
        val videoFormat = exo.videoFormat
        val audioFormat = exo.audioFormat
        val counters = exo.videoDecoderCounters
        // The decoder counts on the playback thread: this makes its figures seen here.
        counters?.ensureUpdated()
        statsJson = PlayerRules.statsJson(
            exo.videoSize.width,
            exo.videoSize.height,
            PlayerRules.declaredBitrate(videoFormat?.bitrate, audioFormat?.bitrate),
            counters?.droppedBufferCount,
            counters?.renderedOutputBufferCount,
            PlayerRules.codecName(videoFormat?.sampleMimeType),
            PlayerRules.codecName(audioFormat?.sampleMimeType),
            audioFormat?.channelCount,
        )
    }

    private fun build(live: Boolean, playMs: Long, resumeMs: Long): ExoPlayer {
        val data = OkHttpDataSource.Factory(client).setUserAgent(userAgent)
        // Many providers' TS streams key on frames that aren't IDR: without the flag nothing shows.
        val extractors = DefaultExtractorsFactory().setTsExtractorFlags(DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES)
        val sources = DefaultMediaSourceFactory(data, extractors).setLoadErrorHandlingPolicy(RetryPolicy(live))
        val ms = PlayerRules.bufferDurationsMs(
            playMs,
            resumeMs,
            DefaultLoadControl.DEFAULT_MIN_BUFFER_MS,
            DefaultLoadControl.DEFAULT_MAX_BUFFER_MS,
            DefaultLoadControl.DEFAULT_BUFFER_FOR_PLAYBACK_MS,
            DefaultLoadControl.DEFAULT_BUFFER_FOR_PLAYBACK_AFTER_REBUFFER_MS,
        )
        // One load control per player: each load has its own buffer (Fast start or Stable, live or VOD).
        val loadControl = DefaultLoadControl.Builder().setBufferDurationsMs(ms[0], ms[1], ms[2], ms[3]).setTargetBufferBytes(bufferBytes).build()
        // FFmpeg's AC3, E-AC3 and MP2 (step 101g) only where nothing else can: the device's own decoder
        // and passthrough to a soundbar come first (ON, not PREFER).
        val renderers = DefaultRenderersFactory(context).setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON)
        val exo = ExoPlayer.Builder(context, renderers).setMediaSourceFactory(sources).setLoadControl(loadControl).build()
        if (debuggable) exo.addAnalyticsListener(DecoderLog())
        return exo
    }

    /** A debug build names each sound decoder Media3 opens (`ffmpeg…` or the device's), for the walk (step 101g). */
    private inner class DecoderLog : AnalyticsListener {
        override fun onAudioDecoderInitialized(eventTime: AnalyticsListener.EventTime, decoderName: String, initializedTimestampMs: Long, initializationDurationMs: Long) {
            log("audio decoder $decoderName")
        }
    }

    /** Media3's retries, but none on a live stream and none after an HTTP error status ([PlayerRules.mayRetry]). */
    private class RetryPolicy(private val live: Boolean) : DefaultLoadErrorHandlingPolicy() {
        override fun getRetryDelayMsFor(loadErrorInfo: LoadErrorHandlingPolicy.LoadErrorInfo): Long {
            val httpError = loadErrorInfo.exception is HttpDataSource.InvalidResponseCodeException
            return if (PlayerRules.mayRetry(live, httpError)) super.getRetryDelayMsFor(loadErrorInfo) else C.TIME_UNSET
        }
    }

    /**
     * The frame takes the page's rect; the picture goes inside it as [fit] says, and the frame cuts
     * off what overflows (`cover`). The picture subtitles' fractions are the picture's, so they take
     * its place, or the frame's when part of the picture is cut off.
     */
    private fun layout() {
        val parentWidth = (frame.parent as? View)?.width ?: 0
        val viewWidth = if (parentWidth > 0) parentWidth else context.resources.displayMetrics.widthPixels
        val box = PlayerRules.box(rect[0], rect[1], rect[2], rect[3], viewWidth)
        val at = PlayerRules.place(rect[0], rect[1], rect[2], rect[3], viewWidth, video.width, video.height, video.pixelWidthHeightRatio, fit)
        frame.layoutParams = placed(box[0], box[1], box[2], box[3])
        surface.layoutParams = placed(at[0] - box[0], at[1] - box[1], at[2], at[3])
        pictures.layoutParams = if (fit == PlayerRules.FIT_COVER) placed(0, 0, box[2], box[3]) else placed(at[0] - box[0], at[1] - box[1], at[2], at[3])
    }

    // The page's rect is physical: its x counts from the left in Arabic too (the page mirrors itself).
    @SuppressLint("RtlHardcoded")
    private fun placed(left: Int, top: Int, width: Int, height: Int): FrameLayout.LayoutParams {
        val params = FrameLayout.LayoutParams(width, height, Gravity.TOP or Gravity.LEFT)
        params.leftMargin = left
        params.topMargin = top
        return params
    }

    private fun event(load: Load, name: String) = send(PlayerRules.eventJson(load.token, name))

    /** A track of [type] in the current tracks, by the page's id, as Media3's override for it (null: no such track). */
    private fun overrideFor(exo: ExoPlayer, id: String, type: Int): TrackSelectionOverride? {
        val at = PlayerRules.parseTrackId(id) ?: return null
        val group = exo.currentTracks.groups.getOrNull(at[0]) ?: return null
        if (group.type != type || at[1] >= group.length || !group.isTrackSupported(at[1])) return null
        return TrackSelectionOverride(group.mediaTrackGroup, at[1])
    }

    /** Keeps the page's track lists: every audio and text track the device can play, in Media3's order. */
    private fun keepTracks(tracks: Tracks) {
        val audio = ArrayList<PlayerRules.TrackInfo>()
        val text = ArrayList<PlayerRules.TrackInfo>()
        tracks.groups.forEachIndexed { g, group ->
            val into = when (group.type) {
                C.TRACK_TYPE_AUDIO -> audio
                C.TRACK_TYPE_TEXT -> text
                else -> null
            } ?: return@forEachIndexed
            for (t in 0 until group.length) {
                if (!group.isTrackSupported(t)) continue
                val format = group.getTrackFormat(t)
                into.add(
                    PlayerRules.TrackInfo(
                        PlayerRules.trackId(g, t),
                        format.language ?: "",
                        format.label ?: "",
                        group.isTrackSelected(t),
                        PlayerRules.isPictureText(format.sampleMimeType, format.codecs),
                    ),
                )
            }
        }
        audioIds = audio.mapTo(HashSet()) { it.id }
        textIds = text.mapTo(HashSet()) { it.id }
        tracksJson = PlayerRules.tracksJson(audio, text)
    }

    private fun fail(load: Load, code: String, status: Int?) {
        if (load.failed) return
        load.failed = true
        log("error token=${load.token} $code ${status ?: ""}")
        send(PlayerRules.eventJson(load.token, PlayerRules.ERROR, code, status))
    }

    private fun firstFrame(load: Load) {
        if (load.framed) return
        load.framed = true
        log("first frame token=${load.token}")
        event(load, PlayerRules.FIRST_FRAME)
    }

    /** One load's listener: its events, while it is the current one. */
    private inner class Watch(private val load: Load) : Player.Listener {
        private fun on(step: () -> Unit) = guard { if (current === load) step() }

        override fun onPlaybackStateChanged(playbackState: Int) = on {
            when (playbackState) {
                Player.STATE_READY -> {
                    if (!load.ready) {
                        load.ready = true
                        event(load, PlayerRules.READY)
                    }
                    if (load.waiting) {
                        load.waiting = false
                        event(load, PlayerRules.PLAYING)
                    }
                }
                Player.STATE_BUFFERING -> if (load.ready && !load.waiting) {
                    load.waiting = true
                    event(load, PlayerRules.BUFFERING)
                }
                Player.STATE_ENDED -> event(load, PlayerRules.ENDED)
                // Before the prepare, and after an error (which `onPlayerError` sends).
                Player.STATE_IDLE -> Unit
            }
        }

        // A radio stream has no picture: its first frame is its clock moving.
        override fun onIsPlayingChanged(isPlaying: Boolean) = on { if (isPlaying && load.audioOnly) firstFrame(load) }

        override fun onRenderedFirstFrame() = on { firstFrame(load) }

        override fun onTracksChanged(tracks: Tracks) = on {
            if (!load.audioOnly && tracks.containsType(C.TRACK_TYPE_VIDEO) && !tracks.isTypeSupported(C.TRACK_TYPE_VIDEO)) {
                fail(load, PlayerRules.VIDEO_UNSUPPORTED, null)
            }
            keepTracks(tracks)
            event(load, PlayerRules.TRACKS)
        }

        // The cues on screen now, at each change (Media3 tells no cue's length): the page draws the text
        // ones, the shell the pictures (DVB, PGS).
        override fun onCues(cueGroup: CueGroup) = on {
            if (textOn) {
                send(PlayerRules.cuesJson(load.token, cueGroup.cues.mapNotNull { it.text?.toString() }))
                val shown = cueGroup.cues.filter { it.bitmap != null }
                if (shown.isNotEmpty() || pictureCount > 0) log("picture cues n=${shown.size}")
                pictureCount = shown.size
                pictures.show(shown)
            }
        }

        override fun onPlayerError(error: PlaybackException) = on { fail(load, error.errorCodeName, httpStatus(error)) }

        override fun onVideoSizeChanged(videoSize: VideoSize) = on {
            video = videoSize
            layout()
        }
    }

    private fun log(text: String) {
        if (debuggable) Log.i(TAG, text)
    }

    private companion object {
        const val TAG = "LabloPlayer"

        val NO_TRACKS = PlayerRules.tracksJson(emptyList(), emptyList())

        /** The whole page, in its CSS pixels: the picture's rect until the page says otherwise. */
        fun pageRect() = doubleArrayOf(0.0, 0.0, PlayerRules.PAGE_WIDTH, PlayerRules.PAGE_WIDTH * 9 / 16)

        /** The HTTP status of a failed load, when the server answered one (a 404, a 403 after a redirect). */
        fun httpStatus(error: Throwable): Int? = generateSequence(error) { it.cause }
            .take(8)
            .filterIsInstance<HttpDataSource.InvalidResponseCodeException>()
            .firstOrNull()
            ?.responseCode
    }
}
