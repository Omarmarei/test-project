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
        )) {
            assertNull("opened $address", NetRules.target(address))
        }
    }

    @Test
    fun forwardsOnlyValidatorsRangeAndAccept() {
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
            ),
            NetRules.forwarded(headers),
        )
    }

    @Test
    fun keepsRealStatusesAndTurnsTheRestInto502() {
        for (code in listOf(100, 200, 206, 299, 400, 404, 451, 500, 503, 599)) assertEquals("status $code", code, NetRules.pageStatus(code))
        for (code in listOf(-1, 0, 99, 300, 301, 302, 304, 307, 399, 600)) assertEquals("status $code", 502, NetRules.pageStatus(code))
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
