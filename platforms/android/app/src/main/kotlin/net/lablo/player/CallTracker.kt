package net.lablo.player

import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import okhttp3.Call
import okhttp3.ConnectionPool
import okhttp3.Dispatcher
import okhttp3.EventListener
import okhttp3.OkHttpClient

/**
 * The player's connections (RELAY step 101e): providers often allow one, so the page's `stop()` may
 * end only once the stream's connection is closed. Every call of the player's client is counted from
 * its start to its end (OkHttp's `callEnd` and `callFailed` come once its body is closed or broken),
 * and [cancelAll] closes the sockets of those still open at once, whatever thread reads them.
 *
 * Free of Android classes: the JVM tests (`CallTrackerTest`) prove the provider sees the socket close.
 */
internal class CallTracker : EventListener() {
    private val calls = ConcurrentHashMap.newKeySet<Call>()

    /** The player's calls still open. */
    fun open(): Int = calls.size

    /** Cancels every open call: OkHttp closes its socket now, and the read under way fails. */
    fun cancelAll() {
        for (call in calls) call.cancel()
    }

    override fun callStart(call: Call) {
        calls.add(call)
    }

    override fun callEnd(call: Call) {
        calls.remove(call)
    }

    override fun callFailed(call: Call, ioe: IOException) {
        calls.remove(call)
    }

    /**
     * The player's own client, from the network route's (its timeouts and redirects): a dispatcher of
     * its own, this tracker, and a pool that keeps no idle connection, so a call's end closes its socket
     * instead of leaving it open for a next request.
     */
    fun playerClient(base: OkHttpClient): OkHttpClient = base.newBuilder()
        .dispatcher(Dispatcher())
        .connectionPool(ConnectionPool(0, 1, TimeUnit.SECONDS))
        .eventListener(this)
        .build()
}
