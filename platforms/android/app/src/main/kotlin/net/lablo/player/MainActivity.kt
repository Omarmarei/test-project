package net.lablo.player

import android.accessibilityservice.AccessibilityServiceInfo
import android.annotation.SuppressLint
import android.app.Activity
import android.app.UiModeManager
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Log
import android.view.KeyEvent
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.WindowInsets
import android.view.WindowManager
import android.view.accessibility.AccessibilityManager
import android.window.OnBackInvokedDispatcher
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import java.util.UUID

/**
 * The shell (RELAY step 100c, PLAN-3 §3, ADR-020): a full-screen WebView over the player's surface.
 *
 * - Our pages are served from the app's assets under `https://appassets.androidplatform.net/assets/`
 *   (a secure context, so `crypto.subtle` works as it does on the TVs' `file://`).
 * - `/net/?u=<address>` is the native network route: a provider's lists, guides and pictures are
 *   fetched here (`NetRoute`, OkHttp; step 101d), not by the page, because an https page can't load
 *   `http://` and CORS applies. The answer keeps the real status code; a 304 can't be a
 *   WebResourceResponse (3xx is refused), so it comes back as 200 with `X-Lablo-Status: 304`.
 * - The page's console goes to logcat (tag `LabloConsole`), so a test reads the results with adb.
 * - **The bridge** `LabloShell` (step 101c, ADR-020 decision 4) gives the page's adapter
 *   (`@lablo/platform-android`) the device's facts and ID, the screensaver, TalkBack and speech, the
 *   media volume and leaving; Back, a relaunch and the system keyboard go up as events
 *   (`ShellRules.eventScript`). The WebView goes to our own pages only (`ShellRules.ownPage`), since
 *   every frame it loads would see the bridge.
 * - **Back** never leaves the app by itself: before Android 13 the key, from 13 the back callback,
 *   goes to the page as a `GoBack` key; on its first screen the page calls `exit()`.
 * - **The player** (step 101e, `ShellPlayer`): Media3 into the SurfaceView under the page, driven by
 *   the bridge's `player*` methods; its events come up as `player` events.
 * - **Only a debug build** (the lab and the test copy, `.dev`; step 101a) allows mixed content, so
 *   tests reach the mock provider and the local API over http, opens DevTools, and takes the
 *   proof's `page` extra. A store build keeps WebView's defaults (mixed content never) and always
 *   opens the app's own page.
 */
class MainActivity : Activity() {
    private val createdAt = SystemClock.elapsedRealtime()
    private lateinit var web: WebView
    private val debuggable by lazy { (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0 }
    private val audio by lazy { getSystemService(AudioManager::class.java) }

    /**
     * The network route (step 101d): one OkHttp client for the app, the WebView's user agent for a
     * request that names none. Made in `onCreate`: the WebView's settings are read on the UI thread
     * only, and the route answers on the WebView's own threads.
     */
    private lateinit var route: NetRoute

    /** The player (step 101e): Media3 into the SurfaceView under the page, driven by the bridge's `player*` methods. */
    private lateinit var player: ShellPlayer

    /** A TV (the TV UI mode, or a leanback device), not a phone or tablet: the page types with its own keyboard there. */
    private val television by lazy {
        getSystemService(UiModeManager::class.java)?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION ||
            packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK)
    }

    /** The window's root: the picture's box under the WebView. */
    private lateinit var root: FrameLayout
    private lateinit var assets: WebViewAssetLoader

    /** The page the app opened, which a rebuilt WebView opens again (step 101h). */
    private lateinit var startUrl: String

    /** When the WebView was rebuilt after its renderer went, oldest first ([ShellRules.mayRebuild]). */
    private val rebuilds = ArrayList<Long>()

    /** Between onResume and onPause: a WebView rebuilt in the background starts paused. */
    private var resumed = false

    /**
     * A phone's screen facts as the page reads them (step 103a1), the last insets the root was given;
     * the bridge's thread reads it. A new font size restarts the activity (the manifest doesn't take
     * `fontScale` changes), so the page asks again.
     */
    @Volatile private var metrics = ""

