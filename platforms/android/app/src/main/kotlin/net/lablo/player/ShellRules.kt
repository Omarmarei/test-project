package net.lablo.player

/**
 * The shell's rules for the page and its bridge (ADR-020, decisions 4–5; RELAY step 101c), kept free
 * of Android classes so the JVM tests (`app/src/test`) cover them.
 */
internal object ShellRules {
    /** The host `WebViewAssetLoader` serves our pages from. */
    const val HOST = "appassets.androidplatform.net"

    /** Where the page's adapter (`@lablo/platform-android`, `SHELL_EVENT_HANDLER`) takes the shell's events. */
    const val HANDLER = "__labloShellEvent"

    /** The first Android version whose Back comes as a callback (`OnBackInvokedCallback`), not as a key. */
    const val BACK_CALLBACK_SDK = 33

    /** The name of the key the page gets for Back (UI Events' name for Android's Back key). */
    const val BACK_KEY = "GoBack"

    /**
     * Whether the WebView may go to [url]: only our own pages, https on the asset host under
     * `/assets/`. The bridge is visible to every frame the WebView loads, so it loads nothing else:
     * every other navigation (a provider's page, a link in a description, `javascript:`, `file:`) is refused.
     */
    fun ownPage(url: String?): Boolean {
        if (url == null) return false
        val rest = url.removePrefix("https://$HOST/")
        if (rest.length == url.length) return false
        return rest.startsWith("assets/") && !rest.contains("..")
    }

    /** Back arrives as KEYCODE_BACK before Android 13; from 13 the shell registers a back callback instead. */
    fun backIsKey(sdk: Int): Boolean = sdk < BACK_CALLBACK_SDK

    /**
     * How many times the shell rebuilds its WebView after the renderer is gone (a crash, or the system
     * taking its memory; step 101h) within [REBUILD_WINDOW_MS]. A page that loses its renderer again
     * each time it opens would loop, so past that the app leaves instead.
     */
    const val REBUILDS_ALLOWED = 3
    const val REBUILD_WINDOW_MS = 60_000L

    /** The rebuilds of [earlier] (their times, oldest first) that still count at [now]. */
    fun recentRebuilds(earlier: List<Long>, now: Long): List<Long> = earlier.filter { now - it < REBUILD_WINDOW_MS }

    /** Whether the shell may rebuild its WebView once more at [now]. */
    fun mayRebuild(earlier: List<Long>, now: Long): Boolean = recentRebuilds(earlier, now).size < REBUILDS_ALLOWED

    /**
     * The script that hands the page one event: `name` and its text `value`, both as JSON strings,
     * to the adapter's handler if the page has one yet.
     */
    fun eventScript(name: String, value: String): String =
        "window.$HANDLER&&window.$HANDLER(${jsonString(name)},${jsonString(value)})"

    /** [value] as a JSON string literal, safe inside a script (U+2028 and U+2029 escaped too). */
    fun jsonString(value: String): String {
        val out = StringBuilder(value.length + 2).append('"')
        for (char in value) {
            when (char) {
                '"' -> out.append("\\\"")
                '\\' -> out.append("\\\\")
                '\n' -> out.append("\\n")
                '\r' -> out.append("\\r")
                '\t' -> out.append("\\t")
                '\u2028' -> out.append("\\u2028")
                '\u2029' -> out.append("\\u2029")
                else -> if (char < ' ') out.append("\\u").append(char.code.toString(16).padStart(4, '0')) else out.append(char)
            }
        }
        return out.append('"').toString()
    }

    /**
     * A phone's screen facts as the page reads them (`parseScreenMetrics` in platform-android, step
     * 103a1): the system's font size, and the insets over the page in px of the device divided by
     * [density] (CSS px), rounded to a tenth.
     */
    fun metricsJson(fontScale: Float, density: Float, top: Int, right: Int, bottom: Int, left: Int): String {
        val scale = if (density > 0f) density else 1f
        fun css(px: Int): String = (Math.round(px.coerceAtLeast(0) / scale * 10f) / 10f).toString()
        return "{\"fontScale\":$fontScale,\"insets\":[${css(top)},${css(right)},${css(bottom)},${css(left)}]}"
    }

    /**
     * Where the shell serves the file the person picked (step 103a2b): `https://HOST/file/?id=<id>`, on
     * the page's own origin, so the page reads it with `fetch` and no big string crosses the bridge.
     */
    const val FILE_PATH = "/file/"

    /** The picked file's address for its [id] (random, new for each pick). */
    fun fileUrl(id: String): String = "https://$HOST$FILE_PATH?id=$id"

    /**
     * The `file` event's value for a pick (`parsePickedFile` in platform-android): its [name], its
     * [size] in bytes (0 when the system doesn't say) and its address; `{}` when the person backed
     * out (a null [id]). A file with no name is called `playlist.m3u`.
     */
    fun pickedJson(id: String?, name: String?, size: Long): String {
        if (id == null) return "{}"
        val shown = if (name.isNullOrBlank()) "playlist.m3u" else name
        return "{\"name\":${jsonString(shown)},\"size\":${size.coerceAtLeast(0)},\"url\":${jsonString(fileUrl(id))}}"
    }

    /** Whether a request for [path] with the query's [id] is the picked file [picked] (the last pick's id). */
    fun isPickedFile(path: String?, id: String?, picked: String?): Boolean = path == FILE_PATH && picked != null && id == picked

    /** The device's facts as the page's `deviceInfo()` reads them (`AndroidFacts` in platform-android). */
    fun factsJson(model: String?, manufacturer: String?, release: String?, sdk: Int, build: String?, tv: Boolean, webView: String?): String {
        val fields = ArrayList<String>()
        fun text(name: String, value: String?) {
            if (!value.isNullOrEmpty()) fields.add("${jsonString(name)}:${jsonString(value)}")
        }
        text("model", model)
        text("manufacturer", manufacturer)
        text("release", release)
        fields.add("\"sdk\":$sdk")
        text("build", build)
        fields.add("\"tv\":$tv")
        text("webView", webView)
        return fields.joinToString(",", "{", "}")
    }
}
