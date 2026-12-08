package app.crowdplay.live.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.crowdplay.live.LobbyRoom
import kotlinx.coroutines.delay
import kotlin.math.abs
import kotlin.math.sin

data class Game(val code: String, val title: String, val rule: String, val accent: Color)

/** The public rooms, one per game (same list as the site's game picker). */
val GAMES = listOf(
    Game("LIVE", "The live show", "Every game in turn, the full show.", CP.Paper),
    Game("SURVIVE", "Last One Standing", "A thousand in. Half go out every stage.", CP.Volt),
    Game("STEER", "Crowd vs Host", "Vote left, stay or right. The crowd steers one runner.", CP.Sky),
    Game("HOLD", "The Million Button", "Hold the button longer than everyone else.", CP.Hot),
    Game("QUIZ", "Quick quiz", "Fast questions and press-first rounds.", CP.Sun),
)

private fun phaseLabel(phase: String?): String = when (phase) {
    "survival" -> "elimination running"
    "crowd" -> "runner on the track"
    "hold" -> "fingers on the button"
    "question", "armed" -> "question live"
    "reveal" -> "answers in"
    else -> "between rounds"
}

@Composable
fun LobbyScreen(name: String, lobby: List<LobbyRoom>?, onPick: (Game) -> Unit, onRename: () -> Unit) {
    val haptics = LocalHaptics.current
    Box(Modifier.fillMaxSize().background(CP.Ink)) {
        CrowdBackdrop(0.25f, CP.Volt)
        LazyColumn(
            Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding(),
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("CROWDPLAY", style = Type.Mono.copy(color = CP.Paper, fontSize = 13.sp, letterSpacing = 4.sp))
                    Box(Modifier.clickable { haptics.tick(); onRename() }) { Chip("● $name", CP.Volt) }
                }
                Spacer(Modifier.height(26.dp))
                Text("Pick a game", style = Type.Display.copy(fontSize = 42.sp, lineHeight = 44.sp))
                Row(Modifier.padding(top = 6.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    LiveDot(size = 6.dp)
                    val total = lobby?.sumOf { it.players + it.viewers }
                    Label(if (lobby == null) "Waking the server… up to a minute" else "${total?.grouped()} in the rooms right now")
                }
            }
            itemsIndexed(GAMES, key = { _, g -> g.code }) { i, g ->
                val room = lobby?.firstOrNull { it.code == g.code }
                GameCard(g, room, i) { haptics.click(); onPick(g) }
            }
            item {
                Text(
                    "Unofficial concept by Rauf Pashabayli. Same realtime server as the web demo: phones and browsers play in the same rooms.",
                    style = Type.Mono.copy(fontSize = 10.sp, letterSpacing = 0.5.sp), modifier = Modifier.padding(top = 10.dp),
                )
            }
        }
    }
}

@Composable
private fun GameCard(g: Game, room: LobbyRoom?, index: Int, onClick: () -> Unit) {
    val enter = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        delay(80L * index)
        enter.animateTo(1f, tween(600, easing = FastOutSlowInEasing))
    }
    val source = remember { MutableInteractionSource() }
    val down by source.collectIsPressedAsState()
    Row(
        Modifier.fillMaxWidth()
            .graphicsLayer {
                alpha = enter.value
                translationY = (1f - enter.value) * 80f
                val k = if (down) 0.97f else 1f
                scaleX = k; scaleY = k
            }
            .clip(RoundedCornerShape(26.dp))
            .background(Brush.linearGradient(listOf(CP.Ink2, g.accent.copy(alpha = 0.10f))))
            .border(1.dp, g.accent.copy(alpha = 0.35f), RoundedCornerShape(26.dp))
            .clickable(interactionSource = source, indication = null, onClick = onClick)
            .padding(18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(64.dp).clip(RoundedCornerShape(18.dp)).background(CP.Ink.copy(alpha = 0.7f)), contentAlignment = Alignment.Center) {
            GameGlyph(g.code, g.accent, Modifier.size(46.dp))
        }
        Spacer(Modifier.size(16.dp))
        Column(Modifier.weight(1f)) {
            Text(g.title, style = Type.Display.copy(fontSize = 21.sp))
            Text(g.rule, style = Type.Body.copy(fontSize = 13.sp, lineHeight = 17.sp), modifier = Modifier.padding(top = 2.dp))
            if (room != null) {
                Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(6.dp).background(g.accent, RoundedCornerShape(50)))
                    Spacer(Modifier.size(6.dp))
                    Label("${(room.players + room.viewers).grouped()} in · ${phaseLabel(room.phase)}", color = CP.Paper.copy(alpha = 0.8f))
                }
            }
        }
        Text("→", style = Type.Display.copy(fontSize = 24.sp, color = g.accent))
    }
}

