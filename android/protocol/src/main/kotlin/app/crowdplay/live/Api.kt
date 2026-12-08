package app.crowdplay.live

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Request

data class LobbyRoom(val code: String, val mode: String?, val viewers: Int, val players: Int, val phase: String?)

/** The few REST calls the app needs. */
class Api(private val serverUrl: String, private val http: OkHttpClient = LiveClient.defaultHttp) {
    private fun get(path: String): JsonObject? {
        val req = Request.Builder().url(serverUrl.trimEnd('/') + path).header("cache-control", "no-store").build()
        http.newCall(req).execute().use { res ->
            if (!res.isSuccessful) return null
            return Json.parseToJsonElement(res.body?.string() ?: return null) as? JsonObject
        }
    }

    /** Public rooms and who is in them right now (the game picker). */
    suspend fun lobby(): List<LobbyRoom>? = withContext(Dispatchers.IO) {
        runCatching {
            get("/api/lobby")?.arr("rooms")?.objs()?.map {
                LobbyRoom(it.str("code") ?: "", it.str("mode"), it.int("viewers") ?: 0, it.int("players") ?: 0, it.str("phase"))
            }
        }.getOrNull()
    }

    /** Renames the guest account behind [token] (the leaderboard name). */
    suspend fun rename(token: String, name: String): Boolean = withContext(Dispatchers.IO) {
        runCatching {
            val body = buildJsonObject { put("name", name) }.toString().toRequestBody("application/json".toMediaType())
            val req = Request.Builder().url(serverUrl.trimEnd('/') + "/api/me").header("authorization", "Bearer $token").patch(body).build()
            http.newCall(req).execute().use { it.isSuccessful }
        }.getOrDefault(false)
    }

    /** True once the server answers. The free host sleeps; this wakes it. */
    suspend fun health(): Boolean = withContext(Dispatchers.IO) {
        runCatching { get("/health")?.bool("ok") == true }.getOrDefault(false)
    }
}
