package net.lablo.player

import java.net.MalformedURLException
import java.net.URL
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

/**
 * The native network route's rules (`/net/?u=`, ADR-020), kept free of Android classes so the
 * JVM tests (`app/src/test`, CI job `android`, RELAY step 101b) cover them.
 */
internal object NetRules {
    /** The shell's own host: the page's assets and this route, never a provider. */
    const val OWN_HOST = "appassets.androidplatform.net"

    /** The provider's real status code (`@lablo/core`'s `ROUTE_STATUS`). */
    const val STATUS = "X-Lablo-Status"
    /** The last address after the redirects the route followed (`ROUTE_FINAL_URL`). */
    const val FINAL_URL = "X-Lablo-Final-Url"
    /** The route itself failed: `net` (no answer, or a broken one), `refused` (an address it won't open), `method` (`ROUTE_ERROR`). */
    const val ERROR = "X-Lablo-Error"

    /**
     * Request headers the route passes on to the provider: a refresh's validators, a seek's range,
     * what the page accepts, and the WebView's user agent (a provider that checks it sees the same
     * one as from a TV's page). The rest (cookies, `Origin`, `Referer`) stay in the WebView.
     */
    val FORWARDED = listOf("If-None-Match", "If-Modified-Since", "Range", "Accept", "User-Agent")

    /**
     * The only response headers the page sees, by name in lower case: a refresh's validators, the
     * length, a range's, caching, and a busy server's wait. The provider's answer is served on the
     * app's own origin, so anything else stays here: `Clear-Site-Data` would wipe the app's
     * storage, and cookies, `Link`, `Refresh`, the security policies, CORS and `Service-Worker-*`
     * are not a provider's to set for us. The type travels as the response's MIME type and charset;
     * the route's own `X-Lablo-*` headers are added after.
     */
    private val PASSED = setOf(
        "etag", "last-modified", "content-length", "content-range", "accept-ranges",
        "cache-control", "expires", "date", "age", "retry-after",
    )

    /**
     * The address `?u=` names, if the route may open it: http and https only, never the shell's
     * own host. Anything else (`file:`, `content:`, `jar:`, `ftp:`) would let a playlist's picture
     * or guide address read the app's own files or reach past the network. Read by Java's parser
     * (which refuses an empty host) and by OkHttp's own, so OkHttp never meets an address it would
     * throw on: an exception on WebView's thread would end the app.
     */
    fun target(address: String?): HttpUrl? {
        if (address == null) return null
        val url = try {
            URL(address)
        } catch (e: MalformedURLException) {
            return null
        }
        if (url.protocol != "http" && url.protocol != "https") return null
        if (url.host.isNullOrEmpty()) return null
        val parsed = address.toHttpUrlOrNull() ?: return null
        return if (parsed.host.equals(OWN_HOST, ignoreCase = true)) null else parsed
    }

    /**
     * The request headers the route forwards, matched without regard to case; a value OkHttp
     * would refuse (outside printable ASCII and tab) is left out rather than failing the request.
     */
    fun forwarded(headers: Map<String, String>): Map<String, String> =
        headers.filter { (name, value) -> FORWARDED.any { it.equals(name, ignoreCase = true) } && value.all { it == '\t' || it in ' '..'~' } }

    /** The provider's response headers the page sees (`PASSED` only), each name's values joined as HTTP joins them. */
    fun passed(headers: Map<String, List<String>>): Map<String, String> {
        val out = LinkedHashMap<String, String>()
        for ((name, values) in headers) {
            if (name.lowercase() !in PASSED || values.isEmpty()) continue
            out[name] = values.joinToString(", ")
        }
        return out
    }

    /**
     * The status the page sees. WebResourceResponse refuses a 3xx and anything outside 100–599
     * (an answer that wasn't HTTP: the connection's -1), so a 304 becomes 200 (with an empty body)
     * and the rest 502. The real code always travels in `X-Lablo-Status`.
     */
    fun pageStatus(code: Int): Int = when {
        code == 304 -> 200
        code !in 100..599 || code in 300..399 -> 502
        else -> code
    }

    /** The reason phrase WebResourceResponse takes: printable ASCII and not empty (HTTP/2 sends none). */
    fun reason(code: Int, message: String?): String =
        if (!message.isNullOrEmpty() && message.all { it in ' '..'~' }) message else if (pageStatus(code) in 200..299) "OK" else "Error"

    /** The answer's MIME type without its parameters; a provider that names none sends bytes. */
    fun mimeOf(contentType: String?): String =
        contentType?.substringBefore(';')?.trim()?.ifEmpty { null } ?: "application/octet-stream"

    /** The charset the answer names (`; charset=utf-8`), or `null`. */
    fun charsetOf(contentType: String?): String? =
        contentType?.split(';')?.drop(1)?.map { it.trim() }?.firstOrNull { it.startsWith("charset=", ignoreCase = true) }
            ?.substringAfter('=')?.trim()?.trim('"')?.ifEmpty { null }
}
