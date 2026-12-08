package app.crowdplay.live

import kotlinx.serialization.json.JsonObject

/** Result of folding one server frame into the state: the new state plus moments worth feeling. */
data class Step(val state: LiveState, val fx: List<Fx> = emptyList())

/**
 * Pure reducer: the same transitions as the web client (web/src/lib/useLive.ts).
 * [at] is the local clock time the frame arrived.
 */
object Reducer {
    private var fxKey = 0
    private var toastKey = 0

    fun initial(room: String) = LiveState(room = room)

    // ---------- local actions (optimistic) ----------

    fun answered(s: LiveState, r: Int, choice: Int) = s.copy(pending = r to choice)

    fun tapped(s: LiveState, stage: Int, choice: Int) = s.copy(sv = s.sv?.copy(tapped = stage to choice))

    fun voted(s: LiveState, dir: Int) = s.copy(cr = s.cr?.copy(myVote = dir))

    fun pressed(s: LiveState, down: Boolean) = s.copy(hd = s.hd?.copy(pressing = down))

    fun dismiss(s: LiveState, key: Int) = s.copy(toasts = s.toasts.filterNot { it.key == key })

    // ---------- server frames ----------

    fun reduce(s: LiveState, m: JsonObject, at: Long): Step {
        return when (m.str("t")) {
            "hello" -> Step(hello(s, m, at))
            "lb" -> {
                val lb = parseLb(m) ?: return Step(s)
                val you = s.you?.let { y -> lb.top.firstOrNull { it.id == y.id }?.let { y.copy(score = it.score) } ?: y }
                Step(s.copy(lb = lb, you = you))
            }
            "round" -> {
                val round = parseRound(m, s.offset) ?: return Step(s)
                Step(
                    s.copy(
                        phase = if (round.kind == "buzz") "armed" else "question",
                        round = round,
                        roundsInShow = s.roundsInShow + 1,
                        goAt = null, ack = null, pending = null, reveal = null,
                    ),
                )
            }
            "go" -> Step(s.copy(phase = "question", goAt = at), listOf(Fx.Go))
            "ack" -> {
                val r = m.int("r") ?: return Step(s)
                val ack = Ack(
                    r = r, ok = m.bool("ok") == true, reason = m.str("reason"), correct = m.bool("correct"),
                    points = m.int("points"), score = m.int("score"), rank = m.int("rank"), streak = m.int("streak"),
                    ms = m.int("ms"), choice = s.pending?.takeIf { it.first == r }?.second,
                )
                if (ack.reason == "duplicate") return Step(s)
                val you = if (ack.ok && s.you != null) {
                    s.you.copy(score = ack.score ?: s.you.score, rank = ack.rank ?: s.you.rank, streak = ack.streak ?: s.you.streak)
                } else s.you
                Step(s.copy(ack = ack, you = you), listOf(Fx.Answered(ack.ok, ack.correct, ack.points, ack.reason)))
            }
            "reveal" -> {
                val rv = Reveal(
                    r = m.int("r") ?: 0, kind = m.str("kind") ?: "quiz", answer = m.int("answer"),
                    counts = m.arr("counts")?.ints() ?: emptyList(), answered = m.int("answered") ?: 0,
                    falseStarts = m.int("falseStarts") ?: 0, fastest = parseFastest(m),
                )
                val mineCorrect = s.ack?.takeIf { it.r == rv.r && it.ok }?.let { a ->
                    if (rv.kind == "quiz") a.correct else true
                }
                Step(s.copy(phase = "reveal", reveal = rv), listOf(Fx.Revealed(mineCorrect)))
            }
            "idle" -> Step(
                s.copy(phase = "idle", round = null, roundsInShow = m.int("roundsInShow") ?: s.roundsInShow, sv = null, cr = null, hd = null),
            )
            "show" -> Step(
                s.copy(
                    show = m.int("show") ?: s.show, roundsInShow = 0, phase = "idle", round = null, reveal = null,
                    sv = null, cr = null, hd = null, ack = null,
                    you = s.you?.copy(score = 0, streak = 0),
                ),
                listOf(Fx.NewShow),
            )
            "ach" -> {
                val a = m.obj("a") ?: return Step(s)
                val t = Toast(++toastKey, a.str("id") ?: "", a.str("title") ?: "Achievement", a.str("desc") ?: "")
                Step(s.copy(toasts = s.toasts + t), listOf(Fx.Achievement(t.title)))
            }
            "sv_start", "sv_stage", "sv_go", "sv_ack", "sv_result", "sv_you", "sv_end" -> {
                val (sv, fx) = survival(s.sv, m, at, s.you?.id)
                val base = if (m.str("t") == "sv_start") s.copy(phase = "survival", round = null, reveal = null) else s
                Step(base.copy(sv = sv), fx)
            }
            "cr_start", "cr_vote", "cr_trap", "cr_move", "cr_end", "cr_you" -> {
                val (cr, fx) = crowd(s.cr, m, at)
                val base = if (m.str("t") == "cr_start") s.copy(phase = "crowd", round = null, reveal = null) else s
                Step(base.copy(cr = cr), fx)
            }
            "hd_start", "hd_go", "hd_you", "hd_distract", "hd_end" -> {
                val (hd, fx) = hold(s.hd, m, at, s.you?.id)
                val base = if (m.str("t") == "hd_start") s.copy(phase = "hold", round = null, reveal = null) else s
                Step(base.copy(hd = hd), fx)
            }
            else -> Step(s)
        }
    }

