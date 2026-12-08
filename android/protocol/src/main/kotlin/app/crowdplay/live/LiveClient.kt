package app.crowdplay.live

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.util.concurrent.TimeUnit
import kotlin.math.min
import kotlin.random.Random

/** Where the guest token lives between launches (SharedPreferences on Android, memory in tests). */
interface TokenStore {
    var token: String?
}

class MemoryTokenStore(override var token: String? = null) : TokenStore

/**
 * One WebSocket to one room, reconnecting with jittered backoff, exactly like the web client.
 * State is a [StateFlow]; one-shot moments (eliminated, GO!, wall hit…) come out of [fx].
 */
class LiveClient(
    private val serverUrl: String,
    private val tokens: TokenStore,
    private val scope: CoroutineScope,
    private val name: () -> String? = { null },
    private val http: OkHttpClient = defaultHttp,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private val _state = MutableStateFlow(Reducer.initial("LIVE"))
    val state: StateFlow<LiveState> = _state.asStateFlow()

    private val _fx = MutableSharedFlow<Fx>(extraBufferCapacity = 64)
    val fx: SharedFlow<Fx> = _fx.asSharedFlow()

    private var ws: WebSocket? = null
    private var room: String = "LIVE"
    private var running = false
    private var attempt = 0
    private var reconnectJob: Job? = null
    private var generation = 0

    /** Round-trip time of the last ping, ms. */
    val rtt = MutableStateFlow<Int?>(null)

    fun start(room: String) {
        if (running && room == this.room) return
        stop()
        this.room = room.uppercase()
        _state.value = Reducer.initial(this.room)
        running = true
        attempt = 0
        connect()
    }

    fun stop() {
        running = false
        reconnectJob?.cancel()
        generation++
        ws?.close(1000, "bye")
        ws = null
    }

    /** Stops only if still in [room]: a screen leaving must not close the room the next screen opened. */
    fun leave(room: String) {
        if (this.room == room.uppercase()) stop()
    }

    private fun connect() {
        val gen = ++generation
        val url = serverUrl.trimEnd('/').toHttpUrl().newBuilder()
            .addPathSegment("ws")
            .addQueryParameter("room", room)
            .apply {
                val t = tokens.token
                if (t != null) addQueryParameter("token", t) else name()?.let { addQueryParameter("name", it) }
            }
            .build()
        _state.value = _state.value.copy(status = Status.CONNECTING)
        // OkHttp wants http(s) URLs for WebSockets and upgrades them itself.
        ws = http.newWebSocket(Request.Builder().url(url).build(), object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                if (gen != generation) return
                attempt = 0
                ping()
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (gen != generation) return
                val m = runCatching { Json.parseToJsonElement(text) as? JsonObject }.getOrNull() ?: return
                handle(m)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = closed(gen)

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = closed(gen)
        })
    }

    private fun handle(m: JsonObject) {
        when (m.str("t")) {
            "token" -> m.str("token")?.let { tokens.token = it }
            "pong" -> m.long("id")?.let { rtt.value = (clock() - it).toInt() }
        }
        val at = clock()
        var fx: List<Fx> = emptyList()
        synchronized(this) {
            val step = Reducer.reduce(_state.value, m, at)
            _state.value = step.state
            fx = step.fx
        }
        fx.forEach { _fx.tryEmit(it) }
    }

    private fun closed(gen: Int) {
        if (gen != generation) return
        _state.value = _state.value.copy(status = Status.CLOSED)
        if (!running) return
        val delayMs = (min(8000.0, 500.0 * (1 shl min(attempt++, 5))) * (0.5 + Random.nextDouble())).toLong()
        reconnectJob?.cancel()
        reconnectJob = scope.launch {
            delay(delayMs)
            if (running && gen == generation) connect()
        }
    }

    private fun send(build: () -> JsonObject): Boolean {
        val s = ws ?: return false
        if (_state.value.status != Status.OPEN) return false
        return s.send(build().toString())
    }

    private fun ping() = send { buildJsonObject { put("t", "ping"); put("id", clock()) } }

    private fun update(f: (LiveState) -> LiveState) = synchronized(this) { _state.value = f(_state.value) }

    /** Quiz choice or press-first tap (choice 0). */
    fun answer(round: Int, choice: Int) {
        update { Reducer.answered(it, round, choice) }
        send { buildJsonObject { put("t", "answer"); put("r", round); put("c", choice) } }
    }

    /** Last One Standing: a tap on the reaction button, or a pick in a match stage. */
    fun tap(stage: Int, choice: Int) {
        update { Reducer.tapped(it, stage, choice) }
        send { buildJsonObject { put("t", "sv"); put("s", stage); put("c", choice) } }
    }

    /** Crowd vs Host: -1 left, 0 stay, 1 right. */
    fun vote(dir: Int) {
        update { Reducer.voted(it, dir) }
        send { buildJsonObject { put("t", "cv"); put("c", dir) } }
    }

    /** The Million Button: finger down / finger up. */
    fun hold(down: Boolean) {
        if (_state.value.hd?.pressing == down) return
        update { Reducer.pressed(it, down) }
        send { buildJsonObject { put("t", "hd"); put("c", if (down) 1 else 0) } }
    }

    fun dismiss(key: Int) = update { Reducer.dismiss(it, key) }

    fun measure() = ping()

    companion object {
        val defaultHttp: OkHttpClient by lazy {
            OkHttpClient.Builder()
                .pingInterval(20, TimeUnit.SECONDS)
                // A sleeping free-tier server can take ~50 s to wake up.
                .connectTimeout(60, TimeUnit.SECONDS)
                .readTimeout(0, TimeUnit.MILLISECONDS)
                .build()
        }
    }
}
