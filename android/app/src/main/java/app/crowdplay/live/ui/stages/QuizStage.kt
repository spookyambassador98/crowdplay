package app.crowdplay.live.ui.stages

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.crowdplay.live.LiveState
import app.crowdplay.live.ui.Button3D
import app.crowdplay.live.ui.CP
import app.crowdplay.live.ui.DrainBar
import app.crowdplay.live.ui.FloatUp
import app.crowdplay.live.ui.Label
import app.crowdplay.live.ui.LocalHaptics
import app.crowdplay.live.ui.Slam
import app.crowdplay.live.ui.Type
import app.crowdplay.live.ui.grouped
import app.crowdplay.live.ui.onPress

private val TILE = listOf(CP.Volt, CP.Sky, CP.Hot, CP.Sun)

/** Quick quiz (4 choices, faster = more points) and press-first rounds. */
@Composable
fun QuizStage(state: LiveState, onAnswer: (Int, Int) -> Unit) {
    val round = state.round
    val reveal = state.reveal
    val kind = round?.kind ?: reveal?.kind ?: "quiz"
    Column(Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Label(if (kind == "quiz") "Quick quiz" else "Press first")
            Label("Round ${state.roundsInShow.coerceAtLeast(1)}/${state.roundsPerShow}")
        }
        Spacer(Modifier.height(10.dp))
        if (kind == "quiz") Quiz(state, onAnswer) else Buzz(state, onAnswer)
    }
}

