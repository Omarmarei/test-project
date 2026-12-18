package net.lablo.player

import java.io.ByteArrayInputStream
import java.io.InputStream
import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient
import okhttp3.Request

/** One answer of the route, which `MainActivity` hands to the WebView as a `WebResourceResponse`. */
internal class RouteAnswer(
    val status: Int,
    val reason: String,
    val mime: String,
    val charset: String?,
    val headers: Map<String, String>,
    val body: InputStream,
)

/**
 * The native network route (`/net/?u=<address>`, ADR-020 decision 3; RELAY step 101d): a provider's
 * lists, guides, pictures, probes and subtitles, fetched with OkHttp for a page that can't fetch
 * them itself. Free of Android classes, so the JVM tests run it against a local server.
 *
 * - **GET and HEAD only** (the licence's reachability check asks a server's root by HEAD); an
 *   address that isn't http or https, or is the shell's own host, is refused (`X-Lablo-Error: refused`).
 * - **Redirects** are followed here, across schemes too, up to OkHttp's 20 (Chromium's limit);
 *   `X-Lablo-Final-Url` names the last address.
 * - **The status:** `X-Lablo-Status` carries the provider's code; a 304 comes back as 200 with an
 *   empty body (WebView refuses a 3xx). A failure of the route itself (no connection, a broken
 *   answer, too many redirects) is a 502 with `X-Lablo-Error: net`, never with `X-Lablo-Status`, so
 *   the page can't take it for a provider's own 502.
 * - **The body is streamed:** the WebView reads the provider's stream as the page reads, so one
 *   slow reader holds a few socket buffers, never the whole answer. The page's own limits
 *   (`download-limits.ts`: 3 minutes of silence, 20 of waiting, 512 MB) end a download first:
 *   when the page cancels, the WebView closes the stream and OkHttp the connection. The read
 *   timeout here (4 minutes) only frees a request the page has already given up on.
 * - **Compression:** OkHttp asks for gzip and unpacks it, as the TVs' engines do, so the page
 *   sees the same bytes; a body the provider packed without saying so (`application/gzip`) stays
 *   packed for the page to open, as on the TVs.
 */
internal class NetRoute(private val client: OkHttpClient, private val userAgent: String?) {
    fun answer(method: String, address: String?, requestHeaders: Map<String, String>): RouteAnswer {
        if (method != "GET" && method != "HEAD") return failure(405, "method", "only GET and HEAD")
        val url = NetRules.target(address) ?: return failure(400, "refused", "not an http or https address")
        // Everything that can throw, inside: an exception on WebView's thread would end the app.
        val response = try {
            val request = Request.Builder().url(url).method(method, null)
            val forwarded = NetRules.forwarded(requestHeaders)
            for ((name, value) in forwarded) request.header(name, value)
            if (userAgent != null && forwarded.keys.none { it.equals("User-Agent", ignoreCase = true) }) request.header("User-Agent", userAgent)
            client.newCall(request.build()).execute()
        } catch (e: Exception) {
            return failure(502, "net", "net-error: ${e.javaClass.simpleName}")
        }
        val code = response.code
        // As the provider wrote the names (`toMultimap` would lower their case).
        val provided = LinkedHashMap<String, MutableList<String>>()
        for ((name, value) in response.headers) provided.getOrPut(name) { ArrayList() }.add(value)
        val headers = LinkedHashMap(NetRules.passed(provided))
        headers[NetRules.STATUS] = code.toString()
        headers[NetRules.FINAL_URL] = response.request.url.toString()
        val contentType = response.header("Content-Type")
        val body: InputStream = if (code == 304) {
            response.close()
            ByteArrayInputStream(ByteArray(0))
        } else {
            response.body.byteStream()
        }
        return RouteAnswer(NetRules.pageStatus(code), NetRules.reason(code, response.message), NetRules.mimeOf(contentType), NetRules.charsetOf(contentType), headers, body)
    }

    private fun failure(code: Int, error: String, text: String) = RouteAnswer(
        code,
        if (code == 405) "Method Not Allowed" else if (code == 400) "Bad Request" else "Bad Gateway",
        "text/plain",
        "utf-8",
        mapOf(NetRules.ERROR to error),
        ByteArrayInputStream(text.toByteArray()),
    )

    companion object {
        /** Past the page's own silence limit (`DOWNLOAD_LIMITS.silentMs`, 3 minutes), which ends a download first. */
        const val READ_TIMEOUT_S = 240L
        const val CONNECT_TIMEOUT_S = 30L

        /** The app's one client: its connection pool and threads serve every request of the route. */
        fun client(): OkHttpClient = OkHttpClient.Builder()
            .followRedirects(true)
            .followSslRedirects(true)
            .connectTimeout(CONNECT_TIMEOUT_S, TimeUnit.SECONDS)
            .readTimeout(READ_TIMEOUT_S, TimeUnit.SECONDS)
            .writeTimeout(CONNECT_TIMEOUT_S, TimeUnit.SECONDS)
            .build()
    }
}
