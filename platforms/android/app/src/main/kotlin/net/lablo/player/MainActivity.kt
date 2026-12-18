package net.lablo.player

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.os.SystemClock
import android.util.Log
import android.view.KeyEvent
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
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
import java.net.HttpURLConnection
import java.net.URL

/**
 * The proof shell of RELAY step 100c (PLAN-3 §3): a full-screen WebView over a video surface.
 *
 * - Our pages are served from the app's assets under `https://appassets.androidplatform.net/assets/`
 *   (a secure context, so `crypto.subtle` works as it does on the TVs' `file://`).
 * - `/net/?u=<address>` is the native network route: a provider's lists, guides and pictures are
 *   fetched here, not by the page, because an https page can't load `http://` and CORS applies.
 *   The answer keeps the real status code; a 304 can't be a WebResourceResponse (3xx is refused),
 *   so it comes back as 200 with `X-Lablo-Status: 304`.
 * - The page's console goes to logcat (tag `LabloConsole`), so a test reads the results with adb.
 */
class MainActivity : Activity() {
    private val createdAt = SystemClock.elapsedRealtime()
    private lateinit var web: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WebView.setWebContentsDebuggingEnabled(true)

        // The video's place: a surface behind the page, seen through its clear areas.
        val video = SurfaceView(this)
        video.holder.addCallback(object : SurfaceHolder.Callback {
            private fun paint(holder: SurfaceHolder) {
                val canvas = holder.lockCanvas() ?: return
                canvas.drawColor(Color.rgb(200, 30, 160))
                holder.unlockCanvasAndPost(canvas)
                Log.i(NET_TAG, "surface painted ${holder.surfaceFrame}")
            }
            override fun surfaceCreated(holder: SurfaceHolder) = paint(holder)
            override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) = paint(holder)
            override fun surfaceDestroyed(holder: SurfaceHolder) = Unit
        })

        web = WebView(this)
        web.setBackgroundColor(Color.TRANSPARENT)
        val settings = web.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        // Proof only: the Lab posts its results to the mock provider over plain http.
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW

        val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val url = request.url
                Log.i(NET_TAG, "intercept ${request.method} $url main=${request.isForMainFrame}")
                if (url.host == HOST && url.path == "/net/") return netRoute(request)
                return assets.shouldInterceptRequest(url)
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

        val page = intent?.getStringExtra("page") ?: "web/index.html"
        web.loadUrl("https://$HOST/assets/$page")
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        Log.i(KEY_TAG, "native ${KeyEvent.keyCodeToString(event.keyCode)} action=${event.action}")
        return super.dispatchKeyEvent(event)
    }

    @Deprecated("Back reaches the page in 101c; the proof leaves on Back.")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    private inner class Bridge {
        /** Milliseconds from the activity's creation to now: the page's start time. */
        @JavascriptInterface
        fun sinceCreate(): Long = SystemClock.elapsedRealtime() - createdAt

        @JavascriptInterface
        fun webViewPackage(): String = WebView.getCurrentWebViewPackage()?.let { "${it.packageName} ${it.versionName}" } ?: "unknown"
    }

    private fun netRoute(request: WebResourceRequest): WebResourceResponse {
        val target = request.url.getQueryParameter("u") ?: return text(400, "Bad Request", "no address")
        Log.i(NET_TAG, "net ${request.method} $target")
        when (target) {
            "probe://ok" -> return text(200, "OK", "ok-from-native")
            "probe://304" -> return notModified()
            "probe://raw304" -> return try {
                WebResourceResponse("text/plain", "utf-8", 304, "Not Modified", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            } catch (e: IllegalArgumentException) {
                text(200, "OK", "raw-304-refused: ${e.message}")
            }
        }
        return try {
            val connection = URL(target).openConnection() as HttpURLConnection
            connection.instanceFollowRedirects = true
            connection.connectTimeout = 10_000
            connection.readTimeout = 20_000
            for ((name, value) in request.requestHeaders) {
                if (FORWARDED.any { it.equals(name, ignoreCase = true) }) connection.setRequestProperty(name, value)
            }
            val code = connection.responseCode
            if (code == 304) return notModified()
            val body = (if (code >= 400) connection.errorStream else connection.inputStream) ?: ByteArrayInputStream(ByteArray(0))
            val headers = HashMap<String, String>()
            for ((name, values) in connection.headerFields) {
                if (name != null && values.isNotEmpty()) headers[name] = values.joinToString(", ")
            }
            headers["X-Lablo-Status"] = code.toString()
            headers["X-Lablo-Final-Url"] = connection.url.toString()
            val mime = (connection.contentType ?: "application/octet-stream").substringBefore(';').trim()
            val status = if (code in 300..399) 502 else code
            WebResourceResponse(mime, null, status, connection.responseMessage?.ifEmpty { null } ?: "OK", headers, body)
        } catch (e: Exception) {
            text(502, "Bad Gateway", "net-error: ${e.javaClass.simpleName}")
        }
    }

    private fun notModified() =
        WebResourceResponse("text/plain", "utf-8", 200, "OK", mapOf("X-Lablo-Status" to "304"), ByteArrayInputStream(ByteArray(0)))

    private fun text(code: Int, reason: String, body: String) =
        WebResourceResponse("text/plain", "utf-8", code, reason, mapOf("X-Lablo-Status" to code.toString()), ByteArrayInputStream(body.toByteArray()))

    private companion object {
        const val HOST = "appassets.androidplatform.net"
        const val NET_TAG = "LabloNet"
        const val CONSOLE_TAG = "LabloConsole"
        const val KEY_TAG = "LabloKeys"
        val FORWARDED = listOf("If-None-Match", "If-Modified-Since", "Range", "Accept")
    }
}
