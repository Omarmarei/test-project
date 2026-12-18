package net.lablo.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

/** The native network route's rules (RELAY step 101b): run on the JVM by `:app:testDebugUnitTest`. */
class NetRulesTest {
    @Test
    fun opensHttpAndHttpsAddresses() {
        assertEquals("http://127.0.0.1:8080/get.php?type=m3u_plus", NetRules.target("http://127.0.0.1:8080/get.php?type=m3u_plus").toString())
        assertEquals("https://provider.example/epg.xml.gz", NetRules.target("https://provider.example/epg.xml.gz").toString())
        // A scheme typed in capitals is still http.
        assertNotNull(NetRules.target("HTTP://provider.example/list.m3u"))
    }

    @Test
    fun refusesEveryOtherAddress() {
        for (address in listOf(
            null,
            "",
            "provider.example/list.m3u",
            "file:///data/data/net.lablo.player/shared_prefs/x.xml",
            "jar:file:///sdcard/x.jar!/a",
            "ftp://provider.example/list.m3u",
            "http://",
            "http:///list.m3u",
            "not a link",
            // The shell's own host: its assets and this route (step 101d).
            "https://appassets.androidplatform.net/net/?u=http%3A%2F%2Fp.example%2F",
            "http://APPASSETS.androidplatform.net/assets/web/index.html",
            // Java's parser takes these; OkHttp's would throw on them, on WebView's thread.
            "http://exa mple.com/list.m3u",
            "http://p.example:99999/list.m3u",
        )) {
            assertNull("opened $address", NetRules.target(address))
        }
    }

    @Test
    fun forwardsValidatorsRangeAcceptAndTheUserAgent() {
        val headers = mapOf(
            "if-none-match" to "\"abc\"",
            "If-Modified-Since" to "Thu, 01 Jan 2026 00:00:00 GMT",
            "RANGE" to "bytes=0-",
            "Accept" to "*/*",
            "Cookie" to "session=1",
            "User-Agent" to "WebView",
            "Origin" to "https://appassets.androidplatform.net",
            "Referer" to "https://appassets.androidplatform.net/assets/web/index.html",
        )
        assertEquals(
            mapOf(
                "if-none-match" to "\"abc\"",
                "If-Modified-Since" to "Thu, 01 Jan 2026 00:00:00 GMT",
                "RANGE" to "bytes=0-",
                "Accept" to "*/*",
                "User-Agent" to "WebView",
            ),
            NetRules.forwarded(headers),
        )
        // A value OkHttp would refuse is left out, not sent and not a failure.
        assertEquals(mapOf("Accept" to "*/*\t"), NetRules.forwarded(mapOf("If-None-Match" to "\"v\u00e9\"", "Range" to "bytes=0-\u0001", "Accept" to "*/*\t")))
    }

    @Test
    fun keepsRealStatusesTurnsA304Into200AndTheRestInto502() {
        for (code in listOf(100, 200, 206, 299, 400, 404, 451, 500, 503, 599)) assertEquals("status $code", code, NetRules.pageStatus(code))
        assertEquals(200, NetRules.pageStatus(304))
        for (code in listOf(-1, 0, 99, 300, 301, 302, 303, 307, 308, 399, 600)) assertEquals("status $code", 502, NetRules.pageStatus(code))
    }

    @Test
    fun passesOnlyTheHeadersThePageReadsNeverOnesThatActOnOurOrigin() {
        val passed = NetRules.passed(
            mapOf(
                "ETag" to listOf("\"v2\""),
                "Last-Modified" to listOf("Thu, 01 Jan 2026 00:00:00 GMT"),
                "content-length" to listOf("1234"),
                "Content-Range" to listOf("bytes 0-99/1234"),
                "Cache-Control" to listOf("no-cache", "max-age=0"),
                "Retry-After" to listOf("30"),
                // Served on the app's own origin, these would act on it: wipe its storage, set its
                // cookies, preload, reload, or widen what it may load.
                "Clear-Site-Data" to listOf("\"storage\""),
                "Set-Cookie" to listOf("PHPSESSID=1"),
                "Link" to listOf("<https://p.example/x.js>; rel=preload"),
                "Refresh" to listOf("0; url=https://p.example/"),
                "Content-Security-Policy" to listOf("default-src *"),
                "Access-Control-Allow-Origin" to listOf("*"),
                "Service-Worker-Allowed" to listOf("/"),
                "Timing-Allow-Origin" to listOf("*"),
                // The connection's own, the type (the MIME type carries it), and ours.
                "Connection" to listOf("keep-alive"),
                "Transfer-Encoding" to listOf("chunked"),
                "Content-Type" to listOf("audio/x-mpegurl"),
                "X-Lablo-Status" to listOf("200"),
                "x-lablo-error" to listOf("net"),
                "Server" to listOf("nginx"),
                "Age" to emptyList(),
            ),
        )
        assertEquals(
            mapOf(
                "ETag" to "\"v2\"",
                "Last-Modified" to "Thu, 01 Jan 2026 00:00:00 GMT",
                "content-length" to "1234",
                "Content-Range" to "bytes 0-99/1234",
                "Cache-Control" to "no-cache, max-age=0",
                "Retry-After" to "30",
            ),
            passed,
        )
    }

    @Test
    fun givesWebViewAReasonItTakes() {
        assertEquals("Not Found", NetRules.reason(404, "Not Found"))
        // HTTP/2 sends none; WebResourceResponse refuses an empty or non-ASCII reason.
        assertEquals("OK", NetRules.reason(200, ""))
        assertEquals("OK", NetRules.reason(304, null))
        assertEquals("Error", NetRules.reason(404, "Introuvable é"))
        assertEquals("Error", NetRules.reason(500, "bad\u0007"))
    }

    @Test
    fun readsTheCharset() {
        assertEquals("utf-8", NetRules.charsetOf("audio/x-mpegurl; charset=utf-8"))
        assertEquals("ISO-8859-1", NetRules.charsetOf("text/xml;CHARSET=\"ISO-8859-1\""))
        assertNull(NetRules.charsetOf("application/json"))
        assertNull(NetRules.charsetOf(null))
        assertNull(NetRules.charsetOf("text/plain; charset="))
    }

    @Test
    fun readsTheMimeTypeWithoutItsParameters() {
        assertEquals("audio/x-mpegurl", NetRules.mimeOf("audio/x-mpegurl; charset=utf-8"))
        assertEquals("application/xml", NetRules.mimeOf(" application/xml "))
        assertEquals("application/octet-stream", NetRules.mimeOf(null))
        assertEquals("application/octet-stream", NetRules.mimeOf(""))
        assertEquals("application/octet-stream", NetRules.mimeOf("; charset=utf-8"))
    }
}