    private fun hello(s: LiveState, m: JsonObject, at: Long): LiveState {
        val offset = (m.long("serverNow") ?: at) - at
        val phase = m.str("phase") ?: "idle"
        val round = m.obj("round")?.let { parseRound(it, offset) }
        val you = m.obj("you")?.let {
            You(it.str("id") ?: "", it.str("name") ?: "", it.int("score") ?: 0, it.int("rank") ?: 0, it.int("streak") ?: 0)
        }
        return s.copy(
            status = Status.OPEN,
            phase = phase,
            room = m.str("room") ?: s.room,
            show = m.int("show") ?: 1,
            roundsInShow = m.int("roundsInShow") ?: 0,
            round = round,
            goAt = if (round != null && phase == "question" && round.kind == "buzz") at else null,
            lb = m.obj("lb")?.let { parseLb(it) },
            you = you,
            offset = offset,
            bots = m.int("bots") ?: 0,
            roundsPerShow = m.int("roundsPerShow") ?: 6,
            sv = m.obj("sv")?.let { svSnapshot(it) },
            cr = m.obj("cr")?.let { crowdSnapshot(it) },
            hd = m.obj("hd")?.let { holdSnapshot(it, at) },
            ack = null,
            pending = null,
        )
    }

    private fun parseLb(m: JsonObject): Leaderboard? {
        val top = m.arr("top")?.objs()?.map { LbRow(it.str("id") ?: "", it.str("n") ?: "?", it.int("s") ?: 0, it.str("b")) } ?: return null
        val sv = m.obj("sv")
        return Leaderboard(
            version = m.int("v") ?: 0, top = top, players = m.int("players") ?: 0, viewers = m.int("viewers") ?: 0,
            answers = m.int("answers") ?: 0, svAlive = sv?.int("alive"), svTapped = sv?.int("tapped"),
            crTally = m.obj("cr")?.arr("tally")?.ints(), hdHolding = m.obj("hd")?.int("holding"),
        )
    }

    private fun parseRound(m: JsonObject, offset: Long): RoundFrame? {
        val r = m.int("r") ?: return null
        return RoundFrame(
            r = r, kind = m.str("kind") ?: "quiz", q = m.str("q"), choices = m.arr("choices")?.strs(),
            endsAtLocal = m.long("endsAt")?.let { it - offset }, windowMs = m.int("windowMs") ?: 10_000,
        )
    }

    private fun parseFastest(m: JsonObject): List<Fastest> =
        m.arr("fastest")?.objs()?.map { Fastest(it.str("n") ?: "?", it.int("ms") ?: 0) } ?: emptyList()

    private fun parseGlyph(m: JsonObject?): Glyph? = m?.let { Glyph(it.str("shape") ?: "circle", it.str("color") ?: "volt") }

    // ---------- Last One Standing ----------

    private fun svSnapshot(m: JsonObject): Survival {
        val stage = m.obj("stage")
        val w = m.obj("winner")
        return Survival(
            g = m.int("g") ?: 0, phase = m.str("phase") ?: "intro", entrants = m.int("entrants") ?: 0, alive = m.int("alive") ?: 0,
            startsAt = null, stage = stage?.int("s"), stageKind = stage?.str("kind"), goAt = null, target = null, options = null,
            windowMs = 2000, you = m.str("you") ?: "spectator", tapped = null, ackOk = null, ackMs = null, ackReason = null,
            result = null, mine = null, outPlace = null, outOf = null, outStage = null,
            winnerId = w?.str("id"), winnerName = w?.str("n"), winnerSim = w?.bool("sim") == true,
        )
    }

