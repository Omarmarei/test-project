package net.lablo.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The shell's rules for the page and its bridge (RELAY step 101c): run on the JVM by `:app:testDebugUnitTest`. */
class ShellRulesTest {
    @Test
    fun goesOnlyToOurOwnPages() {
        assertTrue(ShellRules.ownPage("https://appassets.androidplatform.net/assets/web/index.html"))
        assertTrue(ShellRules.ownPage("https://appassets.androidplatform.net/assets/web/index.html?intro=on"))
        for (url in listOf(
            null,
            "",
            "http://appassets.androidplatform.net/assets/web/index.html",
            "https://appassets.androidplatform.net/net/?u=http://provider.example/",
            "https://appassets.androidplatform.net/assetsx/a.html",
            "https://appassets.androidplatform.net/assets/../net/?u=x",
            "https://appassets.androidplatform.net.evil.example/assets/web/index.html",
            "https://evil.example/https://appassets.androidplatform.net/assets/",
            "https://provider.example/",
            "javascript:alert(1)",
            "file:///android_asset/web/index.html",
            "about:blank",
            "assets/web/index.html",
        )) {
            assertFalse(url.toString(), ShellRules.ownPage(url))
        }
    }

    @Test
    fun backIsAKeyOnlyBeforeAndroid13() {
        assertTrue(ShellRules.backIsKey(28))
        assertTrue(ShellRules.backIsKey(32))
        assertFalse(ShellRules.backIsKey(33))
        assertFalse(ShellRules.backIsKey(36))
    }

    @Test
    fun rebuildsTheWebViewThreeTimesAMinuteAtMost() {
        assertTrue(ShellRules.mayRebuild(emptyList(), 5_000))
        assertTrue(ShellRules.mayRebuild(listOf(1_000, 2_000), 3_000))
        // A third rebuild in the minute is the last: the page that keeps losing its renderer ends the app.
        assertFalse(ShellRules.mayRebuild(listOf(1_000, 2_000, 3_000), 4_000))
        assertFalse(ShellRules.mayRebuild(listOf(1_000, 2_000, 3_000), 60_999))
        // A minute after the first, it no longer counts.
        assertTrue(ShellRules.mayRebuild(listOf(1_000, 2_000, 3_000), 61_000))
        assertEquals(listOf(2_000L, 3_000L), ShellRules.recentRebuilds(listOf(1_000, 2_000, 3_000), 61_000))
    }

    @Test
    fun handsThePageAnEventByItsHandler() {
        assertEquals(
            "window.__labloShellEvent&&window.__labloShellEvent(\"keydown\",\"GoBack\")",
            ShellRules.eventScript("keydown", ShellRules.BACK_KEY),
        )
        assertEquals("window.__labloShellEvent&&window.__labloShellEvent(\"relaunch\",\"\")", ShellRules.eventScript("relaunch", ""))
    }

    @Test
    fun escapesTextThatWouldBreakTheScript() {
        assertEquals("\"a\\\"b\\\\c\"", ShellRules.jsonString("a\"b\\c"))
        assertEquals("\"\\n\\r\\t\\u0001\"", ShellRules.jsonString("\n\r\t\u0001"))
        assertEquals("\"\\u2028\\u2029\"", ShellRules.jsonString("\u2028\u2029"))
        assertEquals("\"عربي é\"", ShellRules.jsonString("عربي é"))
        assertEquals("window.__labloShellEvent&&window.__labloShellEvent(\"keyboard\",\"\\\");alert(1)//\")", ShellRules.eventScript("keyboard", "\");alert(1)//"))
    }

    @Test
    fun writesTheScreenFactsInCssPixels() {
        // A 2.625 density (a Pixel): 63 device px of status bar is 24 CSS px; the cut-out's 132 px is 50.3.
        assertEquals("{\"fontScale\":1.15,\"insets\":[24.0,0.0,50.3,0.0]}", ShellRules.metricsJson(1.15f, 2.625f, 63, 0, 132, 0))
        // No density (never on a device) counts as 1; a negative inset as none.
        assertEquals("{\"fontScale\":1.0,\"insets\":[0.0,12.0,0.0,7.0]}", ShellRules.metricsJson(1.0f, 0f, -3, 12, 0, 7))
    }

    @Test
    fun servesThePickedFileOnThePagesOwnOrigin() {
        // bridge-wire.test.ts reads these two answers with the adapter's `parsePickedFile`.
        assertEquals(
            "{\"name\":\"My \\\"list\\\".m3u\",\"size\":2048,\"url\":\"https://appassets.androidplatform.net/file/?id=a1b2\"}",
            ShellRules.pickedJson("a1b2", "My \"list\".m3u", 2048),
        )
        assertEquals("{\"name\":\"playlist.m3u\",\"size\":0,\"url\":\"https://appassets.androidplatform.net/file/?id=c3\"}", ShellRules.pickedJson("c3", " ", -1))
        assertEquals("{}", ShellRules.pickedJson(null, "x.m3u", 10))
        assertTrue(ShellRules.isPickedFile("/file/", "a1b2", "a1b2"))
        assertFalse(ShellRules.isPickedFile("/file/", "old", "a1b2"))
        assertFalse(ShellRules.isPickedFile("/file/", null, null))
        assertFalse(ShellRules.isPickedFile("/files/", "a1b2", "a1b2"))
    }

    @Test
    fun writesTheFactsThePageReads() {
        assertEquals(
            "{\"model\":\"Android TV\",\"manufacturer\":\"Google\",\"release\":\"9\",\"sdk\":28,\"build\":\"PSR1.180720.075\",\"tv\":true,\"webView\":\"com.google.android.webview 66.0.3359.158\"}",
            ShellRules.factsJson("Android TV", "Google", "9", 28, "PSR1.180720.075", true, "com.google.android.webview 66.0.3359.158"),
        )
        // Empty or missing text is left out; the number and the flag always come.
        assertEquals("{\"sdk\":36,\"tv\":false}", ShellRules.factsJson(null, "", null, 36, "", false, null))
        assertEquals("{\"model\":\"Pixel \\\"9\\\"\",\"sdk\":35,\"tv\":false}", ShellRules.factsJson("Pixel \"9\"", null, null, 35, null, false, null))
    }
}
