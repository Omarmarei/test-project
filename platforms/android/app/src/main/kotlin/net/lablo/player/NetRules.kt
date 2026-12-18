package net.lablo.player

import java.net.MalformedURLException
import java.net.URL

/**
 * The native network route's rules (`/net/?u=`, ADR-020), kept free of Android classes so the
 * JVM tests (`app/src/test`, CI job `android`, RELAY step 101b) cover them.
 */
internal object NetRules {
    /** Request headers the route passes on to the provider: a refresh's validators, a seek's range. The rest stay in the WebView. */
    val FORWARDED = listOf("If-None-Match", "If-Modified-Since", "Range", "Accept")

    /**
     * The address `?u=` names, if the route may open it: http and https only. Anything else
     * (`file:`, `content:`, `jar:`, `ftp:`) would let a playlist's picture or guide address read
     * the app's own files or reach past the network.
     */
    fun target(address: String?): URL? {
        if (address == null) return null
        val url = try {
            URL(address)
        } catch (e: MalformedURLException) {
            return null
        }
        if (url.protocol != "http" && url.protocol != "https") return null
        return if (url.host.isNullOrEmpty()) null else url
    }

    /** The request headers the route forwards, matched without regard to case. */
    fun forwarded(headers: Map<String, String>): Map<String, String> =
        headers.filterKeys { name -> FORWARDED.any { it.equals(name, ignoreCase = true) } }

    /**
     * The status the page sees. WebResourceResponse refuses a 3xx (a redirect the connection did
     * not follow, such as http to another scheme) and anything outside 100–599 (an answer that
     * wasn't HTTP: the connection's -1), so those become 502. The real code always travels in
     * `X-Lablo-Status`.
     */
    fun pageStatus(code: Int): Int = if (code !in 100..599 || code in 300..399) 502 else code

    /** The answer's MIME type without its parameters; a provider that names none sends bytes. */
    fun mimeOf(contentType: String?): String =
        contentType?.substringBefore(';')?.trim()?.ifEmpty { null } ?: "application/octet-stream"
}
