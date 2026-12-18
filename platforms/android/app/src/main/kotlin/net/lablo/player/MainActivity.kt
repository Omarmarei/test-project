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
import android.graphics.SurfaceTexture
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import android.view.KeyEvent
import android.view.Surface
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.TextureView
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.WindowInsets
import android.view.WindowManager
import android.view.accessibility.AccessibilityManager
import android.window.OnBackInvokedDispatcher
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream

/**
 * The proof shell of RELAY step 100c (PLAN-3 §3): a full-screen WebView over a video surface.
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
 * - **Only a debug build** (the lab and the test copy, `.dev`; step 101a) allows mixed content, so
 *   tests reach the mock provider and the local API over http, opens DevTools, and takes the
 *   proof's `page`, `video` and `play` extras. A store build keeps WebView's defaults (mixed content
 *   never) and always opens the app's own page.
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

    /** A TV (the TV UI mode, or a leanback device), not a phone or tablet: the page types with its own keyboard there. */
    private val television by lazy {
        getSystemService(UiModeManager::class.java)?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION ||
            packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK)
    }

    // JavaScript runs our own pages only: the app's assets, never a provider's page (ADR-020).
    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WebView.setWebContentsDebuggingEnabled(debuggable)

        // The video's place: a surface behind the page, seen through its clear areas.
        // `--es video texture` swaps the SurfaceView for a TextureView, to compare the two layerings.
        val video: View = if (proofExtra("video") == "texture") paintedTexture() else paintedSurface()

        web = WebView(this)
        web.setBackgroundColor(Color.TRANSPARENT)
        val settings = web.settings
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
        route = NetRoute(netClient, settings.userAgentString)

        val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val url = request.url
                // A debug build's only: a provider's address carries its login (step 101d).
                if (debuggable) Log.i(NET_TAG, "intercept ${request.method} $url main=${request.isForMainFrame}")
                if (url.host == HOST && url.path == "/net/") return netRoute(request)
                return assets.shouldInterceptRequest(url)
            }

            // Our own pages only: every frame the WebView loads would see the bridge (ADR-020, decision 4).
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val own = ShellRules.ownPage(request.url.toString())
                if (!own) Log.w(NET_TAG, "navigation refused (main=${request.isForMainFrame})")
                return !own
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(message: ConsoleMessage): Boolean {
                Log.i(CONSOLE_TAG, "${message.messageLevel()} ${message.message()} @${message.sourceId()}:${message.lineNumber()}")
                return true
            }
        }
        web.addJavascriptInterface(Bridge(), "LabloShell")

        val root = FrameLayout(this)
        root.addView(video, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        root.addView(web, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        setContentView(root)

        // From Android 13, Back comes as this callback (the manifest opts in), never as a key.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) {
                sendEvent("keydown", ShellRules.BACK_KEY)
                sendEvent("keyup", ShellRules.BACK_KEY)
            }
        }
        // The system keyboard shown or hidden (a phone's; a TV types with the page's own), from Android 11.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            var shown = false
            root.setOnApplyWindowInsetsListener { view, insets ->
                val now = insets.isVisible(WindowInsets.Type.ime())
                if (now != shown) {
                    shown = now
                    sendEvent("keyboard", if (now) "shown" else "hidden")
                }
                view.onApplyWindowInsets(insets)
            }
        }

        val page = proofExtra("page") ?: "web/index.html"
        web.loadUrl("https://$HOST/assets/$page")
    }

    /** An intent extra the proof reads (`page`, `video`), in a debug build only: any app can start this activity. */
    private fun proofExtra(name: String): String? = if (debuggable) intent?.getStringExtra(name) else null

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
        web.onPause()
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
    }

    // One activity (launchMode singleTask): the launcher opening the app again comes here.
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        sendEvent("relaunch", "")
    }

    /** A SurfaceView (the window punches a hole for it), painted one known colour. */
    private fun paintedSurface(): View {
        val view = SurfaceView(this)
        view.holder.addCallback(object : SurfaceHolder.Callback {
            private fun paint(holder: SurfaceHolder) {
                // The API 28 emulator's gralloc crashes on a CPU-locked surface (SIGSEGV in
                // QemuPipeStream::allocBuffer), so on the emulator use `--ez play true`.
                val canvas = holder.lockCanvas() ?: return
                canvas.drawColor(PROBE_COLOUR)
                holder.unlockCanvasAndPost(canvas)
                Log.i(NET_TAG, "surface painted ${holder.surfaceFrame}")
            }
            override fun surfaceCreated(holder: SurfaceHolder) {
                if (playing()) play(holder.surface, "surface") else paint(holder)
            }
            override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
                if (!playing()) paint(holder)
            }
            override fun surfaceDestroyed(holder: SurfaceHolder) = stopPlaying()
        })
        return view
    }

    /** A TextureView (drawn inside the window like any view), painted the same colour. */
    private fun paintedTexture(): View {
        val view = TextureView(this)
        view.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
            private fun paint() {
                val canvas = view.lockCanvas() ?: return
                canvas.drawColor(PROBE_COLOUR)
                view.unlockCanvasAndPost(canvas)
                Log.i(NET_TAG, "texture painted ${view.width}x${view.height}")
            }
            override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) {
                if (playing()) play(Surface(texture), "texture") else paint()
            }
            override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) {
                if (!playing()) paint()
            }
            override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
                stopPlaying()
                return true
            }
            override fun onSurfaceTextureUpdated(texture: SurfaceTexture) = Unit
        }
        return view
    }

    private var player: MediaPlayer? = null

    /** `--ez play true` (a debug build): a real decoder writes the frames, as Media3 will (101e). */
    private fun playing() = debuggable && intent?.getBooleanExtra("play", false) == true

    /** Plays `files/probe.mp4` (pushed by adb) on a loop, muted, into the given surface. */
    private fun play(surface: Surface, kind: String) {
        val file = java.io.File(filesDir, "probe.mp4")
        val media = MediaPlayer()
        player = media
        try {
            media.setDataSource(file.path)
            media.setSurface(surface)
            media.isLooping = true
            media.setVolume(0f, 0f)
            media.setOnPreparedListener {
                it.start()
                Log.i(NET_TAG, "video playing on $kind ${it.videoWidth}x${it.videoHeight}")
            }
            media.setOnErrorListener { _, what, extra ->
                Log.i(NET_TAG, "video error on $kind what=$what extra=$extra")
                true
            }
            media.prepareAsync()
        } catch (e: Exception) {
            Log.i(NET_TAG, "video failed on $kind: ${e.javaClass.simpleName} ${e.message}")
        }
    }

    private fun stopPlaying() {
        player?.release()
        player = null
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
    }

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
        const val NET_TAG = "LabloNet"
        const val CONSOLE_TAG = "LabloConsole"
        const val KEY_TAG = "LabloKeys"
        /** The video stand-in's colour, which a screenshot looks for in the page's clear hole. */
        val PROBE_COLOUR = Color.rgb(200, 30, 160)
    }
}