@Composable
private fun Quiz(state: LiveState, onAnswer: (Int, Int) -> Unit) {
    val haptics = LocalHaptics.current
    val round = state.round
    val reveal = state.reveal
    val choices = round?.choices ?: emptyList()
    val r = round?.r ?: reveal?.r ?: 0
    val picked = state.pending?.takeIf { it.first == r }?.second
    val ack = state.ack?.takeIf { it.r == r }
    val revealed = state.phase == "reveal" && reveal != null
    val total = (reveal?.counts?.sum() ?: 0).coerceAtLeast(1)

    if (!revealed) DrainBar(round?.endsAtLocal, round?.windowMs ?: 10_000, CP.Volt)
    Spacer(Modifier.height(16.dp))
    Text(
        round?.q ?: "Answers are in",
        style = Type.Display.copy(fontSize = 28.sp, lineHeight = 32.sp),
        modifier = Modifier.fillMaxWidth(),
    )
    Spacer(Modifier.height(20.dp))
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            for (row in 0 until 2) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.height(120.dp)) {
                    for (col in 0 until 2) {
                        val i = row * 2 + col
                        val text = choices.getOrNull(i) ?: ""
                        val isAnswer = revealed && reveal?.answer == i
                        val mine = picked == i
                        val frac by animateFloatAsState(if (revealed) (reveal?.counts?.getOrNull(i) ?: 0) / total.toFloat() else 0f, tween(900), label = "f")
                        val bg by animateColorAsState(
                            when {
                                revealed && isAnswer -> TILE[i]
                                revealed -> CP.Ink3
                                mine -> TILE[i]
                                picked != null -> CP.Ink2
                                else -> CP.Ink2
                            },
                            label = "bg",
                        )
                        val scale by animateFloatAsState(if (mine && !revealed) 1.04f else if (picked != null && !mine) 0.96f else 1f, label = "s")
                        val fg = if ((revealed && isAnswer) || (mine && !revealed)) CP.Ink else CP.Paper
                        Box(
                            Modifier.weight(1f).fillMaxHeight()
                                .graphicsLayer { scaleX = scale; scaleY = scale; alpha = if (picked != null && !mine && !revealed) 0.45f else 1f }
                                .clip(RoundedCornerShape(22.dp))
                                .background(bg)
                                .border(2.dp, if (mine) CP.Paper else TILE[i].copy(alpha = 0.35f), RoundedCornerShape(22.dp))
                                .onPress(enabled = picked == null && !revealed && round != null) {
                                    haptics.click()
                                    onAnswer(r, i)
                                },
                        ) {
                            if (revealed) {
                                Box(Modifier.fillMaxHeight().fillMaxWidth(frac).background(Color.White.copy(alpha = 0.12f)))
                            }
                            Column(Modifier.padding(14.dp)) {
                                Text("ABCD"[i].toString(), style = Type.Mono.copy(color = fg.copy(alpha = 0.7f), fontSize = 13.sp))
                                Spacer(Modifier.height(4.dp))
                                Text(text, style = Type.Display.copy(fontSize = 20.sp, lineHeight = 22.sp, color = fg))
                            }
                            if (revealed) {
                                Text(
                                    "${((reveal?.counts?.getOrNull(i) ?: 0) * 100 / total)}%",
                                    style = Type.Mono.copy(color = fg, fontSize = 13.sp),
                                    modifier = Modifier.align(Alignment.BottomEnd).padding(12.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
        if (ack?.ok == true && ack.correct == true && !revealed) FloatUp("+${ack.points ?: 0}", CP.Volt, ack.r)
    }
    Spacer(Modifier.height(12.dp))
    val status = when {
        revealed && ack?.correct == true -> "Correct · +${ack.points ?: 0}" to CP.Volt
        revealed && picked != null -> "Not this time" to CP.Hot
        revealed -> "${reveal?.answered?.grouped()} answered" to CP.Mute
        ack?.ok == true -> "Locked in · ${ack.ms} ms" to CP.Paper
        ack?.reason == "closed" -> "Too late" to CP.Hot
        else -> "Faster answers score more" to CP.Mute
    }
    Text(status.first, style = Type.Body.copy(color = status.second, textAlign = TextAlign.Center), modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp))
}

@Composable
private fun Buzz(state: LiveState, onAnswer: (Int, Int) -> Unit) {
    val haptics = LocalHaptics.current
    val round = state.round
    val reveal = state.reveal
    val r = round?.r ?: reveal?.r ?: 0
    val go = state.phase == "question" && state.goAt != null
    val ack = state.ack?.takeIf { it.r == r }
    val done = state.pending?.first == r
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        if (state.phase == "reveal" && reveal != null) {
            Spacer(Modifier.height(30.dp))
            Slam(if (ack?.ok == true) "${ack.ms} ms" else if (ack?.reason == "false_start") "Too early" else "Fastest fingers", if (ack?.reason == "false_start") CP.Hot else CP.Paper)
            Spacer(Modifier.height(24.dp))
            reveal.fastest.take(5).forEachIndexed { i, f ->
                Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("${i + 1}. ${f.name}", style = Type.Display.copy(fontSize = 18.sp, color = if (i == 0) CP.Volt else CP.Paper))
                    Text("${f.ms} ms", style = Type.Mono.copy(fontSize = 14.sp, color = CP.Paper))
                }
            }
            Text("${reveal.falseStarts} false starts", style = Type.Mono, modifier = Modifier.padding(top = 10.dp))
            return@Column
        }
        Spacer(Modifier.height(24.dp))
        Text(
            if (go) "NOW!" else "Wait for green",
            style = Type.Display.copy(fontSize = 30.sp, color = if (go) CP.Volt else CP.Paper),
        )
        Text("Tap the moment it turns green. Too early and you are out.", style = Type.Body, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 6.dp))
        Spacer(Modifier.height(18.dp))
        val color = when {
            ack?.reason == "false_start" -> CP.Ink3
            ack?.ok == true -> CP.Volt
            go -> CP.Volt
            else -> CP.Hot
        }
        Button3D(
            color = color,
            depth = if (done) 1f else 0f,
            glow = if (go) 1f else 0.35f,
            modifier = Modifier.fillMaxWidth(0.86f).onPress(enabled = !done && round != null) {
                haptics.heavy()
                onAnswer(r, 0)
            },
        ) {
            Text(
                when {
                    ack?.ok == true -> "${ack.ms} ms"
                    ack?.reason == "false_start" -> "TOO EARLY"
                    go -> "TAP!"
                    else -> "WAIT…"
                },
                style = Type.Display.copy(fontSize = 34.sp, color = if (ack?.reason == "false_start") CP.Hot else CP.Ink),
            )
        }
    }
}