/** A tiny looping animation per game, so the picker feels alive. */
@Composable
fun GameGlyph(code: String, accent: Color, modifier: Modifier) {
    val t = rememberSeconds()
    Canvas(modifier) {
        val w = size.width
        val h = size.height
        when (code) {
            "SURVIVE" -> {
                // A grid of dots switching off and on in waves.
                for (i in 0 until 25) {
                    val x = (i % 5 + 0.5f) * w / 5
                    val y = (i / 5 + 0.5f) * h / 5
                    val on = sin(t * 2f + i * 1.7f) > -0.2f || i == 12
                    drawCircle(if (i == 12) Color.White else accent.copy(alpha = if (on) 1f else 0.15f), w * 0.05f, Offset(x, y))
                }
            }
            "STEER" -> {
                val lane = (sin(t * 1.6f) * 1.2f).coerceIn(-1f, 1f)
                for (l in 0 until 3) drawRoundRect(accent.copy(alpha = 0.18f), Offset(w * (0.05f + l * 0.32f), 0f), Size(w * 0.26f, h), androidx.compose.ui.geometry.CornerRadius(8f))
                drawCircle(accent, w * 0.12f, Offset(w * 0.5f + lane * w * 0.32f, h * 0.78f))
                drawRect(CP.Hot, Offset(w * (0.05f + ((t * 0.7f).toInt() % 3) * 0.32f), ((t * 0.7f) % 1f) * h * 0.6f), Size(w * 0.26f, h * 0.12f))
            }
            "HOLD" -> {
                val press = abs(sin(t * 1.5f))
                drawOval(accent.copy(alpha = 0.3f), Offset(w * 0.08f, h * 0.5f), Size(w * 0.84f, h * 0.36f))
                val top = h * (0.28f + 0.12f * press)
                drawRect(accent.copy(alpha = 0.7f), Offset(w * 0.18f, top + h * 0.12f), Size(w * 0.64f, h * 0.56f - top))
                drawOval(accent, Offset(w * 0.18f, top), Size(w * 0.64f, h * 0.26f))
            }
            "QUIZ" -> {
                val pick = ((t * 0.8f).toInt() % 4)
                for (i in 0 until 4) {
                    val x = (i % 2) * w * 0.52f
                    val y = (i / 2) * h * 0.52f
                    drawRoundRect(if (i == pick) accent else accent.copy(alpha = 0.2f), Offset(x, y), Size(w * 0.46f, h * 0.46f), androidx.compose.ui.geometry.CornerRadius(8f))
                }
            }
            else -> {
                val colors = listOf(CP.Hot, CP.Sky, CP.Volt)
                colors.forEachIndexed { i, c ->
                    val bounce = abs(sin(t * 3f + i)) * h * 0.25f
                    drawCircle(c, w * 0.13f, Offset(w * (0.2f + i * 0.3f), h * 0.65f - bounce))
                }
                val p = Path().apply { moveTo(0f, h * 0.92f); lineTo(w, h * 0.92f) }
                drawPath(p, accent.copy(alpha = 0.4f), style = Stroke(width = 3f, cap = StrokeCap.Round))
            }
        }
    }
}
