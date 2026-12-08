package app.crowdplay.live

/**
 * Client view of one Crowdplay room, built only from server frames.
 * Mirrors web/src/lib/useLive.ts so the phone and the site always agree.
 * All absolute times are local clock millis (System.currentTimeMillis()).
 */

enum class Status { CONNECTING, OPEN, CLOSED }

data class LbRow(val id: String, val name: String, val score: Int, val badge: String?)

data class Leaderboard(
    val version: Int,
    val top: List<LbRow>,
    val players: Int,
    val viewers: Int,
    val answers: Int,
    val svAlive: Int?,
    val svTapped: Int?,
    val crTally: List<Int>?,
    val hdHolding: Int?,
)

data class You(val id: String, val name: String, val score: Int, val rank: Int, val streak: Int)

data class RoundFrame(
    val r: Int,
    val kind: String, // quiz | buzz
    val q: String?,
    val choices: List<String>?,
    /** Local time the answer window closes (quiz), or null. */
    val endsAtLocal: Long?,
    val windowMs: Int,
)

data class Ack(
    val r: Int,
    val ok: Boolean,
    val reason: String?,
    val correct: Boolean?,
    val points: Int?,
    val score: Int?,
    val rank: Int?,
    val streak: Int?,
    val ms: Int?,
    val choice: Int?,
)

data class Fastest(val name: String, val ms: Int)

data class Reveal(
    val r: Int,
    val kind: String,
    val answer: Int?,
    val counts: List<Int>,
    val answered: Int,
    val falseStarts: Int,
    val fastest: List<Fastest>,
)

data class Glyph(val shape: String, val color: String)

data class SvResult(
    val s: Int,
    val kind: String,
    val before: Int,
    val alive: Int,
    val out: Int,
    val cutMs: Int?,
    val replay: Boolean,
    val fastest: List<Fastest>,
    val answer: Int?,
)

data class SvMine(val s: Int, val alive: Boolean, val ms: Int?, val place: Int?, val of: Int?, val reason: String?, val left: Int?)

data class Survival(
    val g: Int,
    val phase: String, // intro | armed | go | result | end
    val entrants: Int,
    val alive: Int,
    val startsAt: Long?,
    val stage: Int?,
    val stageKind: String?, // reaction | match
    val goAt: Long?,
    val target: Glyph?,
    val options: List<Glyph>?,
    val windowMs: Int,
    val you: String, // alive | out | spectator
    val tapped: Pair<Int, Int>?, // stage, choice
    val ackOk: Boolean?,
    val ackMs: Int?,
    val ackReason: String?,
    val result: SvResult?,
    val mine: SvMine?,
    val outPlace: Int?,
    val outOf: Int?,
    val outStage: Int?,
    val winnerId: String?,
    val winnerName: String?,
    val winnerSim: Boolean,
)

data class CrowdRow(val r: Int, val cells: List<Int>, val host: List<Int>)

data class CrowdView(val step: Int, val lane: Int, val lives: Int, val coins: Int, val rows: List<CrowdRow>)

data class CrowdMove(val dir: Int, val tally: List<Int>, val hit: Boolean, val coin: Boolean, val key: Int)

data class Crowd(
    val g: Int,
    val phase: String, // intro | vote | move | end
    val lanes: Int,
    val steps: Int,
    val livesMax: Int,
    val sims: Int,
    val view: CrowdView,
    val startsAt: Long?,
    val voteEndsAt: Long?,
    val voteMs: Int,
    val myVote: Int?,
    val last: CrowdMove?,
    val trapRow: Int?,
    val trapLane: Int?,
    val trapKey: Int,
    val winner: String?, // crowd | host
    val agreed: Int?,
    val endCoins: Int?,
    val endTraps: Int?,
)

data class Winner(val id: String, val name: String, val sim: Boolean)

data class Hold(
    val g: Int,
    val phase: String, // ready | live | end
    val readyAt: Long?,
    val goAt: Long?,
    val entrants: Int,
    val pressing: Boolean,
    val you: String, // in | out | spectator
    val resultMs: Int?,
    val resultPlace: Int?,
    val resultOf: Int?,
    val distraction: String?, // bait | fake_end | quake | countdown
    val distractionKey: Int,
    val winners: List<Winner>,
    val shared: Int,
    val endMs: Int?,
)

data class Toast(val key: Int, val id: String, val title: String, val desc: String)

data class LiveState(
    val status: Status = Status.CONNECTING,
    /** connecting | idle | question | armed | reveal | survival | crowd | hold */
    val phase: String = "connecting",
    val room: String,
    val show: Int = 1,
    val roundsInShow: Int = 0,
    val roundsPerShow: Int = 6,
    val round: RoundFrame? = null,
    val goAt: Long? = null,
    val lb: Leaderboard? = null,
    val you: You? = null,
    val ack: Ack? = null,
    val pending: Pair<Int, Int>? = null, // round, choice
    val reveal: Reveal? = null,
    val toasts: List<Toast> = emptyList(),
    /** serverNow - clientNow, from the hello frame. */
    val offset: Long = 0,
    val bots: Int = 0,
    val sv: Survival? = null,
    val cr: Crowd? = null,
    val hd: Hold? = null,
)

/** One-shot moments the UI turns into haptics, flashes and confetti. */
sealed interface Fx {
    data object Go : Fx
    data class Answered(val ok: Boolean, val correct: Boolean?, val points: Int?, val reason: String?) : Fx
    data class Revealed(val youCorrect: Boolean?) : Fx
    data object StageArmed : Fx
    data object StageGo : Fx
    data class Cut(val out: Int) : Fx
    data class Survived(val ms: Int?, val left: Int?) : Fx
    data class Eliminated(val reason: String?, val place: Int?) : Fx
    data class SurvivalEnd(val youWon: Boolean) : Fx
    data object VoteOpen : Fx
    data object Trap : Fx
    data class Moved(val hit: Boolean, val coin: Boolean) : Fx
    data class CrowdEnd(val crowdWon: Boolean) : Fx
    data object HoldGo : Fx
    data class LetGo(val place: Int?) : Fx
    data class Distraction(val kind: String) : Fx
    data class HoldEnd(val youWon: Boolean) : Fx
    data class Achievement(val title: String) : Fx
    data object NewShow : Fx
}
