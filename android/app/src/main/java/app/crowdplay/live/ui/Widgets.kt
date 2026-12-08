package app.crowdplay.live.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.animateIntAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.crowdplay.live.Glyph
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.roundToInt
import kotlin.math.sin

private val fmt = NumberFormat.getIntegerInstance(Locale.US)
fun Int.grouped(): String = fmt.format(this)

/** Counts smoothly to [value], like a scoreboard. */
@Composable
fun TweenNumber(value: Int, style: TextStyle, modifier: Modifier = Modifier, ms: Int = 900) {
    val shown by animateIntAsState(value, tween(ms, easing = FastOutSlowInEasing), label = "n")
    Text(shown.grouped(), style = style, modifier = modifier)
}

@Composable
fun Label(text: String, modifier: Modifier = Modifier, color: Color = CP.Mute) =
    Text(text.uppercase(), style = Type.Mono.copy(color = color), modifier = modifier)

@Composable
fun LiveDot(color: Color = CP.Hot, size: Dp = 8.dp) {
    val t = rememberSeconds()
    val pulse = 0.5f + 0.5f * sin(t * 5f)
    Box(Modifier.size(size * 2.2f), contentAlignment = Alignment.Center) {
        Box(Modifier.size(size * (1f + pulse * 1.2f)).graphicsLayer { alpha = 0.35f * (1f - pulse) }.background(color, CircleShape))
        Box(Modifier.size(size).background(color, CircleShape))
    }
}

/**
 * The Crowdplay button, drawn as a real 3D cylinder: base plate, side wall, glossy cap.
 * [depth] 0 = up, 1 = fully pressed. [glow] 0..1 lights the floor around it.
 */
@Composable
fun Button3D(
    color: Color,
    modifier: Modifier = Modifier,
    depth: Float = 0f,
    glow: Float = 0.4f,
    enabled: Boolean = true,
    content: @Composable BoxScope.() -> Unit = {},
) {
    val d by animateFloatAsState(depth, spring(Spring.DampingRatioMediumBouncy, Spring.StiffnessHigh), label = "depth")
    val g by animateFloatAsState(glow, tween(300), label = "glow")
    val top = if (enabled) color else CP.Ink3
    Box(modifier.aspectRatio(1.05f), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val cx = w / 2
            val rx = w * 0.40f
            val ry = rx * 0.40f
            val baseY = h * 0.66f
            val bottomY = baseY - h * 0.015f
            val travel = h * 0.15f
            val topY = bottomY - travel * (1f - 0.82f * d)
            if (enabled) {
                drawCircle(
                    Brush.radialGradient(listOf(color.copy(alpha = 0.55f * g), Color.Transparent), center = Offset(cx, baseY), radius = w * 0.62f),
                    radius = w * 0.62f, center = Offset(cx, baseY),
                )
            }
            // Floor shadow and base plate.
            drawOval(Color.Black.copy(alpha = 0.55f), Offset(cx - rx * 1.25f, baseY - ry * 1.05f + h * 0.05f), Size(rx * 2.5f, ry * 2.5f))
            drawOval(Brush.verticalGradient(listOf(Color(0xFF2A2A36), Color(0xFF101016)), startY = baseY - ry * 1.2f, endY = baseY + ry * 1.2f), Offset(cx - rx * 1.18f, baseY - ry * 1.18f), Size(rx * 2.36f, ry * 2.36f))
            drawOval(Color(0xFF050507), Offset(cx - rx * 1.04f, baseY - ry * 1.04f), Size(rx * 2.08f, ry * 2.08f))
            // Side wall of the cap.
            val side = lerp(top, Color.Black, 0.45f)
            val wall = Path().apply {
                moveTo(cx - rx, topY)
                lineTo(cx - rx, bottomY)
                arcTo(androidx.compose.ui.geometry.Rect(cx - rx, bottomY - ry, cx + rx, bottomY + ry), 180f, -180f, false)
                lineTo(cx + rx, topY)
                close()
            }
            drawPath(wall, Brush.horizontalGradient(listOf(lerp(side, Color.Black, 0.3f), side, lerp(top, Color.Black, 0.2f), side, lerp(side, Color.Black, 0.4f)), startX = cx - rx, endX = cx + rx))
            // Glossy top.
            drawOval(
                Brush.radialGradient(
                    listOf(lerp(top, Color.White, 0.65f), top, lerp(top, Color.Black, 0.25f)),
                    center = Offset(cx - rx * 0.3f, topY - ry * 0.4f), radius = rx * 1.4f,
                ),
                Offset(cx - rx, topY - ry), Size(rx * 2, ry * 2),
            )
            drawOval(Color.White.copy(alpha = 0.35f), Offset(cx - rx, topY - ry), Size(rx * 2, ry * 2), style = Stroke(width = 2f))
            drawSpecular(cx, topY, rx, ry)
        }
        val shift = (-0.035f + 0.11f * d)
        Box(
            Modifier.fillMaxSize().graphicsLayer {
                translationY = size.height * shift
                scaleY = 0.92f
            },
            contentAlignment = Alignment.Center,
            content = content,
        )
    }
}

private fun DrawScope.drawSpecular(cx: Float, topY: Float, rx: Float, ry: Float) {
    drawOval(
        Brush.radialGradient(listOf(Color.White.copy(alpha = 0.55f), Color.Transparent), center = Offset(cx - rx * 0.38f, topY - ry * 0.45f), radius = rx * 0.45f),
        Offset(cx - rx * 0.8f, topY - ry * 0.9f), Size(rx * 0.9f, ry * 0.8f),
    )
}

