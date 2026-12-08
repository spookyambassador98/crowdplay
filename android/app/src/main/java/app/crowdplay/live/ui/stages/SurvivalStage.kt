package app.crowdplay.live.ui.stages

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.crowdplay.live.LiveState
import app.crowdplay.live.Survival
import app.crowdplay.live.ui.Button3D
import app.crowdplay.live.ui.CP
import app.crowdplay.live.ui.GlyphShape
import app.crowdplay.live.ui.Label
import app.crowdplay.live.ui.LocalHaptics
import app.crowdplay.live.ui.Slam
import app.crowdplay.live.ui.TweenNumber
import app.crowdplay.live.ui.Type
import app.crowdplay.live.ui.grouped
import app.crowdplay.live.ui.onPress
import app.crowdplay.live.ui.secondsLeft
import kotlin.math.ceil
import kotlin.math.min
import kotlin.math.sqrt
import kotlin.random.Random

private val REASON = mapOf(
    "false_start" to "Too early",
    "wrong" to "Wrong target",
    "missed" to "No tap in time",
    "too_slow" to "Not in the fastest half",
)

/** Last One Standing: a thousand in, half go out every stage, one survives. */
@Composable
fun SurvivalStage(state: LiveState, onTap: (Int, Int) -> Unit) {
    val sv = state.sv ?: return
    val youAlive = sv.you == "alive" || sv.phase == "intro"
    Column(Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Label("Last one standing" + (sv.stage?.let { " · stage $it" } ?: ""))
            Label("${sv.entrants.grouped()} entered")
        }
        Row(Modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.SpaceBetween) {
            Column {
                TweenNumber(sv.alive, Type.Display.copy(fontSize = 64.sp, lineHeight = 64.sp))
                Label(if (sv.phase == "end") "Winner" else "Still standing")
            }
            if (sv.phase == "go") {
                Column(horizontalAlignment = Alignment.End) {
                    TweenNumber(state.lb?.svTapped ?: 0, Type.Display.copy(fontSize = 26.sp), ms = 200)
                    Label("tapped")
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        DotField(
            entrants = sv.entrants, alive = sv.alive, youAlive = youAlive,
            modifier = Modifier.fillMaxWidth().height(130.dp).clip(RoundedCornerShape(20.dp)).background(CP.Ink.copy(alpha = 0.7f))
                .border(1.dp, CP.Line, RoundedCornerShape(20.dp)).padding(8.dp),
        )
        Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
            when (sv.phase) {
                "intro" -> Intro(sv)
                "armed", "go" -> if (sv.you == "alive") {
                    if (sv.stageKind == "match") Match(sv, onTap) else Reaction(sv, onTap)
                } else Watching(sv)
                "result" -> Result(sv)
                "end" -> WinnerView(sv, state.you?.id)
            }
        }
        val out = sv.outPlace
        if (out != null && sv.phase != "end") {
            Text(
                "You went out in stage ${sv.outStage} · finished #${out.grouped()} of ${(sv.outOf ?: sv.entrants).grouped()}",
                style = Type.Mono.copy(textAlign = TextAlign.Center), modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
            )
        } else if (sv.you == "spectator" && sv.phase != "intro" && sv.phase != "end") {
            Text("You joined mid-show: watching this one, you are in the next.", style = Type.Mono.copy(textAlign = TextAlign.Center), modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp))
        }
    }
}

/**
 * One dot per entrant (capped). When the field shrinks, the eliminated dots flash red and
 * switch off in a random wave, so a stage reads as half the arena going dark at once.
 * Your dot is white and always the last to go while you are alive.
 */