    private fun survival(sv: Survival?, m: JsonObject, at: Long, youId: String?): Pair<Survival?, List<Fx>> {
        val t = m.str("t")
        if (t == "sv_start") {
            val entrants = m.int("entrants") ?: 0
            return Survival(
                g = m.int("g") ?: 0, phase = "intro", entrants = entrants, alive = entrants,
                startsAt = at + (m.long("startsIn") ?: 0), stage = null, stageKind = null, goAt = null, target = null, options = null,
                windowMs = 2000, you = "spectator", tapped = null, ackOk = null, ackMs = null, ackReason = null, result = null,
                mine = null, outPlace = null, outOf = null, outStage = null, winnerId = null, winnerName = null, winnerSim = false,
            ) to emptyList()
        }
        if (sv == null || sv.g != m.int("g")) return sv to emptyList()
        return when (t) {
            "sv_stage" -> sv.copy(
                phase = "armed", stage = m.int("s"), stageKind = m.str("kind"), alive = m.int("alive") ?: sv.alive,
                goAt = null, target = null, options = null, tapped = null, ackOk = null, ackMs = null, ackReason = null, mine = null,
            ) to listOf(Fx.StageArmed)
            "sv_go" -> sv.copy(
                phase = "go", goAt = at, target = parseGlyph(m.obj("target")),
                options = m.arr("options")?.objs()?.mapNotNull { parseGlyph(it) }, windowMs = m.int("windowMs") ?: sv.windowMs,
            ) to listOf(Fx.StageGo)
            "sv_ack" -> if (sv.stage == m.int("s")) {
                sv.copy(ackOk = m.bool("ok") == true, ackMs = m.int("ms"), ackReason = m.str("reason")) to emptyList()
            } else sv to emptyList()
            "sv_result" -> {
                val res = SvResult(
                    s = m.int("s") ?: 0, kind = m.str("kind") ?: "reaction", before = m.int("before") ?: 0,
                    alive = m.int("alive") ?: 0, out = m.int("out") ?: 0, cutMs = m.int("cutMs"), replay = m.bool("replay") == true,
                    fastest = parseFastest(m), answer = m.int("answer"),
                )
                sv.copy(phase = "result", alive = res.alive, result = res) to listOf(Fx.Cut(res.out))
            }
            "sv_you" -> {
                val alive = m.bool("alive") == true
                val mine = SvMine(m.int("s") ?: 0, alive, m.int("ms"), m.int("place"), m.int("of"), m.str("reason"), m.int("left"))
                val fx = when {
                    mine.s == 0 -> emptyList() // entry confirmation at the start
                    alive -> listOf(Fx.Survived(mine.ms, mine.left))
                    else -> listOf(Fx.Eliminated(mine.reason, mine.place))
                }
                sv.copy(
                    you = if (alive) "alive" else "out", mine = mine,
                    outPlace = if (alive) sv.outPlace else mine.place, outOf = if (alive) sv.outOf else mine.of,
                    outStage = if (alive) sv.outStage else mine.s,
                ) to fx
            }
            "sv_end" -> {
                val w = m.obj("winner")
                val won = w?.str("id") != null && w.str("id") == youId
                sv.copy(phase = "end", winnerId = w?.str("id"), winnerName = w?.str("n"), winnerSim = w?.bool("sim") == true, alive = 1) to
                    listOf(Fx.SurvivalEnd(won))
            }
            else -> sv to emptyList()
        }
    }

    // ---------- Crowd vs Host ----------

    private fun parseView(m: JsonObject?): CrowdView = CrowdView(
        step = m?.int("step") ?: 0, lane = m?.int("lane") ?: 1, lives = m?.int("lives") ?: 0, coins = m?.int("coins") ?: 0,
        rows = m?.arr("rows")?.objs()?.map { CrowdRow(it.int("r") ?: 0, it.arr("cells")?.ints() ?: emptyList(), it.arr("host")?.ints() ?: emptyList()) }
            ?: emptyList(),
    )

    private fun crowdSnapshot(m: JsonObject) = Crowd(
        g = m.int("g") ?: 0, phase = m.str("phase") ?: "intro", lanes = m.int("lanes") ?: 3, steps = m.int("steps") ?: 0,
        livesMax = m.int("lives") ?: 3, sims = m.int("sims") ?: 0, view = parseView(m.obj("view")), startsAt = null, voteEndsAt = null,
        voteMs = 1700, myVote = null, last = null, trapRow = null, trapLane = null, trapKey = 0, winner = m.str("winner"), agreed = null,
        endCoins = null, endTraps = null,
    )