/** Press-and-hold input: down and up are reported separately (the Million Button needs both). */
fun Modifier.pressAndHold(enabled: Boolean, onDown: () -> Unit, onUp: () -> Unit): Modifier = composed {
    val on by rememberUpdatedState(enabled)
    val down by rememberUpdatedState(onDown)
    val up by rememberUpdatedState(onUp)
    // Keyed on Unit so a state change mid-press never drops the release.
    pointerInput(Unit) {
        awaitEachGesture {
            awaitFirstDown(requireUnconsumed = false).consume()
            if (!on) {
                waitForUpOrCancellation()
                return@awaitEachGesture
            }
            down()
            waitForUpOrCancellation()
            up()
        }
    }
}

/** Fires on finger down, not on release: reaction games are measured in milliseconds. */
fun Modifier.onPress(enabled: Boolean = true, action: () -> Unit): Modifier = composed {
    val on by rememberUpdatedState(enabled)
    val act by rememberUpdatedState(action)
    pointerInput(Unit) {
        awaitEachGesture {
            awaitFirstDown(requireUnconsumed = false).consume()
            if (on) act()
            waitForUpOrCancellation()
        }
    }
}

@Composable
fun GlyphShape(g: Glyph, modifier: Modifier = Modifier) {
    val c = CP.glyph(g.color)
    Canvas(modifier) {
        val s = size.minDimension
        val o = Offset((size.width - s) / 2, (size.height - s) / 2)
        when (g.shape) {
            "circle" -> drawCircle(c, s * 0.38f, Offset(size.width / 2, size.height / 2))
            "square" -> drawRoundRect(c, o + Offset(s * 0.14f, s * 0.14f), Size(s * 0.72f, s * 0.72f), androidx.compose.ui.geometry.CornerRadius(s * 0.08f))
            "triangle" -> drawPath(Path().apply {
                moveTo(o.x + s * 0.5f, o.y + s * 0.1f); lineTo(o.x + s * 0.92f, o.y + s * 0.86f); lineTo(o.x + s * 0.08f, o.y + s * 0.86f); close()
            }, c)
            else -> drawPath(Path().apply {
                moveTo(o.x + s * 0.5f, o.y + s * 0.06f); lineTo(o.x + s * 0.94f, o.y + s * 0.5f); lineTo(o.x + s * 0.5f, o.y + s * 0.94f); lineTo(o.x + s * 0.06f, o.y + s * 0.5f); close()
            }, c)
        }
    }
}

/** Big headline that slams in: overshoots from large to its size. */
@Composable
fun Slam(text: String, color: Color, size: Int = 44, modifier: Modifier = Modifier, brush: Brush? = null) {
    val k = remember(text) { Animatable(1.8f) }
    val a = remember(text) { Animatable(0f) }
    LaunchedEffect(text) {
        a.animateTo(1f, tween(120))
    }
    LaunchedEffect(text) {
        k.animateTo(1f, spring(Spring.DampingRatioMediumBouncy, Spring.StiffnessMediumLow))
    }
    val style = Type.Display.copy(fontSize = size.sp, lineHeight = (size * 1.05f).sp, color = color, textAlign = TextAlign.Center)
    Text(
        text,
        style = if (brush != null) style.copy(brush = brush) else style,
        modifier = modifier.graphicsLayer { scaleX = k.value; scaleY = k.value; alpha = a.value },
    )
}

/** Thin bar that drains from full to empty between now and [until]. */
@Composable
fun DrainBar(until: Long?, totalMs: Int, color: Color, modifier: Modifier = Modifier) {
    val now = rememberNow()
    val left = if (until == null) 0f else ((until - now).toFloat() / totalMs).coerceIn(0f, 1f)
    Box(modifier.fillMaxWidth().padding(vertical = 2.dp).clip(RoundedCornerShape(50)).background(CP.Ink3)) {
        Box(Modifier.fillMaxWidth(left).padding(vertical = 2.dp).background(color, RoundedCornerShape(50)))
    }
}

@Composable
fun Chip(text: String, color: Color = CP.Paper, modifier: Modifier = Modifier) {
    Box(
        modifier.border(1.dp, CP.Line, RoundedCornerShape(50)).background(CP.Ink2.copy(alpha = 0.7f), RoundedCornerShape(50)).padding(horizontal = 10.dp, vertical = 5.dp),
    ) { Text(text, style = Type.Mono.copy(color = color, letterSpacing = 1.sp)) }
}

/** Seconds left until [until], rounded up, never negative. */
@Composable
fun secondsLeft(until: Long?): Int {
    val now = rememberNow()
    return if (until == null) 0 else ((until - now + 999) / 1000).toInt().coerceAtLeast(0)
}

@Composable
fun Hearts(lives: Int, max: Int) {
    Row {
        repeat(max) { i ->
            Text("♥", style = Type.Display.copy(fontSize = 16.sp, color = if (i < lives) CP.Hot else CP.Paper.copy(alpha = 0.15f)))
            Spacer(Modifier.width(2.dp))
        }
    }
}

/** Floating "+840" that rises and fades. */
@Composable
fun FloatUp(text: String, color: Color, key: Any) {
    val y = remember(key) { Animatable(0f) }
    LaunchedEffect(key) { y.animateTo(1f, tween(1400, easing = FastOutSlowInEasing)) }
    Text(
        text,
        style = Type.Display.copy(fontSize = 34.sp, color = color),
        modifier = Modifier.offset { IntOffset(0, (-140 * y.value).roundToInt()) }.graphicsLayer { alpha = (1f - y.value * y.value) },
    )
}
