package app.crowdplay.live.ui.stages

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.crowdplay.live.Hold
import app.crowdplay.live.LiveState
import app.crowdplay.live.ui.Button3D
import app.crowdplay.live.ui.CP
import app.crowdplay.live.ui.Label
import app.crowdplay.live.ui.LocalHaptics
import app.crowdplay.live.ui.Slam
import app.crowdplay.live.ui.TweenNumber
import app.crowdplay.live.ui.Type
import app.crowdplay.live.ui.grouped
import app.crowdplay.live.ui.onPress
import app.crowdplay.live.ui.pressAndHold
import app.crowdplay.live.ui.rememberNow
import kotlinx.coroutines.delay
import kotlin.math.sin
import kotlin.random.Random

private fun fmt(ms: Long): String = "${ms / 1000}.${(ms % 1000) / 100}"

/** The Million Button: press before it starts, never let go. Last finger wins. */
@Composable
fun HoldStage(state: LiveState, onHold: (Boolean) -> Unit) {
    val hd = state.hd ?: return
    val haptics = LocalHaptics.current
    val now = rememberNow()
    val canPlay = hd.phase == "ready" || (hd.phase == "live" && hd.you == "in")
    val goAt = hd.goAt
    val elapsed: Long = if (hd.phase == "live" && goAt != null) now - goAt else (hd.endMs ?: 0).toLong()
    val readyLeft: Long = hd.readyAt?.let { ((it - now + 999) / 1000).coerceAtLeast(0L) } ?: 0L
    // Keep a distraction on screen for a moment, then clear it; never over the final reveal.
    var fx by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(hd.distractionKey, hd.phase) {
        if (hd.phase != "live" || hd.distraction == null) {
            fx = null
            return@LaunchedEffect
        }
        fx = hd.distraction
        delay(if (hd.distraction == "countdown") 3_600L else 2_600L)
        fx = null
    }

    Column(Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Label("The Million Button · last finger wins")
            Label(if (hd.entrants > 0) "${hd.entrants.grouped()} started" else "Get ready")
        }
        Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Bottom) {
            Column {
                TweenNumber(if (hd.phase == "end") hd.shared else (state.lb?.hdHolding ?: 0), Type.Display.copy(fontSize = 64.sp, lineHeight = 64.sp), ms = 300)
                Label(if (hd.phase == "end") "Winners" else "Still holding")
            }
            Text(if (hd.phase == "ready") "0.0s" else "${fmt(elapsed)}s", style = Type.Mono.copy(color = CP.Paper, fontSize = 34.sp, letterSpacing = 0.sp))
        }
        BoxWithConstraints(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
            if (hd.phase != "end") {
                // The longer you hold, the hotter the button glows.
                val heat = if (hd.phase == "live" && hd.pressing) (elapsed / 30_000f).coerceIn(0f, 1f) else 0f
                val throb = if (hd.pressing) 0.75f + 0.25f * sin(now / 140f) else 0.35f
                Button3D(
                    color = when {
                        !canPlay -> CP.Ink3
                        hd.pressing -> if (heat > 0.5f) CP.Sun else CP.Volt
                        else -> CP.Hot
                    },
                    enabled = canPlay,
                    depth = if (hd.pressing) 1f else 0f,
                    glow = throb * (0.6f + heat * 0.6f),
                    modifier = Modifier.fillMaxWidth(0.92f).pressAndHold(
                        enabled = canPlay,
                        onDown = { haptics.heavy(); onHold(true) },
                        onUp = { onHold(false) },
                    ),
                ) {
                    Text(
                        when {
                            !canPlay -> if (hd.you == "out") "OUT" else "WATCHING"
                            hd.pressing -> "HOLDING"
                            else -> "PRESS\n& HOLD"
                        },
                        style = Type.Display.copy(fontSize = 30.sp, lineHeight = 30.sp, color = if (canPlay) CP.Ink else CP.Mute, textAlign = TextAlign.Center),
                    )
                }
            } else {
                Winners(hd, state.you?.id)
            }
            val kind = fx
            if (kind != null && hd.phase == "live") {
                Distraction(kind, hd.distractionKey, onBait = { onHold(false) })
            }
        }
        Text(
            when {
                hd.phase == "ready" && hd.pressing -> "Keep holding. Starts in $readyLeft…"
                hd.phase == "ready" -> "Press and hold before it starts ($readyLeft s)."
                hd.phase == "live" && hd.you == "in" -> "Do not let go. Whatever happens on screen."
                hd.phase == "live" && hd.you == "spectator" -> "You were not holding at the start. Next show you are in."
                hd.you == "out" && hd.resultMs != null -> "You let go at ${fmt((hd.resultMs ?: 0).toLong())} s · #${hd.resultPlace?.grouped()} of ${hd.resultOf?.grouped()}"
                else -> ""
            },
            style = Type.Body.copy(color = if (hd.you == "out") CP.Hot else CP.Mute, textAlign = TextAlign.Center),
            modifier = Modifier.fillMaxWidth().padding(bottom = 14.dp),
        )
    }
}

