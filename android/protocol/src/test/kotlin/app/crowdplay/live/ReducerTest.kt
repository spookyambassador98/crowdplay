package app.crowdplay.live

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ReducerTest {
    private fun j(s: String) = Json.parseToJsonElement(s) as JsonObject

    private fun fold(vararg frames: String, room: String = "LIVE"): Step {
        var step = Step(Reducer.initial(room))
        val fx = mutableListOf<Fx>()
        frames.forEachIndexed { i, f ->
            step = Reducer.reduce(step.state, j(f), 1_000_000L + i * 100)
            fx += step.fx
        }
        return Step(step.state, fx)
    }

    private val hello = """{"t":"hello","room":"LIVE","show":2,"roundsInShow":1,"phase":"idle","serverNow":1000500,
        "round":null,"lb":{"t":"lb","v":3,"top":[{"id":"a","n":"Ann","s":900,"b":null}],"players":61,"viewers":61,"answers":0,"ts":1},
        "bots":60,"roundsPerShow":6,"sv":null,"cr":null,"hd":null,"you":{"id":"me","name":"Rauf","score":0,"rank":2,"streak":0}}"""

    @Test
    fun helloSetsRoomYouAndClockOffset() {
        val s = fold(hello).state
        assertEquals(Status.OPEN, s.status)
        assertEquals("idle", s.phase)
        assertEquals(2, s.show)
        assertEquals("Rauf", s.you?.name)
        assertEquals(500, s.offset)
        assertEquals(61, s.lb?.viewers)
    }

    @Test
    fun quizRoundAckAndReveal() {
        val step = fold(
            hello,
            """{"t":"round","r":7,"kind":"quiz","q":"2+2?","choices":["3","4","5","6"],"startedAt":1000500,"endsAt":1010500,"windowMs":10000}""",
        )
        assertEquals("question", step.state.phase)
        // endsAt is server time; the client stores it on its own clock.
        assertEquals(1_010_000L, step.state.round?.endsAtLocal)
        val answered = Reducer.answered(step.state, 7, 1)
        val acked = Reducer.reduce(answered, j("""{"t":"ack","r":7,"ok":true,"correct":true,"points":840,"score":840,"rank":1,"streak":1,"ms":1200}"""), 0)
        assertEquals(1, acked.state.ack?.choice)
        assertEquals(840, acked.state.you?.score)
        assertTrue(acked.fx.single() is Fx.Answered)
        val rev = Reducer.reduce(acked.state, j("""{"t":"reveal","r":7,"kind":"quiz","answer":1,"counts":[1,40,3,2],"answered":46,"falseStarts":0,"fastest":[{"n":"Ann","ms":900}]}"""), 0)
        assertEquals("reveal", rev.state.phase)
        assertEquals(Fx.Revealed(true), rev.fx.single())
    }

    @Test
    fun buzzGoesArmedThenGo() {
        val s = fold(hello, """{"t":"round","r":8,"kind":"buzz","q":null,"choices":null,"startedAt":1,"endsAt":null,"windowMs":3000}""", """{"t":"go","r":8,"ts":5}""")
        assertEquals("question", s.state.phase)
        assertNotNull(s.state.goAt)
        assertTrue(Fx.Go in s.fx)
    }

    @Test
    fun survivalFullStage() {
        val s = fold(
            hello,
            """{"t":"sv_start","g":3,"entrants":1001,"startsIn":4000}""",
            """{"t":"sv_you","g":3,"s":0,"alive":true,"ms":null}""",
            """{"t":"sv_stage","g":3,"s":1,"kind":"match","alive":1001,"entrants":1001}""",
            """{"t":"sv_go","g":3,"s":1,"target":{"shape":"circle","color":"hot"},"options":[{"shape":"circle","color":"sky"},{"shape":"circle","color":"hot"},{"shape":"square","color":"hot"},{"shape":"diamond","color":"sun"}],"windowMs":2000}""",
            """{"t":"sv_ack","g":3,"s":1,"ok":true,"ms":612}""",
            """{"t":"sv_result","g":3,"s":1,"kind":"match","before":1001,"alive":480,"out":521,"cutMs":980,"replay":false,"fastest":[{"n":"Zed","ms":301}],"answer":1}""",
            """{"t":"sv_you","g":3,"s":1,"alive":true,"ms":612,"left":480}""",
        )
        val sv = s.state.sv!!
        assertEquals("survival", s.state.phase)
        assertEquals("alive", sv.you)
        assertEquals(480, sv.alive)
        assertEquals(4, sv.options?.size)
        assertEquals(612, sv.ackMs)
        assertTrue(s.fx.any { it is Fx.Survived })
        assertTrue(s.fx.none { it is Fx.Eliminated })

        val out = Reducer.reduce(s.state, j("""{"t":"sv_you","g":3,"s":2,"alive":false,"place":300,"of":1001,"ms":null,"reason":"false_start"}"""), 0)
        assertEquals("out", out.state.sv?.you)
        assertEquals(300, out.state.sv?.outPlace)
        assertEquals(Fx.Eliminated("false_start", 300), out.fx.single())
    }

    @Test
    fun framesFromAnOldGameAreIgnored() {
        val s = fold(hello, """{"t":"sv_start","g":3,"entrants":10,"startsIn":4000}""", """{"t":"sv_stage","g":2,"s":5,"kind":"reaction","alive":2}""")
        assertEquals("intro", s.state.sv?.phase)
    }

    @Test
    fun crowdVoteMoveAndEnd() {
        val view = """{"step":0,"lane":1,"lives":3,"coins":0,"rows":[{"r":1,"cells":[0,1,2],"host":[1]}]}"""
        val s = fold(
            hello,
            """{"t":"cr_start","g":1,"lanes":3,"steps":24,"lives":3,"sims":900,"startsIn":4000,"view":$view}""",
            """{"t":"cr_vote","g":1,"endsIn":1700,"windowMs":1700,"view":$view}""",
            """{"t":"cr_trap","g":1,"row":1,"lane":1,"view":$view}""",
            """{"t":"cr_move","g":1,"dir":1,"tally":[10,20,300],"hit":false,"coin":true,"view":{"step":1,"lane":2,"lives":3,"coins":1,"rows":[]}}""",
        )
        val cr = s.state.cr!!
        assertEquals("move", cr.phase)
        assertEquals(2, cr.view.lane)
        assertTrue(cr.view.rows.isEmpty())
        assertEquals(1, cr.trapRow)
        assertTrue(s.fx.contains(Fx.Moved(hit = false, coin = true)))
        val end = Reducer.reduce(s.state, j("""{"t":"cr_end","g":1,"winner":"crowd","coins":5,"steps":24,"lives":2,"traps":4}"""), 0)
        assertEquals(Fx.CrowdEnd(true), end.fx.single())
    }

    @Test
    fun holdPressGoLetGo() {
        var s = fold(hello, """{"t":"hd_start","g":4,"readyIn":6000,"sims":500}""").state
        s = Reducer.pressed(s, true)
        s = Reducer.reduce(s, j("""{"t":"hd_you","g":4,"in":true}"""), 0).state
        s = Reducer.reduce(s, j("""{"t":"hd_go","g":4,"entrants":501}"""), 10).state
        assertEquals("live", s.hd?.phase)
        assertEquals("in", s.hd?.you)
        val d = Reducer.reduce(s, j("""{"t":"hd_distract","g":4,"kind":"fake_end"}"""), 20)
        assertEquals(Fx.Distraction("fake_end"), d.fx.single())
        val out = Reducer.reduce(d.state, j("""{"t":"hd_you","g":4,"in":false,"ms":15300,"place":12,"of":501}"""), 30)
        assertEquals("out", out.state.hd?.you)
        assertEquals(12, out.state.hd?.resultPlace)
        val end = Reducer.reduce(out.state, j("""{"t":"hd_end","g":4,"winners":[{"id":"me","n":"Rauf","sim":false}],"shared":1,"ms":60000,"entrants":501}"""), 40)
        assertEquals(Fx.HoldEnd(true), end.fx.single())
        assertNull(end.state.hd?.distraction)
    }

    @Test
    fun newShowResetsScore() {
        val s = fold(hello, """{"t":"show","show":3}""")
        assertEquals(3, s.state.show)
        assertEquals(0, s.state.you?.score)
        assertTrue(Fx.NewShow in s.fx)
    }
}