    private fun crowd(c: Crowd?, m: JsonObject, at: Long): Pair<Crowd?, List<Fx>> {
        val t = m.str("t")
        if (t == "cr_start") {
            return Crowd(
                g = m.int("g") ?: 0, phase = "intro", lanes = m.int("lanes") ?: 3, steps = m.int("steps") ?: 0,
                livesMax = m.int("lives") ?: 3, sims = m.int("sims") ?: 0, view = parseView(m.obj("view")),
                startsAt = at + (m.long("startsIn") ?: 0), voteEndsAt = null, voteMs = 1700, myVote = null, last = null,
                trapRow = null, trapLane = null, trapKey = 0, winner = null, agreed = null, endCoins = null, endTraps = null,
            ) to emptyList()
        }
        if (c == null || c.g != m.int("g")) return c to emptyList()
        return when (t) {
            "cr_vote" -> c.copy(
                phase = "vote", view = parseView(m.obj("view")), voteEndsAt = at + (m.long("endsIn") ?: 0),
                voteMs = m.int("windowMs") ?: c.voteMs, myVote = null,
            ) to listOf(Fx.VoteOpen)
            "cr_trap" -> c.copy(view = parseView(m.obj("view")), trapRow = m.int("row"), trapLane = m.int("lane"), trapKey = ++fxKey) to
                listOf(Fx.Trap)
            "cr_move" -> {
                val mv = CrowdMove(m.int("dir") ?: 0, m.arr("tally")?.ints() ?: listOf(0, 0, 0), m.bool("hit") == true, m.bool("coin") == true, ++fxKey)
                c.copy(phase = "move", view = parseView(m.obj("view")), last = mv) to listOf(Fx.Moved(mv.hit, mv.coin))
            }
            "cr_end" -> {
                val winner = m.str("winner")
                c.copy(phase = "end", winner = winner, endCoins = m.int("coins"), endTraps = m.int("traps")) to listOf(Fx.CrowdEnd(winner == "crowd"))
            }
            "cr_you" -> c.copy(agreed = m.int("agreed")) to emptyList()
            else -> c to emptyList()
        }
    }

    // ---------- The Million Button ----------

    private fun parseWinners(m: JsonObject): List<Winner> =
        m.arr("winners")?.objs()?.map { Winner(it.str("id") ?: "", it.str("n") ?: "?", it.bool("sim") == true) } ?: emptyList()

    private fun holdSnapshot(m: JsonObject, at: Long): Hold {
        val phase = m.str("phase") ?: "ready"
        val winners = parseWinners(m)
        return Hold(
            g = m.int("g") ?: 0, phase = phase, readyAt = null, goAt = if (phase == "live") at - (m.long("elapsed") ?: 0) else null,
            entrants = m.int("entrants") ?: 0, pressing = false, you = if (m.str("you") == "in") "in" else "spectator",
            resultMs = null, resultPlace = null, resultOf = null, distraction = null, distractionKey = 0,
            winners = winners, shared = winners.size, endMs = null,
        )
    }

    private fun hold(h: Hold?, m: JsonObject, at: Long, youId: String?): Pair<Hold?, List<Fx>> {
        val t = m.str("t")
        if (t == "hd_start") {
            return Hold(
                g = m.int("g") ?: 0, phase = "ready", readyAt = at + (m.long("readyIn") ?: 0), goAt = null, entrants = 0,
                pressing = h?.pressing ?: false, you = "spectator", resultMs = null, resultPlace = null, resultOf = null,
                distraction = null, distractionKey = 0, winners = emptyList(), shared = 0, endMs = null,
            ) to emptyList()
        }
        if (h == null || h.g != m.int("g")) return h to emptyList()
        return when (t) {
            "hd_go" -> h.copy(phase = "live", goAt = at, entrants = m.int("entrants") ?: 0) to listOf(Fx.HoldGo)
            "hd_you" -> if (m.bool("in") == true) {
                h.copy(you = "in") to emptyList()
            } else {
                h.copy(you = "out", resultMs = m.int("ms"), resultPlace = m.int("place"), resultOf = m.int("of")) to listOf(Fx.LetGo(m.int("place")))
            }
            "hd_distract" -> {
                val kind = m.str("kind") ?: "quake"
                h.copy(distraction = kind, distractionKey = ++fxKey) to listOf(Fx.Distraction(kind))
            }
            "hd_end" -> {
                val winners = parseWinners(m)
                h.copy(
                    phase = "end", winners = winners, shared = m.int("shared") ?: winners.size, endMs = m.int("ms"),
                    entrants = m.int("entrants") ?: h.entrants, distraction = null,
                ) to listOf(Fx.HoldEnd(winners.any { it.id == youId }))
            }
            else -> h to emptyList()
        }
    }
}