@Composable
private fun DotField(entrants: Int, alive: Int, youAlive: Boolean, modifier: Modifier) {
    val n = min(entrants.coerceAtLeast(1), 1400)
    val rank = remember(n) {
        val order = (1 until n).shuffled(Random(n)).toMutableList()
        IntArray(n).also { arr -> arr[0] = 0; order.forEachIndexed { i, dot -> arr[dot] = i + 1 } }
    }
    val lit = if (alive <= 0) 0 else ceil(alive.toDouble() / entrants.coerceAtLeast(1) * n).toInt().coerceIn(1, n)
    var from by remember(n) { mutableIntStateOf(n) }
    var to by remember(n) { mutableIntStateOf(lit) }
    val wave = remember { Animatable(1f) }
    LaunchedEffect(lit) {
        if (lit != to) {
            from = to
            to = lit
            wave.snapTo(0f)
            wave.animateTo(1f, tween(1300, easing = LinearEasing))
        }
    }
    Canvas(modifier) {
        val cols = ceil(sqrt(n * size.width / size.height)).toInt().coerceAtLeast(1)
        val rows = ceil(n / cols.toFloat()).toInt().coerceAtLeast(1)
        val cw = size.width / cols
        val ch = size.height / rows
        val r = (min(cw, ch) * 0.34f).coerceAtLeast(1f)
        val p = wave.value
        val hi = maxOf(from, to)
        val lo = minOf(from, to)
        for (i in 0 until n) {
            val rk = if (i == 0 && !youAlive) n - 1 else rank[i]
            val x = (i % cols) * cw + cw / 2
            val y = (i / cols) * ch + ch / 2
            val you = i == 0 && youAlive
            val color: Color
            var radius = if (you) r * 1.8f else r
            if (rk < lo) {
                color = if (you) Color.White else CP.Volt
            } else if (rk < hi && to < from) {
                // Dying: staggered by rank, flash hot then fade out.
                val start = (rk - lo).toFloat() / (hi - lo).coerceAtLeast(1) * 0.55f
                val k = ((p - start) / 0.45f).coerceIn(0f, 1f)
                color = when {
                    k <= 0f -> CP.Volt
                    k < 0.35f -> lerp(CP.Volt, CP.Hot, k / 0.35f)
                    else -> lerp(CP.Hot, CP.Ink3, (k - 0.35f) / 0.65f)
                }
                radius *= 1f + 0.6f * (if (k in 0.01f..0.5f) 1f - k * 2f else 0f)
            } else if (rk < hi && to > from) {
                color = lerp(CP.Ink3, CP.Volt, p)
            } else {
                color = CP.Ink3
            }
            drawCircle(color, radius, Offset(x, y))
        }
    }
}

@Composable
private fun Intro(sv: Survival) {
    val left = secondsLeft(sv.startsAt)
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Slam("One survives", CP.Paper, 40)
        Text(
            "Every stage: tap on green, or tap the exact match. Too early, wrong or late and you are out. Of the rest, only the fastest half go on.",
            style = Type.Body.copy(textAlign = TextAlign.Center), modifier = Modifier.padding(top = 12.dp, start = 8.dp, end = 8.dp),
        )
        if (left > 0) Slam("$left", CP.Volt, 72, modifier = Modifier.padding(top = 14.dp))
    }
}

@Composable
private fun Reaction(sv: Survival, onTap: (Int, Int) -> Unit) {
    val haptics = LocalHaptics.current
    val s = sv.stage ?: return
    val go = sv.phase == "go"
    val done = sv.tapped?.first == s
    val falseStart = sv.ackReason == "false_start"
    val label = when {
        sv.ackOk == true -> "${sv.ackMs} ms"
        falseStart -> "TOO EARLY"
        go -> "TAP!"
        else -> "WAIT…"
    }
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Button3D(
            color = when {
                falseStart -> CP.Ink3
                go || sv.ackOk == true -> CP.Volt
                else -> CP.Hot
            },
            depth = if (done) 1f else 0f,
            glow = if (go) 1f else 0.3f,
            modifier = Modifier.fillMaxWidth(0.82f).onPress(enabled = !done) {
                haptics.heavy()
                onTap(s, 0)
            },
        ) {
            Text(label, style = Type.Display.copy(fontSize = 34.sp, color = if (falseStart) CP.Hot else CP.Ink))
        }
        Text(
            when {
                !done && !go -> "Wait for green…"
                sv.ackOk == true -> "Locked in. Waiting for the cut…"
                else -> ""
            },
            style = Type.Body, modifier = Modifier.padding(top = 4.dp),
        )
    }
}

