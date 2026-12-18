package net.lablo.player

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.Executors
import java.util.zip.GZIPOutputStream
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

/**
 * The network route with OkHttp (RELAY step 101d, ADR-020 decision 3) against a local provider:
 * what the WebView gets for an answer, a 304, redirects, errors, packed bodies, a cut body and a
 * slow one. Run on the JVM by `:app:testDebugUnitTest` (CI job `android`).
 */
class NetRouteTest {
    private lateinit var server: HttpServer
    /** Each request the provider saw: its method, path and headers (names in lower case). */
    private val seen = ConcurrentLinkedQueue<Triple<String, String, Map<String, String>>>()
    private val route = NetRoute(NetRoute.client(), "Lablo-Test-WebView")
    private val gzipped = gzip("hello hello")

    private fun base() = "http://127.0.0.1:${server.address.port}"

    @Before
    fun start() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.executor = Executors.newCachedThreadPool()
        server.createContext("/") { exchange ->
            try {
                handle(exchange)
            } finally {
                exchange.close()
            }
        }
        server.start()
    }

    @After
    fun stop() = server.stop(0)

    private fun handle(ex: HttpExchange) {
        val headers = ex.requestHeaders.entries.associate { (name, values) -> name.lowercase() to values.joinToString(", ") }
        seen.add(Triple(ex.requestMethod, ex.requestURI.path, headers))
        val path = ex.requestURI.path
        when {
            path == "/list.m3u" -> {
                if (headers["if-none-match"] == "\"v2\"") return ex.sendResponseHeaders(304, -1)
                ex.responseHeaders.add("ETag", "\"v2\"")
                ex.responseHeaders.add("Set-Cookie", "PHPSESSID=1")
                ex.responseHeaders.add("X-Lablo-Status", "999")
                ex.responseHeaders.add("Clear-Site-Data", "\"storage\"")
                ex.responseHeaders.add("Content-Type", "audio/x-mpegurl; charset=utf-8")
                if (ex.requestMethod == "HEAD") return ex.sendResponseHeaders(200, -1)
                send(ex, 200, "#EXTM3U\n".toByteArray())
            }
            path.startsWith("/hop/") -> {
                val left = path.removePrefix("/hop/").toInt()
                if (left == 0) return send(ex, 200, "end".toByteArray())
                ex.responseHeaders.add("Location", "/hop/${left - 1}")
                send(ex, 302, ByteArray(0))
            }
            path == "/loop" -> {
                ex.responseHeaders.add("Location", "/loop")
                send(ex, 302, ByteArray(0))
            }
            path == "/nolocation" -> send(ex, 302, "x".toByteArray())
            path == "/missing" -> send(ex, 404, "gone".toByteArray())
            path == "/gzip" -> {
                if (headers["accept-encoding"]?.contains("gzip") != true) return send(ex, 200, "hello hello".toByteArray())
                ex.responseHeaders.add("Content-Encoding", "gzip")
                send(ex, 200, gzipped)
            }
            path == "/raw.gz" -> {
                ex.responseHeaders.add("Content-Type", "application/gzip")
                send(ex, 200, gzipped)
            }
            path == "/cut" -> {
                // Declares 100 bytes, sends 50, then closes the connection.
                ex.sendResponseHeaders(200, 100)
                ex.responseBody.write(ByteArray(50) { 'a'.code.toByte() })
                ex.responseBody.flush()
                ex.close()
            }
            path == "/slow" -> {
                ex.sendResponseHeaders(200, 0)
                ex.responseBody.write("first".toByteArray())
                ex.responseBody.flush()
                Thread.sleep(SLOW_MS)
                ex.responseBody.write("last".toByteArray())
            }
            else -> send(ex, 500, ByteArray(0))
        }
    }

    private fun send(ex: HttpExchange, code: Int, body: ByteArray) {
        ex.sendResponseHeaders(code, if (body.isEmpty()) -1 else body.size.toLong())
        if (body.isNotEmpty()) ex.responseBody.write(body)
    }

    private fun get(path: String, headers: Map<String, String> = emptyMap()) = route.answer("GET", base() + path, headers)

    private fun RouteAnswer.text() = body.use { String(it.readBytes()) }

    @Test
    fun streamsTheAnswerWithTheProvidersHeadersAndOurs() {
        val answer = get("/list.m3u", mapOf("If-None-Match" to "\"v1\"", "Cookie" to "a=1", "User-Agent" to "WebView 66", "Referer" to "https://appassets.androidplatform.net/"))
        assertEquals(200, answer.status)
        assertEquals("OK", answer.reason)
        assertEquals("audio/x-mpegurl", answer.mime)
        assertEquals("utf-8", answer.charset)
        // (The JDK's server writes it `Etag`; header names have no case.)
        assertEquals("\"v2\"", answer.headers.entries.single { it.key.equals("ETag", ignoreCase = true) }.value)
        // The provider's own `X-Lablo-Status` is replaced; its cookie and type stay here.
        assertEquals("200", answer.headers[NetRules.STATUS])
        assertEquals(base() + "/list.m3u", answer.headers[NetRules.FINAL_URL])
        // Served on the app's own origin, `Clear-Site-Data` would wipe its storage.
        assertFalse(answer.headers.keys.any { it.equals("Set-Cookie", true) || it.equals("Content-Type", true) || it.equals("Clear-Site-Data", true) })
        assertNull(answer.headers[NetRules.ERROR])
        assertEquals("#EXTM3U\n", answer.text())
        val asked = seen.single().third
        assertEquals("\"v1\"", asked["if-none-match"])
        assertEquals("WebView 66", asked["user-agent"])
        assertNull(asked["cookie"])
        assertNull(asked["referer"])
    }

    @Test
    fun aHeaderValueOkHttpWouldRefuseIsLeftOutNotAFailure() {
        val answer = get("/list.m3u", mapOf("If-None-Match" to "\"v\u00e9\"", "Accept" to "*/*"))
        assertEquals(200, answer.status)
        assertEquals("#EXTM3U\n", answer.text())
        val asked = seen.single().third
        assertNull(asked["if-none-match"])
        assertEquals("*/*", asked["accept"])
    }

    @Test
    fun sendsTheWebViewsUserAgentWhenThePageNamedNone() {
        get("/list.m3u").text()
        assertEquals("Lablo-Test-WebView", seen.single().third["user-agent"])
    }

    @Test
    fun a304ComesBackAs200WithItsStatusInTheHeaderAndNoBody() {
        val answer = get("/list.m3u", mapOf("If-None-Match" to "\"v2\""))
        assertEquals(200, answer.status)
        assertEquals("304", answer.headers[NetRules.STATUS])
        assertEquals("", answer.text())
    }

    @Test
    fun followsRedirectsAndNamesTheLastAddress() {
        val answer = get("/hop/3")
        assertEquals(200, answer.status)
        assertEquals("200", answer.headers[NetRules.STATUS])
        assertEquals(base() + "/hop/0", answer.headers[NetRules.FINAL_URL])
        assertEquals("end", answer.text())
        assertEquals(listOf("/hop/3", "/hop/2", "/hop/1", "/hop/0"), seen.map { it.second })
    }

    @Test
    fun keepsAnErrorStatusAndItsBody() {
        val answer = get("/missing")
        assertEquals(404, answer.status)
        assertEquals("404", answer.headers[NetRules.STATUS])
        assertEquals("gone", answer.text())
    }

    @Test
    fun aRedirectWithNowhereToGoIs502WithItsRealCode() {
        val answer = get("/nolocation")
        assertEquals(502, answer.status)
        assertEquals("302", answer.headers[NetRules.STATUS])
        assertNull(answer.headers[NetRules.ERROR])
    }

    @Test
    fun theRoutesOwnFailuresCarryAnErrorAndNoStatus() {
        val closed = ServerSocket(0).use { it.localPort }
        val refused = route.answer("GET", "http://127.0.0.1:$closed/list.m3u", emptyMap())
        assertEquals(502, refused.status)
        assertEquals("net", refused.headers[NetRules.ERROR])
        assertNull(refused.headers[NetRules.STATUS])
        assertEquals("net-error: ConnectException", refused.text())

        val looping = get("/loop")
        assertEquals(502, looping.status)
        assertEquals("net", looping.headers[NetRules.ERROR])

        for (address in listOf("ftp://127.0.0.1/list.m3u", "file:///data/x", "https://appassets.androidplatform.net/assets/web/index.html", null)) {
            val answer = route.answer("GET", address, emptyMap())
            assertEquals("$address", 400, answer.status)
            assertEquals("$address", "refused", answer.headers[NetRules.ERROR])
        }
        val posted = route.answer("POST", base() + "/list.m3u", emptyMap())
        assertEquals(405, posted.status)
        assertEquals("method", posted.headers[NetRules.ERROR])
        // None of those reached the provider but the loop's.
        assertTrue(seen.all { it.second == "/loop" })
    }

    @Test
    fun answersAHeadWithNoBody() {
        val answer = route.answer("HEAD", base() + "/list.m3u", emptyMap())
        assertEquals(200, answer.status)
        assertEquals("", answer.text())
        assertEquals("HEAD", seen.single().first)
    }

    @Test
    fun unpacksTheGzipItAskedForAndLeavesAPackedFileAsItCame() {
        val packed = get("/gzip")
        assertEquals("hello hello", packed.text())
        assertFalse(packed.headers.keys.any { it.equals("Content-Encoding", true) })
        assertEquals("gzip", seen.single().third["accept-encoding"])

        val raw = get("/raw.gz")
        assertEquals("application/gzip", raw.mime)
        assertArrayEquals(gzipped, raw.body.use { it.readBytes() })
    }

    @Test
    fun aBodyCutShortFailsAsItIsRead() {
        val answer = get("/cut")
        assertEquals(200, answer.status)
        try {
            answer.body.use { it.readBytes() }
            fail("a cut body read whole")
        } catch (expected: IOException) {
            // As a TV's fetch fails mid-body: the page's reader rejects.
        }
    }

    @Test
    fun answersAsSoonAsTheHeadersComeAndStreamsTheRest() {
        val started = System.nanoTime()
        val answer = get("/slow")
        val waitedMs = (System.nanoTime() - started) / 1_000_000
        assertTrue("answered after $waitedMs ms", waitedMs < SLOW_MS / 2)
        val first = ByteArray(5)
        var read = 0
        while (read < first.size) read += answer.body.read(first, read, first.size - read)
        assertEquals("first", String(first))
        assertEquals("last", answer.text())
    }

    private companion object {
        const val SLOW_MS = 2_000L

        fun gzip(text: String): ByteArray {
            val out = ByteArrayOutputStream()
            GZIPOutputStream(out).use { it.write(text.toByteArray()) }
            return out.toByteArray()
        }
    }
}