    /** The file picker is open (step 103a2b): a second `pickFile()` gets false. */
    @Volatile private var picking = false

    /** The last file picked (step 103a2b): its random id and its document; the page's fetch reads it once or more. */
    @Volatile private var picked: Pair<String, Uri>? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WebView.setWebContentsDebuggingEnabled(debuggable)

        // The picture's place: a SurfaceView behind the page, seen through its clear areas (ADR-020
        // decision 1). Hidden, and so no hole in the window, until the first load.
        val video = SurfaceView(this)
        video.visibility = View.INVISIBLE
        // Picture subtitles (DVB, PGS; step 101f part 2): over the picture, under the page.
        val pictures = PictureCueView(this)
        // The picture's box (step 101f part 3): the page's rect, cutting off a `cover` picture's overflow.
        val frame = FrameLayout(this)
        frame.addView(video, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        frame.addView(pictures, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))

        assets = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web = newWeb()
        val userAgent = web.settings.userAgentString
        route = NetRoute(netClient, userAgent)
        player = ShellPlayer(this, frame, video, pictures, playerClient, playerCalls, userAgent, debuggable) { sendEvent("player", it) }

        root = FrameLayout(this)
        root.addView(frame, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        root.addView(web, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        setContentView(root)

        // From Android 13, Back comes as this callback (the manifest opts in), never as a key.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) {
                sendEvent("keydown", ShellRules.BACK_KEY)
                sendEvent("keyup", ShellRules.BACK_KEY)
            }
        }
        // The system keyboard shown or hidden (a phone's; a TV types with the page's own), from Android 11,
        // and a phone's insets over the page (step 103a1): sent when they change (a rotation, the bars).
        var shown = false
        root.setOnApplyWindowInsetsListener { view, insets ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val now = insets.isVisible(WindowInsets.Type.ime())
                if (now != shown) {
                    shown = now
                    sendEvent("keyboard", if (now) "shown" else "hidden")
                }
            }
            if (!television) {
                val now = screenMetrics(insets)
                if (now != metrics) {
                    metrics = now
                    sendEvent("metrics", now)
                }
            }
            view.onApplyWindowInsets(insets)
        }

        startUrl = "https://$HOST/assets/${proofExtra("page") ?: "web/index.html"}"
        web.loadUrl(startUrl)
    }

    /** The WebView, its settings, clients and bridge: at the start, and again after its renderer is gone. */
    // JavaScript runs our own pages only: the app's assets, never a provider's page (ADR-020).
    @SuppressLint("SetJavaScriptEnabled")
    private fun newWeb(): WebView {
        val view = WebView(this)
        view.setBackgroundColor(Color.TRANSPARENT)
        val settings = view.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        // The system's font size must not scale the TV layout (PLAN-3 §101c): the page sizes its own text.
        settings.textZoom = 100
        // Debug builds only: the Lab posts its results to the mock provider over plain http, and the
        // test copy reaches the local API. A store build keeps the default, MIXED_CONTENT_NEVER_ALLOW.
        if (debuggable) settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        view.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val url = request.url
                // A debug build's only: a provider's address carries its login (step 101d).
                if (debuggable) Log.i(NET_TAG, "intercept ${request.method} $url main=${request.isForMainFrame}")
                if (url.host == HOST && url.path == "/net/") return netRoute(request)
                if (url.host == HOST && url.path == ShellRules.FILE_PATH) return pickedFile(url.getQueryParameter("id"))
                return assets.shouldInterceptRequest(url)
            }

            // Our own pages only: every frame the WebView loads would see the bridge (ADR-020, decision 4).
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val own = ShellRules.ownPage(request.url.toString())
                if (!own) Log.w(NET_TAG, "navigation refused (main=${request.isForMainFrame})")
                return !own
            }

            // Without this WebView ends the whole app with its renderer (step 101h).
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                rendererGone(view, detail.didCrash())
                return true
            }
        }
        view.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(message: ConsoleMessage): Boolean {
                Log.i(CONSOLE_TAG, "${message.messageLevel()} ${message.message()} @${message.sourceId()}:${message.lineNumber()}")
                return true
            }
        }
        view.addJavascriptInterface(Bridge(), "LabloShell")
        return view
    }

    /**
     * The page's renderer is gone (step 101h): it crashed, or the system took its memory, which a TV
     * does to an app in the background. The player stops at once, since the page that drove it is gone,
     * and a new WebView opens the app's page again; it starts as after a launch, from its stored data.
     * A page that keeps losing its renderer ([ShellRules.mayRebuild]) ends the app instead of looping.
     */
    private fun rendererGone(dead: WebView, crashed: Boolean) {
        player.reset()
        val now = SystemClock.elapsedRealtime()
        val again = ShellRules.mayRebuild(rebuilds, now)
        Log.w(SHELL_TAG, "renderer gone crashed=$crashed rebuild=$again")
        root.removeView(dead)
        dead.destroy()
        if (!again) {
            finish()
            return
        }
        val recent = ShellRules.recentRebuilds(rebuilds, now)
        rebuilds.clear()
        rebuilds.addAll(recent)
        rebuilds.add(now)
        web = newWeb()
        root.addView(web, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        // In the background the new page starts hidden, as the old one was.
        if (!resumed) web.onPause()
        web.loadUrl(startUrl)
    }

    /** An intent extra the proof reads (`page`), in a debug build only: any app can start this activity. */
    private fun proofExtra(name: String): String? = if (debuggable) intent?.getStringExtra(name) else null

    /**
     * The system bars' and the cut-out's insets over the page with the font size (step 103a1). Before
     * Android 15 an app is drawn between the bars, so the root is given none for them; from 15 it
     * is drawn under them, and given them.
     */
    @Suppress("DEPRECATION")
    private fun screenMetrics(insets: WindowInsets): String {
        val density = resources.displayMetrics.density
        val fontScale = resources.configuration.fontScale
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val sides = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
            return ShellRules.metricsJson(fontScale, density, sides.top, sides.right, sides.bottom, sides.left)
        }
        val cut = insets.displayCutout
        return ShellRules.metricsJson(
            fontScale,
            density,
            maxOf(insets.systemWindowInsetTop, cut?.safeInsetTop ?: 0),
            maxOf(insets.systemWindowInsetRight, cut?.safeInsetRight ?: 0),
            maxOf(insets.systemWindowInsetBottom, cut?.safeInsetBottom ?: 0),
            maxOf(insets.systemWindowInsetLeft, cut?.safeInsetLeft ?: 0),
        )
    }

    /** Hands the page's adapter one event (on the UI thread, which every caller is on). */
    private fun sendEvent(name: String, value: String) {
        if (debuggable) Log.i(KEY_TAG, "event $name $value")
        web.evaluateJavascript(ShellRules.eventScript(name, value), null)
    }

    // Before Android 13 Back is a key: it goes to the page, never to the system. From 13 the callback
    // registered in onCreate takes it (ShellRules.backIsKey).
    @SuppressLint("GestureBackNavigation")
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (debuggable) Log.i(KEY_TAG, "native ${KeyEvent.keyCodeToString(event.keyCode)} action=${event.action}")
        if (event.keyCode == KeyEvent.KEYCODE_BACK && ShellRules.backIsKey(Build.VERSION.SDK_INT)) {
            when (event.action) {
                KeyEvent.ACTION_DOWN -> sendEvent("keydown", ShellRules.BACK_KEY)
                KeyEvent.ACTION_UP -> sendEvent("keyup", ShellRules.BACK_KEY)
            }
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    // The page's visibility follows the activity: a paused WebView reports the page hidden.
    override fun onPause() {
        super.onPause()
        resumed = false
        web.onPause()
    }

    override fun onResume() {
        super.onResume()
        resumed = true
        web.onResume()
    }

    override fun onDestroy() {
        player.destroy()
        super.onDestroy()
    }

    /**
     * The file picker's answer (step 103a2b): the document's name and size, kept under a new random
     * id for the page's fetch ([pickedFile]); only the last pick is served, for this run of the app.
     */
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != PICK_FILE) return
        picking = false
        val uri = if (resultCode == RESULT_OK) data?.data else null
        if (uri == null) {
            sendEvent("file", ShellRules.pickedJson(null, null, 0))
            return
        }
        var name: String? = null
        var size = 0L
        try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { row ->
                if (row.moveToFirst()) {
                    if (!row.isNull(0)) name = row.getString(0)
                    if (!row.isNull(1)) size = row.getLong(1)
                }
            }
        } catch (e: RuntimeException) {
            // A provider that won't say: the page shows "playlist.m3u" and no total.
        }
        val id = UUID.randomUUID().toString()
        picked = id to uri
        sendEvent("file", ShellRules.pickedJson(id, name, size))
    }

    /** The picked file for the page's fetch, streamed from its provider; 404 for an old or unknown id. */
    private fun pickedFile(id: String?): WebResourceResponse {
        val (current, uri) = picked ?: (null to null)
        if (!ShellRules.isPickedFile(ShellRules.FILE_PATH, id, current) || uri == null) return text(404, "Not Found", "no-file")
        return try {
            val body = contentResolver.openInputStream(uri) ?: return text(404, "Not Found", "no-file")
            WebResourceResponse("application/octet-stream", null, 200, "OK", mapOf("Cache-Control" to "no-store"), body)
        } catch (e: Exception) {
            // Moved, deleted, or its permission gone (a restarted app).
            text(404, "Not Found", "no-file")
        }
    }

    // One activity (launchMode singleTask): the launcher opening the app again comes here.
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        sendEvent("relaunch", "")
    }

    private inner class Bridge {
        /** Milliseconds from the activity's creation to now: the page's start time. */
        @JavascriptInterface
        fun sinceCreate(): Long = SystemClock.elapsedRealtime() - createdAt

        @JavascriptInterface
        fun webViewPackage(): String = WebView.getCurrentWebViewPackage()?.let { "${it.packageName} ${it.versionName}" } ?: "unknown"

        /** The device's facts as JSON (`AndroidFacts` in `@lablo/platform-android`). */
        @JavascriptInterface
        fun deviceInfo(): String =
            ShellRules.factsJson(Build.MODEL, Build.MANUFACTURER, Build.VERSION.RELEASE, Build.VERSION.SDK_INT, Build.DISPLAY, television, webViewPackage())

        @JavascriptInterface
        fun television(): Boolean = television

        /** A phone's or tablet's screen facts as JSON (`parseScreenMetrics`), before the root's first insets too. */
        @JavascriptInterface
        fun metrics(): String = metrics.ifEmpty { ShellRules.metricsJson(resources.configuration.fontScale, resources.displayMetrics.density, 0, 0, 0, 0) }

        // The device's own ID for the encrypted backup's key (architecture.md §3.3), as the TVs' DUID and
        // LGUDID: one per device, user and signing key, never sent or logged as it is, never for ads.
        @SuppressLint("HardwareIds")
        @JavascriptInterface
        fun deviceId(): String? = Settings.Secure.getString(contentResolver, Settings.Secure.ANDROID_ID)

        /** Keeps the screen on while the page asks (playback), or lets the screensaver come. */
        @JavascriptInterface
        fun keepScreenOn(on: Boolean) = runOnUiThread {
            if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            // A debug build's line for the emulator walk (step 101i): each ask, and any view that keeps the screen on itself.
            if (debuggable) Log.i(SHELL_TAG, "keep screen on $on views=${screenKeepers(window.decorView)}")
        }

        /** Whether a screen reader with spoken feedback (TalkBack) is on. */
        @JavascriptInterface
        fun screenReader(): Boolean {
            val access = getSystemService(AccessibilityManager::class.java) ?: return false
            return access.isEnabled &&
                (access.isTouchExplorationEnabled || access.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_SPOKEN).isNotEmpty())
        }

        /** Has the screen reader say [text]; false when none is on. */
        @JavascriptInterface
        fun speak(text: String): Boolean {
            if (!screenReader()) return false
            // Deprecated from Android 16 for views that live regions serve; the page's own live regions do,
            // and this stays for the screen readers that don't read our focus (architecture.md §5).
            @Suppress("DEPRECATION")
            runOnUiThread { web.announceForAccessibility(text) }
            return true
        }

        /** Turns the media volume (`up`, `down`, `unmute`) and shows the system's volume bar. */
        @JavascriptInterface
        fun volume(change: String): Boolean {
            val direction = when (change) {
                "up" -> AudioManager.ADJUST_RAISE
                "down" -> AudioManager.ADJUST_LOWER
                "unmute" -> AudioManager.ADJUST_UNMUTE
                else -> return false
            }
            return try {
                audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, direction, AudioManager.FLAG_SHOW_UI)
                true
            } catch (e: SecurityException) {
                // Do Not Disturb can refuse a change.
                false
            }
        }

        @JavascriptInterface
        fun muted(): Boolean = audio.isStreamMute(AudioManager.STREAM_MUSIC)

        /** Leaves the app, as Back on the page's first screen does (Google's TV checklist: Back to the home screen). */
        @JavascriptInterface
        fun exit() = runOnUiThread { finish() }

        /**
         * Opens the system's file picker (step 103a2b); false while one is open or when the device has
         * none. The pick comes up as a `file` event ([onActivityResult]).
         */
        @JavascriptInterface
        fun pickFile(): Boolean {
            if (television || picking) return false
            val open = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
            picking = true
            runOnUiThread {
                try {
                    startActivityForResult(open, PICK_FILE)
                } catch (e: RuntimeException) {
                    // No picker on this device (ActivityNotFoundException): the page gets none.
                    picking = false
                    sendEvent("file", ShellRules.pickedJson(null, null, 0))
                }
            }
            return true
        }

        // The player (step 101e; `ExoEngine` in platform-android): each command runs on the main thread,
        // where Media3 lives, under the player's guard. Its events and a stop's answer come up as `player` events.

        /**
         * Opens and plays [url] (its events carry [token]): [container] as the page reads it from the address;
         * [playMs] and [resumeMs] the media to hold before playing and after a stall (-1: Media3's own).
         */
        @JavascriptInterface
        fun playerLoad(token: Int, url: String, container: String, live: Boolean, startMs: Long, audioOnly: Boolean, playMs: Long, resumeMs: Long) =
            onPlayer { it.load(token, url, container, live, startMs, audioOnly, playMs, resumeMs) }

        /** Stops and releases the player; the answer, `stopped` with [seq], comes once its connections are closed. */
        @JavascriptInterface
        fun playerStop(seq: Int) = onPlayer { it.stop(seq) }

        @JavascriptInterface
        fun playerPlay() = onPlayer { it.play() }

        @JavascriptInterface
        fun playerPause() = onPlayer { it.pause() }

        @JavascriptInterface
        fun playerSeek(ms: Long) = onPlayer { it.seek(ms) }

        /** The picture's place on the page, in its CSS pixels (1920 wide). */
        @JavascriptInterface
        fun playerRect(x: Double, y: Double, width: Double, height: Double) = onPlayer { it.rect(x, y, width, height) }

        /** How the picture fills its rect: `contain`, `fill` or `cover` (another is `contain`). */
        @JavascriptInterface
        fun playerFit(fit: String) = onPlayer { it.fit(fit) }

        /** The stream's own sound off (true) or on again. */
        @JavascriptInterface
        fun playerMute(muted: Boolean) = onPlayer { it.mute(muted) }

        /** The player's clock in ms, as the main thread last read it. */
        @JavascriptInterface
        fun playerPosition(): Long = player.positionMs

        /** The media's length in ms; 0 while unknown and for a live stream. */
        @JavascriptInterface
        fun playerDuration(): Long = player.durationMs

        /** The audio and text tracks as JSON (step 101f): `{"audio":[…],"text":[…]}`, each `{id, lang, label, selected}`. */
        @JavascriptInterface
        fun playerTracks(): String = player.tracksJson

        /** The stream's stats as JSON (step 101f), as the main thread last read them. */
        @JavascriptInterface
        fun playerStats(): String = player.statsJson

        /** Plays the audio track [id]; false when the current tracks hold none by that id. */
        @JavascriptInterface
        fun playerSelectAudio(id: String): Boolean = player.knowsAudio(id).also { known -> if (known) onPlayer { it.selectAudio(id) } }

        /** Shows the text track [id], or none for ''; false when the current tracks hold none by that id. */
        @JavascriptInterface
        fun playerSelectText(id: String): Boolean = player.knowsText(id).also { known -> if (known) onPlayer { it.selectText(id) } }
    }

    /** Runs a player command on the main thread; nothing it throws reaches the bridge's thread or ends the app. */
    private fun onPlayer(step: (ShellPlayer) -> Unit) = runOnUiThread { player.guard { step(player) } }

    /**
     * `/net/?u=<address>` (ADR-020 decision 3, RELAY step 101d): `NetRoute` answers it with OkHttp.
     * A debug build also answers the proof's `probe://` addresses (100c), and only a debug build
     * logs a request: a provider's address carries its login.
     */
    private fun netRoute(request: WebResourceRequest): WebResourceResponse {
        val target = request.url.getQueryParameter("u")
        if (debuggable) {
            Log.i(NET_TAG, "net ${request.method} $target")
            when (target) {
                "probe://ok" -> return text(200, "OK", "ok-from-native")
                "probe://304" -> return WebResourceResponse("text/plain", "utf-8", 200, "OK", mapOf(NetRules.STATUS to "304"), ByteArrayInputStream(ByteArray(0)))
                "probe://raw304" -> return try {
                    WebResourceResponse("text/plain", "utf-8", 304, "Not Modified", emptyMap(), ByteArrayInputStream(ByteArray(0)))
                } catch (e: IllegalArgumentException) {
                    text(200, "OK", "raw-304-refused: ${e.message}")
                }
            }
        }
        // `NetRoute` catches its own exceptions; this is the last guard, since one thrown here would end the app.
        return try {
            val answer = route.answer(request.method, target, request.requestHeaders)
            WebResourceResponse(answer.mime, answer.charset, answer.status, answer.reason, answer.headers, answer.body)
        } catch (e: RuntimeException) {
            WebResourceResponse("text/plain", "utf-8", 502, "Bad Gateway", mapOf(NetRules.ERROR to "net"), ByteArrayInputStream("net-error: ${e.javaClass.simpleName}".toByteArray()))
        }
    }

    private fun text(code: Int, reason: String, body: String) =
        WebResourceResponse("text/plain", "utf-8", code, reason, mapOf(NetRules.STATUS to code.toString()), ByteArrayInputStream(body.toByteArray()))

    private companion object {
        const val HOST = NetRules.OWN_HOST
        /** One client per process (its pool and threads), kept across a recreated activity. */
        val netClient by lazy { NetRoute.client() }
        /** The player's connections (step 101e): counted, so a stop answers once they are closed. */
        val playerCalls = CallTracker()
        /** The player's client: the route's settings, its own connections ([CallTracker.playerClient]). */
        val playerClient by lazy { playerCalls.playerClient(netClient) }
        const val NET_TAG = "LabloNet"
        const val CONSOLE_TAG = "LabloConsole"
        const val KEY_TAG = "LabloKeys"
        /** The file picker's request code (step 103a2b). */
        const val PICK_FILE = 103

        /** The views under `root` that keep the screen on themselves (`View.keepScreenOn`), by class. */
        fun screenKeepers(root: View): List<String> {
            val found = mutableListOf<String>()
            if (root.keepScreenOn) found += root.javaClass.name
            if (root is android.view.ViewGroup) for (i in 0 until root.childCount) found += screenKeepers(root.getChildAt(i))
            return found
        }

        /** The shell's own life: its WebView's renderer gone and the rebuild (step 101h). Store builds log it too. */
        const val SHELL_TAG = "LabloShell"
    }
}