@Composable
private fun Distraction(kind: String, key: Int, onBait: () -> Unit) {
    val haptics = LocalHaptics.current
    val pop = remember(key) { Animatable(0.3f) }
    LaunchedEffect(key) { pop.animateTo(1f, spring(Spring.DampingRatioHighBouncy, Spring.StiffnessMedium)) }
    var n by remember(key) { mutableIntStateOf(3) }
    LaunchedEffect(key, kind) {
        if (kind == "countdown") while (n > 0) { delay(800L); n--; haptics.tick() }
    }
    val pos = remember(key) { Random.nextFloat() * 0.5f to Random.nextFloat() * 0.6f }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        if (kind == "bait") {
            Box(
                Modifier.offset(x = maxWidth * pos.first, y = maxHeight * pos.second)
                    .graphicsLayer { scaleX = pop.value; scaleY = pop.value }
                    .shadow(30.dp, RoundedCornerShape(20.dp), ambientColor = CP.Sun, spotColor = CP.Sun)
                    .clip(RoundedCornerShape(20.dp)).background(CP.Sun)
                    .onPress { onBait() }
                    .padding(horizontal = 18.dp, vertical = 16.dp),
            ) { Text("TAP TO CLAIM\n500 COINS", style = Type.Display.copy(color = CP.Ink, fontSize = 18.sp, lineHeight = 20.sp)) }
        } else {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text(
                    when (kind) {
                        "fake_end" -> "TIME!\nYOU CAN LET GO 🎉"
                        "quake" -> "EARTHQUAKE"
                        else -> if (n > 0) "RELEASE IN $n…" else "…just kidding"
                    },
                    style = Type.Display.copy(fontSize = 36.sp, lineHeight = 38.sp, textAlign = TextAlign.Center),
                    modifier = Modifier.graphicsLayer { scaleX = pop.value; scaleY = pop.value }
                        .clip(RoundedCornerShape(28.dp)).background(CP.Ink.copy(alpha = 0.88f)).padding(horizontal = 24.dp, vertical = 20.dp),
                )
            }
        }
    }
}

@Composable
private fun Winners(hd: Hold, youId: String?) {
    val you = hd.winners.any { it.id == youId }
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Label("Last finger on the button")
        if (you) Slam("YOU WON", CP.Volt, 60, brush = CP.Iris) else Slam(hd.winners.firstOrNull()?.name ?: "Nobody", CP.Paper, 46)
        Text(
            (if (hd.shared > 1) "${hd.shared} still holding at the limit split the pot. " else "") +
                "Held ${fmt((hd.endMs ?: 0).toLong())} s, out of ${hd.entrants.grouped()}.",
            style = Type.Body.copy(textAlign = TextAlign.Center), modifier = Modifier.padding(top = 10.dp),
        )
    }
}