@Composable
private fun Match(sv: Survival, onTap: (Int, Int) -> Unit) {
    val haptics = LocalHaptics.current
    val s = sv.stage ?: return
    val target = sv.target
    val options = sv.options
    val picked = sv.tapped?.takeIf { it.first == s }?.second
    if (sv.phase != "go" || target == null || options == null) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Slam("Find the match", CP.Paper, 34)
            Text("Same shape and same colour. Decoys share one of them.", style = Type.Body.copy(textAlign = TextAlign.Center), modifier = Modifier.padding(top = 8.dp))
            if (sv.ackReason == "false_start") Text("Too early", style = Type.Display.copy(color = CP.Hot, fontSize = 22.sp), modifier = Modifier.padding(top = 12.dp))
        }
        return
    }
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Row(
            Modifier.clip(RoundedCornerShape(20.dp)).background(CP.Ink.copy(alpha = 0.8f)).border(1.dp, CP.Line, RoundedCornerShape(20.dp)).padding(horizontal = 18.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Label("Match")
            Spacer(Modifier.size(12.dp))
            GlyphShape(target, Modifier.size(64.dp))
        }
        Spacer(Modifier.height(18.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            options.forEachIndexed { i, g ->
                val wrong = picked == i && sv.ackOk == false
                Box(
                    Modifier.weight(1f).aspectRatio(1f)
                        .graphicsLayer { alpha = if (picked != null && picked != i) 0.3f else 1f; val k = if (picked == i) 0.92f else 1f; scaleX = k; scaleY = k }
                        .clip(RoundedCornerShape(18.dp)).background(CP.Ink2)
                        .border(if (picked == i) 3.dp else 1.dp, if (wrong) CP.Hot else if (picked == i) CP.Paper else CP.Line, RoundedCornerShape(18.dp))
                        .onPress(enabled = picked == null) {
                            haptics.click()
                            onTap(s, i)
                        },
                    contentAlignment = Alignment.Center,
                ) { GlyphShape(g, Modifier.fillMaxSize(0.7f)) }
            }
        }
        Text(
            when {
                sv.ackOk == true -> "${sv.ackMs} ms · locked in"
                sv.ackReason == "wrong" -> "Wrong one"
                else -> ""
            },
            style = Type.Body.copy(color = if (sv.ackOk == true) CP.Volt else CP.Hot), modifier = Modifier.padding(top = 12.dp),
        )
    }
}

@Composable
private fun Watching(sv: Survival) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Slam(if (sv.phase == "go") "Taps are coming in…" else "Stage ${sv.stage}: ${if (sv.stageKind == "match") "find the match" else "reaction"}", CP.Paper, 28)
        Text("You are watching. Half of the field is about to go.", style = Type.Body, modifier = Modifier.padding(top = 8.dp))
    }
}

@Composable
private fun Result(sv: Survival) {
    val r = sv.result ?: return
    val mine = sv.mine?.takeIf { it.s == r.s }
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        if (r.replay) {
            Slam("Nobody made it. Stage replays.", CP.Paper, 28)
        } else {
            Slam("−${r.out.grouped()}", CP.Hot, 76)
            Label("eliminated · slowest survivor ${r.cutMs} ms")
        }
        if (mine != null) {
            Spacer(Modifier.height(18.dp))
            if (mine.alive) {
                Slam("You survived · ${mine.ms} ms", CP.Volt, 26)
            } else {
                Slam("OUT · ${REASON[mine.reason ?: "missed"] ?: mine.reason}", CP.Hot, 26)
            }
        }
        r.fastest.firstOrNull()?.let { Label("fastest: ${it.name} ${it.ms} ms", Modifier.padding(top = 12.dp)) }
    }
}

@Composable
private fun WinnerView(sv: Survival, youId: String?) {
    val you = sv.winnerId != null && sv.winnerId == youId
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Label("Last one standing")
        Spacer(Modifier.height(8.dp))
        if (you) Slam("YOU WON", CP.Volt, 60, brush = CP.Iris) else Slam(sv.winnerName ?: "—", CP.Paper, 48)
        Text(
            "Out of ${sv.entrants.grouped()} entrants${if (sv.winnerSim) " (a simulated player this time)" else ""}.",
            style = Type.Body.copy(textAlign = TextAlign.Center), modifier = Modifier.padding(top = 10.dp),
        )
    }
}
