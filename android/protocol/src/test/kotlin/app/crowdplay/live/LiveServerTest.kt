package app.crowdplay.live

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * Plays every public room on a real Crowdplay server with the same client the app uses.
 * Runs only when CROWDPLAY_SERVER is set (CI starts the server from ../server first).
 */
class LiveServerTest {
    private val server = System.getenv("CROWDPLAY_SERVER").orEmpty()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    @AfterTest
    fun tearDown() = scope.cancel()

    // A Million Button game can run 2 minutes before the next one opens, so allow a full cycle.
    private fun live(block: suspend () -> Unit) {
        if (server.isBlank()) {
            println("CROWDPLAY_SERVER not set: skipping live test")
            return
        }
        runBlocking { withTimeout(240_000) { block() } }
    }

    private fun client(room: String): LiveClient =
        LiveClient(server, MemoryTokenStore(), scope, name = { "Android test" }).also { it.start(room) }

    @Test
    fun lobbyListsEveryGame() = live {
        val rooms = Api(server).lobby()
        assertNotNull(rooms)
        assertTrue(rooms.map { it.code }.containsAll(listOf("LIVE", "SURVIVE", "STEER", "HOLD", "QUIZ")), "lobby: $rooms")
    }

    @Test
    fun lastOneStandingAcceptsATap() = live {
        val c = client("SURVIVE")
        c.state.first { it.status == Status.OPEN }
        // Wait for a stage we entered, then tap the moment it goes live.
        val go = c.state.first { s -> s.sv?.phase == "go" && s.sv.you == "alive" }.sv!!
        val choice = if (go.stageKind == "match") go.options!!.indexOf(go.target) else 0
        c.tap(go.stage!!, choice)
        val acked = c.state.first { it.sv?.ackOk != null }.sv!!
        assertEquals(true, acked.ackOk, "ack reason: ${acked.ackReason}")
        assertTrue((acked.ackMs ?: -1) >= 0)
        c.stop()
    }

    @Test
    fun crowdVoteMovesTheRunner() = live {
        val c = client("STEER")
        c.state.first { it.cr?.phase == "vote" }
        c.vote(1)
        val moved = c.state.first { it.cr?.phase == "move" || it.cr?.phase == "end" }
        assertNotNull(moved.cr?.last ?: moved.cr?.winner)
        c.stop()
    }

    @Test
    fun millionButtonPressAndRelease() = live {
        val c = client("HOLD")
        c.state.first { it.hd?.phase == "ready" }
        c.hold(true)
        c.state.first { it.hd?.you == "in" }
        c.hold(false)
        val out = c.state.first { it.hd?.you == "out" }.hd!!
        assertNotNull(out.resultPlace)
        c.stop()
    }

    @Test
    fun quizAnswerIsAcknowledged() = live {
        val c = client("QUIZ")
        val q = c.state.first { it.phase == "question" && it.round != null }
        val r = q.round!!
        c.answer(r.r, if (r.kind == "quiz") 0 else 0)
        val ack = c.state.first { it.ack?.r == r.r }.ack!!
        // A press-first round answered before GO is a false start, which is still a valid server reply.
        assertTrue(ack.ok || ack.reason == "false_start", "ack: $ack")
        c.stop()
    }
}
