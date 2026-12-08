package app.crowdplay.live.ui.stages

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.crowdplay.live.Crowd
import app.crowdplay.live.LiveState
import app.crowdplay.live.ui.CP
import app.crowdplay.live.ui.DrainBar
import app.crowdplay.live.ui.Hearts
import app.crowdplay.live.ui.Label
import app.crowdplay.live.ui.LocalHaptics
import app.crowdplay.live.ui.Slam
import app.crowdplay.live.ui.Type
import app.crowdplay.live.ui.grouped
import app.crowdplay.live.ui.onPress
import app.crowdplay.live.ui.rememberSeconds
import app.crowdplay.live.ui.secondsLeft
import kotlin.math.sin

private data class Dir(val d: Int, val glyph: String, val key: String)

private val DIRS = listOf(Dir(-1, "←", "LEFT"), Dir(0, "↑", "STAY"), Dir(1, "→", "RIGHT"))

/** Crowd vs Host: everyone steers one runner; the host drops walls where the crowd leans. */
@Composable
fun CrowdStage(state: LiveState, onVote: (Int) -> Unit) {
    val cr = state.cr ?: return
    val tally = state.lb?.crTally ?: cr.last?.tally ?: listOf(0, 0, 0)
    Column(Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Label("Crowd vs host · step ${cr.view.step}/${cr.steps}")
            Row(verticalAlignment = Alignment.CenterVertically) {
                Hearts(cr.view.lives, cr.livesMax)
                Spacer(Modifier.size(10.dp))
                Text("◉ ${cr.view.coins}", style = Type.Mono.copy(color = CP.Sun, fontSize = 13.sp))
            }
        }
        Spacer(Modifier.height(10.dp))
        Course(cr, Modifier.fillMaxWidth().weight(1f))
        Spacer(Modifier.height(12.dp))
        when (cr.phase) {
            "intro" -> Intro(cr)
            "vote", "move" -> Vote(cr, tally, onVote)
            "end" -> End(cr)
        }
        Text(
            "Everyone steers the same runner." + if (cr.sims > 0) " ${cr.sims.grouped()} simulated voters are in the tally." else "",
            style = Type.Mono.copy(textAlign = TextAlign.Center, fontSize = 10.sp), modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
        )
    }
}

