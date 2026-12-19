package net.lablo.player

import java.io.IOException
import java.io.InputStream
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import okhttp3.Request
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

/**
 * The player's connections (RELAY step 101e): a stop ends only once the provider's connection is
 * closed (providers often allow one). Against a local provider that sends an endless live stream
 * or a short file, and notes when the socket closes on its side.
 */
class CallTrackerTest {
    private lateinit var server: ServerSocket
    /** Counts down when the provider's side of the connection sees it end. */
    private val closed = CountDownLatch(1)
    private val tracker = CallTracker()
    private val client = tracker.playerClient(NetRoute.client())

    @Before
    fun start() {
        server = ServerSocket()
        server.bind(InetSocketAddress("127.0.0.1", 0))
        thread(isDaemon = true) {
            try {
                server.accept().use { serve(it) }
            } catch (e: IOException) {
                // The test ended.
            }
        }
    }

    @After
    fun stop() = server.close()

    private fun url(path: String) = "http://127.0.0.1:${server.localPort}$path"

    /** `/live`: a TS stream with no end, 188 bytes every 5 ms. `/short`: 10 bytes, then the connection waits for a next request. */
    private fun serve(socket: Socket) {
        val input = socket.getInputStream()
        val path = readRequest(input)
        val out = socket.getOutputStream()
        try {
            if (path == "/live") {
                out.write("HTTP/1.1 200 OK\r\nContent-Type: video/mp2t\r\n\r\n".toByteArray())
                val packet = ByteArray(188) { 0x47 }
                while (true) {
                    out.write(packet)
                    out.flush()
                    Thread.sleep(5)
                }
            } else {
                out.write("HTTP/1.1 200 OK\r\nContent-Length: 10\r\n\r\n0123456789".toByteArray())
                out.flush()
                // A kept connection would sit here; a closed one ends the read.
                while (input.read() != -1) Unit
                closed.countDown()
            }
        } catch (e: IOException) {
            closed.countDown()
        }
    }

    private fun readRequest(input: InputStream): String {
        val head = StringBuilder()
        while (!head.endsWith("\r\n\r\n")) {
            val byte = input.read()
            if (byte == -1) break
            head.append(byte.toChar())
        }
        return head.split(' ').getOrElse(1) { "" }
    }

    private fun awaitOpen(expected: Int) {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(2)
        while (tracker.open() != expected && System.nanoTime() < deadline) Thread.sleep(5)
        assertEquals(expected, tracker.open())
    }

    @Test
    fun cancelAllClosesALiveStreamsSocketWhileItIsRead() {
        val response = client.newCall(Request.Builder().url(url("/live")).build()).execute()
        val body = response.body.byteStream()
        val buffer = ByteArray(1024)
        var read = 0
        while (read < 1024) read += body.read(buffer, 0, 1024 - read).also { if (it == -1) fail("the stream ended") }
        assertEquals(1, tracker.open())

        tracker.cancelAll()

        assertTrue("the provider saw its connection close", closed.await(2, TimeUnit.SECONDS))
        try {
            while (body.read(buffer) != -1) Unit
            fail("a cancelled stream went on")
        } catch (e: IOException) {
            // The read under way fails, as Media3's loader's does; it then closes the source.
        }
        response.close()
        awaitOpen(0)
    }

    @Test
    fun aCallEndsWithItsBodyAndKeepsNoConnectionOpen() {
        client.newCall(Request.Builder().url(url("/short")).build()).execute().use { response ->
            assertEquals("0123456789", response.body.string())
        }
        awaitOpen(0)
        // The pool keeps no idle connection: the provider's side ends at once.
        assertTrue("the provider saw its connection close", closed.await(2, TimeUnit.SECONDS))
    }

    @Test
    fun aCallThatFailsIsNoLongerOpen() {
        val nobody = ServerSocket().apply { bind(InetSocketAddress("127.0.0.1", 0)) }
        val port = nobody.localPort
        nobody.close()
        try {
            client.newCall(Request.Builder().url("http://127.0.0.1:$port/").build()).execute().close()
            fail("nothing listens there")
        } catch (e: IOException) {
            // Refused.
        }
        awaitOpen(0)
    }

    @Test
    fun cancelAllWithNothingOpenDoesNothing() {
        tracker.cancelAll()
        assertEquals(0, tracker.open())
    }
}