/** The track, far rows on top; the runner glides between lanes on the bottom row. */
@Composable
private fun Course(cr: Crowd, modifier: Modifier) {
    val lanes = cr.lanes.coerceAtLeast(1)
    val rows = cr.view.rows.reversed()
    val pad = (4 - rows.size).coerceAtLeast(0)
    val t = rememberSeconds()
    val laneX by animateFloatAsState(cr.view.lane.toFloat(), spring(Spring.DampingRatioLowBouncy, Spring.StiffnessMediumLow), label = "lane")
    val hit = cr.last?.hit == true && cr.phase == "move"
    Column(
        modifier.clip(RoundedCornerShape(22.dp)).background(Brush.verticalGradient(listOf(CP.Ink, CP.Ink2))).border(1.dp, CP.Line, RoundedCornerShape(22.dp)).padding(8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        repeat(pad) {
            Box(
                Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(12.dp)).border(1.dp, CP.Volt.copy(alpha = 0.45f), RoundedCornerShape(12.dp)),
                contentAlignment = Alignment.Center,
            ) { Label("Finish", color = CP.Volt) }
        }
        rows.forEachIndexed { idx, row ->
            // Rows further away are a touch narrower: a hint of perspective.
            val inset = (rows.size - idx) * 6
            Row(Modifier.fillMaxWidth().weight(1f).padding(horizontal = inset.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                row.cells.forEachIndexed { l, c ->
                    val host = l in row.host
                    val fresh = cr.trapRow == row.r && cr.trapLane == l
                    val pop = remember(cr.trapKey, fresh) { Animatable(if (fresh) 0.2f else 1f) }
                    LaunchedEffect(cr.trapKey, fresh) { if (fresh) pop.animateTo(1f, spring(Spring.DampingRatioHighBouncy, Spring.StiffnessMedium)) }
                    Box(
                        Modifier.weight(1f).fillMaxHeight().graphicsLayer { scaleX = pop.value; scaleY = pop.value }
                            .clip(RoundedCornerShape(12.dp))
                            .background(
                                when {
                                    c == 1 && host -> CP.Hot
                                    c == 1 -> CP.Paper.copy(alpha = 0.16f)
                                    else -> CP.Ink3
                                },
                            )
                            .border(1.dp, if (c == 1 && !host) CP.Paper.copy(alpha = 0.25f) else Color.Transparent, RoundedCornerShape(12.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (c == 1 && host) Text("HOST", style = Type.Mono.copy(color = CP.Ink, fontSize = 10.sp))
                        if (c == 1 && !host) Text("▦", style = Type.Display.copy(color = CP.Paper.copy(alpha = 0.35f), fontSize = 18.sp))
                        if (c == 2) {
                            val bob = sin(t * 4f + l) * 3f
                            Box(Modifier.offset(y = bob.dp).size(18.dp).shadow(14.dp, CircleShape, ambientColor = CP.Sun, spotColor = CP.Sun).background(CP.Sun, CircleShape))
                        }
                    }
                }
            }
        }
        BoxWithConstraints(Modifier.fillMaxWidth().weight(1.2f)) {
            val laneW = maxWidth / lanes
            Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                repeat(lanes) { Box(Modifier.weight(1f).fillMaxHeight().border(1.dp, CP.Line, RoundedCornerShape(12.dp))) }
            }
            val pulse = 1f + 0.06f * sin(t * 6f)
            Box(
                Modifier.size(54.dp)
                    .offset(x = laneW * laneX + laneW / 2 - 27.dp, y = (maxHeight - 54.dp) / 2)
                    .graphicsLayer { scaleX = pulse; scaleY = pulse }
                    .shadow(28.dp, CircleShape, ambientColor = CP.Volt, spotColor = CP.Volt)
                    .background(if (hit) CP.Hot else CP.Volt, CircleShape),
                contentAlignment = Alignment.Center,
            ) { Text(if (hit) "✕" else "◆", style = Type.Display.copy(color = CP.Ink, fontSize = 22.sp)) }
        }
    }
}

@Composable
private fun Intro(cr: Crowd) {
    val left = secondsLeft(cr.startsAt)
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Slam("Steer it together", CP.Paper, 30)
        Text("Every beat, vote left, stay or right. The biggest side moves the runner. Three walls and the host wins.", style = Type.Body.copy(textAlign = TextAlign.Center), modifier = Modifier.padding(top = 6.dp))
        if (left > 0) Text("STARTS IN $left", style = Type.Mono.copy(color = CP.Paper, fontSize = 14.sp), modifier = Modifier.padding(top = 8.dp))
    }
}

@Composable
private fun Vote(cr: Crowd, tally: List<Int>, onVote: (Int) -> Unit) {
    val haptics = LocalHaptics.current
    val voting = cr.phase == "vote"
    val total = tally.sum().coerceAtLeast(1)
    val won = if (cr.phase == "move") cr.last?.dir else null
    Column(Modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            val last = cr.last
            when {
                voting -> Label("Vote now", color = CP.Volt)
                last?.hit == true -> Label("Wall! −1 life", color = CP.Hot)
                last?.coin == true -> Label("Coin!", color = CP.Sun)
                else -> Label("Moved")
            }
            Label("${total.grouped()} votes")
        }
        if (voting) DrainBar(cr.voteEndsAt, cr.voteMs, CP.Volt) else Spacer(Modifier.height(8.dp))
        Spacer(Modifier.height(6.dp))
        Row(Modifier.fillMaxWidth().height(116.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            DIRS.forEachIndexed { i, dir ->
                val pct = (tally.getOrElse(i) { 0 } * 100f / total)
                val fill by animateFloatAsState(pct / 100f, tween(160), label = "fill")
                val mine = cr.myVote == dir.d
                val press by animateFloatAsState(if (mine) 0.94f else 1f, spring(Spring.DampingRatioMediumBouncy), label = "press")
                Box(
                    Modifier.weight(1f).fillMaxHeight().graphicsLayer { scaleX = press; scaleY = press }
                        .clip(RoundedCornerShape(22.dp)).background(CP.Ink2)
                        .border(if (won == dir.d) 3.dp else if (mine) 2.dp else 1.dp, if (won == dir.d) CP.Volt else if (mine) CP.Paper else CP.Line, RoundedCornerShape(22.dp))
                        .onPress(enabled = voting) {
                            haptics.click()
                            onVote(dir.d)
                        },
                    contentAlignment = Alignment.BottomCenter,
                ) {
                    Box(Modifier.fillMaxWidth().fillMaxHeight(fill).background(CP.Volt.copy(alpha = 0.28f)))
                    Column(Modifier.fillMaxSize().padding(bottom = 10.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Bottom) {
                        Text(dir.glyph, style = Type.Display.copy(fontSize = 40.sp))
                        Text("${dir.key} · ${pct.toInt()}%", style = Type.Mono.copy(fontSize = 10.sp))
                    }
                }
            }
        }
    }
}

@Composable
private fun End(cr: Crowd) {
    val crowd = cr.winner == "crowd"
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Label(if (crowd) "Finish line" else "Out of lives")
        Slam(if (crowd) "CROWD WINS" else "HOST WINS", if (crowd) CP.Volt else CP.Hot, 44)
        cr.endCoins?.let { Text("$it coins grabbed · ${cr.endTraps ?: 0} host walls", style = Type.Body, modifier = Modifier.padding(top = 4.dp)) }
        cr.agreed?.let { Text("You voted with the crowd $it times.", style = Type.Body.copy(color = CP.Paper), modifier = Modifier.padding(top = 4.dp)) }
    }
}
